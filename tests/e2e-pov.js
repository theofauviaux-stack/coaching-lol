// Test de bout en bout des écrans en direct (1.6.77, 1.6.78) : faux serveur Supabase, deux faux clients LoL dans la
// même partie perso (même identifiant de partie, chrono du jeu), deux apps de joueurs qui filment leur écran, l'app du
// coach : mosaïque, qualité selon la taille, note au chrono, replay 30 s, enregistrement sur disque, relecture
// synchronisée, envoi au joueur d'ordinateur à ordinateur.
// Usage : node tests/e2e-pov.js <dossier de données de départ (coaching-data.json)>  (nécessite xvfb-run)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { startFake } = require('./fake-supabase');

const DIR = '/tmp/e2e-pov';
function launch(phase, dataDir, url, extra) {
  return new Promise(resolve => {
    const p = spawn('xvfb-run', ['-a', '-s', '-screen 0 1440x900x24', path.join(__dirname, '..', 'node_modules/.bin/electron'), path.join(__dirname, '..'), '--no-sandbox'], {
      env: Object.assign({}, process.env, { PHASE: phase, SYNC_DIR: DIR, COACHING_LOL_DATA: dataDir, COACHING_LOL_FAST: '1', COACHING_LOL_TEST: path.join(__dirname, 'ui-pov.js'), COACHING_LOL_CLOUD: JSON.stringify({ url, publicKey: 'cle-publique-test' }), COACHING_LOL_VOD: path.join(dataDir, 'directs') }, extra || {}),
      stdio: 'ignore'
    });
    p.on('exit', resolve);
  });
}
// faux client LoL (et API du jeu) d'un joueur, en partie perso 5v5 n° 4242
function fakeLol(puuid, championId) {
  const t0 = Date.now();
  const srv = http.createServer((req, res) => {
    const send = (c, b) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); };
    const team = (p, ids) => ids.map((c, i) => ({ puuid: i === 0 ? p : p + i, championId: c }));
    if (req.url === '/lol-gameflow/v1/gameflow-phase') return send(200, 'InProgress');
    if (req.url === '/lol-gameflow/v1/session') return send(200, { phase: 'InProgress', map: { gameMode: 'CLASSIC' }, gameData: { gameId: 4242, isCustomGame: true, queue: { id: -1, gameMode: 'CLASSIC' }, teamOne: team(puuid, [championId, 86, 1, 22, 412]), teamTwo: team('x', [122, 64, 51, 53, 99]), playerChampionSelections: [{ puuid, championId }] } });
    if (req.url === '/lol-summoner/v1/current-summoner') return send(200, { puuid });
    if (req.url === '/liveclientdata/gamestats') return send(200, { gameTime: 300 + (Date.now() - t0) / 1000, gameMode: 'CLASSIC' });
    send(404, { message: 'absent' });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, url: 'http://127.0.0.1:' + srv.address().port })));
}

