// Matchups ADC par l'API Riot, de bout en bout dans l'app du coach : faux serveur Riot (listes Diamant+, parties),
// faux serveur Supabase. La collecte tourne en fond, les totaux arrivent dans la Counterpicks et dans Paramètres,
// la pause et la reprise marchent, et les totaux partent au serveur pour les joueurs.
// Usage : node tests/e2e-matchups.js <dossier de données (coaching-data.json)>
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { startFake } = require('./fake-supabase');

const DIR = '/tmp/e2e-matchups';
const NOW = Date.now();
const DAY = 86400000;

// ------------------------------------------------------------------ faux serveur Riot
// 40 joueurs Diamant+, 100 parties chacun. Une partie sur trois : Jinx contre Caitlyn ; une sur trois : Kai'Sa
// contre Ezreal ; une sur trois : Ziggs (mage) bot, qui ne compte pas.
const riot = { calls: [], tokens: new Set() };
function matchOf(id) {
  const n = Number(id.split('_').pop());
  const kind = n % 3;
  const bot = (championId, championName, teamId, win) => ({ championId, championName, teamId, win, teamPosition: 'BOTTOM' });
  const sup = (teamId, win) => ({ championId: 412, championName: 'Thresh', teamId, win, teamPosition: 'UTILITY' });
  const w = n % 5 < 3; // l'équipe 100 gagne 3 fois sur 5
  const pair = kind === 0 ? [[222, 'Jinx'], [51, 'Caitlyn']] : kind === 1 ? [[145, 'Kaisa'], [81, 'Ezreal']] : [[115, 'Ziggs'], [222, 'Jinx']];
  return {
    metadata: { matchId: id },
    info: { queueId: 420, gameCreation: NOW - (n % 25) * DAY, gameDuration: 1700, participants: [bot(pair[0][0], pair[0][1], 100, w), bot(pair[1][0], pair[1][1], 200, !w), sup(100, w), sup(200, !w)] }
  };
}
function startRiot() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://x');
      riot.calls.push(u.pathname);
      if (req.headers['x-riot-token']) riot.tokens.add(req.headers['x-riot-token']);
      const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      let m;
      if ((m = u.pathname.match(/^\/lol\/league\/v4\/(challengerleagues|grandmasterleagues|masterleagues)\/by-queue\/RANKED_SOLO_5x5$/))) {
        return send(200, { entries: m[1] === 'challengerleagues' ? Array.from({ length: 40 }, (_, i) => ({ puuid: 'p' + i })) : [] });
      }
      if (u.pathname.startsWith('/lol/league/v4/entries/RANKED_SOLO_5x5/DIAMOND/')) return send(200, []);
      if ((m = u.pathname.match(/^\/lol\/match\/v5\/matches\/by-puuid\/p(\d+)\/ids$/))) {
        const p = Number(m[1]);
        return send(200, Array.from({ length: 100 }, (_, i) => 'EUW1_' + (p * 100 + i)));
      }
      if ((m = u.pathname.match(/^\/lol\/match\/v5\/matches\/(EUW1_\d+)$/))) return send(200, matchOf(m[1]));
      return send(404, { status: { message: 'Data not found', status_code: 404 } });
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

function launch(dataDir, cloudUrl, riotUrl) {
  return new Promise(resolve => {
    const p = spawn('xvfb-run', ['-a', '-s', '-screen 0 1440x900x24', path.join(__dirname, '..', 'node_modules/.bin/electron'), path.join(__dirname, '..'), '--no-sandbox'], {
      env: Object.assign({}, process.env, { SYNC_DIR: DIR, COACHING_LOL_DATA: dataDir, COACHING_LOL_FAST: '1', COACHING_LOL_MATCHUPS: '1', COACHING_LOL_CLAUDE_DIR: path.join(DIR, 'claude'), COACHING_LOL_TEST: path.join(__dirname, 'ui-matchups.js'), COACHING_LOL_CLOUD: JSON.stringify({ url: cloudUrl, publicKey: 'cle-publique-test' }), COACHING_LOL_RIOT: riotUrl }),
      stdio: 'ignore'
    });
    p.on('exit', resolve);
  });
}

