'use strict';
// Builds des pros (1.6.66) : les dernières parties classées des joueurs pros (et des meilleurs Challenger), lues par
// l'app du coach avec l'API Riot, pour la Sélection : objets (ordre d'achat, départ), runes, sorts, compétences.
//  - Qui est pro : les joueurs des ligues majeures (LEC, LCK, LCS, LPL) et leurs comptes soloQ, d'après Leaguepedia
//    (lol.fandom.com, relue chaque jour). Elle sert seulement de dictionnaire : un compte Challenger ou Grandmaster (API Riot, league-v4) est reconnu
//    s'il porte un compte listé (Riot ID exact) ou « ÉQUIPE Pseudo » (ex. « HLE Gumayusi »).
//  - Les Riot ID des comptes Challenger et Grandmaster viennent de l'API Riot (account-v1), gardés 7 jours.
//  - Les 15 premiers Challenger de chaque région sont suivis aussi (étiquette « Challenger »), pros ou non.
//  - Chaque compte suivi est relu toutes les 3 h au plus (match-v5) ; ses nouvelles parties comptent aussi dans les
//    stats Diamant+ ; leur déroulé (timeline) donne l'ordre des objets, le départ et l'ordre des compétences.
const fs = require('fs');
const path = require('path');

const DAY = 86400000;
const WINDOW = 30 * DAY;
const DICT_EVERY = DAY;
const DICT_V = 2; // 1.6.73 : ligues secondaires
const NAME_TTL = 7 * DAY;
const CHECK_EVERY = 3 * 3600e3;
const TOP_CHALL = 15;
const KEEP = 20; // parties gardées par champion
const SHOW = 8; // parties par champion dans le résumé
const NAMES_PER_STEP = 8;
const LP = require('./leaguepedia');
const LEAGUE_REG = LP.LEAGUE_REG; // LEC, LFL… : euw ; LCK, LPL, LCK CL : kr ; LCS, NACL : na (1.6.73)
const RESIDENCY = { Korea: 'kr', China: 'kr', EMEA: 'euw', Europe: 'euw', 'North America': 'na' };
const SOLOQ_REGION = { KR: 'kr', EUW: 'euw', NA: 'na' };

const low = s => String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

