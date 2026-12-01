// Exercices en jeu : suivi des mesures à partir de l'API de la partie (sans jeu ni réseau).
const assert = require('assert');
const drill = require('../src/drill');

const me = { riotId: 'Kioga#EUW', riotIdGameName: 'Kioga', summonerName: 'Kioga#EUW' };
const snap = (t, o = {}) => ({
  gameData: { gameMode: 'PRACTICETOOL', gameTime: t },
  activePlayer: Object.assign({ riotId: me.riotId, level: o.level || 1, championStats: { currentHealth: o.hp === undefined ? 1000 : o.hp, maxHealth: 1000 } }),
  allPlayers: [Object.assign({ riotId: me.riotId, riotIdGameName: 'Kioga', championName: o.champ || 'Ahri', team: 'ORDER', scores: { creepScore: o.cs || 0, deaths: o.deaths || 0 } })]
    .concat(o.opp ? [{ riotId: 'Rival#EUW', riotIdGameName: 'Rival', championName: 'Syndra', team: 'CHAOS', scores: { creepScore: o.opp.cs || 0, deaths: 0 } }] : []),
  events: { Events: o.events || [] }
});

// ---------------- farm : heure de chaque dizaine, objectif vérifié exactement
{
  const tr = drill.tracker('farm', { target: 80 });
  let v = tr.update(snap(10));
  assert.ok(/0:30/.test(v.status), v.status);
  tr.update(snap(70, { cs: 0 }));
  tr.update(snap(100, { cs: 10 }));
  v = tr.update(snap(160, { cs: 20 }));
  assert.deepStrictEqual(v.rows.map(r => r.l), ['Chrono', 'CS', 'Repère']);
  assert.strictEqual(v.rows[1].v, '20 et +');
  assert.strictEqual(v.rows[2].v, drill.pace(80, 160) + ' CS');
  tr.update(snap(250, { cs: 50 })); // trois dizaines d'un coup : même heure
  for (let t = 260, cs = 60; cs <= 80; t += 60, cs += 10) tr.update(snap(t, { cs }));
  v = tr.update(snap(400, { cs: 80 }));
  assert.ok(!v.done, 'pas fini avant 10:00');
  v = tr.update(snap(600.2, { cs: 90 }));
  assert.ok(v.done);
  assert.deepStrictEqual(v.result, { c: 'Ahri', cs: 90, ms: [100, 160, 250, 250, 250, 260, 320, 380, 600], t: 80, ok: true, at: 380 });
  assert.ok(/Objectif atteint : 80 CS à 6:20/.test(v.status), v.status);
  assert.strictEqual(drill.runText('farm', v.result), '80 CS atteints à 6:20');
  // remis à zéro dans le practice tool : on repart de zéro
  const tr2 = drill.tracker('farm', { target: 80 });
  tr2.update(snap(200, { cs: 30 }));
  tr2.update(snap(20, { cs: 0 }));
  v = tr2.update(snap(600, { cs: 70 }));
  assert.deepStrictEqual([v.result.cs, v.result.ok, v.result.ms.length], [70, false, 7]);
  assert.strictEqual(drill.runText('farm', v.result), '70 CS à 10:00 (objectif 80)');
}

// ---------------- full clear : level 4 et HP
{
  const tr = drill.tracker('clear', { target: '3:00' });
  tr.update(snap(60, { level: 1 }));
  let v = tr.update(snap(150, { level: 3 }));
  assert.ok(!v.done);
  v = tr.update(snap(176.6, { level: 4, hp: 620 }));
  assert.deepStrictEqual(v.result, { c: 'Ahri', s: 177, pv: 62, t: 180, ok: true });
  assert.strictEqual(drill.runText('clear', v.result), 'Full clear en 2:57, 62 % de HP');
  const lent = drill.tracker('clear', { target: '3:00' });
  v = lent.update(snap(301, { level: 3 }));
  assert.deepStrictEqual([v.done, v.result.s, v.result.ok], [true, null, false]);
}

