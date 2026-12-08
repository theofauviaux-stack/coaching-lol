// Tests des builds des pros (1.6.66) : comptes soloQ de Leaguepedia, reconnaissance, parties et déroulé
const assert = require('assert');
Object.assign(require('../src/leaguepedia'), { GAP_MS: 0, RETRY_MS: 0 }); // pas d'attente entre les requêtes de test
const fs = require('fs');
const os = require('os');
const path = require('path');
const P = require('../src/pros');

// comptes soloQ tels que Leaguepedia les stocke
assert.deepStrictEqual(P.parseSoloq("'''KR:''' T1 Gumayusi#KR1<br>구르시#녹서스<br>'''EUW:''' taco genius#8848<br>'''NA:''' Beaver Tails#4444"),
  { kr: ['T1 Gumayusi#KR1', '구르시#녹서스'], euw: ['taco genius#8848'], na: ['Beaver Tails#4444'] });
assert.deepStrictEqual(P.parseSoloq('KR: Hide on bush#KR1, 고통스러운#KR1\nBR: x#br1'), { kr: ['Hide on bush#KR1', '고통스러운#KR1'] });
assert.deepStrictEqual(P.parseSoloq("'''KR:''' mingkey00, FA Archer<br>'''NA:''' Archerlol"), { kr: ['mingkey00', 'FA Archer'], na: ['Archerlol'] }, 'anciens noms sans tag');
assert.deepStrictEqual(P.parseSoloq(''), {});

// reconnaissance : Riot ID exact, « ÉQUIPE Pseudo », pseudo seul (5 lettres et plus, région de résidence)
const dict = [
  { id: 'Gumayusi', team: 'Hanwha Life Esports', short: 'HLE', role: 'Bot', reg: 'kr', ids: { kr: ['T1 Gumayusi#KR1'] } },
  { id: 'Caps', team: 'G2 Esports', short: 'G2', role: 'Mid', reg: 'euw', ids: { euw: ['G2 Caps#1323'] } },
  { id: 'Hans Sama', team: 'Team Liquid', short: 'TL', role: 'Bot', reg: 'na', ids: { euw: ['Hans Sama#12345'] } },
  { id: 'Archer', team: 'CITA Kaizen', short: 'CKZ', role: 'Bot', reg: 'kr', ids: { kr: ['mingkey00', 'FA Archer'] } },
  { id: 'BrokenBlade', team: 'Movistar KOI', short: 'MKOI', role: 'Top', reg: 'euw', ids: { euw: ['G2 BrokenBlade#1918'] } }
];
const ix = P.buildIndex(dict);
assert.strictEqual(P.matchPro(ix, 'HLE Gumayusi#KL1', 'kr').id, 'Gumayusi', 'compte renommé avec le sigle de son équipe');
assert.strictEqual(P.matchPro(ix, 'g2 caps#1323', 'euw').id, 'Caps', 'Riot ID exact, casse ignorée');
assert.strictEqual(P.matchPro(ix, 'Caps#EUW', 'euw'), null, 'pseudo trop court seul : pas reconnu');
assert.strictEqual(P.matchPro(ix, 'Hans Sama#NA1', 'na').id, 'Hans Sama');
assert.strictEqual(P.matchPro(ix, 'Hans Sama#KR1', 'kr'), null, 'pseudo seul : seulement dans sa région');
assert.strictEqual(P.matchPro(ix, 'Someone#KR1', 'kr'), null);
assert.strictEqual(P.matchPro(ix, 'FA Archer#KR7', 'kr').id, 'Archer', 'ancien nom sans tag : le nom du compte suffit, dans sa région');
assert.strictEqual(P.matchPro(ix, 'FA Archer#EUW', 'euw'), null);
// 1.6.75 : compte renommé, même tag, pseudo du pro dans le nom ; « TAG Pseudo » avec un autre sigle
assert.strictEqual(P.matchPro(ix, 'KOI Broken Blade#1918', 'euw').id, 'BrokenBlade', 'renommé : même tag et son pseudo');
assert.strictEqual(P.matchPro(ix, 'Random Name#1918', 'euw'), null, 'même tag sans son pseudo : pas lui');
assert.strictEqual(P.matchPro(ix, 'KOI BrokenBlade#ABC', 'euw').id, 'BrokenBlade', 'sigle d\'équipe puis son pseudo, dans sa région');
assert.strictEqual(P.matchPro(ix, 'KOI BrokenBlade#ABC', 'kr'), null);
assert.strictEqual(P.matchPro(ix, 'Fan of BrokenBlade#ABC', 'euw'), null, 'trois mots : pas un compte de pro');

