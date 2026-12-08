// Tests des Pros en direct (1.6.72) : parties classées en cours des pros, depuis l'ordinateur du coach
const assert = require('assert');
const { ProLive, apexRank } = require('../src/prolive');

const pro = (id, short, team, league, role) => ({ id, short, team, league, role });
const accounts = [
  { puuid: 'P-busio', region: 'euw', rid: 'Busio#KC', tier: 'C', pro: pro('Busio', 'KC', 'Karmine Corp', 'LEC', 'Support') },
  { puuid: 'P-caps', region: 'euw', rid: 'Caps#G2', tier: 'G', pro: pro('Caps', 'G2', 'G2 Esports', 'LEC', 'Mid') },
  { puuid: 'P-keria', region: 'kr', rid: 'Keria#T1', tier: 'C', pro: pro('Keria', 'T1', 'T1', 'LCK', 'Support') },
  { puuid: 'P-faker', region: 'kr', rid: 'Hide on bush#KR1', tier: 'C', pro: pro('Faker', 'T1', 'T1', 'LCK', 'Mid') },
  { puuid: 'P-keria2', region: 'kr', rid: 'Keria2#T1', tier: 'G', pro: pro('Keria', 'T1', 'T1', 'LCK', 'Support') }
];
// 10 joueurs : Busio (Rakan, support bleu) et Caps (Syndra, mid rouge) dans la même partie
const part = (puuid, teamId, championId, s1, s2, name) => ({ puuid, teamId, championId, spell1Id: s1, spell2Id: s2, riotId: name, perks: { perkIds: [8369], perkSubStyle: 8000 } });
const gameBusio = {
  gameId: 777, platformId: 'EUW1', gameQueueConfigId: 420, gameStartTime: 1_000_000, gameLength: 0, observers: { encryptionKey: 'secret' },
  bannedChampions: [{ championId: 1, teamId: 100, pickTurn: 1 }],
  participants: [
    part('A1', 100, 150, 4, 12, 'Lune Grise#EUW'), part('A2', 100, 5, 4, 11, 'Tisane#EUW'), part('A3', 100, 103, 4, 14, 'Echo#EUW'),
    part('A4', 100, 145, 4, 7, 'Sable#EUW'), part('P-busio', 100, 497, 4, 14, 'Busio#KC'),
    part('B1', 200, 897, 4, 12, 'Rempart#EUW'), part('B2', 200, 64, 4, 11, 'Envol#EUW'), part('P-caps', 200, 134, 4, 14, 'Caps#G2'),
    part('B4', 200, 110, 4, 7, 'Corde#EUW'), part('B5', 200, 111, 4, 14, 'Ancre#EUW')
  ]
};
let now = 1_000_000 + 14 * 60e3;
let live = { 'P-busio': gameBusio, 'P-caps': gameBusio };
const calls = [];
const client = region => ({
  async activeGame(puuid, r) { assert.strictEqual(r, region); calls.push(['spec', r, puuid, now]); return live[puuid] || null; },
  async leagues(puuid) { calls.push(['league', puuid]); return [{ queueType: 'RANKED_SOLO_5x5', tier: 'MASTER', rank: 'I', leaguePoints: 410, wins: 60, losses: 50 }]; }
});
const apex = [['A1', 'G', 702, 120, 102], ['A2', 'C', 1011, 200, 164], ['P-busio', 'C', 1284, 130, 94], ['P-caps', 'G', 655, 99, 91], ['B1', 'C', 980, 110, 106]];
const changes = [];
const pl = new ProLive({
  accounts: () => accounts, apex: () => apex, lastPlayed: () => ({ 'P-busio': now - 3600e3, 'P-keria': now - 3600e3 }),
  client, champKeys: () => ({ 497: 'Rakan', 134: 'Syndra', 150: 'Gnar' }), now: () => now, onChange: v => changes.push(v.games.map(g => g.gameId))
});

