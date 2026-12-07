'use strict';
// Matchups calculés par l'app du coach avec l'API Riot (Counterpicks, par poste).
// Parties classées solo de joueurs Diamant+ (EUW, Corée, Amérique du Nord), 30 derniers jours. Pour chaque partie,
// on ne garde que les duels de chaque poste (les deux joueurs du même teamPosition) et le gagnant.
// Bot (BOTTOM) : seulement les ADC de la liste, totaux dans p (comme avant la 1.6.37) ; autres postes (TOP, JUNGLE,
// MIDDLE, UTILITY) : tous les champions, totaux dans r[poste] (depuis la 1.6.37).
// - Joueurs Diamant+ : listes Challenger, Grandmaster, Master et quelques pages Diamant (league-v4), par région.
// - Pour chaque joueur, au plus PER_PLAYER parties tirées au hasard dans ses 30 derniers jours (match-v5).
// - Une partie déjà comptée ne l'est pas deux fois : un filtre de Bloom par jour de partie (fichiers .bloom).
// - Les totaux sont rangés par jour de partie (pairs.json) ; le résumé additionne les 30 derniers jours.
// Chaque région a son propre compteur chez Riot : la Corée et l'Amérique vont à pleine vitesse, l'EUW à mi-vitesse
// pour laisser la place aux synchros des joueurs.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pairKey } = require('../renderer/adcs');

const REGIONS = ['euw', 'kr', 'na'];
const REGION_LABEL = { euw: 'EUW', kr: 'Corée', na: 'Amérique du Nord' };
const WINDOW_DAYS = 30;
const DAY_MS = 86400000;
const PER_PLAYER = 20;
const QUOTA = 60000; // parties lues par jour (jour UTC), toutes régions
const DELAYS = { euw: 2600, kr: 1300, na: 1300 };
const TARGET_SHARE = 0.5; // ADC rares : la moitié des joueurs lus viennent du ciblage
const PRIO_MAX = 500; // joueurs en attente par région
const PAIR_MIN = 20; // hors bot : matchups gardés dans le résumé à partir de 20 parties
const DIAMOND_PAGES = 5; // pages tirées au hasard par division Diamant (environ 205 joueurs par page)

// ---------------------------------------------------------------- filtre de Bloom (parties déjà vues)
// Même taille et mêmes indices pour tous les jours : on calcule les indices une fois et on teste chaque jour.
const M = 1 << 20; // bits (128 Ko par jour) : ~60 000 parties par jour de partie sans fausse alerte notable
const K = 11;
function bloomIdx(id) {
  const h = crypto.createHash('sha1').update(String(id)).digest();
  const a = h.readUInt32LE(0), b = h.readUInt32LE(4) | 1;
  const out = new Array(K);
  for (let i = 0; i < K; i++) out[i] = ((a + Math.imul(i, b)) >>> 0) & (M - 1);
  return out;
}
const bloomHas = (bits, idx) => idx.every(x => bits[x >> 3] & (1 << (x & 7)));
const bloomPut = (bits, idx) => { for (const x of idx) bits[x >> 3] |= 1 << (x & 7); };

const dayOf = ms => new Date(ms).toISOString().slice(0, 10); // jour UTC
const norm = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
function shuffle(a, rnd = Math.random) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// Les 30 jours (UTC) de la fenêtre, du plus ancien au plus récent
function windowDays(now) {
  const out = [];
  for (let i = WINDOW_DAYS - 1; i >= 0; i--) out.push(dayOf(now - i * DAY_MS));
  return out;
}

// Le duel bot d'une partie : { a, b, aWin } si les deux joueurs BOTTOM sont des ADC de la liste, sinon null.
// adcOf(participant) → id Data Dragon de l'ADC, ou null.
function botDuel(m, adcOf) {
  const info = m && m.info;
  if (!info || info.queueId !== 420 || !Array.isArray(info.participants)) return null;
  if ((info.gameDuration || 0) < 300 || info.participants.some(p => p.gameEndedInEarlySurrender)) return null; // remake
  const bots = info.participants.filter(p => p.teamPosition === 'BOTTOM');
  if (bots.length !== 2 || bots[0].teamId === bots[1].teamId) return null;
  const a = adcOf(bots[0]), b = adcOf(bots[1]);
  if (!a || !b || a === b) return null;
  return { a, b, aWin: !!bots[0].win };
}