// ---------------- duel de cartes (Twisted Fate) : le premier touché 3 fois a perdu
{
  const tf = o => Object.assign({ opp: {}, champ: 'Twisted Fate' }, o);
  let clock = 0; // horloge réelle : la 3e touche attend 4 secondes, le temps de l'annuler
  const perd = drill.tracker('esquive', { now: () => clock });
  let v = perd.update(snap(30, tf({ hp: 1000 })));
  assert.ok(/Un à chaque bout du même bush mid : c'est parti à 1:00/.test(v.status), v.status);
  perd.update(snap(50, tf({ hp: 900 }))); // avant 1:00 : pas compté
  perd.update(snap(61, tf({ hp: 900 })));
  v = perd.update(snap(61.5, tf({ hp: 900 })));
  assert.ok(/seules les cartes du bord comptent\. Touché par celle du milieu : Ctrl\+Maj\+Z/.test(v.status), v.status);
  perd.update(snap(62, tf({ hp: 800 }))); // 1
  perd.update(snap(62.2, tf({ hp: 790 }))); // même touche
  perd.update(snap(70, tf({ hp: 700 }))); // 2
  v = perd.update(snap(71, tf({ hp: 700 })));
  assert.strictEqual(v.rows[1].v, '2 / 3');
  v = perd.update(snap(80, tf({ hp: 1000, deaths: 1 }))); // une mort compte comme une touche : 3, en attente
  assert.ok(!v.done && /3e touche\. Si c'était la carte du milieu : Ctrl\+Maj\+Z/.test(v.status), v.status);
  // c'était la carte du milieu : annulée
  assert.strictEqual(perd.undo(), true);
  v = perd.update(snap(81, tf({ hp: 1000, deaths: 1 })));
  assert.strictEqual(v.rows[1].v, '2 / 3');
  assert.deepStrictEqual(v.rows[2], { l: 'Cartes du milieu annulées', v: '1' });
  assert.ok(!v.done);
  clock = 10000;
  v = perd.update(snap(85, tf({ hp: 850, deaths: 1 }))); // 3, en attente
  clock = 13000;
  v = perd.update(snap(88, tf({ hp: 850, deaths: 1 })));
  assert.ok(!v.done, 'pas encore : 3 secondes');
  clock = 14100;
  v = perd.update(snap(89, tf({ hp: 850, deaths: 1 })));
  assert.deepStrictEqual(v.result, { c: 'Twisted Fate', w: false, h: 3, x: 1, j: ['Kioga#EUW', 'Rival#EUW'], g: 'Rival#EUW', s: 85 });
  assert.ok(/Perdu : touché 3 fois/.test(v.status), v.status);
  assert.strictEqual(drill.runText('esquive', v.result), 'Défaite contre Rival (touché 3 fois, 1 carte du milieu annulée)');
  assert.strictEqual(perd.undo(), false, 'plus rien à annuler une fois le duel fini');
  // l'autre côté : pas touché 3 fois, il gagne à la fin de la partie
  const gagne = drill.tracker('esquive', {});
  gagne.update(snap(61, tf({ hp: 1000 })));
  gagne.update(snap(65, tf({ hp: 900 })));
  v = gagne.update(snap(90, tf({ hp: 900 })));
  assert.ok(!v.done);
  const fin = gagne.end();
  assert.deepStrictEqual(fin, { c: 'Twisted Fate', w: true, h: 1, x: 0, j: ['Kioga#EUW', 'Rival#EUW'], g: 'Kioga#EUW', s: 90 });
  assert.strictEqual(drill.runText('esquive', fin), 'Victoire contre Rival (touché 1 fois)');
  assert.strictEqual(drill.runText('esquive', Object.assign({}, fin, { x: 2 })), 'Victoire contre Rival (touché 1 fois, 2 cartes du milieu annulées)');
  // partie quittée pendant les 4 secondes de la 3e touche : perdu
  const vite = drill.tracker('esquive', { now: () => 0 });
  vite.update(snap(61, tf({ hp: 1000 })));
  vite.update(snap(62, tf({ hp: 850 })));
  vite.update(snap(70, tf({ hp: 700 })));
  vite.update(snap(78, tf({ hp: 550 })));
  assert.deepStrictEqual(vite.end(), { c: 'Twisted Fate', w: false, h: 3, x: 0, j: ['Kioga#EUW', 'Rival#EUW'], g: 'Rival#EUW', s: 78 });
  // partie quittée avant le début du duel : pas de résultat
  const tot = drill.tracker('esquive', {});
  tot.update(snap(40, tf({ hp: 1000 })));
  assert.strictEqual(tot.end(), null);
  // champion attendu
  assert.ok(/se joue avec Twisted Fate/.test(drill.tracker('esquive', {}).update(snap(65, tf({ champ: 'Ahri' }))).status));
}

// ---------------- tennis de Mundo : le premier qui tue l'autre a gagné
{
  const m = drill.tracker('mundo', {});
  let v = m.update(snap(100, { opp: {}, hp: 1000, champ: 'Ahri' }));
  assert.ok(/se joue avec Dr. Mundo/.test(v.status), v.status);
  v = m.update(snap(101, { opp: {}, hp: 1000, champ: 'Dr. Mundo' }));
  assert.ok(/fosse du Baron/.test(v.status), v.status);
  m.update(snap(110, { opp: {}, hp: 700, champ: 'Dr. Mundo' }));
  v = m.update(snap(130, { opp: {}, hp: 700, champ: 'Dr. Mundo', events: [{ EventName: 'ChampionKill', VictimName: 'Rival', KillerName: 'Kioga', EventTime: 128.4 }] }));
  assert.deepStrictEqual(v.result, { c: 'Dr. Mundo', w: true, h: 1, j: ['Kioga#EUW', 'Rival#EUW'], g: 'Kioga#EUW', s: 128 });
  assert.strictEqual(drill.runText('mundo', v.result), 'Victoire contre Rival');
  const m2 = drill.tracker('mundo', {});
  v = m2.update(snap(200, { opp: {}, events: [{ EventName: 'ChampionKill', VictimName: 'Kioga', KillerName: 'Rival', EventTime: 199 }] }));
  assert.deepStrictEqual([v.result.w, v.result.g], [false, 'Rival#EUW']);
  assert.strictEqual(m2.end(), null, 'déjà fini');
}

// ---------------- 1v1 : first blood, 100 CS, première tower
{
  const kill = drill.tracker('duel', {});
  let v = kill.update(snap(30));
  assert.ok(/autre équipe/.test(v.status));
  v = kill.update(snap(200, { opp: { cs: 20 }, events: [{ EventName: 'ChampionKill', VictimName: 'Rival', KillerName: 'Kioga', EventTime: 195.5 }] }));
  assert.deepStrictEqual(v.result, { c: 'Ahri', w: true, how: 'kill', s: 196, adv: 'Syndra', j: ['Kioga#EUW', 'Rival#EUW'], g: 'Kioga#EUW' });
  assert.strictEqual(drill.runText('duel', v.result), 'Victoire au first blood contre Rival (Syndra)');
  const mort = drill.tracker('duel', {});
  v = mort.update(snap(300, { opp: {}, events: [{ EventName: 'ChampionKill', VictimName: 'Kioga#EUW', KillerName: 'Turret_T2_C_05_A', EventTime: 290 }] }));
  assert.strictEqual(v.result.w, false);
  const cs = drill.tracker('duel', {});
  v = cs.update(snap(500, { cs: 90, opp: { cs: 100 } }));
  assert.deepStrictEqual([v.result.w, v.result.how], [false, 'cs']);
  const tour = drill.tracker('duel', {});
  v = tour.update(snap(700, { opp: {}, events: [{ EventName: 'TurretKilled', TurretKilled: 'Turret_T2_C_05_A', KillerName: 'Kioga', EventTime: 690 }] }));
  assert.deepStrictEqual([v.result.w, v.result.how], [true, 'tour']);
}

// ---------------- fiche de séance remplie à partir des essais
{
  const runs = [{ r: { cs: 70 } }, { r: { cs: 90 } }, { r: { inc: true } }];
  assert.deepStrictEqual(drill.ficheValues('farm', runs), { cs: 90, essais: 2 });
  assert.deepStrictEqual(drill.ficheValues('clear', [{ r: { s: 190, pv: 50 } }, { r: { s: 175, pv: 40 } }, { r: { s: null } }]), { temps: '2:55', pv: 40 });
  assert.deepStrictEqual(drill.ficheValues('esquive', [{ r: { w: false } }, { r: { w: true } }]), { duels: 2, victoires: 1 });
  assert.deepStrictEqual(drill.ficheValues('mundo', [{ r: { w: true } }]), { duels: 1, victoires: 1 });
  assert.deepStrictEqual(drill.ficheValues('duel', [{ r: { w: true } }, { r: { w: false } }, { r: { w: true } }]), { duels: 3, victoires: 2 });
  assert.deepStrictEqual(drill.ficheValues('farm', []), {});
  // 25 essais gardés, du plus récent au plus ancien
  let cur = {};
  for (let i = 0; i < 30; i++) cur = drill.addRun(cur, { at: i });
  assert.strictEqual(cur.runs.length, drill.KEEP);
  assert.strictEqual(cur.runs[0].at, 29);
  assert.ok(JSON.stringify(drill.addRun({}, { at: Date.now(), d: 600, r: { c: 'Ahri', cs: 90, ms: Array.from({ length: 11 }, () => 599), t: 80, ok: true, at: 599 } })).length * drill.KEEP < 8000, 'tient dans la limite du serveur');
}

console.log('✅ Exercices en jeu (suivi des mesures) : OK');
