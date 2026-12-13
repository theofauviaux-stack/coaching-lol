// Test de bout en bout de l'écran du joueur en direct (1.6.77) : faux serveur Supabase + faux client LoL
// en partie personnalisée + app du joueur (qui filme son écran) + app du coach (qui reçoit l'image en WebRTC).
// Usage : node tests/e2e-pov.js <dossier de données de départ (coaching-data.json)>  (nécessite xvfb-run)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { startFake } = require('./fake-supabase');

const DIR = '/tmp/e2e-pov';
function launch(phase, dataDir, url, lcu) {
  return new Promise(resolve => {
    const p = spawn('xvfb-run', ['-a', '-s', '-screen 0 1440x900x24', path.join(__dirname, '..', 'node_modules/.bin/electron'), path.join(__dirname, '..'), '--no-sandbox'], {
      env: Object.assign({}, process.env, { PHASE: phase, SYNC_DIR: DIR, COACHING_LOL_DATA: dataDir, COACHING_LOL_FAST: '1', COACHING_LOL_TEST: path.join(__dirname, 'ui-pov.js'), COACHING_LOL_CLOUD: JSON.stringify({ url, publicKey: 'cle-publique-test' }), COACHING_LOL_LCU: lcu || '' }),
      stdio: 'ignore'
    });
    p.on('exit', resolve);
  });
}

(async () => {
  fs.rmSync(DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(DIR, 'coach'), { recursive: true });
  fs.mkdirSync(path.join(DIR, 'joueur'), { recursive: true });
  const fake = await startFake();
  const TOKEN = crypto.randomBytes(32).toString('hex');
  const d = JSON.parse(fs.readFileSync(path.join(process.argv[2], 'coaching-data.json'), 'utf8'));
  d.players = d.players.filter(p => p.riotId === 'secretalmasty#EUW');
  d.players[0].code = '7391';
  for (const k of ['coachCodeEnc', 'pushTokenEnc', 'apiKey', 'apiKeyEnc', 'lastPush', 'pushError']) delete d.settings[k];
  d.settings.coachCode = '4821';
  d.settings.pushToken = TOKEN;
  fs.writeFileSync(path.join(DIR, 'coach', 'coaching-data.json'), JSON.stringify(d));
  await fake.db.query(`insert into push_keys (hash) values ($1)`, [crypto.createHash('sha256').update(TOKEN).digest('hex')]);
  const champKeys = d.settings.champKeys || {};
  const leeKey = Object.keys(champKeys).find(k => champKeys[k] === 'LeeSin') || '64';
  // faux client LoL du joueur : partie personnalisée en cours, Lee Sin
  const lcu = http.createServer((req, res) => {
    const send = (c, b) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); };
    if (req.url === '/lol-gameflow/v1/gameflow-phase') return send(200, 'InProgress');
    if (req.url === '/lol-gameflow/v1/session') return send(200, { phase: 'InProgress', map: { gameMode: 'CLASSIC' }, gameData: { gameId: 4242, isCustomGame: true, queue: { id: -1, gameMode: 'CLASSIC' }, teamOne: [{ puuid: 'moi', championId: Number(leeKey) }], teamTwo: [{ puuid: 'lui', championId: 103 }], playerChampionSelections: [{ puuid: 'moi', championId: Number(leeKey) }] } });
    if (req.url === '/lol-summoner/v1/current-summoner') return send(200, { puuid: 'moi', gameName: 'secretalmasty', tagLine: 'EUW' });
    send(404, { message: 'absent' });
  });
  await new Promise(r => lcu.listen(0, '127.0.0.1', r));
  const lcuUrl = 'http://127.0.0.1:' + lcu.address().port;

  // les deux apps en même temps (deux ordinateurs)
  await Promise.all([launch('coach', path.join(DIR, 'coach'), fake.url), launch('joueur', path.join(DIR, 'joueur'), fake.url, lcuUrl)]);
  const rc = JSON.parse(fs.readFileSync(path.join(DIR, 'resultat-coach.json'), 'utf8'));
  const rj = JSON.parse(fs.readFileSync(path.join(DIR, 'resultat-joueur.json'), 'utf8'));
  console.log('Coach :', JSON.stringify(rc));
  console.log('Joueur :', JSON.stringify(rj));
  assert.ok(!rc.exception, rc.exception);
  assert.ok(!rj.exception, rj.exception);
  assert.ok(/secretalmasty/.test(rc.carte) && /Lee Sin/.test(rc.carte) && /EN PARTIE/.test(rc.carte), 'carte du joueur en partie : ' + rc.carte);
  assert.strictEqual(rc.titre, 'Écran de secretalmasty');
  assert.ok(rc.video.apres.w > 0 && rc.video.apres.h > 0, 'image reçue : ' + JSON.stringify(rc.video));
  assert.ok(rc.video.apres.t > rc.video.avant.t, 'l\'image avance (vidéo en direct)');
  assert.ok(rc.video.avant.live, 'badge « EN DIRECT »');
  assert.ok(/Tu regardes/.test(rc.boutonApres));
  assert.ok(/Ton coach regarde ton écran/.test(rj.bandeau));
  assert.ok(rj.apresCoupure && rj.coupe && rj.reprendre);
  assert.ok(/coupé le partage/.test(rc.msgCoupe), 'le coach voit que le joueur a coupé : ' + rc.msgCoupe);
  const left = (await fake.db.query(`select live from pov_live`)).rows;
  assert.deepStrictEqual(left.map(r => r.live), [false], 'partage coupé : plus en direct');
  lcu.close();
  fake.close();
  console.log('✅ Écran du joueur en direct (deux apps, image en WebRTC) : OK');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
