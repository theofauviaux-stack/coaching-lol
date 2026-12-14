// Tests des streams des pros (1.6.68) : chaînes Twitch de Leaguepedia, en live d'après l'aperçu public de Twitch
const assert = require('assert');
Object.assign(require('../src/leaguepedia'), { GAP_MS: 0, RETRY_MS: 0 }); // pas d'attente entre les requêtes de test
const fs = require('fs');
const os = require('os');
const path = require('path');
const S = require('../src/streams');

assert.strictEqual(S.loginOf('https://www.twitch.tv/BusioLoL'), 'busiolol');
assert.strictEqual(S.loginOf('twitch.tv/caps/videos'), 'caps');
assert.strictEqual(S.loginOf('https://www.youtube.com/@x'), null);

const rows = [
  { id: 'Busio', team: 'Karmine Corp', short: 'KC', role: 'Support', res: 'EMEA', stream: 'https://www.twitch.tv/busiolol', ret: '0' },
  { id: 'Caps', team: 'G2 Esports', short: 'G2', role: 'Mid', res: 'EMEA', stream: 'https://www.twitch.tv/caps', ret: '0' },
  { id: 'Hans Sama', team: 'G2 Esports', short: 'G2', role: 'Bot', res: 'EMEA', stream: 'https://www.twitch.tv/hanssama', ret: '0' },
  { id: 'Coachy', team: 'X', short: 'X', role: 'Coach', res: 'EMEA', stream: 'https://www.twitch.tv/coachy', ret: '0' },
  { id: 'Old', team: 'Y', short: 'Y', role: 'Mid', res: 'EMEA', stream: 'https://www.twitch.tv/old', ret: '1' },
  { id: 'Caps2', team: 'G2 Esports', short: 'G2', role: 'Mid', res: 'EMEA', stream: 'https://www.twitch.tv/Caps', ret: '0' },
  { id: 'Erl', team: 'Petite Équipe', short: 'PE', role: 'Mid', res: 'EMEA', stream: 'https://www.twitch.tv/erl', ret: '0' },
  { id: 'Lfl', team: 'Karmine Corp Blue', short: 'KCB', role: 'Mid', res: 'EMEA', stream: 'https://www.twitch.tv/lfl', ret: '0' }
];
let live = new Set(['busiolol']);
let calls = 0;
const rosterQ = [];
const fetchFn = async (u, o) => {
  calls++;
  if (u.startsWith('https://lol.fandom.com/')) {
    const d = decodeURIComponent(u.replace(/\+/g, ' '));
    const ok = json => ({ ok: true, status: 200, json: async () => json });
    const cq = list => ok({ cargoquery: list.map(title => ({ title })) });
    if (d.includes('prop=imageinfo')) {
      // KC : « logo square » ; G2 : « logo profile » seulement ; KCB (LFL) : sous son ancien nom ; Fnatic : rien
      const have = { 'Karmine Corplogo square.png': 'kc.png', 'G2 Esportslogo profile.png': 'g2.png', 'Karmine Corp Bluelogo square.png': 'kcb.png', 'Karmine Corplogo profile.png': 'kc-profile.png' };
      const titles = new URLSearchParams(u.split('?')[1]).get('titles').split('|');
      const pages = {};
      titles.forEach((t, i) => { const f = t.replace(/^File:/, ''); pages[have[f] ? i + 1 : -(i + 1)] = have[f] ? { title: t, imageinfo: [{ thumburl: 'https://static.wikia.nocookie.net/lol/' + have[f] }] } : { title: t, missing: '' }; });
      return ok({ query: { pages } });
    }
    if (d.includes('TournamentRosters')) {
      rosterQ.push(d.includes('La Ligue Française'));
      assert.ok(d.includes('IsQualifier = "0"'), 'sans les qualifications');
      return cq([{ team: 'Karmine Corp', league: 'LoL EMEA Championship' }, { team: 'G2 Esports', league: 'LoL EMEA Championship' }, { team: 'TBD', league: 'LoL EMEA Championship' }, { team: 'KC Blue', league: 'La Ligue Française' }, { team: 'Team Hero', league: 'Tencent LoL Pro League' }, { team: 'Fnatic', league: 'LoL EMEA Championship' }]);
    }
    if (d.includes('TeamRedirects')) return cq([{ a: 'KC Blue', p: 'Karmine Corp Blue' }, { a: 'Karmine Corp', p: 'Karmine Corp' }]);
    if (d.includes('tables=Teams=Te')) return cq([{ n: 'Karmine Corp', s: 'KC', i: 'Karmine Corplogo profile.png' }, { n: 'G2 Esports', s: 'G2', i: '' }, { n: 'Karmine Corp Blue', s: 'KCB', i: '' }, { n: 'Fnatic', s: 'FNC', i: '' }]);
    return cq(rows);
  }
  const login = u.match(/live_user_(\w+)-/)[1];
  assert.strictEqual(o.method, 'HEAD');
  assert.strictEqual(o.redirect, 'manual', 'le renvoi vers « 404_preview » n\'est pas suivi');
  return live.has(login) ? { status: 200, url: u } : { status: 200, url: 'https://static-cdn.jtvnw.net/ttv-static/404_preview-80x45.jpg' };
};
(async () => {
  // 1.6.71 : comme le net.fetch d'Electron (adresse finale vide, renvoi annulé en mode « manual ») et comme Node
  const PRE = 'https://static-cdn.jtvnw.net/previews-ttv/live_user_';
  const electronLike = on => async (u, o) => { if (o.redirect === 'follow') return { status: 200, url: '', redirected: false }; if (on.test(u)) return { status: 200, url: '', type: 'default' }; throw new Error('Redirect was cancelled'); };
  assert.strictEqual(await S.isLive(electronLike(/brokenblade/), 'brokenblade'), true);
  assert.strictEqual(await S.isLive(electronLike(/brokenblade/), 'caps'), false, 'hors ligne : renvoi annulé, pas en live');
  assert.strictEqual(await S.isLive(async () => { const e = new TypeError('fetch failed'); e.cause = new Error('unexpected redirect'); throw e; }, 'caps'), false, 'Node, mode « error »');
  assert.strictEqual(await S.isLive(async () => ({ status: 302, url: PRE + 'caps-80x45.jpg', headers: {} }), 'caps'), false, 'Node, mode « manual » : 302');
  assert.strictEqual(await S.isLive(async () => ({ status: 0, type: 'opaqueredirect', url: '' }), 'caps'), false);
  await assert.rejects(S.isLive(async () => { throw new Error('getaddrinfo ENOTFOUND'); }, 'caps'), 'réseau coupé : erreur, l\'état d\'avant est gardé');
  const list = await S.fetchStreamers(fetchFn);
  assert.deepStrictEqual(list.map(p => [p.id, p.team, p.league, p.role, p.login]), [['Busio', 'KC', 'LEC', 'Support', 'busiolol'], ['Caps', 'G2', 'LEC', 'Mid', 'caps'], ['Hans Sama', 'G2', 'LEC', 'ADC', 'hanssama']], 'joueurs en activité des ligues majeures, une fois par chaîne');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'streams-'));
  let t = Date.UTC(2026, 11, 7, 16);
  const changes = [];
  const analysed = [];
  const w = new S.StreamWatcher({ dir, fetchFn, now: () => t, onChange: v => changes.push(v.live.map(x => x.login)), analyze: async u => { analysed.push(u); return { d: /kc\.png/.test(u) ? 1 : 0, w: /g2/.test(u) ? 1 : 0 }; } });
  await w.scan();
  assert.deepStrictEqual(w.view().live.map(x => [x.id, x.role, x.since]), [['Busio', 'Support', t]]);
  assert.strictEqual(w.view().n, 3);
  assert.deepStrictEqual(changes, [['busiolol']]);
  const L = 'https://static.wikia.nocookie.net/lol/';
  assert.deepStrictEqual(w.view().logos, { 'Karmine Corp': L + 'kc.png', KC: L + 'kc.png', 'G2 Esports': L + 'g2.png', G2: L + 'g2.png', 'KC Blue': L + 'kcb.png', 'Karmine Corp Blue': L + 'kcb.png', KCB: L + 'kcb.png' }, 'logo « square » d\'abord, sinon « profile » ; par sigle et par nom ; équipe renommée retrouvée ; équipe sans fiche (exhibition) écartée');
  assert.deepStrictEqual(w.view().tones, { [L + 'kc.png']: { d: 1, w: 0 }, [L + 'g2.png']: { d: 0, w: 1 }, [L + 'kcb.png']: { d: 0, w: 0 } }, 'chaque logo analysé une fois');
  assert.strictEqual(analysed.length, 3);
  assert.deepStrictEqual(rosterQ, [false, true], 'fetchStreamers seul : ligues majeures ; la liste : majeures et secondaires');
  assert.ok(!w.view().live.some(x => x.id === 'Lfl') && w.view().n === 3, 'streams : ligues majeures seulement');
  // liste enregistrée par la 1.6.68/69 (sans logos, d'il y a une heure) : refaite tout de suite, logos envoyés à l'écran
  {
    const dirOld = fs.mkdtempSync(path.join(os.tmpdir(), 'streams-old-'));
    fs.writeFileSync(path.join(dirOld, 'streams.json'), JSON.stringify({ v: 1, list: { at: t - 3600e3, players: list }, live: { busiolol: t - 600e3 } }));
    const seen = [];
    const wo = new S.StreamWatcher({ dir: dirOld, fetchFn, now: () => t, onChange: v => seen.push(Object.keys(v.logos).sort().join(',')) });
    assert.deepStrictEqual(wo.view().logos, {});
    await wo.scan();
    assert.ok(['G2', 'KC', 'KCB'].every(k => wo.view().logos[k]), 'ancienne liste sans logos : refaite');
    assert.strictEqual(seen.length, 1, 'logos envoyés même si les lives n\'ont pas changé');
    const n0 = calls; await wo.scan();
    assert.strictEqual(calls - n0, 3, 'ensuite, la liste est gardée la journée');
  }
  // Caps lance son stream ; Busio garde l'heure où on l'a vu en live
  const t0 = t; t += 4 * 60e3; live = new Set(['busiolol', 'caps']);
  const before = calls;
  await w.scan();
  assert.strictEqual(calls - before, 3, 'liste gardée la journée : seulement les 3 aperçus');
  assert.deepStrictEqual(w.view().live.map(x => [x.login, x.since]), [['caps', t], ['busiolol', t0]], 'les plus récents d\'abord');
  // sans changement : pas d'appel à onChange
  await w.scan();
  assert.strictEqual(changes.length, 2);
  // relu depuis le fichier
  const w2 = new S.StreamWatcher({ dir, fetchFn, now: () => t });
  assert.deepStrictEqual(w2.view().live.map(x => x.login), ['caps', 'busiolol']);
  // réseau coupé : l'état d'avant est gardé
  const down = async u => { if (u.startsWith('https://lol')) return fetchFn(u, {}); throw new Error('hors ligne'); };
  const w3 = new S.StreamWatcher({ dir, fetchFn: down, now: () => t });
  await w3.scan();
  assert.deepStrictEqual(w3.view().live.map(x => x.login), ['caps', 'busiolol']);
  // revérification des lives chaque minute : Caps a coupé son stream
  live = new Set(['busiolol']);
  const w4 = new S.StreamWatcher({ dir, fetchFn, now: () => t, onChange: v => changes.push(v.live.map(x => x.login)) });
  const b4 = calls;
  await w4.recheck();
  assert.strictEqual(calls - b4, 2, 'seulement les 2 chaînes en live');
  assert.deepStrictEqual(w4.view().live.map(x => x.login), ['busiolol']);
  // 1.6.83 : liste des streamers ratée → les logos lus sont gardés quand même (builds des pros, pros en direct)
  {
    const dir5 = fs.mkdtempSync(path.join(os.tmpdir(), 'streams5-'));
    const noPlayers = async (u, o) => { if (decodeURIComponent(u.replace(/\+/g, ' ')).includes('tables=Players')) throw new Error('Leaguepedia 500'); return fetchFn(u, o); };
    const seen5 = [];
    const w5 = new S.StreamWatcher({ dir: dir5, fetchFn: noPlayers, now: () => t, onChange: v => seen5.push(Object.keys(v.logos).length) });
    await w5.refreshList();
    assert.ok(['G2', 'KC', 'KCB'].every(k => w5.view().logos[k]), 'logos gardés sans la liste des streamers');
    assert.ok(seen5.length >= 1 && seen5[0] > 0, 'logos envoyés à l\'écran');
    assert.ok(new S.StreamWatcher({ dir: dir5, fetchFn, now: () => t }).view().logos.KC, 'logos enregistrés');
  }
  console.log('✅ Streams des pros (Leaguepedia, aperçus Twitch) : tests OK');
})().catch(e => { console.error(e); process.exit(1); });
