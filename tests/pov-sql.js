// Tests de la mise en relation « écran du joueur en direct » (1.6.77), dans un vrai PostgreSQL (PGlite)
const assert = require('assert');
const fs = require('fs');
const path = require('path');

(async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
                 grant usage on schema public to anon, authenticated, service_role;`);
  for (const f of ['schema.sql', 'pov.sql']) {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', f), 'utf8');
    await db.exec(sql);
    await db.exec(sql); // relançable
  }
  const one = async (q, params) => (await db.query(q, params)).rows[0].r;
  const KEY = 'k'.repeat(64);
  await db.query(`insert into push_keys (hash) values (encode(sha256($1::text::bytea), 'hex'))`, [KEY]);
  await one(`select coach_push($1, $2) as r`, [KEY, JSON.stringify({ coachCode: '9999', players: [{ id: 'p1', riotId: 'A#EUW', code: '1234' }, { id: 'p2', riotId: 'B#EUW', code: '5678' }], games: [], ranks: [], sessions: [] })]);
  const t1 = (await one(`select login('1234') as r`)).token;
  const t2 = (await one(`select login('5678') as r`)).token;
  const S1 = 'a'.repeat(32), S2 = 'b'.repeat(32);
  const set = (t, p) => one(`select pov_set($1, $2) as r`, [t, JSON.stringify(p)]);
  const psend = (t, sid, k, d) => one(`select pov_send($1, $2, $3, $4) as r`, [t, sid, k, JSON.stringify(d)]);
  const precv = (t, sid, after) => one(`select pov_recv($1, $2, $3) as r`, [t, sid, after]);
  const list = key => one(`select coach_pov_list($1) as r`, [key]);
  const csend = (pl, sid, k, d) => one(`select coach_pov_send($1, $2, $3, $4, $5) as r`, [KEY, pl, sid, k, JSON.stringify(d)]);
  const crecv = (pl, sid, after) => one(`select coach_pov_recv($1, $2, $3, $4) as r`, [KEY, pl, sid, after]);

  // le joueur 1 lance une partie personnalisée : le coach le voit (pas le joueur 2, pas encore en partie)
  assert.deepStrictEqual(await set(t1, { sid: S1, live: true, info: { champ: 'Ahri', mode: 'CLASSIC', since: 1 } }), { ok: true });
  assert.deepStrictEqual(await set(t2, { sid: S2, live: false }), { ok: true });
  const l = await list(KEY);
  assert.deepStrictEqual(l.live.map(x => [x.playerId, x.sid, x.info.champ]), [['p1', S1, 'Ahri']]);
  assert.strictEqual((await list('x'.repeat(64))).error, 'jeton_inconnu', 'autre ordinateur : refusé');

  // mise en relation : le coach demande, le joueur offre, le coach répond, adresses dans les deux sens
  assert.ok((await csend('p1', S1, 'watch', { at: 1 })).ok);
  const w = await precv(t1, S1, 0);
  assert.deepStrictEqual(w.messages.map(m => m.kind), ['watch']);
  assert.ok((await psend(t1, S1, 'offer', { type: 'offer', sdp: 'v=0…' })).ok);
  assert.ok((await psend(t1, S1, 'ice', { candidate: 'candidate:1' })).ok);
  const o = await crecv('p1', S1, 0);
  assert.deepStrictEqual(o.messages.map(m => [m.kind, m.data.type || m.data.candidate]), [['offer', 'offer'], ['ice', 'candidate:1']]);
  assert.ok((await csend('p1', S1, 'answer', { type: 'answer', sdp: 'v=0…' })).ok);
  const a = await precv(t1, S1, w.messages[0].id);
  assert.deepStrictEqual(a.messages.map(m => m.kind), ['answer'], 'seulement les nouveaux messages');
  assert.deepStrictEqual((await crecv('p1', S1, o.messages[1].id)).messages, []);

  // chacun ne lit que sa boîte : le joueur 2 ne voit rien de la session du joueur 1
  assert.deepStrictEqual((await precv(t2, S1, 0)).messages, []);
  assert.strictEqual((await psend(t2, S1, 'offer', {})).error, 'session_inconnue', 'pas de message dans la session d\'un autre');
  // types de messages limités à chaque côté
  assert.strictEqual((await psend(t1, S1, 'watch', {})).error, 'requete_invalide');
  assert.strictEqual((await csend('p1', S1, 'offer', {})).error, 'requete_invalide');
  assert.strictEqual((await csend('p1', 'c'.repeat(32), 'watch', {})).error, 'session_inconnue', 'ancienne session : refusée');
  assert.strictEqual((await one(`select pov_send($1, $2, $3, $4) as r`, ['faux', S1, 'offer', '{}'])).error, 'session_expiree');
  assert.strictEqual((await set(t1, { sid: 'pas-hexa', live: true })).error, 'requete_invalide');
  assert.strictEqual((await psend(t1, S1, 'ice', { x: 'y'.repeat(25000) })).error, 'requete_invalide', 'message trop gros');

  // nouvelle partie : nouvelle session, les anciens messages partent ; fin de partie : plus dans la liste
  await set(t1, { sid: 'd'.repeat(32), live: true, info: { champ: 'Syndra' } });
  assert.strictEqual(await one(`select count(*)::int as r from pov_signals where player_id = 'p1'`), 0);
  await set(t1, { sid: 'd'.repeat(32), live: false });
  assert.deepStrictEqual((await list(KEY)).live, []);
  // signalé il y a plus de 3 min : plus affiché (app fermée en pleine partie)
  await set(t1, { sid: 'd'.repeat(32), live: true });
  await db.exec(`update pov_live set updated_at = now() - interval '4 minutes'`);
  assert.deepStrictEqual((await list(KEY)).live, []);

  // droits : le public ne lit pas les tables, ne peut pas appeler les fonctions internes
  const can = async (role, fn) => (await db.query(`select has_function_privilege($1, $2, 'execute') as ok`, [role, fn])).rows[0].ok;
  assert.strictEqual(await can('anon', 'public._pov_put(text,text,text,text,jsonb)'), false);
  assert.strictEqual(await can('anon', 'public.pov_set(text,jsonb)'), true);
  assert.strictEqual((await db.query(`select has_table_privilege('anon', 'public.pov_signals', 'select') as ok`)).rows[0].ok, false);
  console.log('✅ Écran du joueur en direct (mise en relation, serveur) : tests OK');
})().catch(e => { console.error(e); process.exit(1); });
