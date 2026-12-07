// Tests des essais d'exercice en attente (1.6.71) : gardés sur le disque, fusionnés avec le serveur, jamais écrasés
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Q = require('../src/runqueue');

const run = (at, w) => ({ at, r: { c: 'TwistedFate', w, h: w ? 1 : 3, x: 0, j: ['theplomboss#EUW', 'secretalmasty#EUW'], g: w ? 'theplomboss#EUW' : 'secretalmasty#EUW', s: 150 } });

(async () => {
  // fusion : sans doublon, les plus récents d'abord, 25 au plus
  const m = Q.mergeRuns({ runs: [run(3, true), run(1, false)] }, [run(2, false), run(3, true)], 25);
  assert.deepStrictEqual(m.runs.map(r => r.at), [3, 2, 1]);
  assert.strictEqual(Q.mergeRuns(null, Array.from({ length: 30 }, (x, i) => run(i + 1, true)), 25).runs.length, 25);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'runqueue-'));
  const server = { 'drill-esquive': { runs: [run(100, true), run(90, false)] } };
  let down = false;
  const saves = [];
  const cloud = {
    async coursesMine() { if (down) throw new Error('hors ligne'); return { courses: Object.entries(server).map(([courseId, data]) => ({ courseId, data, updatedAt: 'x' })) }; },
    async courseSave(token, row, data) { if (down) throw new Error('hors ligne'); saves.push(row); server[row] = JSON.parse(JSON.stringify(data)); return { ok: true, updatedAt: 'y' }; }
  };

  // envoi raté (serveur injoignable) : l'essai reste sur le disque, même après la fermeture de l'app
  const q = new Q.RunQueue(dir);
  q.add('p-plomb', 'drill-esquive', run(200, false));
  down = true;
  await assert.rejects(Q.push({ queue: q, cloud, token: 't', player: 'p-plomb', row: 'drill-esquive', keep: 25 }));
  const q2 = new Q.RunQueue(dir); // app relancée
  assert.deepStrictEqual(q2.rows('p-plomb'), ['drill-esquive']);
  assert.deepStrictEqual(q2.get('p-plomb', 'drill-esquive').map(r => r.at), [200]);
  assert.deepStrictEqual(q2.rows('p-autre'), [], 'par joueur : un autre joueur sur cet ordinateur n\'envoie pas ses essais');

  // le serveur répond : l'essai s'ajoute à l'historique du serveur (rien n'est écrasé), puis quitte la file
  down = false;
  const next = await Q.push({ queue: q2, cloud, token: 't', player: 'p-plomb', row: 'drill-esquive', keep: 25 });
  assert.deepStrictEqual(server['drill-esquive'].runs.map(r => r.at), [200, 100, 90], 'historique du serveur gardé');
  assert.deepStrictEqual(next.runs.map(r => r.at), [200, 100, 90]);
  assert.strictEqual(next.updatedAt, 'y');
  assert.deepStrictEqual(q2.rows('p-plomb'), []);
  assert.deepStrictEqual(new Q.RunQueue(dir).rows('p-plomb'), [], 'file vidée sur le disque aussi');

  // rien en attente : aucun appel
  const n = saves.length;
  assert.strictEqual(await Q.push({ queue: q2, cloud, token: 't', player: 'p-plomb', row: 'drill-esquive', keep: 25 }), null);
  assert.strictEqual(saves.length, n);

  // essai arrivé pendant l'envoi : il reste dans la file pour le prochain passage
  q2.add('p-plomb', 'drill-esquive', run(300, true));
  const slow = Object.assign({}, cloud, { async courseSave(token, row, data) { q2.add('p-plomb', 'drill-esquive', run(310, false)); return cloud.courseSave(token, row, data); } });
  await Q.push({ queue: q2, cloud: slow, token: 't', player: 'p-plomb', row: 'drill-esquive', keep: 25 });
  assert.deepStrictEqual(q2.get('p-plomb', 'drill-esquive').map(r => r.at), [310]);
  await Q.push({ queue: q2, cloud, token: 't', player: 'p-plomb', row: 'drill-esquive', keep: 25 });
  assert.deepStrictEqual(server['drill-esquive'].runs.map(r => r.at), [310, 300, 200, 100, 90]);

  console.log('✅ Essais d\'exercice en attente (disque, fusion avec le serveur) : tests OK');
})().catch(e => { console.error(e); process.exit(1); });