const LANES = ['TOP', 'JUNGLE', 'MIDDLE', 'UTILITY']; // postes hors bot
// Duels des postes hors bot : [{ role, a, b, aWin }] (ids Data Dragon). champOf(participant) → id ou null.
function laneDuels(m, champOf) {
  const info = m && m.info;
  if (!info || info.queueId !== 420 || !Array.isArray(info.participants)) return [];
  if ((info.gameDuration || 0) < 300 || info.participants.some(p => p.gameEndedInEarlySurrender)) return [];
  const out = [];
  for (const role of LANES) {
    const ps = info.participants.filter(p => p.teamPosition === role);
    if (ps.length !== 2 || ps[0].teamId === ps[1].teamId) continue;
    const a = champOf(ps[0]), b = champOf(ps[1]);
    if (!a || !b || a === b) continue;
    out.push({ role, a, b, aWin: !!ps[0].win });
  }
  return out;
}
// N'importe quel champion : id Data Dragon par la clé du champion, sinon son nom tel que Riot l'écrit.
function makeChampOf(champKeys) {
  return p => {
    const keys = typeof champKeys === 'function' ? champKeys() : champKeys;
    const id = (keys && keys[String(p.championId)]) || p.championName;
    return id && /^[A-Za-z0-9]+$/.test(id) ? id : null;
  };
}

// Reconnaît un ADC de la liste par l'identifiant du champion (clé Data Dragon), sinon par son nom.
// champKeys : { clé → id Data Dragon }, ou une fonction qui le donne (lu à chaque partie : il change à chaque patch).
function makeAdcOf(ids, champKeys) {
  const byNorm = new Map(ids.map(id => [norm(id), id]));
  return p => {
    const keys = typeof champKeys === 'function' ? champKeys() : champKeys;
    const viaKey = keys && keys[String(p.championId)];
    return byNorm.get(norm(viaKey || p.championName)) || null;
  };
}

class Collector {
  // opts : dir, client(region, delayMs) → RiotClient, adcOf, now, sleep, rnd, quota, delays, perPlayer, onSummary,
  // busy(region) → true pendant une synchro des joueurs (la région attend), log
  constructor(opts) {
    this.dir = opts.dir;
    this.client = opts.client;
    this.adcOf = opts.adcOf;
    this.champOf = opts.champOf || null; // sans lui, seulement le bot (anciens tests)
    this.builds = opts.builds || null; // builds et runes par champion et poste (1.6.65, src/builds.js)
    this.pros = opts.pros || null; // parties des pros et des meilleurs Challenger (1.6.66, src/pros.js)
    // Ciblage des ADC rares (fin de chargement) : les joueurs vus sur un ADC ciblé passent en priorité,
    // pour TARGET_SHARE des joueurs lus ; le reste reste au hasard parmi les Diamant+.
    this.targets = new Set();
    this.prio = {}; // région → [puuid]
    this.prioSeen = new Set();
    this.targetShare = opts.targetShare !== undefined ? opts.targetShare : TARGET_SHARE;
    this.targeted = {}; // région → joueurs ciblés lus
    this.now = opts.now || Date.now;
    this.sleep = opts.sleep || (ms => new Promise(r => setTimeout(r, ms)));
    this.rnd = opts.rnd || Math.random;
    this.quota = opts.quota || QUOTA;
    this.delays = Object.assign({}, DELAYS, opts.delays || {});
    this.perPlayer = opts.perPlayer || PER_PLAYER;
    this.regions = opts.regions || REGIONS;
    this.diamondPages = opts.diamondPages || DIAMOND_PAGES;
    this.onSummary = opts.onSummary || (() => {});
    this.busy = opts.busy || (() => false);
    this.summaryEvery = opts.summaryEvery || 10 * 60e3;
    this.onProgress = opts.onProgress || (() => {});
    this.progressEvery = opts.progressEvery || 30e3;
    this.log = opts.log || (() => {});
    this.on = false;
    this.queues = {};
    this.state = {};
    this.blooms = {};
    this.dirty = false;
    this.pending = new Set();
    this.load();
  }

