// Tests de la mise en relation pour le transfert direct des parties enregistrées (1.6.78), dans un vrai PostgreSQL (PGlite)
const assert = require('assert');
const fs = require('fs');
const path = require('path');

(async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
                 grant usage on schema public to anon, authenticated, service_role;`);
  for (const f of ['schema.sql', 'vod.sql']) {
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
  const j = v => JSON.stringify(v);
  const offer = (pl, meta, key = KEY) => one(`select coach_vod_offer($1, $2, $3) as r`, [key, pl, j(meta)]);
  const clist = () => one(`select coach_vod_list($1) as r`, [KEY]);
  const mine = t => one(`select vod_mine($1) as r`, [t]);
  const vset = (t, id, s, p) => one(`select vod_set($1, $2, $3, $4) as r`, [t, id, s, p]);
  const psend = (t, id, k, d) => one(`select vod_send($1, $2, $3, $4) as r`, [t, id, k, j(d)]);
  const precv = (t, id, after) => one(`select vod_recv($1, $2, $3) as r`, [t, id, after]);
  const csend = (id, k, d) => one(`select coach_vod_send($1, $2, $3, $4) as r`, [KEY, id, k, j(d)]);
  const crecv = (id, after) => one(`select coach_vod_recv($1, $2, $3) as r`, [KEY, id, after]);

  // le coach propose une partie au joueur 1 : seul lui la voit
  const meta = { vodId: 'v1', title: 'Partie perso du 14/12', files: [{ name: 'A.webm', size: 1234, sha256: 'ab' }], notes: [{ t: 65, text: 'push trop tard' }] };
  const o = await offer('p1', meta);
  assert.ok(o.ok && o.id, JSON.stringify(o));
  assert.strictEqual((await offer('p1', meta, 'x'.repeat(64))).error, 'jeton_inconnu');
  assert.strictEqual((await offer('nobody', meta)).error, 'joueur_inconnu');
  const m1 = await mine(t1);
  assert.deepStrictEqual(m1.xfers.map(x => [x.id, x.status, x.meta.title, x.meta.notes[0].text]), [[o.id, 'attente', 'Partie perso du 14/12', 'push trop tard']]);
  assert.deepStrictEqual((await mine(t2)).xfers, [], 'le joueur 2 ne voit rien');

  // il accepte : mise en relation (prêt → offre du coach → réponse, adresses), le fichier ne passe pas par ici
  assert.ok((await vset(t1, o.id, 'en_cours', 0)).ok);
  assert.ok((await psend(t1, o.id, 'ready', { nonce: 'n1', have: { 'A.webm': 0 } })).ok);
  const r1 = await crecv(o.id, 0);
  assert.deepStrictEqual(r1.messages.map(m => [m.kind, m.data.nonce]), [['ready', 'n1']]);
  assert.ok((await csend(o.id, 'offer', { nonce: 'n1', sdp: 'v=0' })).ok);
  assert.ok((await csend(o.id, 'ice', { nonce: 'n1', candidate: 'c' })).ok);
  const r2 = await precv(t1, o.id, 0);
  assert.deepStrictEqual(r2.messages.map(m => m.kind), ['offer', 'ice']);
  assert.ok((await psend(t1, o.id, 'answer', { nonce: 'n1', sdp: 'v=0' })).ok);
  assert.deepStrictEqual((await crecv(o.id, r1.messages[0].id)).messages.map(m => m.kind), ['answer'], 'seulement les nouveaux');
  // chacun chez soi
  assert.strictEqual((await psend(t2, o.id, 'answer', {})).error, 'transfert_inconnu');
  assert.strictEqual((await precv(t2, o.id, 0)).error, 'transfert_inconnu');
  assert.strictEqual((await vset(t2, o.id, 'fini', 1)).error, 'transfert_inconnu');
  assert.strictEqual((await psend(t1, o.id, 'offer', {})).error, 'requete_invalide', 'types limités côté joueur');
  assert.strictEqual((await csend(o.id, 'ready', {})).error, 'requete_invalide', 'types limités côté coach');
  assert.strictEqual((await psend(t1, o.id, 'ice', { x: 'y'.repeat(25000) })).error, 'requete_invalide', 'message trop gros');

  // avancement visible chez le coach, puis fini : plus de messages possibles
  assert.ok((await vset(t1, o.id, 'pause', 0.42)).ok);
  const cl = await clist();
  assert.deepStrictEqual(cl.xfers.map(x => [x.id, x.playerId, x.vodId, x.status, Math.round(x.progress * 100)]), [[o.id, 'p1', 'v1', 'pause', 42]]);
  assert.ok((await vset(t1, o.id, 'fini', 1)).ok);
  assert.strictEqual((await psend(t1, o.id, 'state', {})).error, 'transfert_inconnu', 'fini : fermé');
  assert.strictEqual((await vset(t1, o.id, 'en_cours', 0)).error, 'transfert_inconnu', 'fini : plus modifiable');
  assert.strictEqual(Number((await db.query(`select count(*) n from vod_signals where xfer_id = $1`, [o.id])).rows[0].n), 0, 'messages effacés');

  // refus et annulation
  const o2 = await offer('p2', meta);
  assert.ok((await vset(t2, o2.id, 'refuse', 0)).ok);
  assert.strictEqual((await clist()).xfers.find(x => x.id === o2.id).status, 'refuse');
  const o3 = await offer('p2', meta);
  assert.ok((await one(`select coach_vod_cancel($1, $2) as r`, [KEY, o3.id])).ok);
  assert.ok(!(await mine(t2)).xfers.some(x => x.id === o3.id), 'annulé : disparaît chez le joueur');
  assert.strictEqual((await psend(t2, o3.id, 'ready', {})).error, 'transfert_inconnu');

  // droits : fonctions internes fermées au public
  const priv = (await db.query(`select has_function_privilege('anon', 'public._vod_put(bigint, text, text, jsonb)', 'execute') a, has_function_privilege('anon', 'public.vod_mine(text)', 'execute') b`)).rows[0];
  assert.deepStrictEqual([priv.a, priv.b], [false, true]);
  console.log('✅ Transfert direct des parties enregistrées (mise en relation, serveur) : tests OK');
})().catch(e => { console.error(e); process.exit(1); });
