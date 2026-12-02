// Fiche mémoire ADC : liste des 25 ADC, notes de range, arrondis, clés des matchups.
// (Le choix des picks d'après les totaux de l'API Riot est testé dans tests/matchups.js.)
const assert = require('assert');
const A = require('../renderer/adcs');

const ids = A.LIST.map(a => a.id);
assert.strictEqual(A.LIST.length, 25, '25 ADC bot');
assert.strictEqual(new Set(ids).size, ids.length, 'pas de doublon');
for (const a of A.LIST) {
  assert.ok(/^[A-Za-z]+$/.test(a.id), 'id Data Dragon : ' + a.id);
  assert.ok(a.name && typeof a.note === 'string', a.id);
  assert.ok(!a.note || /[.!]$/.test(a.note), 'note terminée par un point : ' + a.id);
}
assert.strictEqual(A.MIN_GAMES, 1000);

// arrondi en centièmes, virgule française
assert.strictEqual(A.pct(5105), '51,1 %');
assert.strictEqual(A.pct(4320), '43,2 %');
assert.strictEqual(A.pct(5000), '50,0 %');

// clés : ordre alphabétique des id Data Dragon
assert.strictEqual(A.pairKey('Jinx', 'Caitlyn'), 'Caitlyn|Jinx');
assert.strictEqual(A.pairKey('Caitlyn', 'Jinx'), 'Caitlyn|Jinx');
assert.strictEqual(A.key("Kai'Sa"), 'kaisa');
assert.strictEqual(A.key('MissFortune'), 'missfortune');

// totaux « victoires du premier » lus dans les deux sens
const pairs = { 'Caitlyn|Jinx': [400, 1000], 'Jinx|Samira': [560, 1000], 'Jinx|Twitch': [480, 1000] };
const j = A.picks('Jinx', pairs);
assert.deepStrictEqual(j.good.map(p => [p.id, p.h]), [['Twitch', 5200]], 'Twitch gagne 52 % contre Jinx');
assert.deepStrictEqual(j.bad.map(p => [p.id, p.h]), [['Caitlyn', 4000]], 'Caitlyn ne gagne que 40 % contre Jinx');
assert.strictEqual(A.picks('Caitlyn', pairs).top, 1000);

// range modifiée par un sort (en vert sur la fiche)
{
  const A = require('../renderer/adcs.js');
  const j = A.extras('Jinx', 525);
  assert.deepStrictEqual(j.map(x => [x.add, x.total]), [[200, 725]]);
  assert.deepStrictEqual(A.extras('Caitlyn', 650).map(x => [x.add, x.total]), [[650, 1300]]);
  assert.deepStrictEqual(A.extras('Aphelios', 550).map(x => [x.total, x.one]), [[650, false], [1800, true]]);
  assert.deepStrictEqual(A.extras('Caitlyn', 650).map(x => x.one), [true], 'headshot : une seule auto');
  assert.deepStrictEqual(A.extras('KogMaw', 500).map(x => x.one), [false], 'W : plusieurs autos');
  assert.deepStrictEqual(A.extras('Ashe', 600), []);
  for (const id of Object.keys(A.EXTRA)) assert.ok(A.byId(id), 'ADC connu : ' + id);
  for (const l of Object.values(A.EXTRA)) for (const x of l) assert.ok(x.t && /\.$/.test(x.d) && (x.add > 0 || x.abs > 0), x.t);
}
// 5 meilleurs et 5 pires picks au % de victoire réel (1.6.46)
{
  const A = require('../renderer/adcs.js');
  assert.strictEqual(A.PICKS, 5);
  const pairs = {}; const add = (o, oppWins, g) => { pairs[A.pairKey('Jinx', o)] = 'Jinx' < o ? [g - oppWins, g] : [oppWins, g]; };
  // 12 adversaires à 1 000 parties ou plus : % de l'adversaire contre Jinx
  [['Caitlyn', 540], ['Ezreal', 530], ['Ashe', 580], ['Vayne', 460], ['Xayah', 450], ['Sivir', 470],
    ['Twitch', 510], ['KogMaw', 495], ['Kaisa', 505], ['Lucian', 485], ['Draven', 520], ['Samira', 440]].forEach(([o, w]) => add(o, w * 2, 2000));
  add('Nilah', 70, 100); // 70 % mais 100 parties : pas dans une fiche définitive
  const pk = A.picks('Jinx', pairs);
  assert.strictEqual(pk.final, true);
  assert.deepStrictEqual(pk.good.map(x => x.id), ['Ashe', 'Caitlyn', 'Ezreal', 'Draven', 'Twitch'], 'les 5 meilleurs, au % réel');
  assert.deepStrictEqual(pk.bad.map(x => x.id), ['Samira', 'Xayah', 'Vayne', 'Sivir', 'Lucian'], 'les 5 pires, au % réel');
  for (const x of pk.bad) assert.ok(!pk.good.includes(x), 'jamais dans les deux listes');
  // moins de 10 matchups fiables : autant de bons que de mauvais, sans doublon
  const few = {}; [['Caitlyn', 540], ['Ezreal', 530], ['Ashe', 580], ['Vayne', 460], ['Xayah', 450], ['Sivir', 470], ['Twitch', 510]].forEach(([o, w]) => { few[A.pairKey('Jinx', o)] = 'Jinx' < o ? [2000 - w * 2, 2000] : [w * 2, 2000]; });
  const pf = A.picks('Jinx', few);
  assert.deepStrictEqual([pf.good.length, pf.bad.length], [3, 3]);
}
console.log('✅ Fiche mémoire ADC (liste, notes, arrondis, clés des matchups) : OK');