  // ------------------------------------------------------------ fichiers
  file(name) { return path.join(this.dir, name); }
  load() {
    fs.mkdirSync(path.join(this.dir, 'jours'), { recursive: true });
    try { this.data = JSON.parse(fs.readFileSync(this.file('pairs.json'), 'utf8')); } catch (e) { this.data = null; }
    if (!this.data || typeof this.data.days !== 'object') this.data = { days: {}, today: { day: '', n: 0 }, regions: {} };
    this.data.regions = this.data.regions || {};
    const keep = new Set(windowDays(this.now()));
    for (const f of fs.readdirSync(path.join(this.dir, 'jours'))) {
      const d = f.replace(/\.bloom$/, '');
      if (!keep.has(d)) { try { fs.unlinkSync(path.join(this.dir, 'jours', f)); } catch (e) { /* rien */ } continue; }
      try { this.blooms[d] = new Uint8Array(fs.readFileSync(path.join(this.dir, 'jours', f))); } catch (e) { /* filtre illisible : refait */ }
    }
    for (const d of Object.keys(this.data.days)) if (!keep.has(d)) delete this.data.days[d];
  }
  save() {
    if (!this.dirty) return;
    this.dirty = false;
    const tmp = this.file('pairs.json.tmp');
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file('pairs.json'));
    for (const [d, bits] of Object.entries(this.blooms)) if (bits.dirty) { fs.writeFileSync(path.join(this.dir, 'jours', d + '.bloom'), Buffer.from(bits.buffer, bits.byteOffset, bits.byteLength)); bits.dirty = false; }
  }
  prune() {
    const keep = new Set(windowDays(this.now()));
    for (const d of Object.keys(this.blooms)) if (!keep.has(d)) { delete this.blooms[d]; try { fs.unlinkSync(path.join(this.dir, 'jours', d + '.bloom')); } catch (e) { /* rien */ } }
    for (const d of Object.keys(this.data.days)) if (!keep.has(d)) { delete this.data.days[d]; this.dirty = true; }
  }

  // ------------------------------------------------------------ parties vues
  seen(id) {
    const idx = bloomIdx(id);
    return Object.values(this.blooms).some(bits => bloomHas(bits, idx));
  }
  mark(id, day) {
    if (!windowDays(this.now()).includes(day)) return;
    const bits = this.blooms[day] || (this.blooms[day] = new Uint8Array(M >> 3));
    bloomPut(bits, bloomIdx(id));
    bits.dirty = true;
  }
  countToday() {
    const d = dayOf(this.now());
    if (this.data.today.day !== d) this.data.today = { day: d, n: 0 };
    return this.data.today.n;
  }

  // Une partie lue : marquée comme vue, et son duel bot compté s'il oppose deux ADC.
  add(id, m, region) {
    const created = m && m.info && Number(m.info.gameCreation);
    const day = created ? dayOf(created) : dayOf(this.now());
    this.mark(id, day);
    this.countToday();
    this.data.today.n++;
    this.dirty = true;
    if (!created || !windowDays(this.now()).includes(day)) return false;
    this.data.lastAt = this.now();
    const x = this.data.days[day] || (this.data.days[day] = { n: 0, c: 0, p: {} });
    x.n++;
    this.data.regions[region] = (this.data.regions[region] || 0) + 1;
    if (this.targets.size && Array.isArray(m.info.participants)) {
      for (const p of m.info.participants) {
        if (p.teamPosition !== 'BOTTOM' || !p.puuid || this.prioSeen.has(p.puuid) || !this.targets.has(this.adcOf(p))) continue;
        this.prioSeen.add(p.puuid);
        const q = this.prio[region] || (this.prio[region] = []);
        if (q.length < PRIO_MAX) q.push(p.puuid);
      }
    }
    if (this.builds && this.champOf) this.builds.add(m, this.champOf);
    if (this.champOf) {
      for (const d of laneDuels(m, this.champOf)) {
        const r = (x.r = x.r || {})[d.role] || (x.r[d.role] = { c: 0, p: {} });
        const k = pairKey(d.a, d.b);
        const t = r.p[k] || (r.p[k] = [0, 0]);
        if (d.a < d.b ? d.aWin : !d.aWin) t[0]++;
        t[1]++;
        r.c++;
      }
    }
    const duel = botDuel(m, this.adcOf);
    if (!duel) return false;
    const k = pairKey(duel.a, duel.b);
    const firstWon = duel.a < duel.b ? duel.aWin : !duel.aWin;
    const t = x.p[k] || (x.p[k] = [0, 0]);
    if (firstWon) t[0]++;
    t[1]++;
    x.c++;
    return true;
  }

  // ------------------------------------------------------------ résumé des 30 derniers jours
  summary(withBuilds) {
    const now = this.now();
    const days = windowDays(now);
    const pairs = {};
    let matches = 0, games = 0;
    const roles = {};
    for (const d of days) {
      const x = this.data.days[d];
      if (!x) continue;
      matches += x.n; games += x.c;
      for (const [k, [w, g]] of Object.entries(x.p)) { const t = pairs[k] || (pairs[k] = [0, 0]); t[0] += w; t[1] += g; }
      for (const [role, r] of Object.entries(x.r || {})) {
        const R = roles[role] || (roles[role] = { games: 0, pairs: {}, champs: {}, wins: {} });
        R.games += r.c;
        for (const [k, [w, g]] of Object.entries(r.p)) { const t = R.pairs[k] || (R.pairs[k] = [0, 0]); t[0] += w; t[1] += g; }
      }
    }
    // parties de chaque champion à son poste ; matchups de moins de PAIR_MIN parties retirés (taille envoyée aux joueurs)
    for (const R of Object.values(roles)) {
      for (const [k, t] of Object.entries(R.pairs)) {
        const [a, b] = k.split('|');
        for (const id of [a, b]) R.champs[id] = (R.champs[id] || 0) + t[1];
        R.wins[a] = (R.wins[a] || 0) + t[0]; R.wins[b] = (R.wins[b] || 0) + t[1] - t[0]; // victoires de chaque champion à son poste
        if (t[1] < PAIR_MIN) delete R.pairs[k];
      }
    }
    // full : jour UTC où la limite du jour a été atteinte (la collecte reprend à minuit UTC)
    const full = this.countToday() >= this.quota ? this.data.today.day : '';
    const out = { v: 1, at: this.data.lastAt || now, from: days[0], to: days[days.length - 1], matches, games, regions: this.regions.map(r => REGION_LABEL[r] || r), quota: this.quota, full, pairs, roles };
    if (withBuilds && this.builds) out.builds = this.builds.summary();
    if (withBuilds && this.pros) out.pros = this.pros.summary();
    return out;
  }

  status() {
    const s = this.summary();
    return {
      on: this.on, today: this.countToday(), quota: this.quota, matches: s.matches, games: s.games, at: this.lastSummaryAt || null,
      targets: [...this.targets], targeted: Object.values(this.targeted).reduce((a, b) => a + b, 0), waiting: Object.values(this.prio).reduce((a, q) => a + q.length, 0),
      regions: this.regions.map(r => ({ id: r, label: REGION_LABEL[r] || r, error: (this.state[r] || {}).error || '', players: (this.queues[r] || []).length }))
    };
  }

  // ADC ciblés (ids) ; vide = plus de ciblage
  setTargets(ids) {
    this.targets = new Set(ids || []);
    if (!this.targets.size) { this.prio = {}; }
  }

  // ------------------------------------------------------------ joueurs Diamant+
  async refill(region, c) {
    const { platform } = c.routes(region);
    const entries = [];
    const apex = []; // Challenger et Grandmaster : comptes des pros (1.6.66)
    for (const t of ['challengerleagues', 'grandmasterleagues', 'masterleagues']) {
      const r = await c.get(c.url(platform, `/lol/league/v4/${t}/by-queue/RANKED_SOLO_5x5`));
      if (r && Array.isArray(r.entries)) {
        entries.push(...r.entries);
        if (t !== 'masterleagues') for (const e of r.entries) if (e.puuid) apex.push([e.puuid, t[0].toUpperCase(), e.leaguePoints || 0, e.wins || 0, e.losses || 0]); // victoires et défaites : Pros en direct (1.6.72)
      }
    }
    if (this.pros && apex.length) this.pros.setApex(region, apex);
    for (const div of ['I', 'II', 'III', 'IV']) {
      for (let i = 0; i < this.diamondPages; i++) {
        const page = 1 + Math.floor(this.rnd() * 20);
        const r = await c.get(c.url(platform, `/lol/league/v4/entries/RANKED_SOLO_5x5/DIAMOND/${div}?page=${page}`));
        if (Array.isArray(r)) entries.push(...r);
      }
    }
    const seen = new Set();
    const list = [];
    for (const e of entries) {
      const k = e.puuid || e.summonerId;
      if (!k || seen.has(k)) continue;
      seen.add(k);
      list.push({ puuid: e.puuid || null, summonerId: e.summonerId || null });
    }
    this.queues[region] = shuffle(list, this.rnd);
    this.state[region].refilled = this.now();
  }

  async nextPlayer(region, c) {
    const st = this.state[region];
    const q = this.prio[region];
    if (q && q.length && this.targets.size && this.rnd() < this.targetShare) {
      this.targeted[region] = (this.targeted[region] || 0) + 1;
      return q.shift();
    }
    if (!(this.queues[region] || []).length || this.now() - (st.refilled || 0) > 12 * 3600e3) await this.refill(region, c);
    const e = (this.queues[region] || []).pop();
    if (!e) return null;
    if (e.puuid) return e.puuid;
    // anciennes réponses sans puuid : on le demande à summoner-v4
    const { platform } = c.routes(region);
    const s = await c.get(c.url(platform, `/lol/summoner/v4/summoners/${encodeURIComponent(e.summonerId)}`));
    return (s && s.puuid) || null;
  }

  // ------------------------------------------------------------ un joueur : ses parties des 30 derniers jours
  // Renvoie le nombre de parties lues, 'quota' si le quota du jour est atteint, 'vide' sans joueur.
  async step(region, c) {
    this.state[region] = this.state[region] || {};
    if (this.countToday() >= this.quota) return 'quota';
    if (this.pros && this.now() - (this.state[region].proAt || 0) >= this.pros.every) {
      this.state[region].proAt = this.now();
      if (!(this.queues[region] || []).length && !this.state[region].refilled) await this.refill(region, c); // comptes Challenger d'abord
      const n = await this.pros.step(region, c, this);
      if (n) { this.state[region].error = ''; this.tick(); return n; }
    }
    const puuid = await this.nextPlayer(region, c);
    if (!puuid) return 'vide';
    const ids = shuffle((await c.matchIds(puuid, region, { queue: 420, count: 100, startTime: this.now() - WINDOW_DAYS * DAY_MS })) || [], this.rnd).slice(0, this.perPlayer);
    let n = 0;
    for (const id of ids) {
      if (this.stopping || this.countToday() >= this.quota) break;
      if (this.seen(id) || this.pending.has(id)) continue;
      this.pending.add(id); // une autre région pourrait la demander en même temps
      try {
        const m = await c.match(id, region);
        this.add(id, m, region);
      } finally { this.pending.delete(id); }
      this.state[region].error = '';
      n++;
      this.tick();
    }
    return n;
  }

  // ------------------------------------------------------------ boucle d'une région
  async run(region) {
    this.state[region] = this.state[region] || {};
    const st = this.state[region];
    let c = this.client(region, this.delays[region]);
    while (this.on) {
      try {
        if (this.busy(region)) { await this.sleep(5000); continue; } // synchro des joueurs en cours : on lui laisse la place
        c.delayMs = this.delays[region]; // vitesse modifiable en cours de route (maintenance : EUW à pleine vitesse)
        const r = await this.step(region, c);
        if (r === 'quota') await this.sleep(60e3);
        else if (r === 'vide') await this.sleep(30e3);
      } catch (e) {
        st.error = e.message || String(e);
        this.log('matchups ' + region, st.error);
        if (e.code === 'KEY' || e.code === 'NO_KEY') { await this.sleep(10 * 60e3); c = this.client(region, this.delays[region]); } else await this.sleep(30e3);
      }
    }
  }

  // sauvegarde régulière et résumé envoyé à l'app (toutes les summaryEvery ms)
  tick(force) {
    const now = this.now();
    if (force || now - (this.lastSaveAt || 0) > 60e3) { this.save(); this.lastSaveAt = now; if (this.builds) this.builds.save(force); if (this.pros) this.pros.save(force); }
    if (now - (this.lastProgressAt || 0) > this.progressEvery) { this.lastProgressAt = now; this.onProgress(); }
    if (force || now - (this.lastSummaryAt || 0) > this.summaryEvery) {
      this.prune();
      this.lastSummaryAt = now;
      this.onSummary(this.summary(true));
    }
  }

  start() {
    if (this.on) return;
    this.on = true;
    this.stopping = false;
    this.runs = this.regions.map(r => this.run(r));
  }
  stop() {
    this.on = false;
    this.stopping = true;
    this.save();
    if (this.builds) this.builds.save(true);
    if (this.pros) this.pros.save(true);
  }
}

module.exports = { Collector, REGIONS, REGION_LABEL, WINDOW_DAYS, QUOTA, DELAYS, TARGET_SHARE, PER_PLAYER, LANES, PAIR_MIN, botDuel, laneDuels, makeAdcOf, makeChampOf, dayOf, windowDays, bloomIdx, bloomHas, bloomPut };
