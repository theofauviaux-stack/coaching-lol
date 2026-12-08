'use strict';
// Pros en direct (1.6.72) : parties classées Solo/Duo en cours des pros suivis (ligues majeures), vues depuis
// l'ordinateur du coach (seul à avoir la clé Riot) par l'API spectator-v5. Comptes des pros : ceux reconnus par
// le suivi des pros (src/pros.js) parmi les Challenger et Grand Maître de chaque région.
//  - au plus un appel toutes les 4 s par serveur (KR, EUW, NA…) : la collecte des Counterpicks garde sa place ;
//  - pro en live sur Twitch : ses comptes d'abord, revus toutes les 90 s (1.6.75) ;
//  - un compte qui a joué ces 6 dernières heures est revu toutes les 5 min, les autres toutes les 20 min
//    (1.6.73 : ligues secondaires en plus, beaucoup plus de comptes) ;
//  - une partie trouvée est revue toutes les 2 min (fin de partie) ; les autres pros de la même partie viennent avec ;
//  - rangs des 10 joueurs : listes Challenger / Grand Maître déjà lues par la collecte, sinon league-v4 (gardés 30 min).
const liveMod = require('./live');

const HOT = 6 * 3600e3;
// live : pro en stream sur Twitch (1.6.75), revu toutes les 90 s tant qu'on ne trouve pas sa partie
const EVERY = { live: 90e3, hot: 5 * 60e3, cold: 20 * 60e3, game: 2 * 60e3 };
const GAP = 4000; // entre deux appels sur un même serveur
const MAX_AGE = 75 * 60e3; // partie vue il y a plus longtemps : finie, on la retire
const ROLE = { Top: 'Top', Jungle: 'Jungle', Mid: 'Mid', Bot: 'ADC', ADC: 'ADC', Support: 'Support' };
const APEX_TIER = { C: 'CHALLENGER', G: 'GRANDMASTER', M: 'MASTER' };
const PLATFORM_FR = { KR: 'KR', EUW1: 'EUW', NA1: 'NA', EUN1: 'EUNE', BR1: 'BR', JP1: 'JP', LA1: 'LAN', LA2: 'LAS', OC1: 'OCE', TR1: 'TR', RU: 'RU' };

// rang à partir d'une ligne des listes Challenger / Grand Maître : [puuid, 'C' | 'G', lp, victoires, défaites]
function apexRank(row) {
  if (!row || !APEX_TIER[row[1]]) return null;
  return liveMod.soloRank([{ queueType: 'RANKED_SOLO_5x5', tier: APEX_TIER[row[1]], rank: 'I', leaguePoints: row[2] || 0, wins: row[3], losses: row[4] }]);
}

// partie brute de spectator-v5 → partie affichable, les pros annotés (byP : Map puuid → compte de pro)
function buildProGame(raw, region, byP, ranks, champKeys, now, rates) {
  const inGame = (raw.participants || []).filter(x => x.puuid && byP.has(x.puuid)).map(x => byP.get(x.puuid));
  const players = inGame.map(a => ({ id: 'pro:' + a.puuid, puuid: a.puuid, riotId: a.rid, region, role: ROLE[a.pro.role] || a.pro.role }));
  const g = liveMod.buildGame(raw, players, ranks || {}, champKeys || {}, now, rates || null);
  delete g.key; // clé du mode spectateur : inutile ici
  for (const x of g.allies.concat(g.enemies)) {
    const a = x.puuid ? byP.get(x.puuid) : null;
    x.playerId = null; x.smurf = null; x.role = null;
    if (a) x.pro = { id: a.pro.id, team: a.pro.team || '', short: a.pro.short || '', lg: a.pro.league || '', role: ROLE[a.pro.role] || a.pro.role || '' };
  }
  g.playerIds = [];
  g.pros = inGame.map(a => a.puuid);
  g.region = region;
  g.reg = PLATFORM_FR[String(raw.platformId || '').toUpperCase()] || String(region || '').toUpperCase();
  g.seenAt = now;
  return g;
}

class ProLive {
  // opts :
  //   accounts() → [{ puuid, region, rid, tier, pro: { id, team, short, league, role } }]
  //   apex() → [[puuid, tier, lp, w, l]] (toutes régions) ; lastPlayed() → { puuid: ms }
  //   client(region) → client Riot (activeGame, leagues) ; champKeys() ; rates() ; now ; onChange(view)
  constructor(opts) {
    this.o = opts;
    this.now = opts.now || Date.now;
    this.next = new Map(); // puuid → prochaine vérification
    this.games = new Map(); // gameId → partie affichable
    this.ranks = new Map(); // puuid → { at, rank }
    this.lastAt = {}; // région → dernier appel
    this.busy = false;
    this.at = 0;
    this.error = '';
  }