(async () => {
  assert.strictEqual(apexRank(['x', 'C', 1284, 130, 94]).label, 'Challenger');
  assert.strictEqual(apexRank(['x', 'G', 702, 120, 102]).tier, 'GRANDMASTER');

  // 1er passage : un compte par serveur (EUW et KR), jamais vus d'abord
  await pl.tick();
  const spec1 = calls.filter(c => c[0] === 'spec');
  assert.deepStrictEqual(spec1.map(c => c[1]).sort(), ['euw', 'kr'], 'un appel par serveur au plus');
  assert.strictEqual(spec1.find(c => c[1] === 'euw')[2], 'P-busio', 'a joué récemment : vu en premier');
  assert.strictEqual(spec1.find(c => c[1] === 'kr')[2], 'P-keria');
  const v = pl.view();
  assert.deepStrictEqual(changes, [[777]]);
  const g = v.games[0];
  assert.strictEqual(g.reg, 'EUW');
  assert.strictEqual(g.key, undefined, 'pas de clé du mode spectateur');
  assert.deepStrictEqual(g.pros.sort(), ['P-busio', 'P-caps'], 'Caps est dans la même partie');
  const all = g.allies.concat(g.enemies);
  const busio = all.find(x => x.puuid === 'P-busio');
  assert.deepStrictEqual(busio.pro, { id: 'Busio', team: 'Karmine Corp', short: 'KC', lg: 'LEC', role: 'Support' });
  assert.strictEqual(busio.position, 'UTILITY');
  assert.strictEqual(busio.champion, 'Rakan');
  assert.strictEqual(busio.rank.label, 'Challenger');
  assert.strictEqual(busio.rank.lp, 1284);
  assert.strictEqual(busio.rank.wins, 130);
  assert.strictEqual(all.find(x => x.puuid === 'A1').rank.label, 'Grand Maître');
  assert.strictEqual(all.find(x => x.puuid === 'P-caps').pro.role, 'Mid');
  assert.strictEqual(all.find(x => x.puuid === 'P-caps').teamId, 200);
  // rangs : listes Challenger / Grand Maître sans appel ; les autres par league-v4 (10 au plus)
  assert.strictEqual(calls.filter(c => c[0] === 'league').length, 5, 'A3, A4, B2, B4, B5');
  assert.strictEqual(all.find(x => x.puuid === 'B2').rank.label, 'Maître');
  assert.ok(all.every(x => !x.playerId), 'les pros ne passent pas pour des joueurs du coach');
  // vue : pros suivis par poste (Keria compté une fois avec ses deux comptes), serveurs
  assert.deepStrictEqual(v.n, { Support: 2, Mid: 2 });
  assert.deepStrictEqual(v.regions, ['EUW', 'KR']);

  // 2 s plus tard : rien (4 s entre deux appels sur un même serveur)
  const n1 = calls.length;
  now += 2000; await pl.tick();
  assert.strictEqual(calls.length, n1);
  // ensuite : Faker ; Caps, trouvé dans la partie de Busio, n'a pas besoin d'appel à lui
  now += 2000; await pl.tick();
  assert.deepStrictEqual(calls.slice(n1).filter(c => c[0] === 'spec').map(c => c[2]).sort(), ['P-faker']);
  assert.strictEqual(pl.view().games.length, 1);
  assert.strictEqual(calls.filter(c => c[0] === 'league').length, 5, 'rangs gardés');

  // partie revue 2 min plus tard ; puis finie : retirée
  now += 2 * 60e3 + 1000;
  live = {};
  for (let i = 0; i < 6; i++) { now += 5000; await pl.tick(); }
  assert.strictEqual(pl.view().games.length, 0, 'partie finie retirée');
  assert.deepStrictEqual(changes[changes.length - 1], []);

  // compte sans partie récente : revu toutes les 20 min, celui qui a joué récemment toutes les 5 min
  const specOf = p => calls.filter(c => c[0] === 'spec' && c[2] === p).map(c => c[3]);
  for (let i = 0; i < 12 * 35; i++) { now += 5000; await pl.tick(); }
  const fk = specOf('P-faker');
  const kr = specOf('P-keria');
  assert.ok(fk.slice(-2)[1] - fk.slice(-2)[0] >= 20 * 60e3 - 6000, 'Faker : toutes les 20 min');
  assert.ok(kr.slice(-2)[1] - kr.slice(-2)[0] <= 5 * 60e3 + 6000, 'Keria : toutes les 5 min');

  // 1.6.75 : pro en live sur Twitch : ses comptes passent avant les autres et sont revus toutes les 90 s
  {
    let t2 = 50_000_000;
    const seen2 = [];
    const accs2 = [{ puuid: 'X1', region: 'euw', pro: pro('Upset', 'FNC', 'Fnatic', 'LEC', 'ADC') }, { puuid: 'X2', region: 'euw', pro: pro('BrokenBlade', 'MKOI', 'Movistar KOI', 'LEC', 'Top') }, { puuid: 'X3', region: 'euw', pro: pro('Hans Sama', 'G2', 'G2 Esports', 'LEC', 'ADC') }];
    const pl2 = new ProLive({ accounts: () => accs2, client: () => ({ async activeGame(p) { seen2.push([p, t2]); return null; } }), now: () => t2, streaming: () => new Set(['BrokenBlade']) });
    for (let i = 0; i < 3; i++) { await pl2.tick(); t2 += 5000; }
    assert.strictEqual(seen2[0][0], 'X2', 'BrokenBlade en stream : vérifié en premier');
    for (let i = 0; i < 60; i++) { await pl2.tick(); t2 += 5000; }
    const bb = seen2.filter(x => x[0] === 'X2').map(x => x[1]);
    assert.ok(bb.length >= 3 && bb[1] - bb[0] <= 95e3, 'revu toutes les 90 s : ' + bb.map(x => (x - bb[0]) / 1000));
    assert.strictEqual(seen2.filter(x => x[0] === 'X1').length, 1, 'les autres : 20 min');
  }

  // clé refusée : on s'arrête là pour ce passage
  const bad = new ProLive({ accounts: () => accounts, client: () => ({ async activeGame() { const e = new Error('Clé API refusée'); e.code = 'KEY'; throw e; } }), now: () => now });
  await bad.tick();
  assert.ok(/Clé API refusée/.test(bad.error));

  console.log('✅ Pros en direct (parties en cours des pros, API spectator) : tests OK');
})().catch(e => { console.error(e); process.exit(1); });