// « '''KR:''' T1 Gumayusi#KR1<br>구르시#녹서스<br>'''EUW:''' taco genius#8848 » → { kr: [...], euw: [...] }
function parseSoloq(sq) {
  const out = {};
  if (!sq) return out;
  const txt = String(sq).replace(/'''?/g, '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '\n')
    .replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ');
  let reg = '';
  for (const raw of txt.split(/\n/)) {
    let line = raw;
    for (;;) {
      const m = line.match(/^\s*([A-Z]{2,4})\s*:\s*(.*)$/);
      if (!m) break;
      reg = SOLOQ_REGION[m[1]] || '-';
      line = m[2];
    }
    // plusieurs comptes sur une ligne : séparés par des virgules ou « / », ou un nouveau « RÉGION: »
    for (const part of line.split(/\s*[,/]\s*|\s+(?=[A-Z]{2,4}\s*:)/)) {
      // « Pseudo#TAG », ou un ancien nom d'invocateur sans tag (« FA Archer »)
      const m = part.match(/^\s*(?:([A-Z]{2,4})\s*:\s*)?(.{2,16}?)\s*(?:#\s*([^\s#]{2,5}))?\s*$/);
      if (!m || !m[2].trim()) continue;
      if (m[1]) reg = SOLOQ_REGION[m[1]] || '-';
      if (!reg || reg === '-') continue;
      (out[reg] = out[reg] || []).push(m[2].trim() + (m[3] ? '#' + m[3] : ''));
    }
  }
  return out;
}

// liste des pros des ligues majeures (LEC, LCK, LCS, LPL ; Leaguepedia) : [{ id, team, short, league, role, reg, ids }]
async function fetchDict(fetchFn, opts = {}) {
  // 1.6.73 : ligues majeures et secondaires (LFL, Prime League, LCK CL, NACL…)
  const teams = opts.teams || await LP.proTeams(fetchFn, opts.now, { tier: 2 });
  if (!teams.size) throw new Error('Leaguepedia : pas d\'équipe des ligues suivies');
  const rows = await LP.cargo(fetchFn, {
    tables: 'Players=P,Teams=T', join_on: 'P.Team=T.Name',
    fields: 'P.ID=id,P.Team=team,T.Short=short,P.Role=role,P.Residency=res,P.SoloqueueIds=sq,P.IsRetired=ret',
    where: 'P.Team IS NOT NULL AND P.Team != "" AND P.SoloqueueIds IS NOT NULL'
  }, opts.max || 12000);
  const out = [];
  for (const t of rows) {
    const tm = teams.get(String(t.team || ''));
    const league = tm && tm.league;
    if (!league || !LP.active(t)) continue; // joueurs en activité des ligues suivies
    const ids = parseSoloq(t.sq);
    if (!t.id || !Object.keys(ids).length) continue;
    out.push({ id: String(t.id), team: String(t.team || ''), short: String(t.short || tm.short || ''), league, tier: tm.tier || 1, role: String(t.role || ''), reg: RESIDENCY[t.res] || LEAGUE_REG[league] || '', ids });
  }
  return out;
}

// dictionnaire : Riot ID exact → pro ; nom de compte listé dans sa région (anciens noms sans tag) ; « ÉQUIPE Pseudo » ;
// pseudo seul (5 lettres et plus, dans la région de résidence du joueur)
// 1.6.75 : compte renommé reconnu par son tag (« G2 BrokenBlade#1918 » → « MKOI BrokenBlade#1918 ») et « TAG Pseudo »
const compact = s => low(s).replace(/[^\p{L}\p{N}]/gu, '');
function buildIndex(list) {
  const exact = new Map(), named = new Map(), team = new Map(), bare = new Map(), tagged = new Map();
  for (const p of list || []) {
    for (const [reg, ids] of Object.entries(p.ids || {})) for (const rid of ids) {
      if (rid.includes('#')) {
        exact.set(low(rid), p);
        const k = reg + '|' + low(rid.split('#')[1]);
        tagged.set(k, (tagged.get(k) || []).concat([p]));
      }
      const nm = low(rid.split('#')[0]);
      if (nm.length >= 3) named.set(reg + '|' + nm, p);
    }
    if (p.short) team.set(low(p.short + ' ' + p.id), p);
    if (p.id.length >= 5 && p.reg) bare.set(p.reg + '|' + low(p.id), p);
  }
  return { exact, named, team, bare, tagged };
}
function matchPro(ix, riotId, region) {
  if (!ix || !riotId) return null;
  const [rawName, rawTag] = String(riotId).split('#');
  const name = low(rawName);
  const hit = ix.exact.get(low(riotId)) || ix.named.get(region + '|' + name) || ix.team.get(name) || ix.bare.get(region + '|' + name);
  if (hit) return hit;
  // même tag qu'un compte listé, et le pseudo du pro dans le nom (4 lettres et plus)
  if (rawTag && ix.tagged) {
    const c = compact(rawName);
    const p = (ix.tagged.get(region + '|' + low(rawTag)) || []).find(x => compact(x.id).length >= 4 && c.includes(compact(x.id)));
    if (p) return p;
  }
  // « TAG Pseudo » : sigle d'équipe (5 lettres au plus) puis le pseudo du pro (5 lettres et plus, dans sa région)
  const tok = name.split(' ');
  if (tok.length === 2 && tok[0].length <= 5 && ix.bare) return ix.bare.get(region + '|' + tok[1]) || null;
  return null;
}

// une partie d'un compte suivi : son build (sans le déroulé)
function readGame(m, puuid, champOf) {
  const info = m && m.info;
  if (!info || !Array.isArray(info.participants)) return null;
  const p = info.participants.find(x => x.puuid === puuid);
  if (!p) return null;
  const c = champOf(p);
  if (!c) return null;
  const vs = info.participants.find(x => x.teamId !== p.teamId && x.teamPosition && x.teamPosition === p.teamPosition);
  const st = (p.perks && p.perks.styles) || [];
  const prim = st.find(x => x.description === 'primaryStyle') || st[0] || {};
  const sec = st.find(x => x.description === 'subStyle') || st[1] || {};
  const sh = (p.perks && p.perks.statPerks) || {};
  const sel = x => (x.selections || []).map(s => s.perk).filter(Boolean);
  return {
    m: m.metadata && m.metadata.matchId, at: Number(info.gameCreation) || 0, ro: p.teamPosition || '', c, w: p.win ? 1 : 0,
    k: p.kills || 0, d: p.deaths || 0, a: p.assists || 0, cs: (p.totalMinionsKilled || 0) + (p.neutralMinionsKilled || 0),
    dur: Math.round((info.gameDuration || 0) / 60), vs: vs ? champOf(vs) : null, pid: p.participantId,
    it: [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5].map(Number).filter(x => x > 0),
    sp: [p.summoner1Id, p.summoner2Id].map(Number),
    pg: prim.style ? { p: prim.style, k: sel(prim)[0] || null, pr: sel(prim).slice(1, 4), s: sec.style || null, sr: sel(sec).slice(0, 2), sh: [sh.offense || null, sh.flex || null, sh.defense || null] } : null
  };
}

// déroulé de la partie : objets de départ, ordre des objets finis (et bottes), ordre de montée des compétences
function readTimeline(tl, pid, itemCat) {
  const frames = (tl && tl.info && tl.info.frames) || [];
  const bought = []; // [id, t]
  const skills = [];
  for (const f of frames) for (const e of f.events || []) {
    if (e.participantId !== pid) continue;
    if (e.type === 'ITEM_PURCHASED') bought.push([e.itemId, e.timestamp || 0]);
    else if (e.type === 'ITEM_UNDO' && e.beforeId) { for (let i = bought.length - 1; i >= 0; i--) if (bought[i][0] === e.beforeId) { bought.splice(i, 1); break; } }
    else if (e.type === 'SKILL_LEVEL_UP' && e.skillSlot >= 1 && e.skillSlot <= 3) skills.push(e.skillSlot);
  }
  const s0 = bought.filter(x => x[1] < 75e3).map(x => x[0]);
  const o = [];
  for (const [id] of bought) { const c = itemCat(id); if (c && !o.includes(id)) o.push(id); }
  // compétences : ordre dans lequel Q, W, E arrivent au niveau 5 (sinon les plus montées d'abord)
  const lv = { 1: 0, 2: 0, 3: 0 }, maxed = [];
  for (const s of skills) { lv[s]++; if (lv[s] === 5) maxed.push(s); }
  const rest = [1, 2, 3].filter(s => !maxed.includes(s)).sort((a, b) => lv[b] - lv[a] || skills.indexOf(a) - skills.indexOf(b));
  const sk = skills.length >= 6 ? maxed.concat(rest).map(s => 'QWE'[s - 1]).join('') : '';
  return { s0: s0.slice(0, 5), o: o.slice(0, 7), sk };
}

class ProTracker {
  // opts : dir, now, fetchDict() → liste des pros, itemCat(id), champOf(participant), log
  constructor(opts) {
    this.dir = opts.dir;
    this.now = opts.now || Date.now;
    this.fetchDict = opts.fetchDict || null;
    this.itemCat = opts.itemCat || (() => null);
    this.champOf = opts.champOf;
    this.log = opts.log || (() => {});
    this.every = opts.every !== undefined ? opts.every : 4000;
    this.dirty = false;
    try { this.data = JSON.parse(fs.readFileSync(this.file(), 'utf8')); } catch (e) { this.data = null; }
    if (!this.data || this.data.v !== 1) this.data = { v: 1, dict: null, names: {}, apex: {}, chk: {}, games: {}, seen: {} };
    this.data.rids = this.data.rids || {}; // 1.6.75 : Riot ID listé sur Leaguepedia → [puuid, vu le]
    this.index = buildIndex(this.data.dict && this.data.dict.list);
    this.dictBusy = null;
  }
  file() { return path.join(this.dir, 'pros.json'); }
  save(force) {
    if (!this.dirty || (!force && this.now() - (this.savedAt || 0) < 5 * 60e3)) return;
    this.dirty = false;
    this.savedAt = this.now();
    try { fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(this.file() + '.tmp', JSON.stringify(this.data)); fs.renameSync(this.file() + '.tmp', this.file()); } catch (e) { /* plus tard */ }
  }

  // dictionnaire des pros : relu chaque jour, sans bloquer la collecte
  ensureDict() {
    const d = this.data.dict;
    // 1.6.73 : dictionnaire d'avant (ligues majeures seulement) refait tout de suite
    if (!this.fetchDict || this.dictBusy || (d && d.v === DICT_V && this.now() - d.at < DICT_EVERY) || (this.dictFailAt && this.now() - this.dictFailAt < 3600e3)) return;
    this.dictBusy = Promise.resolve().then(() => this.fetchDict()).then(list => {
      if (Array.isArray(list) && list.length) { this.data.dict = { v: DICT_V, at: this.now(), list }; this.index = buildIndex(list); this.dirty = true; this.save(true); }
      else this.dictFailAt = this.now();
    }).catch(e => { this.dictFailAt = this.now(); this.log('pros : Leaguepedia', e.message || String(e)); }).finally(() => { this.dictBusy = null; });
  }

  // comptes Challenger et Grandmaster d'une région (relus par la collecte) : [[puuid, 'C'|'G', LP]]
  setApex(region, list) {
    this.data.apex[region] = { at: this.now(), list: (list || []).filter(x => x && x[0]).sort((a, b) => (a[1] === b[1] ? 0 : a[1] === 'C' ? -1 : 1) || b[2] - a[2]) };
    this.dirty = true;
  }

  // Riot ID (avec tag) listés sur Leaguepedia pour cette région : [{ rid, pro }]
  proIds(region) {
    const out = [];
    for (const p of (this.data.dict && this.data.dict.list) || []) for (const rid of (p.ids && p.ids[region]) || []) if (/#./.test(rid)) out.push({ rid, pro: p });
    return out;
  }

  // comptes suivis d'une région : les pros reconnus et les TOP_CHALL premiers Challenger,
  // plus (1.6.75) les comptes des pros retrouvés par leur Riot ID, même hors Challenger / Grand Maître
  tracked(region) {
    const ap = (this.data.apex[region] || {}).list || [];
    const out = [];
    const seen = new Set();
    ap.forEach(([puuid, tier, lp], i) => {
      const nm = this.data.names[puuid];
      const pro = nm ? matchPro(this.index, nm[0], region) : null;
      if (pro || (tier === 'C' && i < TOP_CHALL)) { out.push({ puuid, rid: nm ? nm[0] : '', tier, lp, pro }); seen.add(puuid); }
    });
    for (const { rid, pro } of this.proIds(region)) {
      const r = this.data.rids[low(rid)];
      if (!r || !r[0] || seen.has(r[0])) continue;
      seen.add(r[0]);
      out.push({ puuid: r[0], rid, tier: '', lp: 0, pro });
    }
    return out;
  }

  // une étape (appelée par la collecte entre deux joueurs) ; renvoie le nombre d'appels faits
  async step(region, c, col) {
    this.ensureDict();
    const now = this.now();
    const ap = (this.data.apex[region] || {}).list || [];
    // 1. Riot ID des comptes Challenger puis Grandmaster (dans l'ordre des LP)
    const todo = ap.filter(([puuid]) => { const n = this.data.names[puuid]; return !n || now - n[1] > NAME_TTL; }).slice(0, NAMES_PER_STEP);
    if (todo.length) {
      const { account } = c.routes(region);
      for (const [puuid] of todo) {
        const a = await c.get(c.url(account, `/riot/account/v1/accounts/by-puuid/${encodeURIComponent(puuid)}`));
        this.data.names[puuid] = [a && a.gameName ? a.gameName + '#' + a.tagLine : '', now];
      }
      this.dirty = true;
      return todo.length;
    }
    // 1 bis (1.6.75). les Riot ID listés sur Leaguepedia → puuid (compte Maître ou moins compris) ; renommé : rien
    const rids = this.proIds(region).filter(({ rid }) => { const r = this.data.rids[low(rid)]; return !r || now - r[1] > NAME_TTL; }).slice(0, NAMES_PER_STEP);
    if (rids.length) {
      const { account } = c.routes(region);
      for (const { rid } of rids) {
        const i = rid.lastIndexOf('#');
        const a = await c.get(c.url(account, `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(rid.slice(0, i).trim())}/${encodeURIComponent(rid.slice(i + 1).trim())}`));
        this.data.rids[low(rid)] = [(a && a.puuid) || '', now];
      }
      this.dirty = true;
      return rids.length;
    }
    // 2. le compte suivi relu il y a le plus longtemps
    const list = this.tracked(region).filter(t => now - (this.data.chk[t.puuid] || 0) > CHECK_EVERY);
    if (!list.length) return 0;
    list.sort((a, b) => (this.data.chk[a.puuid] || 0) - (this.data.chk[b.puuid] || 0) || (b.pro ? 1 : 0) - (a.pro ? 1 : 0));
    const t = list[0];
    const since = Math.max(this.data.chk[t.puuid] || 0, now - 3 * DAY);
    this.data.chk[t.puuid] = now;
    this.dirty = true;
    let calls = 1;
    const ids = ((await c.matchIds(t.puuid, region, { queue: 420, count: 5, startTime: since })) || []).slice(0, 5);
    for (const id of ids) {
      if (this.data.seen[id + '|' + t.puuid]) continue;
      if (col && (col.stopping || !col.on)) break;
      const m = await c.match(id, region);
      calls++;
      if (!m) continue;
      if (col && !col.seen(id)) col.add(id, m, region); // compte aussi dans les stats Diamant+
      const g = readGame(m, t.puuid, this.champOf);
      this.data.seen[id + '|' + t.puuid] = g ? g.at || now : now;
      if (!g || (m.info && m.info.gameDuration < 600)) continue;
      const tl = await c.timeline(id, region).catch(() => null);
      calls++;
      Object.assign(g, tl ? readTimeline(tl, g.pid, this.itemCat) : {});
      delete g.pid;
      g.r = region;
      g.rid = t.rid;
      if (t.pro) { g.who = t.pro.id; g.team = t.pro.short || t.pro.team; g.lg = t.pro.league || ''; g.pro = 1; } else { g.who = t.rid.split('#')[0] || 'Challenger'; g.lp = t.lp; }
      g.tier = t.tier || ''; // C : Challenger, G : Grand Maître (emblème dans les builds, 1.6.72)
      const L = (this.data.games[g.c] = this.data.games[g.c] || []);
      if (!L.some(x => x.m === g.m && x.rid === g.rid)) L.push(g);
      L.sort((a, b) => (b.pro || 0) - (a.pro || 0) || b.at - a.at);
      if (L.length > KEEP) L.length = KEEP;
    }
    return calls;
  }

  prune() {
    const lim = this.now() - WINDOW;
    for (const [c, L] of Object.entries(this.data.games)) { const k = L.filter(g => g.at >= lim); if (k.length) this.data.games[c] = k; else delete this.data.games[c]; }
    for (const [k, t] of Object.entries(this.data.seen)) if (t < lim) delete this.data.seen[k];
  }

  // résumé pour l'app : { at, pros: comptes pros reconnus, games: { Champion: [parties, pros d'abord, plus récentes d'abord] } }
  summary() {
    this.prune();
    const games = {};
    for (const [c, L] of Object.entries(this.data.games)) games[c] = L.slice().sort((a, b) => (b.pro || 0) - (a.pro || 0) || b.at - a.at).slice(0, SHOW);
    let pros = 0;
    for (const r of Object.keys(this.data.apex)) pros += this.tracked(r).filter(t => t.pro).length;
    return { at: this.now(), pros, dict: this.data.dict ? this.data.dict.list.length : 0, games };
  }
}

module.exports = { ProTracker, parseSoloq, fetchDict, buildIndex, matchPro, readGame, readTimeline, TOP_CHALL, CHECK_EVERY };
