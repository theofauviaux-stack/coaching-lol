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

console.log('✅ Fiche mémoire ADC (liste, notes, arrondis, clés des matchups) : OK');
