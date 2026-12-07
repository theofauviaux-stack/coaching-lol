'use strict';
// Leaguepedia (lol.fandom.com, API Cargo) : les équipes des 4 ligues majeures (LEC, LCK, LCS, LPL) de la saison en
// cours, pour ne garder que leurs joueurs (builds des pros, streams des pros). Relu une fois par jour par l'app.
const LP_API = 'https://lol.fandom.com/api.php';
const HEADERS = { 'User-Agent': 'CoachingLoL/1 (application de coaching)' };
const MAJOR = { 'LoL EMEA Championship': 'LEC', 'LoL Champions Korea': 'LCK', 'Tencent LoL Pro League': 'LPL', 'League of Legends Championship Series': 'LCS' };
const ROLES = ['Top', 'Jungle', 'Mid', 'Bot', 'Support'];

// une requête Cargo, page par page (500 lignes au plus par page)
async function cargo(fetchFn, params, max = 6000) {
  const out = [];
  for (let offset = 0; offset < max; offset += 500) {
    const q = new URLSearchParams(Object.assign({ action: 'cargoquery', format: 'json', limit: '500', offset: String(offset) }, params));
    const res = await fetchFn(LP_API + '?' + q.toString(), { headers: HEADERS });
    if (!res.ok) throw new Error('Leaguepedia ' + res.status);
    const j = await res.json();
    if (j.error) throw new Error('Leaguepedia : ' + (j.error.info || j.error.code));
    const rows = (j.cargoquery || []).map(x => x.title || {});
    out.push(...rows);
    if (rows.length < 500) break;
  }
  return out;
}

// équipes des ligues majeures dont un tournoi (hors promotion) a commencé depuis 10 mois ou commence dans 2 mois :
// Map(nom complet de l'équipe → { league: 'LEC' | 'LCK' | 'LCS' | 'LPL', short, image (fichier du logo) })
async function majorTeams(fetchFn, now = Date.now()) {
  const day = t => new Date(t).toISOString().slice(0, 10);
  const rows = await cargo(fetchFn, {
    tables: 'TournamentRosters=R,Tournaments=T,Teams=Te', join_on: 'R.OverviewPage=T.OverviewPage,R.Team=Te.Name',
    fields: 'R.Team=team,T.League=league,Te.Short=short,Te.Image=image', group_by: 'R.Team,T.League',
    where: `T.League IN (${Object.keys(MAJOR).map(l => `"${l}"`).join(',')}) AND T.DateStart >= "${day(now - 300 * 86400000)}" AND T.DateStart <= "${day(now + 60 * 86400000)}" AND T.OverviewPage NOT LIKE "%Promotion%"`
  });
  const teams = new Map();
  for (const r of rows) if (r.team && r.team !== 'TBD' && MAJOR[r.league]) teams.set(String(r.team), { league: MAJOR[r.league], short: String(r.short || ''), image: String(r.image || '') });
  return teams;
}

// logos des équipes (1.6.70) : adresse d'une miniature de 64 px de chaque fichier (le logo « square » d'abord) :
// { nom du fichier : adresse }
async function logoUrls(fetchFn, files) {
  const want = [];
  for (const f of files) if (f) { want.push(f); if (/logo profile\.png$/i.test(f)) want.push(f.replace(/logo profile\.png$/i, 'logo square.png')); }
  const found = {};
  for (let i = 0; i < want.length; i += 40) {
    const q = new URLSearchParams({ action: 'query', format: 'json', prop: 'imageinfo', iiprop: 'url', iiurlwidth: '64', titles: want.slice(i, i + 40).map(f => 'File:' + f).join('|') });
    const res = await fetchFn(LP_API + '?' + q.toString(), { headers: HEADERS });
    if (!res.ok) throw new Error('Leaguepedia ' + res.status);
    const j = await res.json();
    const norm = {};
    for (const n of ((j.query && j.query.normalized) || [])) norm[n.to] = n.from;
    for (const pg of Object.values((j.query && j.query.pages) || {})) {
      const ii = pg.imageinfo && pg.imageinfo[0];
      const url = ii && (ii.thumburl || ii.url);
      if (url && /^https:\/\/static\.wikia\.nocookie\.net\//.test(url)) found[String(norm[pg.title] || pg.title).replace(/^File:/, '').replace(/_/g, ' ')] = url;
    }
  }
  const out = {};
  for (const f of files) {
    if (!f) continue;
    const sq = f.replace(/logo profile\.png$/i, 'logo square.png');
    const url = found[sq] || found[f];
    if (url) out[f] = url;
  }
  return out;
}

const active = t => !/^(1|true|yes)$/i.test(String(t.ret || '')) && ROLES.includes(String(t.role || '').trim());

module.exports = { cargo, majorTeams, logoUrls, active, MAJOR, ROLES, LP_API };
