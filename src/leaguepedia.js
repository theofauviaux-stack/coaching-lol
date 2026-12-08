'use strict';
// Leaguepedia (lol.fandom.com, API Cargo) : les équipes des ligues majeures (LEC, LCK, LCS, LPL) et, depuis la 1.6.73,
// des ligues secondaires (ligues régionales d'Europe, LCK CL, NACL) de la saison en cours, pour ne garder que leurs
// joueurs (builds des pros, pros en direct ; streams : ligues majeures seulement). Relu une fois par jour par l'app.
const LP_API = 'https://lol.fandom.com/api.php';
const HEADERS = { 'User-Agent': 'CoachingLoL/1 (application de coaching)' };
// nom de la ligue sur Leaguepedia → sigle affiché, serveur des comptes soloQ (si la résidence du joueur manque), niveau
const LEAGUES = {
  'LoL EMEA Championship': { s: 'LEC', reg: 'euw', tier: 1 },
  'LoL Champions Korea': { s: 'LCK', reg: 'kr', tier: 1 },
  'Tencent LoL Pro League': { s: 'LPL', reg: 'kr', tier: 1 },
  'League of Legends Championship Series': { s: 'LCS', reg: 'na', tier: 1 },
  'La Ligue Française': { s: 'LFL', reg: 'euw', tier: 2 },
  'Prime League Pro Division': { s: 'PRM', reg: 'euw', tier: 2 },
  'Liga Española de League of Legends': { s: 'LES', reg: 'euw', tier: 2 },
  'Northern League of Legends Championship': { s: 'NLC', reg: 'euw', tier: 2 },
  'Rift Legends': { s: 'RL', reg: 'euw', tier: 2 },
  'LIT': { s: 'LIT', reg: 'euw', tier: 2 },
  'Liga Portuguesa': { s: 'LPLOL', reg: 'euw', tier: 2 },
  'Hellenic Legends League': { s: 'HLL', reg: 'euw', tier: 2 },
  'Esports Balkan League': { s: 'EBL', reg: 'euw', tier: 2 },
  'Hitpoint Masters': { s: 'HM', reg: 'euw', tier: 2 },
  'Turkish Championship League': { s: 'TCL', reg: 'tr', tier: 2 },
  'Arabian League': { s: 'AL', reg: 'me', tier: 2 },
  'LCK Challengers League': { s: 'LCK CL', reg: 'kr', tier: 2 },
  'North American Challengers League': { s: 'NACL', reg: 'na', tier: 2 }
};
const MAJOR = Object.fromEntries(Object.entries(LEAGUES).filter(([, l]) => l.tier === 1).map(([n, l]) => [n, l.s]));
const LEAGUE_REG = Object.fromEntries(Object.values(LEAGUES).map(l => [l.s, l.reg]));
const ROLES = ['Top', 'Jungle', 'Mid', 'Bot', 'Support'];
const q = v => `"${String(v).replace(/"/g, '\\"')}"`;

// requêtes espacées d'au moins 1 s ; Leaguepedia qui demande d'attendre (« rate limit ») : 3 nouvelles tentatives
let lastCall = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function lpGet(fetchFn, params) {
  for (let attempt = 0; ; attempt++) {
    const wait = lastCall + (module.exports.GAP_MS || 0) - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    const res = await fetchFn(LP_API + '?' + new URLSearchParams(params).toString(), { headers: HEADERS });
    const limited = res.status === 429 || res.status === 503;
    let j = null;
    if (!limited) {
      if (!res.ok) throw new Error('Leaguepedia ' + res.status);
      j = await res.json();
    }
    if (limited || (j && j.error && /rate ?limit|ratelimited/i.test(String(j.error.code) + ' ' + String(j.error.info)))) {
      if (attempt >= 3) throw new Error('Leaguepedia : trop de requêtes, réessai plus tard');
      await sleep((module.exports.RETRY_MS || 0) * (attempt + 1));
      continue;
    }
    if (j.error) throw new Error('Leaguepedia : ' + (j.error.info || j.error.code));
    return j;
  }
}

// une requête Cargo, page par page (500 lignes au plus par page)
async function cargo(fetchFn, params, max = 6000) {
  const out = [];
  for (let offset = 0; offset < max; offset += 500) {
    const j = await lpGet(fetchFn, Object.assign({ action: 'cargoquery', format: 'json', limit: '500', offset: String(offset) }, params));
    const rows = (j.cargoquery || []).map(x => x.title || {});
    out.push(...rows);
    if (rows.length < 500) break;
  }
  return out;
}

