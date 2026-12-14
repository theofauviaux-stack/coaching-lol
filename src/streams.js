'use strict';
// Streams des pros (1.6.68) : les chaînes Twitch des joueurs des ligues majeures (LEC, LCK, LCS, LPL ; Leaguepedia,
// champ « Stream », relu chaque jour) et celles qui sont en live en ce moment. En live : l'image d'aperçu publique de Twitch
// (static-cdn.jtvnw.net/previews-ttv/live_user_<chaîne>-…) existe ; hors ligne, Twitch renvoie vers son image
// « 404_preview ». Aucune clé : chaque app vérifie elle-même, toutes les 4 min, quand elle est ouverte.
const fs = require('fs');
const path = require('path');
const LP = require('./leaguepedia');

const DICT_EVERY = 86400000;
const LIST_V = 2; // 1.6.73 : logos des ligues secondaires, réglage de chaque logo
const ROLES = { Top: 'Top', Jungle: 'Jungle', Mid: 'Mid', Bot: 'ADC', Support: 'Support' };
const PREVIEW = login => `https://static-cdn.jtvnw.net/previews-ttv/live_user_${login}-80x45.jpg`;

const loginOf = url => { const m = String(url || '').match(/twitch\.tv\/([A-Za-z0-9_]{2,25})(?:[/?#]|$)/i); return m ? m[1].toLowerCase() : null; };

// joueurs des ligues majeures (LEC, LCK, LCS, LPL) qui ont une chaîne Twitch : [{ id, team, league, role, res, login }]
async function fetchStreamers(fetchFn, opts = {}) {
  const teams = opts.teams || await LP.majorTeams(fetchFn, opts.now);
  if (!teams.size) throw new Error('Leaguepedia : pas d\'équipe des ligues majeures');
  const rows = await LP.cargo(fetchFn, {
    tables: 'Players=P,Teams=T', join_on: 'P.Team=T.Name',
    fields: 'P.ID=id,P.Team=team,T.Short=short,P.Role=role,P.Residency=res,P.Stream=stream,P.IsRetired=ret',
    where: 'P.Stream LIKE "%twitch.tv%" AND P.Team IS NOT NULL AND P.Team != ""'
  });
  const out = [];
  const seen = new Set();
  for (const t of rows) {
    const role = ROLES[String(t.role || '').trim()];
    const login = loginOf(t.stream);
    const tm = teams.get(String(t.team || ''));
    if (!role || !login || !tm || seen.has(login) || !LP.active(t)) continue;
    seen.add(login);
    out.push({ id: String(t.id), team: String(t.short || tm.short || t.team || ''), league: tm.league, role, res: String(t.res || ''), login });
  }
  return out;
}

// en live : l'aperçu existe. Hors ligne, Twitch renvoie vers l'image « 404_preview ».
// 1.6.71 : on ne suit plus ce renvoi. Le net.fetch d'Electron donne une adresse finale vide après un renvoi :
// l'ancien test (adresse finale) voyait donc toutes les chaînes en live.
const REDIRECT = /redirect/i;
async function isLive(fetchFn, login) {
  let res;
  try {
    res = await fetchFn(PREVIEW(login), { method: 'HEAD', redirect: 'manual', cache: 'no-store' });
  } catch (e) {
    // Electron : « Redirect was cancelled » ; Node : « unexpected redirect » (dans e.cause) → hors ligne
    if (REDIRECT.test(String((e && e.message) || '') + ' ' + String((e && e.cause && e.cause.message) || ''))) return false;
    throw e; // réseau : l'appelant garde l'état d'avant
  }
  if (!res) return false;
  if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400) || res.redirected) return false;
  return res.status === 200 && !/404_preview/.test(res.url || '');
}

// réglage d'un logo d'après ses pixels (BGRA, comme nativeImage.toBitmap) : { d: sombre, w: large }
// sombre : luminosité moyenne des pixels opaques sous 80/255 ; large : partie visible 1,45 fois plus large que haute
function toneOf(bgra, size) {
  const W = size.width, H = size.height;
  let n = 0, lum = 0, x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, a = bgra[i + 3];
      if (a > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (a > 128) { n++; lum += 0.0722 * bgra[i] + 0.7152 * bgra[i + 1] + 0.2126 * bgra[i + 2]; }
    }
  }
  if (!n || x1 < 0) return null;
  return { d: lum / n < 80 ? 1 : 0, w: (x1 - x0 + 1) / (y1 - y0 + 1) > 1.45 ? 1 : 0 };
}

class StreamWatcher {
  // opts : dir, fetchFn, now, every (ms), onChange(view), concurrency
  constructor(opts) {
    this.dir = opts.dir;
    this.fetchFn = opts.fetchFn;
    this.now = opts.now || Date.now;
    this.every = opts.every || 4 * 60e3;
    this.recheckEvery = opts.recheckEvery || 60e3;
    this.onChange = opts.onChange || (() => {});
    this.conc = opts.concurrency || 6;
    this.analyze = opts.analyze || null; // adresse d'un logo → { d: sombre, w: large } (main.js, nativeImage)
    try { this.data = JSON.parse(fs.readFileSync(this.file(), 'utf8')); } catch (e) { this.data = null; }
    if (!this.data || this.data.v !== 1) this.data = { v: 1, list: null, live: {} };
    this.timer = null;
    this.busy = false;
  }
  file() { return path.join(this.dir, 'streams.json'); }
  save() { try { fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(this.file() + '.tmp', JSON.stringify(this.data)); fs.renameSync(this.file() + '.tmp', this.file()); } catch (e) { /* plus tard */ } }

  async refreshList() {
    const l = this.data.list;
    // liste d'avant la 1.6.70 (sans logos) ou logos ratés depuis plus d'une heure : on la refait tout de suite
    // 1.6.73 : liste d'avant (logos des ligues majeures seulement) refaite aussi
    const noLogos = l && (!l.logos || l.lv !== LIST_V || (!Object.keys(l.logos).length && this.now() - l.at > 3600e3));
    if (l && this.now() - l.at < DICT_EVERY && l.players.length && !noLogos) return false;
    if (this.listFailAt && this.now() - this.listFailAt < 3600e3) return false;
    try {
      const teams = await LP.proTeams(this.fetchFn, this.now(), { tier: 2 });
      // logos des équipes des ligues majeures et secondaires, par sigle et par nom (streams, builds, pros en direct).
      // 1.6.83 : en complément des logos embarqués dans l'app (renderer/teams), et lus avant les streams : une liste
      // des streams ratée ne fait plus perdre les logos
      const old = this.data.list || {};
      let logos = {}, tones = {};
      try {
        logos = await LP.teamLogos(this.fetchFn, teams);
        tones = await this.toneAll(logos, old.tones || {});
      } catch (e) { logos = old.logos || {}; tones = old.tones || {}; }
      // streams : joueurs des ligues majeures seulement
      let players = [];
      try { players = await fetchStreamers(this.fetchFn, { teams: new Map([...teams].filter(([, t]) => t.tier === 1)) }); } catch (e) { players = []; }
      if (players.length) { this.data.list = { at: this.now(), lv: LIST_V, players, logos, tones }; this.save(); return true; }
      if (Object.keys(logos).length) { this.data.list = { at: old.at || 0, lv: LIST_V, players: old.players || [], logos, tones }; this.save(); this.onChange(this.view()); }
      this.listFailAt = this.now();
    } catch (e) { this.listFailAt = this.now(); }
    return false;
  }

  // cadrage des logos (1.6.73) : sombre (pastille claire) ou large (pastille plus large), une fois par logo
  async toneAll(logos, old) {
    const out = {};
    if (!this.analyze) return out;
    const urls = [...new Set(Object.values(logos))];
    const todo = urls.filter(u => { if (old[u]) { out[u] = old[u]; return false; } return true; });
    let i = 0;
    const worker = async () => {
      while (i < todo.length) {
        const u = todo[i++];
        try { const t = await this.analyze(u); if (t) out[u] = t; } catch (e) { /* logo affiché sans réglage */ }
      }
    };
    await Promise.all(Array.from({ length: Math.min(this.conc, todo.length) }, worker));
    return out;
  }

  // un passage : toutes les chaînes, quelques-unes à la fois
  async scan() {
    if (this.busy) return;
    this.busy = true;
    try {
      const fresh = await this.refreshList();
      const players = (this.data.list && this.data.list.players) || [];
      const live = {};
      let i = 0, errors = 0;
      const worker = async () => {
        while (i < players.length) {
          const p = players[i++];
          try { if (await isLive(this.fetchFn, p.login)) live[p.login] = this.data.live[p.login] || this.now(); } catch (e) { errors++; if (this.data.live[p.login]) live[p.login] = this.data.live[p.login]; }
        }
      };
      await Promise.all(Array.from({ length: Math.min(this.conc, players.length) }, worker));
      if (players.length && errors > players.length / 2) return; // réseau coupé : on garde l'état d'avant
      const before = Object.keys(this.data.live).sort().join(',');
      this.data.live = live;
      this.data.at = this.now();
      if (Object.keys(live).sort().join(',') !== before || fresh) { this.save(); this.onChange(this.view()); } // nouvelle liste : logos envoyés tout de suite
    } finally { this.busy = false; }
  }
  // les chaînes en live sont revérifiées chaque minute : un stream fini disparaît vite (1.6.70)
  async recheck() {
    const logins = Object.keys(this.data.live);
    if (this.busy || !logins.length) return;
    this.busy = true;
    try {
      let changed = false;
      for (const login of logins) {
        let on = true;
        try { on = await isLive(this.fetchFn, login); } catch (e) { on = true; } // réseau : on garde
        if (!on) { delete this.data.live[login]; changed = true; }
      }
      if (changed) { this.save(); this.onChange(this.view()); }
    } finally { this.busy = false; }
  }
  start(delay = 5000) {
    if (this.timer) return;
    let n = 0;
    const per = Math.max(1, Math.round(this.every / this.recheckEvery));
    const tick = () => {
      const job = n++ % per === 0 ? this.scan() : this.recheck(); // passage complet toutes les 4 min, lives chaque minute
      job.catch(() => {}).finally(() => { if (this.timer) this.timer = setTimeout(tick, this.recheckEvery); });
    };
    this.timer = setTimeout(tick, delay);
  }
  stop() { clearTimeout(this.timer); this.timer = null; }

  // pour l'interface : { at, n: chaînes suivies, live: [{ id, team, role, login, since }] (les plus récents d'abord) }
  view() {
    const players = (this.data.list && this.data.list.players) || [];
    const live = players.filter(p => this.data.live[p.login]).map(p => Object.assign({ since: this.data.live[p.login] }, p)).sort((a, b) => b.since - a.since);
    return { at: this.data.at || 0, n: players.length, live, logos: (this.data.list && this.data.list.logos) || {}, tones: (this.data.list && this.data.list.tones) || {} };
  }
}

module.exports = { toneOf, StreamWatcher, fetchStreamers, isLive, loginOf, ROLES };
