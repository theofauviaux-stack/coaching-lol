// Écran en direct en SoloQ (1.6.79) : sans l'accord « Aussi en SoloQ » du joueur, rien ne part ; avec, le coach le voit
// (marqué SoloQ), comme en partie perso. Usage : node tests/e2e-pov-soloq.js <dossier de données de départ>  (xvfb-run)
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
(async () => {
  fs.rmSync(DIR, { recursive: true, force: true });
  for (const d of ['coach', 'joueur']) fs.mkdirSync(path.join(DIR, d), { recursive: true });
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
  // faux client LoL : classée Solo/Duo (file 420) en cours
  const t0 = Date.now();
  let phase = 'InProgress';
  // réglages du jeu du joueur : « Plein écran »
  const cfg = path.join(DIR, 'game.cfg');
  fs.writeFileSync(cfg, '[FloatingText]\r\nDamage_Enabled=1\r\n\r\n[General]\r\nEnableReplayApi=1\r\nWindowMode=0\r\nWidth=1920\r\n\r\n[HUD]\r\nGlobalScale=0.2800\r\n');
  const srv = http.createServer((req, res) => {
    const send = (c, b) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); };
    if (req.url.startsWith('/__phase')) { phase = new URL(req.url, 'http://x').searchParams.get('p'); return send(200, { ok: true }); }
    if (req.url === '/lol-gameflow/v1/gameflow-phase') return send(200, phase);
    if (req.url === '/lol-gameflow/v1/session') return send(200, { phase: 'InProgress', map: { gameMode: 'CLASSIC' }, gameData: { gameId: 5555, isCustomGame: false, queue: { id: 420, gameMode: 'CLASSIC', type: 'RANKED_SOLO_5x5' }, teamOne: [{ puuid: 'moiC', championId: 103 }], teamTwo: [{ puuid: 'x', championId: 64 }], playerChampionSelections: [{ puuid: 'moiC', championId: 103 }] } });
    if (req.url === '/lol-summoner/v1/current-summoner') return send(200, { puuid: 'moiC' });
    if (req.url === '/liveclientdata/gamestats') return send(200, { gameTime: 600 + (Date.now() - t0) / 1000 });
    send(404, { message: 'absent' });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const lol = 'http://127.0.0.1:' + srv.address().port;
  await Promise.all([
    launch('coach-soloq', path.join(DIR, 'coach'), fake.url),
    launch('joueur-soloq', path.join(DIR, 'joueur'), fake.url, { COACHING_LOL_LCU: lol, COACHING_LOL_REPLAY: lol, COACHING_LOL_POV_FORCE_BLACK: '1', COACHING_LOL_GAMECFG: cfg })
  ]);
  const R = n => JSON.parse(fs.readFileSync(path.join(DIR, 'resultat-' + n + '.json'), 'utf8'));
  const rc = R('coach-soloq'), rj = R('joueur-soloq');
  console.log('Coach :', JSON.stringify(rc));
  console.log('Joueur :', JSON.stringify(rj));
  for (const r of [rc, rj]) assert.ok(!r.exception, r.phase + ' : ' + r.exception);
  assert.deepStrictEqual(rj.sansAccord, { live: false, ranked: false, option: true }, 'partage activé mais pas « Aussi en SoloQ » : rien ne part en classée');
  assert.strictEqual(rc.avant, 0, 'le coach ne voit rien sans son accord');
  assert.ok(/SoloQ/.test(rj.avecAccord) && /Jamais en normale/.test(rj.avecAccord), 'texte du joueur : ' + rj.avecAccord);
  assert.ok(/SoloQ/.test(rc.carte) && /SoloQ/.test(rc.titre), 'carte du coach : ' + rc.carte + ' / ' + rc.titre);
  assert.ok(rc.tuile.length === 1 && /SoloQ/.test(rc.tuile[0].sub) && rc.tuile[0].w > 0 && rc.tuile[0].clock >= 600, 'écran reçu : ' + JSON.stringify(rc.tuile));
  assert.ok(rc.bascule && rc.bascule.sawBlack && rc.bascule.src === 'screen', 'fenêtre noire : message puis écran entier : ' + JSON.stringify(rc.bascule) + ' ' + rc.msgNoir);
  assert.ok(/Image noire/.test(rc.msgNoir), 'message au coach : ' + rc.msgNoir);
  assert.ok(rc.apresBascule.ct2 > rc.apresBascule.ct1 + 1, 'l\'image continue après la bascule (même liaison) : ' + JSON.stringify(rc.apresBascule));
  assert.ok(/tout son écran/.test(rc.apresBascule.toast) || rc.apresBascule.toast === '', 'annonce : ' + rc.apresBascule.toast);
  assert.ok(rc.reconnexion && rc.reconnexion.ct2 > rc.reconnexion.ct1 + 0.5, 'reconnexion automatique : ' + JSON.stringify(rc.reconnexion));
  assert.ok(/Plein écran/.test(rj.wmAvert) && /Sans bordure/.test(rj.wmAvert), 'joueur averti : ' + rj.wmAvert);
  assert.strictEqual(rj.cfgPendant, 'WindowMode=0', 'en partie : fichier du jeu inchangé');
  assert.strictEqual(rj.wmEnPartie, 'refus', 'en partie : renvoyé aux réglages du jeu');
  assert.ok(/WindowMode=2/.test(rj.cfgApres) && /Damage_Enabled=1/.test(rj.cfgApres) && /GlobalScale=0.2800/.test(rj.cfgApres) && /\r\n/.test(rj.cfgApres), 'hors partie : Sans bordure, le reste intact : ' + JSON.stringify(rj.cfgApres));
  assert.ok(rj.sauvegarde, 'copie de sauvegarde');
  assert.ok(/Sans bordure/.test(rj.wmOk), 'confirmé au joueur : ' + rj.wmOk);
  assert.ok(/Tout activer/.test(rj.toutAvant) && /Discord/.test(rj.toutAvant), 'bouton unique : ' + rj.toutAvant);
  assert.ok(/Tout est activé/.test(rj.toutActive) && /Tout couper/.test(rj.toutActive), 'tout activé : ' + rj.toutActive);
  assert.deepStrictEqual(rj.interrupteurs, [true, true, true, true], 'SoloQ, Flex, 5v5 classée et son cochés d\'un coup');
  assert.ok(rj.toutCoupe, 'tout coupé d\'un clic');
  assert.ok(/Plein écran/.test(rc.etiquette), 'le coach voit « Plein écran » sur la carte : ' + rc.etiquette);
  srv.close();
  fake.close();
  console.log('✅ Écran en direct en SoloQ (accord séparé du joueur) : OK');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