// équipes des ligues (majeures, et secondaires si tier = 2) dont un tournoi hors qualifications a commencé depuis
// 10 mois ou commence dans 2 mois. Noms d'époque résolus par les redirections (équipe renommée) ; équipes sans fiche
// (équipes d'exhibition) écartées. Map(nom de l'équipe, d'époque et actuel → { league, tier, short, image, page })
async function proTeams(fetchFn, now = Date.now(), { tier = 2 } = {}) {
  const day = t => new Date(t).toISOString().slice(0, 10);
  const leagues = Object.keys(LEAGUES).filter(n => LEAGUES[n].tier <= tier);
  const rows = await cargo(fetchFn, {
    tables: 'TournamentRosters=R,Tournaments=T', join_on: 'R.OverviewPage=T.OverviewPage',
    fields: 'R.Team=team,T.League=league', group_by: 'R.Team,T.League',
    where: `T.League IN (${leagues.map(q).join(',')}) AND T.DateStart >= "${day(now - 300 * 86400000)}" AND T.DateStart <= "${day(now + 60 * 86400000)}" AND T.IsQualifier = "0"`
  });
  const names = [...new Set(rows.map(r => String(r.team || '')).filter(n => n && n !== 'TBD'))];
  const page = {};
  for (let i = 0; i < names.length; i += 60) {
    for (const r of await cargo(fetchFn, { tables: 'TeamRedirects=TR', fields: 'TR.AllName=a,TR._pageName=p', where: `TR.AllName IN (${names.slice(i, i + 60).map(q).join(',')})` })) if (r.a && r.p) page[r.a] = r.p;
  }
  const pages = [...new Set(names.map(n => page[n] || n))];
  const info = {};
  for (let i = 0; i < pages.length; i += 60) {
    for (const r of await cargo(fetchFn, { tables: 'Teams=Te', fields: 'Te.Name=n,Te.Short=s,Te.Image=i', where: `Te.Name IN (${pages.slice(i, i + 60).map(q).join(',')})` })) info[r.n] = r;
  }
  const teams = new Map();
  // ligues majeures d'abord : une équipe dans deux ligues (académie, montée) garde la plus haute
  for (const r of rows.slice().sort((a, b) => (LEAGUES[a.league] || {}).tier - (LEAGUES[b.league] || {}).tier)) {
    const name = String(r.team || ''), l = LEAGUES[r.league], pg = page[name] || name, te = info[pg];
    if (!l || l.tier > tier || !te || teams.has(name)) continue;
    const v = { league: l.s, tier: l.tier, short: String(te.s || ''), image: String(te.i || ''), page: pg };
    teams.set(name, v);
    if (!teams.has(pg)) teams.set(pg, v);
  }
  return teams;
}
// ligues majeures seulement (streams des pros)
const majorTeams = (fetchFn, now) => proTeams(fetchFn, now, { tier: 1 });

// logos des équipes (1.6.70, toutes les variantes depuis la 1.6.73) : miniature de 96 px du fichier « logo square »
// de la fiche (sinon « logo profile », « logo std », puis l'image de la fiche), sous le nom actuel ou d'époque :
// { sigle ou nom de l'équipe : adresse } (sigle : la ligue la plus haute garde le sien)
async function teamLogos(fetchFn, teams) {
  const byPage = new Map();
  for (const [name, t] of teams) {
    const e = byPage.get(t.page) || { t, names: new Set() };
    e.names.add(name); e.names.add(t.page);
    byPage.set(t.page, e);
  }
  const found = {};
  const ask = async files => {
    files = [...new Set(files)].filter(f => !(f in found));
    for (let i = 0; i < files.length; i += 50) {
      const j = await lpGet(fetchFn, { action: 'query', format: 'json', prop: 'imageinfo', iiprop: 'url', iiurlwidth: '96', titles: files.slice(i, i + 50).map(f => 'File:' + f).join('|') });
      const norm = {};
      for (const n of ((j.query && j.query.normalized) || [])) norm[n.to] = n.from;
      for (const pg of Object.values((j.query && j.query.pages) || {})) {
        const ii = pg.imageinfo && pg.imageinfo[0];
        const url = ii && (ii.thumburl || ii.url);
        const f = String(norm[pg.title] || pg.title).replace(/^File:/, '').replace(/_/g, ' ');
        found[f] = url && /^https:\/\/static\.wikia\.nocookie\.net\//.test(url) ? url : null;
      }
    }
  };
  // 1er temps : « logo square » de la fiche et image de la fiche ; 2e temps, pour les autres : toutes les variantes
  const first = e => [e.t.page + 'logo square.png'].concat(e.t.image ? [e.t.image.replace(/_/g, ' ')] : []);
  const all = e => {
    const out = [];
    for (const n of e.names) out.push(n + 'logo square.png', n + 'logo profile.png', n + 'logo std.png');
    return out.concat(first(e));
  };
  const entries = [...byPage.values()];
  await ask(entries.flatMap(first));
  await ask(entries.filter(e => !first(e).some(f => found[f])).flatMap(all));
  const out = {};
  for (const e of entries.sort((a, b) => a.t.tier - b.t.tier)) {
    const hit = first(e).find(f => found[f]) || all(e).find(f => found[f]);
    if (!hit) continue;
    for (const n of e.names) if (!out[n]) out[n] = found[hit];
    if (e.t.short && !out[e.t.short]) out[e.t.short] = found[hit];
  }
  return out;
}

const active = t => !/^(1|true|yes)$/i.test(String(t.ret || '')) && ROLES.includes(String(t.role || '').trim());

module.exports = { GAP_MS: 1000, RETRY_MS: 8000, cargo, proTeams, majorTeams, teamLogos, active, LEAGUES, MAJOR, LEAGUE_REG, ROLES, LP_API };
