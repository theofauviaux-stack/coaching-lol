// Counterpicks ADC : liste des 24 ADC (Senna passée en support en 1.6.54), notes de range, arrondis, clés des matchups.
// (Le choix des picks d'après les totaux de l'API Riot est testé dans tests/matchups.js.)
const assert = require('assert');
const A = require('../renderer/adcs');

const ids = A.LIST.map(a => a.id);
assert.strictEqual(A.LIST.length, 24, '24 ADC bot');
assert.ok(!A.byId('Senna'), 'Senna : support, plus dans les ADC');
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
assert.deepStrictEqual(j.bad.map(p => [p.id, p.h]), [['Caitlyn', 4000], ['Samira', 4400]], 'Caitlyn ne gagne que 40 % contre Jinx, Samira 44 %');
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
// bons picks au-dessus de 51 %, mauvais en dessous de 49 %, au % réel (1.6.47)
{
  const A = require('../renderer/adcs.js');
  const pairs = {}; const add = (o, oppWins, g) => { pairs[A.pairKey('Jinx', o)] = 'Jinx' < o ? [g - oppWins, g] : [oppWins, g]; };
  // % de l'adversaire contre Jinx, 2 000 parties chacun
  [['Caitlyn', 540], ['Ezreal', 530], ['Ashe', 580], ['Vayne', 460], ['Xayah', 450], ['Sivir', 470],
    ['Twitch', 510], ['KogMaw', 495], ['Kaisa', 505], ['Lucian', 485], ['Draven', 520], ['Samira', 440]].forEach(([o, w]) => add(o, w * 2, 2000));
  add('Nilah', 70, 100); // 70 % mais 100 parties : pas dans une fiche définitive
  const pk = A.picks('Jinx', pairs);
  assert.strictEqual(pk.final, true);
  assert.deepStrictEqual(pk.good.map(x => x.id), ['Ashe', 'Caitlyn', 'Ezreal', 'Draven'], 'tous ceux au-dessus de 51 % (51,0 % pile : neutre)');
  assert.deepStrictEqual(pk.bad.map(x => x.id), ['Samira', 'Xayah', 'Vayne', 'Sivir', 'Lucian'], 'tous ceux en dessous de 49 %');
  assert.strictEqual(pk.neutral, 3, 'Twitch 51 %, Kai\'Sa 50,5 %, Kog\'Maw 49,5 %');
  assert.ok(pk.good.concat(pk.bad).every(x => !x.prov));
  // aucun vrai contre : liste vide
  const even = {}; ['Caitlyn', 'Ezreal', 'Ashe', 'Vayne', 'Xayah', 'Sivir'].forEach(o => { even[A.pairKey('Jinx', o)] = [1000, 2000]; });
  const pe = A.picks('Jinx', even);
  assert.deepStrictEqual([pe.final, pe.good.length, pe.bad.length, pe.neutral], [true, 3, 3, 0], 'au moins 3 de chaque côté, complétés par les neutres');
  assert.ok(pe.good.concat(pe.bad).every(x => x.fill));
  // fiche provisoire : les matchups fiables avec le seuil, puis les meilleurs et pires de 100 à 999 parties (prov)
  const pr = {}; const ap = (o, oppWins, g) => { pr[A.pairKey('Jinx', o)] = 'Jinx' < o ? [g - oppWins, g] : [oppWins, g]; };
  ap('Ashe', 1100, 2000); ap('Vayne', 300, 500); ap('Xayah', 260, 400); ap('Sivir', 90, 200);
  const pp = A.picks('Jinx', pr);
  assert.strictEqual(pp.final, false);
  assert.deepStrictEqual(pp.good.map(x => [x.id, !!x.prov]), [['Xayah', true], ['Vayne', true], ['Ashe', false]], 'une seule liste triée au % réel, provisoires marqués');
  assert.deepStrictEqual(pp.bad.map(x => [x.id, !!x.prov]), [['Sivir', true]], 'plus de neutres pour compléter');
}
// victoires d'avance et badge « sûr » (1.6.49) : l'avance doit dépasser 2 √parties
{
  const A = require('../renderer/adcs.js');
  const x = (w, g) => { const e = A.edge(w, g); return [e.net, e.margin, e.sure]; };
  assert.deepStrictEqual(x(510, 1000), [20, 63, false], '51 % sur 1 000 : +20, le hasard fait ± 63');
  assert.deepStrictEqual(x(2040, 4000), [80, 126, false], '51 % sur 4 000 : +80, ± 126');
  assert.deepStrictEqual(x(5100, 10000), [200, 200, true], '51 % sur 10 000 : +200, tout juste sûr');
  assert.deepStrictEqual(x(540, 1000), [80, 63, true], '54 % sur 1 000 : sûr');
  assert.deepStrictEqual(x(180, 300), [60, 35, true], '60 % sur 300 : sûr');
  assert.deepStrictEqual(x(460, 1000), [-80, 63, true], '46 % sur 1 000 : mauvais pick sûr');
  // dans une fiche : chaque pick porte son avance
  const pk = A.picks('Jinx', { [A.pairKey('Jinx', 'Ashe')]: [540, 1000], [A.pairKey('Jinx', 'Vayne')]: [520, 1000] }, ['Ashe', 'Vayne']);
  assert.deepStrictEqual(pk.good.map(e => [e.id, e.net, e.sure]), [['Ashe', 80, true]]);
  assert.deepStrictEqual(pk.bad.map(e => [e.id, e.net, e.sure]), [['Vayne', -40, false]]);
  // complément par les neutres : Jinx a 2 bons picks, le 3e est le neutre le plus haut (fill)
  const c3 = {}; const ac = (o, pct) => { c3[A.pairKey('Jinx', o)] = 'Jinx' < o ? [2000 - pct * 20, 2000] : [pct * 20, 2000]; };
  ac('Ashe', 55); ac('Caitlyn', 53); ac('Ezreal', 50.5); ac('Vayne', 50); ac('Xayah', 49.5); ac('Sivir', 45); ac('Samira', 44);
  const p3 = A.picks('Jinx', c3);
  assert.deepStrictEqual(p3.good.map(e => [e.id, !!e.fill]), [['Ashe', false], ['Caitlyn', false], ['Ezreal', true]]);
  assert.deepStrictEqual(p3.bad.map(e => [e.id, !!e.fill]), [['Samira', false], ['Sivir', false], ['Xayah', true]]);
  assert.strictEqual(p3.neutral, 1, 'Vayne 50 % : pas affiché');
}
console.log('✅ Counterpicks ADC (liste, notes, arrondis, clés des matchups) : OK');
