// Exercices en jeu de bout en bout : faux serveur Supabase, faux client LoL (salon practice tool, sélection,
// partie) et fausse API de la partie (temps de jeu accéléré). Le joueur lance « Farm 10 minutes » puis
// « Esquive à deux » ; la note s'affiche à côté du jeu ; les résultats partent au serveur ; la fiche se remplit ;
// le coach voit les résultats. Usage : node tests/e2e-entrainement.js <dossier de données (coaching-data.json)>
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { startFake } = require('./fake-supabase');

const DIR = '/tmp/e2e-entrainement';
const wait = ms => new Promise(r => setTimeout(r, ms));
const waitFile = async (name, ms = 120000) => { const t = Date.now(); while (!fs.existsSync(path.join(DIR, name))) { if (Date.now() - t > ms) throw new Error('attente ' + name); await wait(200); } };
const SPEED = 40; // secondes de jeu par seconde réelle

// ------------------------------------------------------------------ faux client LoL + fausse partie
const lol = { phase: 'None', lobby: null, closed: false, calls: [], game: null };
function startGame(kind) { lol.game = { kind, t0: Date.now(), ended: false }; }
function gameTime() { return lol.game ? (Date.now() - lol.game.t0) / 1000 * SPEED + 1 : 0; }
function snapshot() {
  const t = gameTime();
  const g = lol.game;
  let cs = 0, hp = 1000;
  if (g.kind === 'farm') cs = Math.max(0, Math.floor(Math.floor(9.4 * (t / 60 - 1)) / 10) * 10);
  if (g.kind === 'esquive') {
    // duel de cartes : touché à 0:40 (avant le départ, pas compté), puis à 1:15, 1:40 et 2:10 (carte du milieu :
    // annulée avec le bouton), puis à 2:40 : perdu à la 3e touche qui compte
    hp = 1000 - 150 * [40, 75, 100, 130, 160].filter(x => t >= x).length;
  }
  return {
    gameData: { gameMode: 'PRACTICETOOL', gameTime: t, mapNumber: 11 },
    activePlayer: { riotId: 'secretalmasty#EUW', riotIdGameName: 'secretalmasty', level: 3, currentGold: 500, championStats: { currentHealth: hp, maxHealth: 1000 } },
    allPlayers: [{ riotId: 'secretalmasty#EUW', riotIdGameName: 'secretalmasty', championName: g.kind === 'esquive' ? 'Twisted Fate' : 'Ahri', team: 'ORDER', scores: { creepScore: cs, kills: 0, deaths: 0, assists: 0 } }]
      .concat(g.kind === 'esquive' ? [{ riotId: 'Partenaire#EUW', riotIdGameName: 'Partenaire', championName: 'Twisted Fate', team: 'CHAOS', scores: { creepScore: 0, kills: 0, deaths: 0, assists: 0 } }] : []),
    events: { Events: [] }
  };
}
// faux journaux de partie de LoL (Logs/GameLogs) : une partie de secretalmasty sur Jinx skin 5 (un chroma de la Jinx pyrotechnicienne, skin 2), et un inconnu
function gameLogs() {
  const d = path.join(DIR, 'gamelogs', '2026-12-06T10-00-00');
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, '2026-12-06T10-00-00_r3dlog.txt'), [
    '000000.024| ALWAYS|   CFG| Command Line:  "1.2.3.4 7464 x 1" "-Product=LoL" "-GameID=7654004"',
    "000008.291| ALWAYS|  ROST| CONNECTION READY | TeamOrder 0) 'SecretAlmasty#EUW' **LOCAL** - Champion(Jinx) SkinID(5) TeamBuilderRole(NONE) PUUID() ConnectionState(Connected)",
    "000008.291| ALWAYS|  ROST| CONNECTION READY | TeamChaos 0) 'Autre#EUW' - Champion(Ahri) SkinID(2) TeamBuilderRole(NONE) PUUID() ConnectionState(Connected)"].join('\n'));
  return path.join(DIR, 'gamelogs');
}
function startLol() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      let body = '';
      req.on('data', c => { body += c; });
      req.on('end', () => {
        const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(obj === undefined ? '' : JSON.stringify(obj)); };
        const url = req.url;
        lol.calls.push(req.method + ' ' + url);
        // commandes du scénario
        if (url === '/__ferme') { lol.closed = true; return send(200, {}); }
        if (url === '/__ouvre') { lol.closed = false; return send(200, {}); }
        if (url === '/__en-partie') { lol.phase = 'InProgress'; return send(200, {}); }
        if (url === '/__repos') { lol.phase = 'None'; lol.game = null; lol.lobby = null; lol.ranked = false; return send(200, {}); }
        // partie classée (skins joués, 1.6.59) : sélection sur Kai'Sa (skin 1), puis partie 7654321
        if (url === '/__classee') { lol.phase = 'ChampSelect'; lol.ranked = true; return send(200, {}); }
        if (url === '/__classee-partie') { lol.phase = 'InProgress'; lol.ranked = true; return send(200, {}); }
        if (url === '/__partenaire') { if (lol.lobby) { const p = { gameName: 'Partenaire', tagLine: 'EUW' }; lol.lobby.members.push(p); lol.lobby.gameConfig.customTeam100.push(p); } return send(200, {}); }
        if (url === '/__equipe') { if (lol.lobby) { const g = lol.lobby.gameConfig; g.customTeam200 = g.customTeam100.filter(m => m.gameName === 'Partenaire'); g.customTeam100 = g.customTeam100.filter(m => m.gameName !== 'Partenaire'); } return send(200, {}); }
        if (url === '/__temps') return send(200, { t: lol.game ? gameTime() : 0 });
        if (url === '/__fin') { if (lol.game) lol.game.ended = true; lol.phase = 'EndOfGame'; return send(200, {}); }
        if (url === '/__etat') return send(200, { phase: lol.phase, lobby: lol.lobby, t: gameTime(), calls: lol.calls });
        // fausse API de la partie (port 2999)
        if (url.startsWith('/liveclientdata/allgamedata')) {
          if (!lol.game || lol.game.ended || lol.phase !== 'InProgress') return send(404, { errorCode: 'RESOURCE_NOT_FOUND' });
          return send(200, snapshot());
        }
        // faux client LoL
        if (lol.closed) { req.socket.destroy(); return; }
        if (url === '/lol-gameflow/v1/gameflow-phase') return send(200, lol.phase);
        if (url === '/lol-summoner/v1/current-summoner') return send(200, { gameName: 'secretalmasty', tagLine: 'EUW', puuid: 'LCU-PUUID' });
        if (url === '/lol-summoner/v1/current-summoner/summoner-profile') return send(200, { backgroundSkinId: 222003, backgroundSkinAugments: '' });
        if (url === '/lol-champ-select/v1/session') return lol.ranked && lol.phase === 'ChampSelect' ? send(200, { localPlayerCellId: 3, myTeam: [{ cellId: 2, championId: 412, selectedSkinId: 412000, assignedPosition: 'utility' }, { cellId: 3, championId: 145, selectedSkinId: 145001, assignedPosition: 'bottom' }], theirTeam: [{ cellId: 7, championId: 21 }, { cellId: 8, championId: 0 }], actions: [[{ actorCellId: 2, type: 'pick', championId: 412, completed: true }, { actorCellId: 7, type: 'pick', championId: 21, completed: true }], [{ actorCellId: 3, type: 'pick', championId: 145, completed: false }]], bans: { myTeamBans: [222], theirTeamBans: [] }, timer: { phase: 'BAN_PICK' } }) : send(404, { message: 'NO_ACTIVE_DELEGATE' });
        if (url === '/lol-gameflow/v1/session') return lol.ranked && lol.phase === 'InProgress' ? send(200, { phase: 'InProgress', map: { gameMode: 'CLASSIC' }, gameData: { gameId: 7654321, queue: { id: 420, gameMode: 'CLASSIC' }, playerChampionSelections: [{ championId: 412, selectedSkinIndex: 0, puuid: 'AUTRE' }, { championId: 145, selectedSkinIndex: 1, puuid: 'LCU-PUUID' }] } }) : send(200, { phase: lol.phase, gameData: {} });
        // comme le vrai client depuis 26.22 : sans le queueId de la file practice tool, 500 INVALID_LOBBY
        if (url === '/lol-game-queues/v1/queues') return send(200, [{ id: 420, gameMode: 'CLASSIC', mapId: 11 }, { id: 3140, gameMode: 'PRACTICETOOL', mapId: 11, queueAvailability: 'Available', gameTypeConfig: { id: 19 } }]);
        if (url === '/lol-lobby/v2/lobby' && req.method === 'POST' && JSON.parse(body || '{}').queueId !== 3140) return send(500, { errorCode: 'RPC_ERROR', httpStatus: 500, message: 'INVALID_LOBBY' });
        if (url === '/lol-lobby/v2/lobby' && req.method === 'POST') {
          lol.lobbyBody = JSON.parse(body || '{}');
          const moi = { gameName: 'secretalmasty', tagLine: 'EUW' };
          lol.lobby = { gameConfig: { gameMode: lol.lobbyBody.customGameLobby.configuration.gameMode, customTeam100: [moi], customTeam200: [] }, members: [moi] };
          lol.phase = 'Lobby';
          return send(200, lol.lobby);
        }
        if (url === '/lol-lobby/v2/lobby' && req.method === 'GET') return lol.lobby ? send(200, lol.lobby) : send(404, { message: 'LOBBY_NOT_FOUND' });
        if (url === '/lol-lobby/v1/lobby/custom/start-champ-select' && req.method === 'POST') {
          if (!lol.lobby) return send(404, {});
          lol.phase = 'ChampSelect';
          const kind = /Duel de cartes/.test(lol.lobbyBody.customGameLobby.lobbyName) ? 'esquive' : 'farm';
          setTimeout(() => { lol.phase = 'InProgress'; setTimeout(() => startGame(kind), 600); }, 900);
          return send(204);
        }
        return send(404, {});
      });
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

