// Tests de l'app mobile du coach (1.6.86) côté serveur : relier un téléphone par code, jeton propre au téléphone,
// droits limités (regarder), notes, pros en direct, délier. Dans un vrai PostgreSQL (PGlite).
const assert = require('assert');
const crypto = require('crypto');

(async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  await require('./fake-supabase').prepareDb(db, { twice: true }); // tous les fichiers SQL, mobile.sql compris, deux fois
  const one = async (q, params) => (await db.query(q, params)).rows[0].r;
  const h = s => crypto.createHash('sha256').update(s).digest('hex');
  const KEY = 'k'.repeat(64);
  await db.query(`insert into push_keys (hash) values (encode(sha256($1::text::bytea), 'hex'))`, [KEY]);
  await one(`select coach_push($1, $2) as r`, [KEY, JSON.stringify({ coachCode: '9999', players: [{ id: 'p1', riotId: 'Akiriel#EUW', code: '1234' }], games: [] })]);
  const t1 = (await one(`select login('1234') as r`)).token;

  // l'app Mac crée un code ; une autre clé est refusée
  const CODE = 'K7Q4XZMA';
  assert.strictEqual((await one(`select coach_phone_code($1, $2) as r`, ['x'.repeat(64), h(CODE)])).error, 'jeton_inconnu');
  assert.deepStrictEqual(await one(`select coach_phone_code($1, $2) as r`, [KEY, h(CODE)]), { ok: true, minutes: 15 });

  // le téléphone se relie (code tapé avec tiret et en minuscules : accepté), avec le haché de son jeton
  const TOK = crypto.randomBytes(32).toString('hex');
  const pair = (code, tok) => one(`select phone_pair($1, $2, $3) as r`, [code, h(tok), 'iPhone de Théo']);
  assert.strictEqual((await pair('AAAA-BBBB', TOK)).error, 'code_telephone', 'mauvais code');
  const p = await pair('k7q4-xzma', TOK);
  assert.ok(p.ok && p.id, JSON.stringify(p));
  const hello = await one(`select phone_hello($1) as r`, [TOK]);
  assert.ok(hello.ok && hello.label === 'iPhone de Théo');
  assert.deepStrictEqual(hello.players, [{ id: 'p1', name: 'Akiriel' }]);
  assert.strictEqual((await one(`select phone_hello($1) as r`, ['z'.repeat(64)])).error, 'telephone_inconnu');

  // le code sert 3 fois au plus (Safari puis l'icône de l'écran d'accueil, par exemple)
  const TOK2 = crypto.randomBytes(32).toString('hex'), TOK3 = crypto.randomBytes(32).toString('hex');
  assert.ok((await pair(CODE, TOK2)).ok);
  assert.ok((await pair(CODE, TOK3)).ok);
  assert.strictEqual((await pair(CODE, crypto.randomBytes(32).toString('hex'))).error, 'code_telephone', '4e usage refusé');
  const phones = (await one(`select coach_phone_list($1) as r`, [KEY])).phones;
  assert.strictEqual(phones.length, 3);

  // le jeton du téléphone ne sert pas comme clé du coach, ni comme jeton de joueur
  assert.strictEqual((await one(`select coach_pov_list($1) as r`, [TOK])).error, 'jeton_inconnu');
  assert.strictEqual((await one(`select pov_set($1, $2) as r`, [TOK, JSON.stringify({ sid: 'a'.repeat(32), live: true })])).error, 'session_expiree');

  // écran en direct : le téléphone voit le joueur, demande l'écran, reçoit l'offre
  const S = 'a'.repeat(32);
  await one(`select pov_set($1, $2) as r`, [t1, JSON.stringify({ sid: S, live: true, info: { champ: 'Ahri', queue: 'flex', gameId: '42' } })]);
  const l = await one(`select phone_pov_list($1) as r`, [TOK]);
  assert.deepStrictEqual(l.live.map(x => [x.playerId, x.info.champ]), [['p1', 'Ahri']]);
  assert.ok((await one(`select phone_pov_send($1, $2, $3, $4, $5) as r`, [TOK, 'p1', S, 'watch', JSON.stringify({ v: 'tel-1' })])).ok);
  assert.strictEqual((await one(`select phone_pov_send($1, $2, $3, $4, $5) as r`, [TOK, 'p1', S, 'offer', '{}'])).error, 'requete_invalide', 'le téléphone ne fait pas d\'offre');
  const w = await one(`select pov_recv($1, $2, $3) as r`, [t1, S, 0]);
  assert.deepStrictEqual(w.messages.map(m => [m.kind, m.data.v]), [['watch', 'tel-1']]);
  await one(`select pov_send($1, $2, $3, $4) as r`, [t1, S, 'offer', JSON.stringify({ type: 'offer', sdp: 'v=0', v: 'tel-1' })]);
  const o = await one(`select phone_pov_recv($1, $2, $3, $4) as r`, [TOK, 'p1', S, 0]);
  assert.deepStrictEqual(o.messages.map(m => m.kind), ['offer']);

  // notes du téléphone : l'app Mac les reprend dans l'ordre
  assert.ok((await one(`select phone_note_add($1, $2, $3, $4, $5, $6) as r`, [TOK, 'p1', '42', 372.5, false, 'Recall trop tard'])).ok);
  assert.strictEqual((await one(`select phone_note_add($1, $2, $3, $4, $5, $6) as r`, [TOK, 'p1', '42', 1, false, '   '])).error, 'requete_invalide');
  assert.strictEqual((await one(`select phone_note_add($1, $2, $3, $4, $5, $6) as r`, [TOK, 'p9', '42', 1, false, 'x'])).error, 'requete_invalide', 'joueur inconnu');
  const n = await one(`select coach_phone_notes($1, $2) as r`, [KEY, 0]);
  assert.deepStrictEqual(n.notes.map(x => [x.playerId, x.gameId, x.t, x.text]), [['p1', '42', 372.5, 'Recall trop tard']]);
  assert.deepStrictEqual((await one(`select coach_phone_notes($1, $2) as r`, [KEY, n.notes[0].id])).notes, []);

  // pros en direct : la dernière vue envoyée par le coach
  assert.deepStrictEqual(await one(`select phone_pros_live($1) as r`, [TOK]), { view: null });
  await one(`select coach_moments_push($1, $2) as r`, [KEY, JSON.stringify([{ playerId: 'p1', matchId: 'pros-en-direct', date: Date.now(), data: { at: 5, games: [{ gameId: 1 }] } }])]);
  assert.deepStrictEqual((await one(`select phone_pros_live($1) as r`, [TOK])).view, { at: 5, games: [{ gameId: 1 }] });

  // délier : depuis le téléphone (lui seul) ou depuis le Mac
  assert.ok((await one(`select phone_unpair($1) as r`, [TOK2])).ok);
  assert.strictEqual((await one(`select phone_hello($1) as r`, [TOK2])).error, 'telephone_inconnu');
  assert.ok((await one(`select phone_hello($1) as r`, [TOK])).ok, 'les autres téléphones restent reliés');
  assert.ok((await one(`select coach_phone_revoke($1, $2) as r`, [KEY, p.id])).ok);
  assert.strictEqual((await one(`select phone_pov_list($1) as r`, [TOK])).error, 'telephone_inconnu');
  assert.strictEqual((await one(`select coach_phone_list($1) as r`, [KEY])).phones.length, 1);

  // trop d'essais de code : bloqué
  for (let i = 0; i < 30; i++) await pair('ZZZZZZZZ', crypto.randomBytes(32).toString('hex'));
  assert.strictEqual((await pair('ZZZZZZZZ', crypto.randomBytes(32).toString('hex'))).error, 'trop_essais');

  // l'anonyme ne lit aucune table directement
  await db.exec('set role anon');
  for (const t of ['coach_phones', 'phone_pairings', 'phone_notes']) {
    await assert.rejects(db.query(`select * from ${t}`), /permission denied/, t);
  }
  console.log('✅ App mobile du coach (serveur) : tests OK');
})().catch(e => { console.error(e); process.exit(1); });
