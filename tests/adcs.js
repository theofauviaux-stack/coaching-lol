// Fiche mémoire ADC : liste, tableaux de matchups, choix des 3 meilleurs et des 3 pires picks.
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

// tableaux : adversaires connus, valeurs plausibles, jamais le champion contre lui-même
for (const [id, t] of Object.entries(A.MATCHUPS)) {
  assert.ok(A.byId(id), 'tableau pour un ADC de la liste : ' + id);
  assert.ok(/^(Patch \d+\.\d+|30 derniers jours) · /.test(t.src), 'source datée : ' + t.src);
  const opp = Object.keys(t.wr);
  assert.ok(!opp.includes(id), id + ' contre lui-même');
  assert.strictEqual(opp.length, 24, id + ' : les 24 autres ADC');
  for (const [o, [wr, n]] of Object.entries(t.wr)) {
    assert.ok(A.byId(o), id + ' : adversaire inconnu ' + o);
    assert.ok(wr > 35 && wr < 65, id + ' contre ' + o + ' : ' + wr);
    assert.ok(Number.isInteger(n) && n > 0, id + ' contre ' + o + ' : ' + n + ' parties');
  }
}

// arrondi en centièmes, virgule française
assert.strictEqual(A.pct(5105), '51,1 %');
assert.strictEqual(A.pct(4320), '43,2 %');
assert.strictEqual(A.pct(5000), '50,0 %');

// Jinx : Senna (499 parties) est écartée ; meilleurs picks = ceux contre qui Jinx gagne le moins
const jinx = A.picks('Jinx');
assert.deepStrictEqual(jinx.good.map(p => p.id), ['Twitch', 'KogMaw', 'Corki']);
assert.deepStrictEqual(jinx.bad.map(p => p.id), ['Samira', 'Caitlyn', 'Vayne']);
assert.strictEqual(jinx.good[0].h, 5105, 'Twitch gagne 51,05 % contre Jinx');
assert.strictEqual(jinx.bad[0].h, 4320, 'Samira gagne 43,2 % contre Jinx');
assert.ok(!jinx.good.concat(jinx.bad).some(p => p.id === 'Senna'));
assert.strictEqual(jinx.src, 'Patch 16.23 · Émeraude+');

const cait = A.picks('Caitlyn');
assert.deepStrictEqual(cait.good.map(p => p.id), ['Smolder', 'Nilah', 'MissFortune']);
assert.deepStrictEqual(cait.bad.map(p => p.id), ['Ezreal', 'Yunara', 'Draven']);
assert.deepStrictEqual(A.picks('Jhin').good.map(p => p.id), ['Zeri', 'Smolder', 'KogMaw']);
assert.deepStrictEqual(A.picks('Jhin').bad.map(p => p.id), ['Ezreal', 'Draven', 'Caitlyn']);
assert.deepStrictEqual(A.picks('Ashe').good.map(p => p.id), ['KogMaw', 'Twitch', 'Smolder']);
assert.deepStrictEqual(A.picks('Ashe').bad.map(p => p.id), ['Ezreal', 'Caitlyn', 'Draven'], 'égalité : le plus de parties d\'abord');
assert.deepStrictEqual(A.picks('Smolder').good.map(p => p.id), ['Twitch', 'KogMaw', 'Zeri']);
assert.deepStrictEqual(A.picks('Smolder').bad.map(p => p.id), ['Ezreal', 'Vayne', 'Caitlyn']);

// pas encore de tableau : rien d'inventé, lien vers la page LoLalytics
assert.strictEqual(A.picks('Ezreal'), null);
assert.strictEqual(A.key("Kai'Sa"), 'kaisa');
assert.strictEqual(A.url('MissFortune'), 'https://lolalytics.com/lol/missfortune/counters/');
assert.strictEqual(A.url('KogMaw'), 'https://lolalytics.com/lol/kogmaw/counters/');

console.log('✅ Fiche mémoire ADC (liste, matchups, 3 meilleurs et 3 pires picks) : OK');