(async () => {
  fs.rmSync(DIR, { recursive: true, force: true });
  for (const d of ['coach', 'joueurA', 'joueurB']) fs.mkdirSync(path.join(DIR, d), { recursive: true });
  const fake = await startFake();
  const TOKEN = crypto.randomBytes(32).toString('hex');
  const d = JSON.parse(fs.readFileSync(path.join(process.argv[2], 'coaching-data.json'), 'utf8'));
  d.players = d.players.filter(p => ['secretalmasty#EUW', 'Test#EUW'].includes(p.riotId));
  d.players.find(p => p.riotId === 'secretalmasty#EUW').code = '7391';
  d.players.find(p => p.riotId === 'Test#EUW').code = '7392';
  for (const k of ['coachCodeEnc', 'pushTokenEnc', 'apiKey', 'apiKeyEnc', 'lastPush', 'pushError']) delete d.settings[k];
  d.settings.coachCode = '4821';
  d.settings.pushToken = TOKEN;
  fs.writeFileSync(path.join(DIR, 'coach', 'coaching-data.json'), JSON.stringify(d));
  await fake.db.query(`insert into push_keys (hash) values ($1)`, [crypto.createHash('sha256').update(TOKEN).digest('hex')]);
  const keys = d.settings.champKeys || {};
  const key = n => Number(Object.keys(keys).find(k => keys[k] === n)) || 0;
  const lolA = await fakeLol('moiA', key('LeeSin') || 64);
  const lolB = await fakeLol('moiB', key('Ahri') || 103);

  // app mobile du coach (1.6.86) : le site, branché sur le faux serveur ; pros en direct envoyés « par le Mac »
  require('child_process').execFileSync(process.execPath, [path.join(__dirname, '..', 'tools', 'build-mobile.js'), path.join(DIR, 'site'), fake.url, 'test']);
  (async () => {
    for (let i = 0; i < 200; i++) {
      const n = (await fake.db.query(`select id from players`)).rows;
      if (n.length) {
        const pro = (id, team, short, role, c, champion) => ({ puuid: 'pu-' + id, teamId: 100, championId: c, champion, gameName: id, tagLine: 'EUW', pro: { id, team, short, lg: 'LEC', role } });
        const foe = (k, c, champion) => ({ puuid: 'en-' + k, teamId: 200, championId: c, champion, gameName: 'Joueur' + k, tagLine: 'EUW' });
        const view = { at: Date.now(), n: { Jungle: 3 }, regions: ['EUW'], live: [{ id: 'Elyoya', login: 'elyoya' }], games: [{ gameId: 777, platformId: 'EUW1', reg: 'EUW', startTime: Date.now() - 1102e3, length: 0, fetchedAt: Date.now(), teamId: 100,
          allies: [pro('Canna', 'Karmine Corp', 'KC', 'Top', 150, 'Gnar'), pro('Elyoya', 'Movistar KOI', 'MKOI', 'Jungle', 254, 'Vi'), { puuid: 'm', teamId: 100, championId: 268, champion: 'Azir', gameName: 'Mid', tagLine: 'EUW' }, { puuid: 'a', teamId: 100, championId: 110, champion: 'Varus', gameName: 'Adc', tagLine: 'EUW' }, { puuid: 's', teamId: 100, championId: 497, champion: 'Rakan', gameName: 'Sup', tagLine: 'EUW' }],
          enemies: [foe(1, 68, 'Rumble'), foe(2, 5, 'XinZhao'), foe(3, 61, 'Orianna'), foe(4, 145, 'Kaisa'), foe(5, 111, 'Nautilus')], bans: { allies: [], enemies: [] } }] };
        await fake.db.query(`select coach_moments_push($1, $2)`, [TOKEN, JSON.stringify([{ playerId: n[0].id, matchId: 'pros-en-direct', date: Date.now(), data: view }])]);
        return;
      }
      await new Promise(r => setTimeout(r, 500));
    }
  })().catch(() => {});

  const t0 = Date.now();
  await Promise.all([
    launch('coach', path.join(DIR, 'coach'), fake.url, { COACHING_LOL_MOBILE_SITE: path.join(DIR, 'site'), COACHING_LOL_FAKE_API: fake.url }),
    launch('joueurA', path.join(DIR, 'joueurA'), fake.url, { COACHING_LOL_LCU: lolA.url, COACHING_LOL_REPLAY: lolA.url, COACHING_LOL_FAKE_MIC: '1' }),
    launch('joueurB', path.join(DIR, 'joueurB'), fake.url, { COACHING_LOL_LCU: lolB.url, COACHING_LOL_REPLAY: lolB.url })
  ]);
  const R = n => JSON.parse(fs.readFileSync(path.join(DIR, 'resultat-' + n + '.json'), 'utf8'));
  const rc = R('coach'), ra = R('joueurA'), rb = R('joueurB');
  console.log('Durée :', Math.round((Date.now() - t0) / 1000), 's');
  console.log('Coach :', JSON.stringify(rc));
  console.log('Joueur A :', JSON.stringify(ra));
  console.log('Joueur B :', JSON.stringify(rb));
  for (const r of [rc, ra, rb]) assert.ok(!r.exception, r.phase + ' : ' + r.exception);
  assert.ok(/Même partie · 2/.test(rc.groupe), 'regroupés par partie : ' + rc.groupe);
  assert.strictEqual(rc.mosaique.length, 2);
  for (const t of rc.mosaique) { assert.ok(t.w > 0 && t.clock >= 300, 'image et chrono du jeu : ' + JSON.stringify(t)); assert.strictEqual(t.codec.toUpperCase(), 'H264', 'H.264 en premier'); }
  const b = rc.mosaique.find(t => t.name === 'Test');
  assert.ok(b.audio && b.audio.on === false, 'son demandé mais impossible sur ce système de test : l\'image part quand même');
  const a = rc.mosaique.find(t => t.name === 'secretalmasty');
  assert.ok(a.audio && a.audio.on && a.audio.mic, 'voix du joueur A (micro) envoyée : ' + JSON.stringify(a.audio));
  assert.ok(rc.voix && rc.voix.max > 0.01, 'voix du joueur A entendue chez le coach : ' + JSON.stringify(rc.voix));
  assert.ok(/voix/.test(rc.voix.q), 'ligne de qualité : ' + rc.voix.q);
  // app mobile du coach (1.6.86) : relié par le code du Mac, il prend l'écran du joueur A, note, pros en direct
  const T = rc.tel;
  assert.ok(T && /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(T.code), 'code du Mac : ' + JSON.stringify(T && T.code));
  assert.ok(T.qr, 'QR code affiché');
  assert.deepStrictEqual(T.liste.sort(), ['Test', 'secretalmasty'], 'les deux joueurs en direct sur le téléphone');
  assert.ok(T.image.w > 0 && T.image.t > 1, 'image du joueur A sur le téléphone : ' + JSON.stringify(T.image));
  assert.ok(T.pris, 'l\'app Mac voit que le téléphone a pris la main sur le joueur A');
  assert.ok(T.noteMac, 'note du téléphone rangée dans l\'app Mac : ' + JSON.stringify(T.notesMac));
  assert.ok(/Elyoya/.test(T.pros) && /Movistar KOI/.test(T.pros) && /Voir son stream/.test(T.pros), 'pros en direct sur le téléphone : ' + T.pros);
  assert.deepStrictEqual(T.telephones, ['iPhone'], 'téléphone listé dans Paramètres › Téléphone');
  const [fa, fb] = rc.focus;
  assert.ok(fa.big && !fb.big && fa.level === 'high' && fb.level === 'low' && fa.h > fb.h, 'qualité selon la taille : ' + JSON.stringify(rc.focus));
  assert.ok(/H\.264/.test(fa.q), 'ligne de qualité : ' + fa.q);
  assert.ok(rc.note.text === 'Push trop tard avant le dragon' && rc.note.t >= 300 && !rc.note.approx && rc.note.playerId === d.players.find(p => p.riotId === 'secretalmasty#EUW').id, 'note au chrono du jeu, sur le joueur agrandi : ' + JSON.stringify(rc.note));
  assert.ok(rc.replay.total >= 5 && rc.replay.t > 0.5, 'replay : ' + JSON.stringify(rc.replay));
  assert.ok(/enregistrée/.test(rc.toastRec));
  // fichiers sur le disque du coach
  const vroot = path.join(DIR, 'coach', 'directs');
  const vdirs = fs.readdirSync(vroot);
  assert.strictEqual(vdirs.length, 1);
  const meta = JSON.parse(fs.readFileSync(path.join(vroot, vdirs[0], 'partie.json'), 'utf8'));
  assert.strictEqual(meta.gameId, '4242');
  assert.strictEqual(meta.parts.length, 2, 'un fichier par joueur');
  for (const p of meta.parts) assert.ok(fs.statSync(path.join(vroot, vdirs[0], p.file)).size > 50000 && p.wallEnd > p.wallStart, 'vidéo écrite : ' + p.file);
  assert.ok(meta.clock.length >= 1 && meta.notes.length === 2, 'chrono et notes avec la partie (la note du Mac et celle du téléphone)');
  // relecture synchronisée
  assert.ok(rc.vod.span >= 5 && rc.vod.g >= 2, 'lecture : ' + JSON.stringify(rc.vod));
  for (const t of rc.vod.tiles) assert.ok(t.w > 0 && Math.abs(t.ct - t.want) < 0.8, 'écrans synchronisés : ' + JSON.stringify(rc.vod.tiles));
  assert.strictEqual(rc.vod.notes, 2);
  assert.ok(Math.abs(rc.vodSeek - 1) < 0.3, 'saut dans la partie : ' + rc.vodSeek);
  // transfert au joueur A : son écran seulement, intact
  assert.deepStrictEqual(rc.xferCoach, [['secretalmasty', 'fini']]);
  assert.strictEqual(ra.recu.length, 1);
  assert.deepStrictEqual(ra.recu[0].players, ['secretalmasty'], 'son écran seulement');
  assert.strictEqual(ra.recu[0].notes, 2, 'avec les notes du coach (Mac et téléphone)');
  const mine = meta.parts.find(p => p.playerId === d.players.find(p => p.riotId === 'secretalmasty#EUW').id);
  const rroot = path.join(DIR, 'joueurA', 'directs');
  const rdir = fs.readdirSync(rroot)[0];
  const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  assert.strictEqual(sha(path.join(rroot, rdir, mine.file)), sha(path.join(vroot, vdirs[0], mine.file)), 'fichier identique à celui du coach');
  assert.ok(ra.vodJoueur.ct > 0.5 && ra.vodJoueur.w > 0 && ra.vodJoueur.notes[0] === 'Push trop tard avant le dragon' && !ra.vodJoueur.moment, 'le joueur revoit sa partie avec la note (sans en ajouter) : ' + JSON.stringify(ra.vodJoueur));
  // rien de lourd sur le serveur : seulement la proposition et la mise en relation
  const big = (await fake.db.query(`select max(length(meta::text)) m from vod_xfer`)).rows[0].m;
  assert.ok(big < 20000, 'proposition légère : ' + big);
  lolA.srv.close(); lolB.srv.close();
  fake.close();
  console.log('✅ Écrans en direct : mosaïque, qualité, notes, replay, enregistrement, multi-VOD, transfert direct : OK');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