// streams des pros de test (1.6.68) : 2 supports, 1 mid, 1 ADC en live
function streamsFile() {
  const f = path.join(DIR, 'streams-test.json');
  const t = Date.now();
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ at: t, n: 44, live: [
    { id: 'Busio', team: 'KC', league: 'LEC', role: 'Support', login: 'busiolol', since: t - 600e3 },
    { id: 'Send0o', team: 'G2', league: 'LEC', role: 'Top', login: 'send0o', since: t - 900e3 },
    { id: 'BrokenBlade', team: 'MKOI', league: 'LEC', role: 'Top', login: 'brokenblade', since: t - 1200e3 },
    { id: 'Hans Sama', team: 'G2', league: 'LEC', role: 'ADC', login: 'hanssama', since: t - 1500e3 },
    { id: 'Caps', team: 'G2', league: 'LEC', role: 'Mid', login: 'caps', since: t - 1800e3 }], logos: {'KC': 'https://static.wikia.nocookie.net/lolesports_gamepedia_en/images/2/2d/Karmine_Corplogo_square.png/revision/latest/scale-to-width-down/64?cb=20260110072726', 'G2': 'https://static.wikia.nocookie.net/lolesports_gamepedia_en/images/7/77/G2_Esportslogo_square.png/revision/latest/scale-to-width-down/64?cb=20210810013355', 'MKOI': 'https://static.wikia.nocookie.net/lolesports_gamepedia_en/images/b/bd/Movistar_KOIlogo_square.png/revision/latest/scale-to-width-down/64?cb=20240528162718', 'HLE': 'https://static.wikia.nocookie.net/lolesports_gamepedia_en/images/a/a6/Hanwha_Life_Esportslogo_square.png/revision/latest/scale-to-width-down/64?cb=20211024145058', 'GEN': 'https://static.wikia.nocookie.net/lolesports_gamepedia_en/images/e/e3/Gen.Glogo_square.png/revision/latest/scale-to-width-down/64?cb=20260114104755'}, tones: { 'https://static.wikia.nocookie.net/lolesports_gamepedia_en/images/2/2d/Karmine_Corplogo_square.png/revision/latest/scale-to-width-down/64?cb=20260110072726': { d: 1, w: 0 } } }));
  return f;
}
// pros en direct de test (1.6.72) : Busio (support, bleu) contre Caps (mid, rouge) en EUW, Keria (support) en KR
function prosLiveFile() {
  const PL = require('../src/prolive');
  const f = path.join(DIR, 'pros-live-test.json');
  const t = Date.now();
  const pro = (id, short, team, league, role) => ({ id, short, team, league, role });
  const accs = new Map([
    ['P-busio', { puuid: 'P-busio', region: 'euw', rid: 'Busio#KC', pro: pro('Busio', 'KC', 'Karmine Corp', 'LEC', 'Support') }],
    ['P-caps', { puuid: 'P-caps', region: 'euw', rid: 'Caps#G2', pro: pro('Caps', 'G2', 'G2 Esports', 'LEC', 'Mid') }],
    ['P-keria', { puuid: 'P-keria', region: 'kr', rid: 'Keria#T1', pro: pro('Keria', 'T1', 'T1', 'LCK', 'Support') }]
  ]);
  const part = (puuid, teamId, championId, s1, s2, name, keystone, sub) => ({ puuid, teamId, championId, spell1Id: s1, spell2Id: s2, riotId: name, perks: { perkIds: [keystone], perkSubStyle: sub } });
  const keys = { 11: 'MasterYi', 77: 'Udyr', 34: 'Anivia', 875: 'Sett', 254: 'Vi', 62: 'MonkeyKing', 107: 'Rengar', 893: 'Aurora', 28: 'Evelynn', 141: 'Kayn', 150: 'Gnar', 5: 'XinZhao', 103: 'Ahri', 145: 'Kaisa', 497: 'Rakan', 897: 'KSante', 64: 'LeeSin', 134: 'Syndra', 110: 'Varus', 111: 'Nautilus', 412: 'Thresh', 238: 'Zed', 222: 'Jinx', 157: 'Yasuo', 86: 'Garen', 121: 'Khazix', 99: 'Lux', 51: 'Caitlyn', 89: 'Leona', 122: 'Darius' };
  const rk = (tier, lp, w, l) => PL.apexRank(['x', tier, lp, w, l]);
  const euw = { gameId: 7001, platformId: 'EUW1', gameQueueConfigId: 420, gameStartTime: t - 14 * 60e3 - 35e3, gameLength: 0, bannedChampions: [21, 22, 23, 24, 25].map((c, i) => ({ championId: [11, 77, 34, 875, 254][i], teamId: 100, pickTurn: i + 1 })).concat([62, 107, 893, 28, 141].map((c, i) => ({ championId: c, teamId: 200, pickTurn: i + 6 }))),
    participants: [part('A1', 100, 150, 4, 12, 'Lune Grise#EUW', 8010, 8400), part('A2', 100, 5, 4, 11, 'Tisane#EUW', 8010, 8000), part('A3', 100, 103, 4, 14, 'Écho Bleu#EUW', 8112, 8200), part('A4', 100, 145, 4, 7, 'Sable#EUW', 8369, 8000), part('P-busio', 100, 497, 4, 14, 'Busio#KC', 8465, 8300),
      part('B1', 200, 897, 4, 12, 'Rempart#EUW', 8437, 8300), part('B2', 200, 64, 4, 11, 'Envol#EUW', 8010, 8400), part('P-caps', 200, 134, 4, 14, 'Caps#G2', 8112, 8000), part('B4', 200, 110, 4, 7, 'Corde#EUW', 8021, 8200), part('B5', 200, 111, 4, 14, 'Ancre#EUW', 8439, 8300)] };
  const kr = { gameId: 7002, platformId: 'KR', gameQueueConfigId: 420, gameStartTime: t - 31 * 60e3, gameLength: 0, bannedChampions: [],
    participants: [part('K1', 100, 86, 4, 12, '탑#KR1', 8010, 8400), part('K2', 100, 121, 4, 11, '정글#KR1', 8112, 8000), part('K3', 100, 238, 4, 14, '미드#KR1', 8112, 8300), part('K4', 100, 51, 4, 7, '원딜#KR1', 8021, 8000), part('P-keria', 100, 111, 4, 14, 'Keria#T1', 8439, 8300),
      part('L1', 200, 122, 4, 12, '탑2#KR1', 8010, 8400), part('L2', 200, 64, 4, 11, '정글2#KR1', 8010, 8400), part('L3', 200, 157, 4, 14, '미드2#KR1', 8010, 8000), part('L4', 200, 222, 4, 7, '원딜2#KR1', 8021, 8200), part('L5', 200, 89, 4, 14, '서폿#KR1', 8439, 8300)] };
  const ranks = { A1: rk('G', 702, 120, 102), A2: rk('C', 1011, 200, 164), A3: rk('G', 655, 90, 83), A4: rk('C', 1120, 140, 110), 'P-busio': rk('C', 1284, 130, 94), B1: rk('C', 980, 110, 106), B2: rk('G', 690, 100, 100), 'P-caps': rk('C', 1050, 160, 142), B4: rk('G', 720, 98, 102), B5: rk('C', 940, 130, 120) };
  for (const x of kr.participants) ranks[x.puuid] = rk(x.puuid === 'P-keria' ? 'C' : 'G', 900, 100, 90);
  const games = [PL.buildProGame(euw, 'euw', accs, ranks, keys, t, null), PL.buildProGame(kr, 'kr', accs, ranks, keys, t, null)];
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ at: t - 40e3, n: { Support: 12, Mid: 14, Top: 13, Jungle: 11, ADC: 12 }, regions: ['EUW', 'KR', 'NA'], games }));
  return f;
}
function launch(phase, dataDir, url, lolUrl) {
  return new Promise(resolve => {
    const p = spawn('xvfb-run', ['-a', '-s', '-screen 0 1440x900x24', path.join(__dirname, '..', 'node_modules/.bin/electron'), path.join(__dirname, '..'), '--no-sandbox'], {
      env: Object.assign({}, process.env, { COACHING_LOL_GAMELOGS: gameLogs(), PHASE: phase, SYNC_DIR: DIR, LOL_URL: lolUrl, COACHING_LOL_DATA: dataDir, COACHING_LOL_FAST: '1', COACHING_LOL_TEST: path.join(__dirname, 'ui-entrainement.js'), COACHING_LOL_CLOUD: JSON.stringify({ url, publicKey: 'cle-publique-test' }), COACHING_LOL_LCU: lolUrl, COACHING_LOL_REPLAY: lolUrl, COACHING_LOL_STREAMS: streamsFile(), COACHING_LOL_PROSLIVE: prosLiveFile() }),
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
  const srv = await startLol();
  const lolUrl = 'http://127.0.0.1:' + srv.address().port;
  const TOKEN = crypto.randomBytes(32).toString('hex');
  const d = JSON.parse(fs.readFileSync(path.join(process.argv[2], 'coaching-data.json'), 'utf8'));
  d.players = d.players.filter(p => p.riotId === 'secretalmasty#EUW');
  d.players[0].code = '7391';
  d.players[0].role = 'Mid';
  delete d.players[0].courses;
  // une séance avec l'exercice « CS à 10 min » (cible 80) : sa fiche se remplit avec l'essai en jeu
  d.sessions = [{ id: 's-farm', playerId: d.players[0].id, date: new Date(Date.now() - 3600000).toISOString().slice(0, 10), axis: 'Farm', notes: '', exercises: [{ id: 'cs10-perso', target: 80, note: '' }] }];
  d.reports = [];
  for (const k of ['coachCodeEnc', 'pushTokenEnc', 'apiKey', 'apiKeyEnc', 'lastPush', 'pushError']) delete d.settings[k];
  d.settings.coachCode = '4821';
  // matchups ADC déjà calculés par l'app du coach (API Riot) : ils partent aux joueurs avec le reste
  const pairs = {};
  const duel = (a, b, aWins, g) => { pairs[a < b ? a + '|' + b : b + '|' + a] = a < b ? [aWins, g] : [g - aWins, g]; };
  duel('Jinx', 'Twitch', 4850, 10000); // Twitch 51,5 %
  duel('Jinx', 'KogMaw', 2020, 4000); // Kog'Maw 49,5 %
  duel('Jinx', 'Xayah', 5200, 10000); // Xayah 48 %
  duel('Jinx', 'Ezreal', 5500, 10000); // Ezreal 45 %
  duel('Jinx', 'Caitlyn', 5600, 10000); // Caitlyn 44 %
  duel('Jinx', 'Samira', 2280, 4000); // Samira 43 %
  duel('Jinx', 'Ashe', 960, 2000); // Ashe 52 %
  duel('Jinx', 'Vayne', 1070, 2000); // Vayne 46,5 %
  duel('Jinx', 'Lucian', 500, 1000); // Lucian 50 %
  duel('Jinx', 'Draven', 530, 1000); // Draven 47 %
  duel('Jinx', 'Nilah', 360, 900); // moins de 1 000 parties : ne compte pas
  // Ezreal, fiche provisoire : Jinx fiable, Zeri et Samira provisoires, Miss Fortune neutre
  duel('Ezreal', 'Zeri', 300, 684); // Zeri 56,1 %
  duel('Ezreal', 'Samira', 99, 187); // Samira 47,1 %
  duel('Ezreal', 'MissFortune', 233, 466); // Miss Fortune 50 %
  d.settings.matchups = { v: 1, at: Date.now() - 5 * 60000, from: '2026-11-02', to: '2026-12-01', matches: 123456, games: 48900, regions: ['EUW', 'Corée', 'Amérique du Nord'], pairs,
    // mid (1.6.37) : Ahri définitive contre 6 mids, Zed et Yasuo plus rares, Teemo trop peu joué pour la fiche
    roles: { MIDDLE: { games: 20000, champs: { Ahri: 9000, Syndra: 3000, Orianna: 2500, Viktor: 2000, Sylas: 1500, Taliyah: 1200, Zed: 1000, Yasuo: 400, Teemo: 150 },
      pairs: { 'Ahri|Syndra': [1550, 3000], 'Ahri|Orianna': [1150, 2500], 'Ahri|Viktor': [1040, 2000], 'Ahri|Sylas': [770, 1500], 'Ahri|Taliyah': [560, 1200], 'Ahri|Zed': [550, 1000] } } } };
  d.settings.pushToken = TOKEN;
  fs.writeFileSync(path.join(DIR, 'coach', 'coaching-data.json'), JSON.stringify(d));
  await fake.db.query(`insert into push_keys (hash) values ($1)`, [crypto.createHash('sha256').update(TOKEN).digest('hex')]);

  await launch('coach', path.join(DIR, 'coach'), fake.url, lolUrl);
  const t0 = Date.now();
  while (!(await fake.db.query(`select 1 from players`)).rows.length) {
    if (Date.now() - t0 > 60000) throw new Error('données du coach jamais envoyées au serveur');
    await wait(500);
  }
  await launch('joueur', path.join(DIR, 'joueur'), fake.url, lolUrl);
  await launch('coach2', path.join(DIR, 'coach'), fake.url, lolUrl);
  srv.close();
  const rj = JSON.parse(fs.readFileSync(path.join(DIR, 'resultat-joueur.json'), 'utf8'));
  const rc = JSON.parse(fs.readFileSync(path.join(DIR, 'resultat-coach2.json'), 'utf8'));
  assert.ok(!rj.exception, rj.exception);
  assert.ok(!rc.exception, rc.exception);
  // Counterpicks ADC : 24 ADC, ranges de Data Dragon triées, matchups de Jinx, écarts de range
  // Counterpicks du poste du joueur (Mid) : pas de range ; champions du mid (Teemo sous 1 % des duels : absent)
  const mid = rj.mid;
  assert.strictEqual(mid.onglet, 'Mid •');
  assert.deepStrictEqual(mid.tuiles, ['Ahri:45 %'], 'hors ADC : seulement les fiches complètes');
  assert.ok(!mid.range && !mid.ahri.range, 'pas de range hors ADC');
  assert.strictEqual(mid.tri, 'les plus joués');
  assert.strictEqual(mid.placeholder, 'Chercher un champion…');
  assert.strictEqual(mid.ahri.info, '', 'plus de phrase sous le nom');
  assert.strictEqual(mid.fondVide, 'soft:Ahri_0.jpg', 'sans champion choisi : le plus joué du poste, flouté');
  assert.ok(/^Ahri_\d+\.jpg$/.test(mid.ahri.fond), 'fond : un skin d\'Ahri au hasard ' + mid.ahri.fond);
  assert.ok(/Bons picks contre Ahri.*Mauvais picks contre Ahri/.test(mid.ahri.titres), mid.ahri.titres);
  assert.strictEqual(mid.ahri.bons, '1 Orianna 54,0 % 2 500 parties · +200 sûr 2 Taliyah 53,3 % 1 200 parties · +80 sûr');
  assert.strictEqual(mid.ahri.mauvais, '1 Zed 45,0 % 1 000 parties · −100 sûr 2 Viktor 48,0 % 2 000 parties · −80 à confirmer 3 Syndra 48,3 % 3 000 parties · −100 à confirmer 4 Sylas 48,7 % 1 500 parties · −40 à confirmer');
  assert.strictEqual(mid.ahri.charge, 'Définitif · 11 200 duels');
  assert.strictEqual(mid.info, 0, 'plus de textes d\'information');
  assert.ok(/Aucune fiche complète à ce poste/.test(mid.jungle) && !/s'affichent seulement/.test(mid.jungle), mid.jungle);
  assert.ok(/Maintenance en cours/.test(rj.maint.parties) && /Entraînement et Cours restent ouverts/.test(rj.maint.parties), rj.maint.parties);
  assert.ok(rj.maint.cours && rj.maint.entrainement, 'Cours et Entraînement ouverts pendant la maintenance');
  const memo = rj.memo;
  assert.strictEqual(memo.lignes.length, 24);
  assert.ok(!memo.lignes.some(l => l.id === 'Senna'), 'Senna : support');
  assert.ok(memo.lignes.every(l => l.img), 'une icône par ADC');
  console.log('ordre :', memo.lignes.map(l => l.id).join(' '));
  assert.strictEqual(memo.lignes[0].nom, 'Jinx', 'les plus joués d\'abord (le plus de duels)');
  assert.ok(memo.lignes.find(l => l.id === 'Caitlyn').range === '650' && memo.lignes.find(l => l.id === 'Nilah').range === '225');
  assert.ok(/Choisis un ADC/.test(memo.vide), memo.vide);
  const pastille = id => memo.lignes.find(l => l.id === id).pastille;
  assert.deepStrictEqual([pastille('Jinx'), pastille('Ezreal'), pastille('Nilah')], ['ok', 'prov', 'wait']);
  const jx = memo.fiches.Jinx;
  assert.deepStrictEqual([jx.nom, jx.range], ['Jinx', '525']);
  assert.ok(/\+200 → 725 Q \(roquettes\)/.test(jx.ext), jx.ext);
  assert.strictEqual(jx.rang, '', 'place parmi les ADC : au survol de la range');
  assert.ok(/Bons picks contre Jinx.*Mauvais picks contre Jinx/.test(jx.titres), jx.titres);
  assert.strictEqual(jx.bons, '1 Ashe 52,0 % 2 000 parties · +80 à confirmer 2 Twitch 51,5 % 10 000 parties · +300 sûr 3 Lucian 50,0 % 1 000 parties · 0 neutre', 'tous ceux au-dessus de 51 %, complétés jusqu\'à 3 par le neutre le plus haut');
  assert.strictEqual(jx.mauvais, '1 Samira 43,0 % 4 000 parties · −560 sûr 2 Caitlyn 44,0 % 10 000 parties · −1 200 sûr 3 Ezreal 45,0 % 10 000 parties · −1 000 sûr 4 Vayne 46,5 % 2 000 parties · −140 sûr 5 Draven 47,0 % 1 000 parties · −60 à confirmer 6 Xayah 48,0 % 10 000 parties · −400 sûr', 'tous ceux en dessous de 49 %');
  assert.strictEqual(jx.neutres, '', 'neutres non affichés : au survol du titre');
  assert.strictEqual(jx.charge, 'Définitif · 54 900 duels');
  assert.ok(/1 auto à 1 300 headshot/.test(memo.fiches.Caitlyn.ext), memo.fiches.Caitlyn.ext);
  const ez = memo.fiches.Ezreal;
  assert.strictEqual(ez.bons, '1 Zeri 56,1 % 684 parties · +84 sûr 2 Jinx 55,0 % 10 000 parties · +1 000 sûr 3 Miss Fortune 50,0 % 466 parties · 0 neutre', 'une seule liste triée au % réel, provisoires marqués');
  assert.strictEqual(ez.mauvais, '1 Samira 47,1 % 187 parties · −11 à confirmer', 'mêmes seuils pour les provisoires');
  assert.strictEqual(ez.neutres, '', 'Miss Fortune 50 % complète les bons (badge neutre), jamais dans les mauvais');
  assert.strictEqual(ez.charge, 'Provisoire · 38 % · 11 337 duels');
  assert.ok(/le plus joué en a 900\)/.test(memo.fiches.Nilah.reste), memo.fiches.Nilah.reste);
  assert.deepStrictEqual(memo.infos, [], 'plus de textes d\'information ni de pied de page');
  assert.ok(!/LoLalytics/i.test(memo.infos.join(' ')), 'plus de LoLalytics');
  const diff = id => memo.jinx.find(l => l.id === id).diff;
  assert.deepStrictEqual([diff('Jinx'), diff('Caitlyn'), diff('Nilah'), diff('Kaisa')], ['', '+125', '−300', '=']);
  assert.ok(/Caitlyn a 125 de range de plus que Jinx/.test(memo.aide), memo.aide);
  assert.strictEqual(memo.viaPick, 'Twitch', 'clic sur un pick : sa fiche');
  assert.deepStrictEqual(memo.recherche.kai, ['Kaisa']);
  assert.strictEqual(memo.recherche.focus, 'memoq', 'la recherche garde le focus');
  assert.ok(/Aucun ADC ne correspond à « zzz »/.test(memo.recherche.rien), memo.recherche.rien);
  assert.strictEqual(memo.recherche.apres, 24);
  assert.deepStrictEqual([memo.parNom[0], memo.parNom[23]], ['Aphelios', 'Zeri']);
  // accueil du joueur « Splash » (1.6.59) : tout sur un écran, Counterpicks en fenêtre depuis la carte « Matchups de … »
  console.log('Accueil :', JSON.stringify(rj.accueil), JSON.stringify(rj.lire), JSON.stringify(rj.skins));
  assert.deepStrictEqual(rj.accueil.liens, [], 'plus de liens Tableau de bord, Parties, Séances, Mes objectifs');
  // 1.6.68 : le top 3 monte à côté des stats, « Pros en live » prend sa place dans la rangée du bas
  assert.deepStrictEqual(rj.accueil.cartes.slice(0, 4), ['Top 3 en Mid', 'Matchups de ton champion', 'Pros en direct', 'Prochaine séance'], rj.accueil.cartes.join(' | '));
  assert.ok(rj.accueil.cartes.includes('Dernières parties'), rj.accueil.cartes.join(' | '));
  assert.deepStrictEqual(rj.accueil.stats, ['KDA', 'Participation aux kills', 'CS par minute', 'Dégâts par minute', 'CS à 10 min', 'Écart de gold à 15 min', 'Morts avant 15 min', 'Vision par minute']);
  assert.ok(!rj.accueil.lire && rj.accueil.fenetre === false, 'pas de « Lire ton ADC » pour un mid, rien en fenêtre');
  assert.ok(rj.accueil.hauteur <= 820, 'tient sur un écran : ' + rj.accueil.hauteur + ' px');
  // skins joués relevés dans le client : partie 7654321 sur Kai'Sa skin 1, fond de profil Jinx skin 3
  assert.deepStrictEqual(rj.skins.games['7654321|secretalmasty#euw'], { c: 'Kaisa', n: 1 });
  assert.deepStrictEqual(rj.skins.profile['secretalmasty#euw'], { c: 'Jinx', n: 3 });
  assert.strictEqual(rj.skins.fav['secretalmasty#euw'].Kaisa, 1);
  // journal de partie de LoL (Logs/GameLogs) : partie 7654004 sur Jinx skin 1, Riot ID en majuscules ; les autres joueurs ignorés
  assert.deepStrictEqual(rj.skins.games['7654004|secretalmasty#euw'], { c: 'Jinx', n: 2 }, 'chroma 5 ramené à son skin d\'origine (2), qui a une image');
  assert.ok(!Object.keys(rj.skins.games).some(k => /autre/.test(k)), 'seulement les joueurs suivis');
  assert.ok(rj.skinsServeur && rj.skinsServeur.g && rj.skinsServeur.g['7654321'] === 'Kaisa:1', 'skins envoyés au serveur : ' + JSON.stringify(rj.skinsServeur));
  // ADC : Kai'Sa en grand sur son skin le plus joué, chaque partie sur son skin (Jinx : fond de profil), « Lire ton ADC »
  // Sélection des champions (1.6.65) : ouverte toute seule, picks classés, builds et runes
  console.log('Sélection :', JSON.stringify(rj.draft), JSON.stringify(rj.draftBuilds), JSON.stringify(rj.draftCrit), JSON.stringify(rj.draftPool), JSON.stringify(rj.draftFin));
  assert.strictEqual(rj.draft.page, 'draft');
  assert.ok(rj.draft.menu, 'Sélection dans le menu');
  assert.deepStrictEqual(rj.draft.mine, ['Sup:Thresh', "Adc:Kai'Sa*"]);
  assert.strictEqual(rj.draft.penta, 2, 'pentagone des deux compos');
  assert.deepStrictEqual(rj.draft.theirs, ['Miss Fortune']);
  assert.ok(rj.draft.picks.length >= 1 && rj.draft.picks.length <= 6, rj.draft.picks.join(', '));
  assert.ok(!rj.draft.picks.includes('Jinx') && !rj.draft.picks.includes('Miss Fortune') && !rj.draft.picks.includes('Thresh'), 'ni bannie, ni déjà prise');
  assert.ok(rj.draft.deltas.every((d, i) => !i || rj.draft.deltas[i - 1] >= d), 'du meilleur au moins bon : ' + rj.draft.deltas.join(' '));
  assert.ok(/^\d+\s%$/.test(rj.draft.win), rj.draft.win);
  assert.ok(/Kai'Sa/.test(rj.draft.sel), 'builds du champion survolé : ' + rj.draft.sel);
  assert.deepStrictEqual(rj.draftBuilds.styles, ['On-hit', 'Crit']);
  assert.strictEqual(rj.draftBuilds.items, 7, '6 objets et les bottes');
  assert.strictEqual(rj.draftBuilds.runes, 6, 'clé de voûte, 3 runes principales, 2 secondaires');
  assert.strictEqual(rj.draftBuilds.picks[0], "Kai'Sa", 'meilleur face-à-face contre Miss Fortune : ' + rj.draftBuilds.picks.join(', '));
  assert.strictEqual(rj.draftCrit.items, 7);
  assert.ok(rj.draftBuilds.why.some(w => /Contre Miss Fortune/.test(w)), 'raisons du pick choisi : ' + rj.draftBuilds.why.join(' | '));
  assert.deepStrictEqual(rj.draftPool.picks, ["Kai'Sa"], 'Mon pool : seulement ses champions à ce poste');
  // pendant la partie (1.6.66)
  console.log('Partie :', JSON.stringify(rj.partieAvant), JSON.stringify(rj.partie));
  assert.ok(rj.partie.ingame && rj.partie.page === 'draft', 'la page reste ouverte pendant la partie');
  assert.strictEqual(rj.partie.me, "Kai'Sa");
  assert.strictEqual(rj.partie.picks, 0, 'plus de propositions de pick pendant la partie');
  assert.ok(/Partie en cours/.test(rj.partie.live), rj.partie.live);
  assert.ok(/53,0/.test(rj.partie.vs), 'face-à-face contre Miss Fortune : ' + rj.partie.vs);
  assert.deepStrictEqual(rj.partie.pros, ['Gumayusi', 'Peyz']);
  assert.strictEqual(rj.partie.proOn, 1, 'partie de Gumayusi choisie');
  assert.ok(rj.partie.ordre.includes('Ordre des objets') && rj.partie.ordre.includes('Départ') && rj.partie.ordre.includes('Ordre des compétences'), rj.partie.ordre.join(', '));
  assert.strictEqual(rj.partie.keys, 'QEW');
  console.log('Sorts :', JSON.stringify(rj.partie.sorts));
  assert.strictEqual(rj.partie.sorts.length, 3, 'images des sorts avec la lettre');
  assert.strictEqual(rj.partie.logos, 2, 'logos de HLE et GEN dans les builds des pros');
  assert.strictEqual(rj.partie.runes, 6);
  assert.ok(rj.partie.fond, 'fond coloré du champion');
  assert.strictEqual(rj.partieAvant.style, 'On-hit', 'pendant la partie : le build qui ressemble à mes objets');
  assert.strictEqual(rj.partieAvant.mesObjets, 3);
  assert.ok(rj.partieAvant.cercles >= 2, 'mes objets cerclés dans le build');
  assert.strictEqual(rj.draftFin.page, 'draft');
  // pros en live (1.6.68)
  console.log('Streams :', JSON.stringify(rj.streamsAccueil), JSON.stringify(rj.streamsPage), rj.streamsTous);
  assert.strictEqual(rj.streamsAccueil.pro, 'Caps', 'un pro du poste du joueur (Mid) en petit format');
  // pros en direct (1.6.72) : sous le stream, les pros en partie (son poste d'abord), « Stream » quand ils streament
  assert.deepStrictEqual(rj.streamsAccueil.autres, ['Caps', 'Busio', 'Keria'], 'pros en partie sous le stream');
  assert.deepStrictEqual(rj.streamsAccueil.tags, ['En partie Stream', 'En partie Stream', 'En partie'], 'point rouge : en partie ; icône Twitch : en stream');
  console.log('Pros en direct :', JSON.stringify(rj.plMid), JSON.stringify(rj.plSup), JSON.stringify(rj.plKeria));
  assert.deepStrictEqual(rj.plMid.onglets, ['Top 0', 'Jungle 0', 'Mid 1', 'ADC 0', 'Support 2']);
  assert.strictEqual(rj.plMid.titre, 'Caps', 'poste du joueur (Mid) : la partie de Caps');
  assert.strictEqual(rj.plMid.moi, 'CAPS · G2', 'Caps mis en avant, de son côté (à gauche)');
  assert.ok(rj.plMid.stream, 'Caps streame : « Voir son stream »');
  assert.deepStrictEqual(rj.plMid.enFace, ['BUSIO · KC'], 'Busio en face, cliquable');
  assert.strictEqual(rj.plMid.cartes, 10);
  assert.ok(/Classée Solo\/Duo · EUW · Syndra · commencée à/.test(rj.plMid.sous), rj.plMid.sous);
  assert.ok(/^1[45]:\d\d$/.test(rj.plMid.chrono), 'chrono : ' + rj.plMid.chrono);
  assert.deepStrictEqual(rj.plMid.rangs, ['Grand Maître 702 LP · 54 %', 'Challenger 1011 LP · 55 %'], 'en face (équipe de Busio) : rang, LP, winrate');
  assert.ok(/14 Mid|14 mids/.test(rj.plMid.suivis), rj.plMid.suivis);
  assert.strictEqual(rj.plSup.titre, 'Busio', 'Support : la partie la plus récente d\'abord');
  assert.deepStrictEqual(rj.plSup.autres, ['Keria'], 'aussi en partie au poste Support');
  assert.strictEqual(rj.plKeria.titre, 'Keria');
  assert.ok(!rj.plKeria.stream, 'Keria ne streame pas : pas de bouton');
  assert.strictEqual(rj.plKeria.serveur, 'KR');
  assert.strictEqual(rj.plDepuisAccueil, 'Busio', 'clic sur un pro de l\'accueil : sa partie');
  assert.strictEqual(rj.coursSplash, '8:true:0', 'Cours : icône et couleur du thème, plus de splash de champion (1.6.74)');
  assert.ok(rj.streamsAccueil.top3, 'top 3 monté à côté des stats');
  console.log('Top 3 :', JSON.stringify(rj.top3));
  assert.strictEqual(rj.top3.lignes, 3);
  assert.deepStrictEqual(rj.top3.rangs, ['1', '2', '3']);
  assert.ok(rj.top3.vide >= 0 && rj.top3.vide <= 18, 'le top 3 remplit sa carte (vide en bas : ' + rj.top3.vide + ' px)');
  assert.ok(rj.top3.memeHauteur, 'carte du top 3 à la hauteur des stats');
  assert.ok(rj.streamsAccueil.logo, 'logo de l\'équipe à la place du sigle');
  assert.deepStrictEqual(rj.streamsAccueil.logoClair, ['foncé:G2', 'clair:KC'], 'logo sombre (KC) : pastille claire (1.6.73)');
  assert.ok(/^https:\/\/player\.twitch\.tv\/\?channel=caps&.*muted=true&autoplay=true/.test(rj.streamsAccueil.lecteur), 'le stream tourne sur l\'accueil : ' + rj.streamsAccueil.lecteur);
  assert.deepStrictEqual(rj.streamsAccueil.rangee, ['dash-mu', 'st-card', 'dash-seance'], 'le stream à la place du top 3');
  assert.ok(rj.streamsAccueil.hauteur <= 820, 'l\'accueil tient toujours sur un écran : ' + rj.streamsAccueil.hauteur);
  assert.strictEqual(rj.streamsPage.onglet.replace(/\s*\d+$/, ''), 'Mid');
  assert.strictEqual(rj.streamsPage.tuiles[0], 'Caps', 'streams du poste sous la partie');
  assert.strictEqual(rj.streamsTous, 1, 'Support : le stream de Busio');
  assert.ok(/Partie en cours|Client ouvert/.test(rj.draftFin.vide), 'fin de la sélection : ' + rj.draftFin.vide);
  console.log('Hors partie :', JSON.stringify(rj.attente));
  assert.strictEqual(rj.attente.champ, "Kai'Sa");
  assert.strictEqual(rj.attente.tuiles.length, 4);
  assert.ok(/53|51|5\d,\d/.test(rj.attente.tuiles[1]) || /Victoires/.test(rj.attente.tuiles[1]), rj.attente.tuiles.join(' | '));
  assert.ok(/Builds des pros 2/.test(rj.attente.tuiles[3]), rj.attente.tuiles[3]);
  assert.strictEqual(rj.attente.etapes, 3);
  assert.strictEqual(rj.attente.pros, 2);
  assert.strictEqual(rj.attente.styles, 2, 'builds du champion choisi sous la bannière');
  assert.strictEqual(rj.lire.mid, false);
  assert.strictEqual(rj.lire.adc.champ, "Kai'Sa");
  assert.strictEqual(rj.lire.adc.fond, 'Kaisa_1.jpg');
  assert.strictEqual(rj.lire.adc.mu, "Matchups de Kai'Sa");
  assert.deepStrictEqual(rj.lire.adc.top, ["Kai'Sa", 'Jinx']);
  assert.deepStrictEqual(rj.lire.adc.parties.slice(0, 2), ['EUW1_7654321:Kaisa_1.jpg', 'EUW1_7654001:Kaisa_1.jpg']);
  assert.ok(rj.lire.adc.parties.includes('EUW1_7654004:Jinx_2.jpg'), rj.lire.adc.parties.join(' | '));
  assert.ok(/Avec Kai'Sa, ton support : attend le level 3/i.test(rj.lire.adc.lire), rj.lire.adc.lire);
  assert.deepStrictEqual(rj.lire.adcFenetre, { choisi: "Kai'Sa", plan: 'Le plan de lane de ton support' });
  assert.strictEqual(rj.lire.adcDraven.choisi, 'Draven');
  assert.ok(/choisis-le pendant le loading screen/.test(rj.lire.support.lire), rj.lire.support.lire);
  assert.ok(rj.lire.support.stats.includes('Wards posées') && !rj.lire.support.stats.includes('CS par minute'), rj.lire.support.stats.join(' | '));
  assert.deepStrictEqual(rj.lire.supportFenetre, { choisi: 'Draven', plan: 'Ton gameplan en lane' });
  assert.ok(rj.memo.fenetre === false, 'Counterpicks fermés avant la maintenance');
  assert.strictEqual(rj.memo.lignes.length, 24);
  assert.ok(/Counterpicks/.test(rc.memoCoach || ''), 'Counterpicks sur l\'accueil du coach : ' + rc.memoCoach);
  // page Entraînement
  assert.deepStrictEqual(rj.cartes, ['Farm 10 minutes', 'Full clear chronométré', 'Duel de cartes (Twisted Fate)', 'Tennis de Mundo', '1v1 de lane']);
  assert.strictEqual(rj.entrFond, '5:true:0', 'Entraînement : icône et couleur du thème, plus de splash de champion (1.6.74)');
  assert.ok(/CS à 10 min ≥ 80/.test(rj.cibleFarm), 'cible de la séance : ' + rj.cibleFarm);
  // erreurs : client fermé, déjà en partie
  assert.ok(/ne répond pas encore/.test(rj.clientFerme), rj.clientFerme);
  assert.ok(/déjà en file d'attente, en sélection ou en partie/.test(rj.dejaEnPartie), rj.dejaEnPartie);
  // farm : salon practice tool, sélection, note à côté du jeu, résultat
  assert.strictEqual(lol.lobbyBody.queueId, 3140, 'file practice tool envoyée au client (sinon 500 INVALID_LOBBY)');
  assert.deepStrictEqual(lol.lobbyBody.customGameLobby.configuration, { gameMode: 'PRACTICETOOL', gameMutator: '', gameServerRegion: '', mapId: 11, mutators: { id: 19 }, spectatorPolicy: 'AllAllowed', teamSize: 5 });
  assert.ok(rj.etapesFarm.includes('champion') && rj.etapesFarm.includes('jeu') && rj.etapesFarm.includes('fini'), JSON.stringify(rj.etapesFarm));
  assert.ok(rj.noteFarm && /Farm 10 minutes/.test(rj.noteFarm.texte) && /Repère/.test(rj.noteFarm.texte), JSON.stringify(rj.noteFarm));
  assert.deepStrictEqual(rj.noteFarm.options, { alwaysOnTop: true, focusable: false });
  assert.strictEqual(rj.resultatFarm.cs, 80);
  assert.strictEqual(rj.resultatFarm.ok, true);
  assert.strictEqual(rj.enregistreFarm, 'serveur');
  assert.strictEqual(rj.noteFermee, true, 'la note se ferme après la partie');
  const row = (await fake.db.query(`select data from course_progress where course_id = 'jeu-farm'`)).rows[0];
  assert.ok(row && row.data.runs.length === 1 && row.data.runs[0].r.cs === 80 && row.data.runs[0].r.c === 'Ahri', 'essai sur le serveur : ' + JSON.stringify(row && row.data));
  assert.ok(/80 CS atteints à/.test(rj.historiqueFarm), rj.historiqueFarm);
  // fiche de séance remplie avec l'essai
  assert.deepStrictEqual(rj.fiche, { cs: '80', essais: '1', auto: true });
  assert.ok(/Essais en jeu depuis la séance : 1, meilleur score 80 CS/.test(rj.mesureSeance), rj.mesureSeance);
  // esquive à deux : attente du partenaire, puis touches comptées pendant sa manche
  assert.ok(/Invite ton partenaire/.test(rj.attentePartenaire), rj.attentePartenaire);
  assert.ok(/chacun dans une équipe/.test(rj.memeEquipe), 'même équipe : ' + rj.memeEquipe);
  assert.deepStrictEqual(rj.resultatEsquive, { c: 'Twisted Fate', w: false, h: 3, x: 1, j: ['secretalmasty#EUW', 'Partenaire#EUW'], g: 'Partenaire#EUW', s: rj.resultatEsquive.s });
  assert.ok(rj.resultatEsquive.s >= 160 && rj.resultatEsquive.s < 170, 'perdu à la 3e touche qui compte (2:40) : ' + rj.resultatEsquive.s);
  // « Placer la note » (1.6.71)
  console.log('Placer la note :', JSON.stringify(rj.placer), JSON.stringify(rj.noteEsquivePlace));
  assert.strictEqual(rj.placer.avant, 'Placer la note');
  assert.ok(rj.placer.calib && rj.placer.focusable, 'mode placement : boutons, fenêtre qu\'on peut saisir');
  assert.ok(rj.placer.tailles[1] > rj.placer.tailles[0], 'A+ agrandit la note : ' + rj.placer.tailles);
  assert.ok(Math.abs(rj.placer.pos.fx - rj.placer.attendu.fx) < 0.002 && Math.abs(rj.placer.pos.fy - rj.placer.attendu.fy) < 0.002, 'place gardée en fraction de l\'écran');
  assert.ok(rj.placer.ferme, 'la note d\'exemple se ferme après Valider');
  assert.strictEqual(rj.placer.apres, 'Note placée · changer');
  assert.ok(rj.noteEsquivePlace && Math.abs(rj.noteEsquivePlace.x - rj.placer.attendu.x) <= 2 && Math.abs(rj.noteEsquivePlace.y - rj.placer.attendu.y) <= 2 && rj.noteEsquivePlace.w === rj.placer.attendu.w, 'pendant l\'exercice, la note est là où le joueur l\'a mise, à sa taille');
  assert.strictEqual(rj.noteEsquivePlace.clics, false, 'pendant l\'exercice : sans clic');
  assert.strictEqual(rj.raccourciPendant, true, 'Ctrl+Maj+Z actif pendant le duel');
  assert.strictEqual(rj.raccourciApres, false, 'Ctrl+Maj+Z rendu après le duel');
  assert.ok(/Touche annulée : carte du milieu/.test(rj.annulation), rj.annulation);
  assert.ok(/1 touche annulée/.test(rj.boutonApres), rj.boutonApres);
  // côté coach : les résultats du joueur
  assert.ok(/80 CS atteints à/.test(rc.page) && /Défaite contre Partenaire \(touché 3 fois, 1 carte du milieu annulée\)/.test(rc.page), rc.page);
  assert.ok(/Essayer dans LoL/.test(rc.page), 'le coach peut essayer sans enregistrer');
  fake.close();
  console.log(JSON.stringify({ joueur: rj, coach: { page: rc.page.slice(0, 300) } }, null, 1).slice(0, 3000));
  console.log('✅ Exercices en jeu de bout en bout (practice tool, note à côté du jeu, résultats) : OK');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