// une partie et son déroulé
const itemCat = id => ({ 3031: 'crit', 3006: 'boots', 3094: 'crit', 6672: 'crit' })[id] || null;
const champOf = p => p.championName;
const perks = { statPerks: { offense: 5005, flex: 5008, defense: 5011 }, styles: [{ description: 'primaryStyle', style: 8000, selections: [{ perk: 8008 }, { perk: 9111 }, { perk: 9104 }, { perk: 8017 }] }, { description: 'subStyle', style: 8100, selections: [{ perk: 8139 }, { perk: 8135 }] }] };
const part = (puuid, champ, team, pos, win) => ({ puuid, championName: champ, teamId: team, teamPosition: pos, win, participantId: puuid === 'pro' ? 4 : 9, kills: 7, deaths: 2, assists: 5, totalMinionsKilled: 250, neutralMinionsKilled: 10, item0: 6672, item1: 3006, item2: 3031, item3: 0, item4: 3094, item5: 0, summoner1Id: 4, summoner2Id: 7, perks });
const now = Date.UTC(2026, 11, 7, 12);
const match = id => ({ metadata: { matchId: id }, info: { queueId: 420, gameDuration: 1800, gameCreation: now - 3600e3, participants: [part('pro', 'Varus', 100, 'BOTTOM', true), part('x', 'Ezreal', 200, 'BOTTOM', false)] } });
const g = P.readGame(match('KR_1'), 'pro', champOf);
assert.deepStrictEqual([g.c, g.vs, g.w, g.k, g.d, g.a, g.cs, g.dur, g.ro], ['Varus', 'Ezreal', 1, 7, 2, 5, 260, 30, 'BOTTOM']);
assert.deepStrictEqual(g.it, [6672, 3006, 3031, 3094]);
assert.deepStrictEqual(g.pg, { p: 8000, k: 8008, pr: [9111, 9104, 8017], s: 8100, sr: [8139, 8135], sh: [5005, 5008, 5011] });
const ev = (t, type, extra) => Object.assign({ timestamp: t, type, participantId: 4 }, extra);
const lvl = s => ev(1, 'SKILL_LEVEL_UP', { skillSlot: s, levelUpType: 'NORMAL' });
const tl = { info: { frames: [{ events: [ev(10e3, 'ITEM_PURCHASED', { itemId: 1055 }), ev(11e3, 'ITEM_PURCHASED', { itemId: 2003 }), ev(12e3, 'ITEM_PURCHASED', { itemId: 3340 }), ev(13e3, 'ITEM_PURCHASED', { itemId: 3340 }), ev(14e3, 'ITEM_UNDO', { beforeId: 3340 }), ev(15e3, 'ITEM_PURCHASED', { itemId: 9, participantId: 5 })] },
  { events: [ev(600e3, 'ITEM_PURCHASED', { itemId: 6672 }), ev(700e3, 'ITEM_PURCHASED', { itemId: 3006 }), ev(900e3, 'ITEM_PURCHASED', { itemId: 3031 }), ev(1200e3, 'ITEM_PURCHASED', { itemId: 3094 })].concat([1, 3, 2, 1, 1, 4, 1, 1, 3, 3, 3, 3, 2, 2].map(lvl)) }] } };
assert.deepStrictEqual(P.readTimeline(tl, 4, itemCat), { s0: [1055, 2003, 3340], o: [6672, 3006, 3031, 3094], sk: 'QEW' });

