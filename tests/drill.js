// Exercices en jeu : suivi des mesures à partir de l'API de la partie (sans jeu ni réseau).
const assert = require('assert');
const drill = require('../src/drill');

const me = { riotId: 'Kioga#EUW', riotIdGameName: 'Kioga', summonerName: 'Kioga#EUW' };
const snap = (t, o = {}) => ({
  gameData: { gameMode: 'PRACTICETOOL', gameTime: t },
  activePlayer: Object.assign({ riotId: me.riotId, level: o.level || 1, championStats: { currentHealth: o.hp === undefined ? 1000 : o.hp, maxHealth: 1000 } }),
  allPlayers: [Object.assign({ riotId: me.riotId, riotIdGameName: 'Kioga', championName: 'Ahri', team: 'ORDER', scores: { creepScore: o.cs || 0, deaths: o.deaths || 0 } })]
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

// ---------------- esquive : touches comptées pendant sa manche seulement
{
  const host = drill.tracker('esquive', { target: 3, host: true });
  host.update(snap(50, { hp: 1000 }));
  host.update(snap(55, { hp: 900 })); // avant la manche : pas compté
  host.update(snap(61, { hp: 900 }));
  host.update(snap(62, { hp: 800 })); // touche
  host.update(snap(62.2, { hp: 790 })); // même touche (moins de 0,4 s, moins de 3 %)
  host.update(snap(63, { hp: 820 })); // regen
  host.update(snap(70, { hp: 700 })); // touche
  let v = host.update(snap(80, { hp: 1000, deaths: 1 })); // mort = touche
  assert.strictEqual(v.rows[2].v, '3');
  v = host.update(snap(151, { hp: 1000, deaths: 1 }));
  assert.deepStrictEqual(v.result, { c: 'Ahri', h: 3, t: 3, ok: true });
  assert.ok(/lance tes spells/.test(v.status), v.status);
  const guest = drill.tracker('esquive', { target: 3, host: false });
  guest.update(snap(61, { hp: 1000 }));
  v = guest.update(snap(62, { hp: 500 }));
  assert.strictEqual(v.rows[2].v, '0', 'le partenaire lance pendant la 1re manche');
  assert.ok(/Tu lances tes spells/.test(v.status), v.status);
  guest.update(snap(181, { hp: 1000 }));
  guest.update(snap(182, { hp: 900 }));
  v = guest.update(snap(271, { hp: 900 }));
  assert.deepStrictEqual([v.done, v.result.h], [true, 1]);
}

// ---------------- 1v1 : first blood, 100 CS, première tower
{
  const kill = drill.tracker('duel', {});
  let v = kill.update(snap(30));
  assert.ok(/autre équipe/.test(v.status));
  v = kill.update(snap(200, { opp: { cs: 20 }, events: [{ EventName: 'ChampionKill', VictimName: 'Rival', KillerName: 'Kioga', EventTime: 195.5 }] }));
  assert.deepStrictEqual(v.result, { c: 'Ahri', w: true, how: 'kill', s: 196, adv: 'Syndra' });
  assert.strictEqual(drill.runText('duel', v.result), 'Victoire au first blood contre Syndra');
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
  assert.deepStrictEqual(drill.ficheValues('esquive', [{ r: { h: 4 } }, { r: { h: 2 } }]), { touches: 2, essais: 2 });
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
