// Audit de tous les exercices et de toutes les leçons, joués dans l'app (faux serveur Supabase) :
// le coach ouvre chaque exercice de la banque, puis le joueur fait chaque leçon, chaque interaction et chaque quiz.
// Résultat : /tmp/audit/audit-coach.json, /tmp/audit/audit-joueur.json et les captures dans /tmp/audit/captures.
// Usage : node tests/audit-exercices.js <dossier de données de départ (coaching-data.json)>
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { startFake } = require('./fake-supabase');

const DIR = '/tmp/audit';
const wait = ms => new Promise(r => setTimeout(r, ms));

function launch(phase, dataDir, url) {
  return new Promise(resolve => {
    const p = spawn('xvfb-run', ['-a', '-s', '-screen 0 1440x2400x24', path.join(__dirname, '..', 'node_modules/.bin/electron'), path.join(__dirname, '..'), '--no-sandbox'], {
      env: Object.assign({}, process.env, { PHASE: phase, SYNC_DIR: DIR, COACHING_LOL_DATA: dataDir, COACHING_LOL_FAST: '1', COACHING_LOL_TEST: path.join(__dirname, 'ui-audit.js'), COACHING_LOL_CLOUD: JSON.stringify({ url, publicKey: 'cle-publique-test' }) }),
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
  d.players[0].goals = [];
  delete d.players[0].courses;
  d.sessions = [];
  d.reports = [];
  for (const k of ['coachCodeEnc', 'pushTokenEnc', 'apiKey', 'apiKeyEnc', 'lastPush', 'pushError']) delete d.settings[k];
  d.settings.coachCode = '4821';
  d.settings.pushToken = TOKEN;
  fs.writeFileSync(path.join(DIR, 'coach', 'coaching-data.json'), JSON.stringify(d));
  await fake.db.query(`insert into push_keys (hash) values ($1)`, [crypto.createHash('sha256').update(TOKEN).digest('hex')]);

  await launch('coach', path.join(DIR, 'coach'), fake.url);
  const t0 = Date.now();
  while (!(await fake.db.query(`select 1 from players`)).rows.length) {
    if (Date.now() - t0 > 60000) throw new Error('données du coach jamais envoyées au serveur');
    await wait(500);
  }
  await launch('joueur', path.join(DIR, 'joueur'), fake.url);
  fake.close();
  const rc = JSON.parse(fs.readFileSync(path.join(DIR, 'audit-coach.json'), 'utf8'));
  const rj = JSON.parse(fs.readFileSync(path.join(DIR, 'audit-joueur.json'), 'utf8'));
  console.log(JSON.stringify({ exceptionCoach: rc.exception || null, exceptionJoueur: rj.exception || null, banque: rc.banque.length, cours: rj.cours.length, problemes: rc.problemes.concat(rj.problemes) }, null, 1));
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