(async () => {
  fs.rmSync(DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(DIR, 'coach'), { recursive: true });
  const fake = await startFake();
  const srv = await startRiot();
  const riotUrl = 'http://127.0.0.1:' + srv.address().port;
  const TOKEN = crypto.randomBytes(32).toString('hex');
  const d = JSON.parse(fs.readFileSync(path.join(process.argv[2], 'coaching-data.json'), 'utf8'));
  for (const k of ['coachCodeEnc', 'pushTokenEnc', 'apiKey', 'apiKeyEnc', 'lastPush', 'pushError', 'matchups', 'matchupsOff']) delete d.settings[k];
  d.settings.coachCode = '4821';
  d.settings.pushToken = TOKEN;
  d.settings.apiKey = 'RGAPI-test-matchups';
  d.settings.autoSyncMinutes = 600; // pas de synchro des joueurs pendant le test
  fs.writeFileSync(path.join(DIR, 'coach', 'coaching-data.json'), JSON.stringify(d));
  await fake.db.query(`insert into push_keys (hash) values ($1)`, [crypto.createHash('sha256').update(TOKEN).digest('hex')]);

  await launch(path.join(DIR, 'coach'), fake.url, riotUrl);
  srv.close();
  const r = JSON.parse(fs.readFileSync(path.join(DIR, 'resultat-matchups.json'), 'utf8'));
  { const agg = {}; for (const c of riot.calls) { const k = c.split("/").slice(0, 6).join("/").replace(/EUW1_\d+|p\d+/g, "*"); agg[k] = (agg[k] || 0) + 1; } console.log("Appels Riot :", JSON.stringify(agg)); }
  assert.ok(!r.exception, r.exception);

  // appels Riot : listes Diamant+, listes de parties, parties ; avec la clé du coach
  assert.ok(riot.calls.includes('/lol/league/v4/challengerleagues/by-queue/RANKED_SOLO_5x5'));
  assert.ok(riot.calls.some(c => /^\/lol\/match\/v5\/matches\/by-puuid\/p\d+\/ids$/.test(c)));
  assert.deepStrictEqual([...riot.tokens], ['RGAPI-test-matchups']);
  // (les vrais numéros de partie viennent de la synchro des joueurs du jeu de données, pas de la collecte)
  const reads = riot.calls.filter(c => /^\/lol\/match\/v5\/matches\/EUW1_\d{1,4}$/.test(c));
  assert.strictEqual(new Set(reads).size, reads.length, 'chaque partie lue une seule fois, toutes régions confondues');

  // totaux : seulement les duels d'ADC, victoires de l'équipe 100 trois fois sur cinq
  const mu = r.matchups;
  assert.deepStrictEqual(Object.keys(mu.pairs).sort(), ['Caitlyn|Jinx', 'Ezreal|Kaisa'], 'Ziggs bot ne compte pas : ' + JSON.stringify(mu.pairs));
  assert.ok(mu.games >= 40 && mu.matches > mu.games, JSON.stringify({ games: mu.games, matches: mu.matches }));
  assert.deepStrictEqual(mu.regions, ['EUW', 'Corée', 'Amérique du Nord']);
  const [cw, cg] = mu.pairs['Caitlyn|Jinx'];
  assert.ok(cg > 10 && cw / cg > 0.25 && cw / cg < 0.65, 'Caitlyn (équipe 200) gagne environ 2 fois sur 5 : ' + cw + '/' + cg);

  // Paramètres : état, pause, reprise
  assert.ok(/Matchups \(Counterpicks\)/.test(r.parametres) && /En cours · aujourd'hui \d+ parties lues \(pas de limite pendant la maintenance\)/.test(r.parametres) && /0 \/ 24 fiches ADC définitives/.test(r.parametres), r.parametres);
  assert.ok(/30 derniers jours : [\d  ]+ parties \([\d  ]+ duels d'ADC[^)]*\), mis à jour/.test(r.parametres), r.parametres);
  assert.ok(/En pause : les Counterpicks gardent les derniers matchups calculés/.test(r.pause) && /Reprendre/.test(r.pause), r.pause);
  assert.strictEqual(r.arreteeVraiment, true, 'la pause arrête vraiment la collecte');
  assert.ok(/En cours/.test(r.reprise) && /Mettre en pause/.test(r.reprise), r.reprise);
  // maintenance : lancée seule (fiches ADC pas finies), bandeau chez le coach, terminée par le bouton
  assert.ok(r.maint.avant && r.maint.avant.on && r.maint.avant.since > 0, JSON.stringify(r.maint.avant));
  assert.ok(/Maintenance · synchros des joueurs, rangs et « En direct » arrêtés/.test(r.maint.bandeau) && /Terminer la maintenance/.test(r.maint.bandeau), r.maint.bandeau);
  assert.ok(/parties lues sur 60 000/.test(r.maint.apres) && /Relancer la maintenance/.test(r.maint.apres) && !/Maintenance en cours/.test(r.maint.apres), r.maint.apres);
  assert.strictEqual(r.maint.bandeauApres, false);
  assert.strictEqual(r.maint.vitesse, 60000, 'limite par jour remise');

  // Counterpicks : bandeau avec les chiffres, Jinx pas encore à 1 000 parties
  assert.deepStrictEqual(r.fiche, [], '1.6.60 : plus de textes d\'information dans les Counterpicks');
  assert.ok(/En attente : pas encore 100 parties sur deux de ses matchups \(le plus joué en a \d+\)|Provisoire/.test(r.jinx), r.jinx);
  assert.ok(/(Provisoire|En attente) · \d+ % · [\d  ]+ duels/.test(r.chargeJinx), r.chargeJinx);

  assert.ok(r.ficheOuverte && r.chargeJinx2 !== r.chargeJinx, 'la fiche ouverte se met à jour : ' + r.chargeJinx + ' → ' + r.chargeJinx2);
  // avancement de la collecte (coach, 1.6.66)
  console.log('Avancement :', JSON.stringify(r.avancement), JSON.stringify((r.avancementBot || []).slice(0, 3)));
  assert.strictEqual((r.avancement || []).length, 5);
  assert.ok(/^ADC /.test(r.avancement[3]) && /définitive/.test(r.avancement[3]) && /duels/.test(r.avancement[3]), r.avancement[3]);
  assert.ok(r.avancement.some(t => /≈ \d|Terminé|Pas de fin/.test(t)), 'fin estimée : ' + r.avancement.join(' | '));
  assert.ok((r.avancementBot || []).length >= 10 && r.avancementBot.every(t => /\d+ %/.test(t)), 'un ADC par ligne');
  // serveur : les totaux partent aux joueurs avec le reste
  const row = (await fake.db.query(`select settings from meta where id = 1`)).rows[0];
  assert.ok(row && row.settings.matchups && row.settings.matchups.pairs['Caitlyn|Jinx'], 'totaux sur le serveur : ' + JSON.stringify(row && row.settings).slice(0, 300));
  fake.close();
  console.log(JSON.stringify({ games: mu.games, matches: mu.matches, pairs: mu.pairs, parametres: r.parametres }, null, 1));
  // avancement écrit pour la notification du téléphone
  const av = JSON.parse(fs.readFileSync(path.join(DIR, 'claude', 'fiche-memoire-avancement.json'), 'utf8'));
  assert.deepStrictEqual(av.roles.map(r => r.poste), ['Top', 'Jungle', 'Mid', 'ADC', 'Support']);
  const bot = av.roles[3];
  assert.ok(bot.duels > 0 && bot.champions === 24 && bot.chargementMoyen >= 0 && bot.chargementMoyen <= 100, JSON.stringify(bot));
  assert.ok(av.parties30j > 0 && /^\d{4}-/.test(av.ecritLe), JSON.stringify(av).slice(0, 200));
  assert.ok(!/RGAPI|apiKey/i.test(JSON.stringify(av)), 'pas de clé dans le fichier');
  console.log('✅ Matchups ADC par l\'API Riot de bout en bout (collecte, pause, fiche, serveur, avancement) : OK');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