// suivi : Riot ID des Challenger, puis leurs parties ; pros reconnus d'abord
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pros-'));
const calls = [];
const accounts = { pro: ['HLE Gumayusi', 'KL1'], top: ['Random', 'KR1'], gm: ['Nobody', 'KR2'] };
const c = {
  routes: () => ({ account: 'asia' }), url: (h, p) => p,
  get: async u => {
    calls.push(u);
    if (u.includes('/by-riot-id/')) return u.endsWith('/T1%20Gumayusi/KR1') ? null : null; // renommé depuis : introuvable
    const id = decodeURIComponent(u.split('/').pop()); return accounts[id] ? { gameName: accounts[id][0], tagLine: accounts[id][1] } : null;
  },
  matchIds: async puuid => { calls.push('ids ' + puuid); return puuid === 'pro' ? ['KR_1', 'KR_2'] : []; },
  match: async id => { calls.push('match ' + id); return match(id); },
  timeline: async id => { calls.push('tl ' + id); return tl; }
};
const col = { on: true, stopping: false, added: [], seen: () => false, add(id) { this.added.push(id); } };
let t = now;
const pt = new P.ProTracker({ dir, now: () => t, itemCat, champOf, fetchDict: async () => dict });
pt.setApex('kr', [['gm', 'G', 900], ['top', 'C', 1500], ['pro', 'C', 1400]]);
(async () => {
  pt.ensureDict(); await pt.dictBusy;
  assert.strictEqual(await pt.step('kr', c, col), 3, '3 Riot ID demandés (Challenger d\'abord)');
  assert.deepStrictEqual(pt.tracked('kr').map(x => [x.puuid, x.pro ? x.pro.id : null]), [['top', null], ['pro', 'Gumayusi']], 'le GM inconnu n\'est pas suivi');
  // 1.6.75 : puis les Riot ID listés sur Leaguepedia (ici renommé : introuvable, rien n'est ajouté)
  assert.strictEqual(await pt.step('kr', c, col), 1, 'Riot ID listé recherché');
  assert.ok(calls.some(u => u.includes('/riot/account/v1/accounts/by-riot-id/T1%20Gumayusi/KR1')));
  assert.strictEqual(pt.tracked('kr').length, 2);
  // le pro d'abord (à égalité de date de relecture)
  assert.strictEqual(await pt.step('kr', c, col), 5, 'ids + 2 parties + 2 déroulés');
  assert.deepStrictEqual(col.added, ['KR_1', 'KR_2'], 'les parties comptent aussi dans les stats');
  const sm = pt.summary();
  assert.strictEqual(sm.pros, 1);
  assert.strictEqual(sm.games.Varus.length, 2);
  const v = sm.games.Varus[0];
  assert.deepStrictEqual([v.who, v.team, v.pro, v.r, v.rid, v.o.length, v.sk], ['Gumayusi', 'HLE', 1, 'kr', 'HLE Gumayusi#KL1', 4, 'QEW']);
  assert.strictEqual(await pt.step('kr', c, col), 1, 'le Challenger suivant : pas de partie');
  assert.strictEqual(await pt.step('kr', c, col), 0, 'tout est relu : rien avant 3 h');
  t += 3 * 3600e3 + 1;
  assert.strictEqual(await pt.step('kr', c, col), 1, 'relu 3 h plus tard : parties déjà vues, pas relues');
  pt.save(true);
  const pt2 = new P.ProTracker({ dir, now: () => t, itemCat, champOf });
  assert.strictEqual(pt2.summary().games.Varus.length, 2, 'relu depuis pros.json');
  t += 31 * 86400e3;
  assert.deepStrictEqual(pt2.summary().games, {}, 'plus de 30 jours : oubliées');
    // liste des pros : seulement les équipes des ligues majeures
  const lpRows = [{ id: 'Busio', team: 'Karmine Corp', short: 'KC', role: 'Support', res: 'EMEA', sq: "'''EUW:''' KC Busio#EUW", ret: '0' }, { id: 'Petit', team: 'Petite Équipe', short: 'PE', role: 'Mid', res: 'EMEA', sq: "'''EUW:''' Petit#EUW", ret: '0' }, { id: 'Coach', team: 'Karmine Corp', short: 'KC', role: 'Coach', res: 'EMEA', sq: "'''EUW:''' C#EUW", ret: '0' }];
  // 1.6.73 : ligues secondaires aussi (LFL), équipe renommée retrouvée par sa redirection
  lpRows.push({ id: 'Lfl', team: 'Karmine Corp Blue', short: 'KCB', role: 'Mid', res: 'EMEA', sq: "'''EUW:''' KCB Lfl#EUW", ret: '0' });
  const cq = list => ({ ok: true, json: async () => ({ cargoquery: list.map(title => ({ title })) }) });
  const lpFetch = async u => {
    const d = decodeURIComponent(u.replace(/\+/g, ' '));
    if (d.includes('TournamentRosters')) return cq([{ team: 'Karmine Corp', league: 'LoL EMEA Championship' }, { team: 'KC Blue', league: 'La Ligue Française' }]);
    if (d.includes('TeamRedirects')) return cq([{ a: 'KC Blue', p: 'Karmine Corp Blue' }]);
    if (d.includes('tables=Teams=Te')) return cq([{ n: 'Karmine Corp', s: 'KC', i: '' }, { n: 'Karmine Corp Blue', s: 'KCB', i: '' }]);
    return cq(lpRows);
  };
  const d2 = await P.fetchDict(lpFetch);
  assert.deepStrictEqual(d2.map(p => [p.id, p.short, p.league, p.reg, p.tier]), [['Busio', 'KC', 'LEC', 'euw', 1], ['Lfl', 'KCB', 'LFL', 'euw', 2]]);
  // 1.6.75 : compte de pro hors Challenger / Grand Maître, retrouvé par son Riot ID listé (EUW)
  const c2 = Object.assign({}, c, { get: async u => (u.endsWith('/G2%20BrokenBlade/1918') ? { puuid: 'bb', gameName: 'G2 BrokenBlade', tagLine: '1918' } : null) });
  pt.setApex('euw', []);
  assert.strictEqual(await pt.step('euw', c2, col), 3, 'trois Riot ID listés en EUW');
  assert.deepStrictEqual(pt.tracked('euw').map(x => [x.puuid, x.pro.id, x.tier]), [['bb', 'BrokenBlade', '']], 'compte Maître suivi quand même');
  console.log('✅ Builds des pros (Leaguepedia, comptes Challenger, parties et déroulé) : tests OK');
})().catch(e => { console.error(e); process.exit(1); });