  // comptes à revoir maintenant : un par région au plus (le plus en retard d'abord)
  due(accs, played, live = new Set()) {
    const now = this.now();
    const byRegion = {};
    for (const a of accs) {
      if (now - (this.lastAt[a.region] || 0) < GAP) continue;
      const n = this.next.get(a.puuid) || 0;
      if (n > now) continue;
      const hot = !!played[a.puuid] && now - played[a.puuid] < HOT;
      const cur = byRegion[a.region];
      // jamais vus d'abord, puis ceux qui ont joué récemment, puis les plus en retard
      const score = (live.has(a.pro.id) ? 4 : 0) + (n === 0 ? 2 : 0) + (hot ? 1 : 0); // en stream d'abord
      if (!cur || score > cur.score || (score === cur.score && n < cur.n)) byRegion[a.region] = { a, score, n };
    }
    return Object.values(byRegion).map(x => x.a);
  }

  async rankOf(puuid, region, apex, budget) {
    if (apex.has(puuid)) return apexRank(apex.get(puuid));
    const c = this.ranks.get(puuid);
    if (c && this.now() - c.at < 30 * 60e3) return c.rank;
    if (budget.n <= 0) return null;
    budget.n--;
    const rank = liveMod.soloRank(await this.o.client(region).leagues(puuid, region));
    this.ranks.set(puuid, { at: this.now(), rank });
    return rank;
  }

  async build(raw, region, byP, apex) {
    const ranks = {};
    const budget = { n: 10 };
    for (const x of raw.participants || []) {
      if (!x.puuid) continue;
      try { ranks[x.puuid] = await this.rankOf(x.puuid, region, apex, budget); } catch (e) { if (e.code === 'KEY') throw e; }
    }
    return buildProGame(raw, region, byP, ranks, this.o.champKeys ? this.o.champKeys() : {}, this.now(), this.o.rates ? this.o.rates() : null);
  }

  async tick() {
    if (this.busy) return false;
    this.busy = true;
    const before = this.sig();
    try {
      const accs = this.o.accounts() || [];
      const byP = new Map(accs.map(a => [a.puuid, a]));
      const apex = new Map((this.o.apex ? this.o.apex() : []).map(r => [r[0], r]));
      const played = this.o.lastPlayed ? this.o.lastPlayed() : {};
      const live = this.o.streaming ? this.o.streaming() || new Set() : new Set(); // pros en live sur Twitch
      const now = this.now();
      for (const [id, g] of this.games) if (now - g.seenAt > MAX_AGE) this.games.delete(id);
      for (const a of this.due(accs, played, live)) {
        this.lastAt[a.region] = this.now();
        const known = [...this.games.values()].find(g => g.pros.includes(a.puuid));
        let raw = null;
        try {
          raw = await this.o.client(a.region).activeGame(a.puuid, a.region);
          this.error = '';
        } catch (e) {
          this.error = e.message;
          this.next.set(a.puuid, this.now() + EVERY.hot);
          if (e.code === 'KEY' || e.code === 'NO_KEY') break;
          continue;
        }
        const solo = raw && raw.gameQueueConfigId === liveMod.QUEUE_SOLO ? raw : null;
        if (known && (!solo || solo.gameId !== known.gameId)) {
          // partie finie : tous ses pros sont revus bientôt (une autre partie peut commencer)
          this.games.delete(known.gameId);
          for (const p of known.pros) if (p !== a.puuid) this.next.set(p, this.now() + 30e3);
        }
        if (solo) {
          const g = this.games.get(solo.gameId);
          if (g) g.seenAt = this.now();
          else {
            try { this.games.set(solo.gameId, await this.build(solo, a.region, byP, apex)); } catch (e) { this.error = e.message; if (e.code === 'KEY') break; }
          }
          const gg = this.games.get(solo.gameId);
          for (const p of (gg ? gg.pros : [a.puuid])) this.next.set(p, this.now() + EVERY.game);
        } else {
          const hot = !!played[a.puuid] && this.now() - played[a.puuid] < HOT;
          this.next.set(a.puuid, this.now() + (live.has(a.pro.id) ? EVERY.live : hot ? EVERY.hot : EVERY.cold));
        }
      }
      this.at = this.now();
    } finally { this.busy = false; }
    const changed = this.sig() !== before;
    if (changed && this.o.onChange) this.o.onChange(this.view());
    return changed;
  }

  sig() { return [...this.games.keys()].sort().join(','); }

  // pour l'interface : { at, games (les plus récentes d'abord), n : pros suivis par poste, regions }
  view() {
    const accs = this.o.accounts() || [];
    const n = {};
    const seen = new Set();
    for (const a of accs) {
      const k = (ROLE[a.pro.role] || a.pro.role) + '|' + a.pro.id;
      if (seen.has(k)) continue;
      seen.add(k);
      const r = ROLE[a.pro.role] || a.pro.role;
      n[r] = (n[r] || 0) + 1;
    }
    const regions = [...new Set(accs.map(a => String(a.region || '').toUpperCase()))].sort();
    const games = [...this.games.values()].sort((a, b) => (b.startTime || b.seenAt) - (a.startTime || a.seenAt));
    return { at: this.at, n, regions, games };
  }
}

module.exports = { ProLive, buildProGame, apexRank, ROLE, EVERY };
