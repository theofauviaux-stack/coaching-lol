// Tests de l'avancement des Counterpicks et de la fin estimée (1.6.66, coach)
const assert = require('assert');
const A = require('../renderer/adcs');

// relevés : au plus un toutes les 20 min, 8 jours gardés
const H0 = Date.UTC(2026, 11, 7, 0);
const mu = g => ({ games: g, pairs: {}, roles: { TOP: { games: g * 2, champs: {}, pairs: {} } } });
let h = A.recordHist(null, mu(1000), H0);
h = A.recordHist(h, mu(1010), H0 + 5 * 60e3); // trop tôt : ignoré
assert.strictEqual(h.length, 1);
assert.strictEqual(A.laneRate(h), null, 'une mesure ne suffit pas');
h = A.recordHist(h, mu(1100), H0 + 30 * 60e3);
assert.strictEqual(A.laneRate(h), null, 'moins d\'une heure');
h = A.recordHist(h, mu(1500), H0 + 12 * 3600e3);
const r = A.laneRate(h);
assert.strictEqual(r.hours, 12);
assert.strictEqual(r.lanes.BOTTOM, 1000, '+500 duels en 12 h = 1 000 par jour');
assert.strictEqual(r.lanes.TOP, 2000);
assert.strictEqual(A.recordHist(h, mu(1500), H0 + 9 * 864e5).length, 1, 'plus de 8 jours : oubliés');

// fin estimée d'une fiche : son 6e matchup le plus joué doit atteindre 1 000 parties
const pk = { final: false, tops: [3000, 2000, 1500, 1200, 1000, 500] };
// poste à 100 000 duels, +10 000 par jour : +10 % par jour ; 500 → 1 000 = +100 % : 10 jours
assert.strictEqual(Math.round(A.eta(pk, 100000, 10000)), 10);
assert.strictEqual(A.eta(Object.assign({}, pk, { final: true }), 100000, 10000), 0);
assert.strictEqual(A.eta(pk, 100000, 0), Infinity, 'plus de progression');
assert.strictEqual(A.eta({ final: false, tops: [2000, 900] }, 100000, 10000), Infinity, 'moins de 6 adversaires');

// avancement d'un poste (bot : les ADC de la liste)
const ids = A.LIST.map(a => a.id).slice(0, 8);
const pairs = {};
for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) pairs[A.pairKey(ids[i], ids[j])] = [i < 2 && j < 8 ? 600 : 300, i < 2 ? 1200 : 600];
const sm = { games: 50000, pairs, roles: {} };
const L = A.laneProgress(sm, 'BOTTOM', { lanes: { BOTTOM: 5000 } });
assert.strictEqual(L.total, A.LIST.length);
const first = L.rows.find(x => x.id === ids[0]);
assert.ok(first.final, 'ses 6 matchups les plus joués ont 1 200 parties');
const third = L.rows.find(x => x.id === ids[2]);
assert.ok(!third.final && third.load > 0 && isFinite(third.eta) && third.eta > 0, JSON.stringify(third));
assert.ok(L.eta === Infinity || L.eta >= third.eta);
assert.strictEqual(A.laneProgress(sm, 'BOTTOM', null).eta, null, 'sans mesure : pas de fin estimée');
assert.strictEqual(A.laneProgress(sm, 'TOP', { lanes: { TOP: 10 } }).eta, null, 'poste sans champion : pas « terminé »');
console.log('✅ Avancement des Counterpicks (fin estimée) : tests OK');
