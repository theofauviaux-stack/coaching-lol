// équipes des ligues suivies (fenêtre élargie à 540 jours) + infos Teams (site officiel, réseaux)
const LP = require('/home/claude/coaching-lol/src/leaguepedia.js');
LP.GAP_MS = 1100;
const q = v => `"${String(v).replace(/"/g, '\\"')}"`;
(async () => {
  const f = (u, o) => fetch(u, o);
  const now = Date.now(), day = t => new Date(t).toISOString().slice(0, 10);
  const leagues = Object.keys(LP.LEAGUES);
  const rows = await LP.cargo(f, {
    tables: 'TournamentRosters=R,Tournaments=T', join_on: 'R.OverviewPage=T.OverviewPage',
    fields: 'R.Team=team,T.League=league,MAX(T.DateStart)=last', group_by: 'R.Team,T.League',
    where: `T.League IN (${leagues.map(q).join(',')}) AND T.DateStart >= "${day(now - 540 * 864e5)}" AND T.DateStart <= "${day(now + 60 * 864e5)}" AND T.IsQualifier = "0"`
  });
  const names = [...new Set(rows.map(r => String(r.team || '')).filter(n => n && n !== 'TBD'))];
  const page = {};
  for (let i = 0; i < names.length; i += 60)
    for (const r of await LP.cargo(f, { tables: 'TeamRedirects=TR', fields: 'TR.AllName=a,TR._pageName=p', where: `TR.AllName IN (${names.slice(i, i + 60).map(q).join(',')})` })) if (r.a && r.p) page[r.a] = r.p;
  const pages = [...new Set(names.map(n => page[n] || n))];
  const info = {};
  for (let i = 0; i < pages.length; i += 50)
    for (const r of await LP.cargo(f, { tables: 'Teams=Te', fields: 'Te.Name=n,Te.Short=s,Te.Image=i,Te.Website=web,Te.Twitter=tw,Te.Instagram=ig,Te.IsDisbanded=dis,Te.RenamedTo=ren,Te.Location=loc', where: `Te.Name IN (${pages.slice(i, i + 50).map(q).join(',')})` })) info[r.n] = r;
  // toutes les variantes de nom (anciens noms) de chaque page
  const alias = {};
  for (let i = 0; i < pages.length; i += 50)
    for (const r of await LP.cargo(f, { tables: 'TeamRedirects=TR', fields: 'TR.AllName=a,TR._pageName=p', where: `TR._pageName IN (${pages.slice(i, i + 50).map(q).join(',')})` })) (alias[r.p] = alias[r.p] || new Set()).add(r.a);
  const tierOf = l => (LP.LEAGUES[l] || {}).tier || 9;
  const out = {};
  for (const r of rows) {
    const pg = page[r.team] || r.team, te = info[pg];
    if (!te) continue;
    const l = LP.LEAGUES[r.league];
    const o = out[pg] = out[pg] || { page: pg, short: te.s || '', image: te.i || '', web: te.web || '', tw: te.tw || '', ig: te.ig || '', disbanded: te.dis, renamed: te.ren || '', loc: te.loc || '', leagues: {}, names: new Set([pg]) };
    o.names.add(r.team);
    for (const a of alias[pg] || []) o.names.add(a);
    if (!o.leagues[l.s] || o.leagues[l.s] < r.last) o.leagues[l.s] = r.last;
  }
  const list = Object.values(out).map(o => {
    const ls = Object.keys(o.leagues).sort((a, b) => tierOf(Object.keys(LP.LEAGUES).find(k => LP.LEAGUES[k].s === a)) - tierOf(Object.keys(LP.LEAGUES).find(k => LP.LEAGUES[k].s === b)));
    return Object.assign(o, { names: [...o.names], league: ls[0], last: Object.values(o.leagues).sort().pop() });
  });
  require('fs').writeFileSync('teams.json', JSON.stringify(list, null, 1));
  console.log('équipes', list.length, 'avec site', list.filter(t => t.web).length);
})().catch(e => { console.error('ERR', e); process.exit(1); });
