const { app, BrowserWindow, ipcMain, shell, dialog, safeStorage, powerMonitor, Notification, protocol, net, desktopCapturer, systemPreferences, session: electronSession } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Store } = require('./src/store');
const { RiotClient } = require('./src/riot');
const { syncPlayer, gameFromMatch } = require('./src/sync');
const customMod = require('./src/custom');
const drillMod = require('./src/drill');
const runQ = require('./src/runqueue');
const proLiveMod = require('./src/prolive');
const matchupsMod = require('./src/matchups');
const AdcMemo = require('./renderer/adcs');
const mu = require('./src/macupdate');
const cloudMod = require('./src/cloud');
const access = require('./src/access');
const playersMod = require('./src/players');
const lpMod = require('./src/lp');
const liveMod = require('./src/live');
const momentsMod = require('./src/moments');
const replayMod = require('./src/replay');
const skinsMod = require('./src/skins');
const buildsMod = require('./src/builds');
const champSelectMod = require('./src/champselect');
const prosMod = require('./src/pros');
const streamsMod = require('./src/streams');
// streams des pros (1.6.68) : chaînes Twitch des pros (Leaguepedia) en live ; vérifié par chaque app, toutes les 4 min.
// Tests : liste et lives lus dans COACHING_LOL_STREAMS (rien sur le réseau).
let streams = null;
function streamsView() {
  if (process.env.COACHING_LOL_TEST) { try { return JSON.parse(fs.readFileSync(process.env.COACHING_LOL_STREAMS, 'utf8')); } catch (e) { return { at: 0, n: 0, live: [] }; } }
  return streams ? streams.view() : { at: 0, n: 0, live: [] };
}
// ---------------------------------------------------------------- écran du joueur en direct (1.6.77)
// Chez le joueur qui l'a accepté (« Mon coach peut voir mon écran »), pendant une partie personnalisée seulement :
// l'app se signale au serveur (supabase/pov.sql), attend la demande du coach, filme la fenêtre du jeu (émetteur
// caché renderer/pov-send.html) et l'envoie en direct à l'app du coach (WebRTC, d'ordinateur à ordinateur).
// Chez le coach : liste des joueurs en partie personnalisée, fenêtre de visionnage (renderer/pov-view.html).
// Le serveur ne sert qu'à la mise en relation (offre, réponse, adresses réseau) ; jamais l'image.
const POV = { w: 1920, h: 1080, fps: 30, bps: 6000000, lowBps: 1800000, lowScale: 1.5, startKbps: 3500 };
const pov = { sid: '', live: false, gameId: null, info: null, after: 0, win: null, state: 'idle', watched: false, stopped: false, hbAt: 0, gameAt: 0, game: null, pollAt: 0, fastUntil: 0, busy: false, err: '', clockAt: 0, display: null };
let povList = [], povListBusy = false;
// coach : une seule fenêtre « Écrans en direct » ; une tuile par joueur (regroupées par partie)
const viewer = { win: null, readyP: null, ready: false, tiles: new Map(), dismissed: new Set() };
const povPerm = () => (process.platform === 'darwin' ? systemPreferences.getMediaAccessStatus('screen') : 'granted');
const povIsPlayer = () => !!(cloud && session && session.role === 'joueur' && session.source === 'cloud');
// son de l'ordinateur : Windows ; macOS 13 ou plus (ScreenCaptureKit)
const povAudioOk = () => process.platform === 'win32' || (process.platform === 'darwin' && Number(require('os').release().split('.')[0]) >= 22);
function povViewData() {
  if (povIsPlayer()) {
    return {
      pov: { wm: store.data.settings.povShare ? lolWindowMode() : null, win: process.platform === 'win32', share: !!store.data.settings.povShare, ranked: Object.values(povRankedOk()).some(Boolean), rq: povRankedOk(), queue: pov.info ? pov.info.queue || 'perso' : '', audio: !!store.data.settings.povAudio, audioOk: povAudioOk(), mic: !!store.data.settings.povMic, live: pov.live, watched: pov.watched, stopped: pov.stopped, perm: povPerm(), mac: process.platform === 'darwin', err: pov.err },
      vods: vodList(), xfers: xferView(), vodWhere: vodWhere()
    };
  }
  if (isCoachMachine()) return { povLive: povList.map(x => Object.assign({}, x, povPlayerView(x), { watching: viewer.tiles.has(x.playerId) })), povVods: vodList(), xfers: xferView(), vodWhere: vodWhere() };
  return {};
}
// mode d'affichage du jeu (game.cfg, lu au plus toutes les 15 s) : 0 plein écran, 1 fenêtré, 2 sans bordure, null inconnu.
// En « Plein écran », la capture ne reçoit pas l'image du jeu (écran noir chez le coach) : il faut « Sans bordure » ou fenêtré.
let wmCache = null;
function lolGameCfg() {
  if (process.env.COACHING_LOL_TEST && process.env.COACHING_LOL_GAMECFG) return process.env.COACHING_LOL_GAMECFG;
  const ins = lolInstall();
  return ins ? path.join(path.dirname(ins.config), 'game.cfg') : null;
}
function lolWindowMode() {
  if (wmCache && Date.now() - wmCache.at < 15000) return wmCache.v;
  let v = null;
  try { const f = lolGameCfg(); if (f) v = replayMod.windowMode(fs.readFileSync(f, 'utf8')); } catch (e) { /* pas de game.cfg */ }
  wmCache = { at: Date.now(), v };
  return v;
}
// partie partagée en cours : personnalisée (pas le practice tool ni le tutoriel) ; ou classée si le joueur l'a accepté à
// part, file par file : SoloQ (420, 1.6.79), Flex (440) et 5v5 classée (1.6.83) ; jamais en normale. { gameId, mode, champ, size, queue }
// 5v5 classée : la file expérimentale « Ranked 5s » de Riot (équipes complètes de 5, le week-end), dont le numéro n'est pas
// publié : reconnue au drapeau « classée » que donne le client pour sa file, sur la Faille de l'invocateur
const POV_RANKED = ['soloq', 'flex', '5v5'];
const POV_QLABEL = { soloq: 'SoloQ', flex: 'Flex', '5v5': '5v5 classée', perso: 'perso' };
const povQueue = q => (POV_RANKED.includes(q) ? q : 'perso');
function rankedQueueOf(q) {
  if (!q || q.id === -1 || q.isCustom === true) return '';
  const t = String(q.type || '');
  if (q.id === 420 || /RANKED_SOLO/i.test(t)) return 'soloq';
  if (q.id === 440 || /RANKED_FLEX/i.test(t)) return 'flex';
  if ((q.isRanked === true || /^RANKED/i.test(t)) && (!q.mapId || q.mapId === 11) && (!q.gameMode || q.gameMode === 'CLASSIC')) return '5v5';
  return '';
}
// accords du joueur, un par file classée (« povRanked » : la SoloQ, depuis la 1.6.79)
function povRankedOk() { const st = store.data.settings; return { soloq: !!st.povRanked, flex: !!st.povFlex, '5v5': !!st.pov5v5 }; }
async function povGame() {
  const c = lcuLockfile();
  if (!c) return null;
  const get = p => localJson(c.base, 'GET', p, null, c.password);
  const phase = await get('/lol-gameflow/v1/gameflow-phase').catch(() => null);
  if (!['GameStart', 'InProgress', 'Reconnect'].includes(phase)) return null;
  const gs = await get('/lol-gameflow/v1/session').catch(() => null);
  const gd = (gs && gs.gameData) || {};
  const q = gd.queue || {};
  const mode = q.gameMode || (gs && gs.map && gs.map.gameMode) || '';
  const custom = (gd.isCustomGame === true || q.id === -1) && !['PRACTICETOOL', 'TUTORIAL'].includes(mode);
  const rq = custom ? '' : rankedQueueOf(q);
  const ranked = rq && povRankedOk()[rq] ? rq : '';
  if (!custom && !ranked) return null;
  let champ = '';
  try {
    const me = await get('/lol-summoner/v1/current-summoner').catch(() => null);
    const sel = (gd.playerChampionSelections || []).find(x => me && x.puuid === me.puuid);
    const all = (gd.teamOne || []).concat(gd.teamTwo || []).find(x => me && x.puuid === me.puuid);
    champ = champOfKey((sel && sel.championId) || (all && all.championId)) || '';
  } catch (e) { /* sans champion */ }
  return { gameId: gd.gameId || 0, mode, champ, size: ((gd.teamOne || []).length || 0) + 'v' + ((gd.teamTwo || []).length || 0), queue: ranked || 'perso', wm: lolWindowMode() };
}
async function povSay(kind, data) { if (pov.live && povIsPlayer()) return cloud.povSend(session.token, pov.sid, kind, data); }
function povCloseSender() { try { if (pov.win && !pov.win.isDestroyed()) pov.win.destroy(); } catch (e) { /* déjà fermée */ } pov.win = null; }
// session à part pour l'émetteur : c'est elle qui donne l'image (et le son de l'ordinateur) à la demande de capture
let povSes = null;
function povSendSession() {
  if (povSes) return povSes;
  povSes = electronSession.fromPartition('pov-send');
  povSes.setDisplayMediaRequestHandler((req, cb) => {
    const d = pov.display;
    if (!d || !d.source) { cb({}); return; }
    cb(d.audio ? { video: d.source, audio: 'loopback' } : { video: d.source });
  });
  return povSes;
}
async function povSender() {
  if (pov.win && !pov.win.isDestroyed()) return pov.win;
  const w = new BrowserWindow({ show: false, width: 320, height: 200, webPreferences: { preload: path.join(__dirname, 'pov-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, session: povSendSession() } });
  pov.win = w;
  await w.loadFile(path.join(__dirname, 'renderer', 'pov-send.html'));
  w.webContents.send('pov:init', POV);
  return w;
}
// la fenêtre du jeu (sinon l'écran où il se joue) ; screenOnly : l'écran entier (fenêtre du jeu noire, 1.6.80).
// Windows (1.6.81) : toujours l'écran où se joue la partie. Chromium y filme une fenêtre avec Windows.Graphics.Capture,
// qui fait disparaître la souris du joueur dans un jeu en « Plein écran » (et donne souvent une image noire) ; l'écran
// entier passe par DXGI (AllowWgcScreenCapturer est désactivé par défaut), sans ce défaut.
async function povSource(screenOnly) {
  const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 0, height: 0 } });
  const game = process.env.COACHING_LOL_TEST || screenOnly || process.platform === 'win32' ? null : sources.find(x => x.id.startsWith('window') && /League of Legends \(TM\)/i.test(x.name));
  if (game) return game;
  const { screen } = require('electron');
  let disp = null;
  try { disp = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()); } catch (e) { /* écran principal */ }
  const scr = sources.filter(x => x.id.startsWith('screen'));
  const s = (disp && scr.find(x => String(x.display_id) === String(disp.id))) || scr[0];
  if (!s) throw new Error('aucun écran à filmer');
  return s;
}
async function povEnd(why = 'ended') {
  if (pov.live) {
    try { await povSay('state', { s: why }); } catch (e) { /* hors ligne */ }
    try { await cloud.povSet(session.token, { sid: pov.sid, live: false }); } catch (e) { /* le serveur l'oubliera dans 3 min */ }
  }
  povCloseSender();
  Object.assign(pov, { live: false, gameId: null, info: null, watched: false, stopped: false, state: 'idle', after: 0, fastUntil: 0, display: null, blackWarned: false });
  refreshView();
}
// joueur : toutes les secondes (client LoL relu toutes les 3 s, messages du coach toutes les 3 s, chaque seconde pendant une demande)
async function watchPov() {
  if (pov.busy) return;
  pov.busy = true;
  try {
    if (!povIsPlayer() || !store.data.settings.povShare) { if (pov.live) await povEnd(); return; }
    if (Date.now() - pov.gameAt > (FAST ? 900 : 3000)) { pov.gameAt = Date.now(); pov.game = await povGame(); }
    const g = pov.game;
    if (!g) { if (pov.live) await povEnd(); return; }
    if (!pov.live || pov.gameId !== g.gameId) {
      if (Date.now() < (pov.retryAt || 0)) return; // serveur pas encore prêt : on réessaie dans une minute
      if (pov.live) await povEnd();
      pov.sid = crypto.randomBytes(16).toString('hex');
      pov.after = 0; pov.stopped = false; pov.gameId = g.gameId;
      pov.info = { champ: g.champ, mode: g.mode, size: g.size, since: Date.now(), gameId: String(g.gameId || ''), queue: g.queue, wm: g.wm };
      const r = await cloud.povSet(session.token, { sid: pov.sid, live: true, info: pov.info });
      if (r && r.error) throw new Error(r.error);
      pov.live = true; pov.hbAt = Date.now(); pov.err = ''; pov.retryAt = 0;
      refreshView();
    } else if (Date.now() - pov.hbAt > 60e3) {
      pov.hbAt = Date.now();
      await cloud.povSet(session.token, { sid: pov.sid, live: !pov.stopped, info: pov.info });
    }
    // chrono de la partie (API du jeu, sur l'ordinateur du joueur) : l'app du coach s'en sert pour les notes et la synchro
    if (pov.watched && pov.win && !pov.win.isDestroyed() && Date.now() - pov.clockAt > 1000) {
      pov.clockAt = Date.now();
      localJson(REPLAY_BASE, 'GET', '/liveclientdata/gamestats').then(s => {
        if (s && typeof s.gameTime === 'number' && pov.win && !pov.win.isDestroyed()) pov.win.webContents.send('pov:game', { t: s.gameTime });
      }).catch(() => {});
    }
    if (Date.now() < pov.pollAt) return;
    const r = await cloud.povRecv(session.token, pov.sid, pov.after);
    for (const m of (r && r.messages) || []) {
      pov.after = Math.max(pov.after, m.id);
      // spectateur (1.6.86) : l'app Mac du coach (« mac », ou rien pour les anciennes versions) ou son téléphone
      // (« tel-… ») ; un seul à la fois : le dernier qui demande prend la main, le précédent est prévenu
      const vid = String((m.data && m.data.v) || 'mac').slice(0, 40);
      if (m.kind === 'bye' && vid !== (pov.viewer || 'mac')) continue;
      if (m.kind === 'watch') {
        if (pov.stopped) { await povSay('state', { s: 'stopped', v: vid }); continue; }
        if (pov.watched && pov.viewer && pov.viewer !== vid) await povSay('state', { s: 'taken', v: pov.viewer, by: vid }).catch(() => {});
        pov.viewer = vid;
        pov.fastUntil = Date.now() + 60e3;
        if (povPerm() !== 'granted' && process.platform === 'darwin') { await povSay('state', { s: 'noperm' }); pov.err = 'noperm'; refreshView(); continue; }
        const w = await povSender();
        const src = await povSource();
        pov.display = { source: src, audio: !!store.data.settings.povAudio && povAudioOk() };
        const fakeWin = !!(process.env.COACHING_LOL_TEST && process.env.COACHING_LOL_POV_FORCE_BLACK); // tests : fenêtre du jeu noire
        w.webContents.send('pov:signal', { kind: 'watch', sourceId: src.id, srcKind: fakeWin ? 'window' : undefined, forceBlack: fakeWin, audio: pov.display.audio, mic: !!store.data.settings.povMic, data: m.data });
        pov.watched = true;
        refreshView();
      } else if (pov.win && !pov.win.isDestroyed()) pov.win.webContents.send('pov:signal', m);
      if (m.kind === 'bye') { pov.watched = false; povCloseSender(); refreshView(); }
    }
    pov.pollAt = Date.now() + (Date.now() < pov.fastUntil ? (FAST ? 300 : 1000) : (FAST ? 800 : 3000));
  } catch (e) {
    if (!pov.live) pov.retryAt = Date.now() + (FAST ? 2000 : 60e3);
    if (pov.err !== e.message) { pov.err = e.message; refreshView(); }
  } finally { pov.busy = false; }
}

// ---- coach : joueurs en partie personnalisée, regroupés par partie (même identifiant côté client LoL)
function povPlayerView(x) {
  const dd = store.data.settings.ddVersion, i = x.info || {};
  return {
    playerId: x.playerId, sid: x.sid, name: x.name, role: x.role, champ: i.champ || '', champName: i.champ ? champName(i.champ) : '',
    gameId: String(i.gameId || 'p-' + x.playerId), size: i.size || '', since: i.since || 0, mode: i.mode || '', queue: povQueue(i.queue), wm: typeof i.wm === 'number' ? i.wm : null,
    icon: dd && i.champ ? `https://ddragon.leagueoflegends.com/cdn/${dd}/img/champion/${i.champ}.png` : ''
  };
}
async function pollPovList() {
  if (povListBusy || !cloud || !isCoachMachine()) return;
  povListBusy = true;
  try {
    const r = await cloud.coachPovList(getPushToken());
    const live = ((r && r.live) || []).filter(x => store.data.players.some(p => p.id === x.playerId)).map(x => {
      const p = store.data.players.find(q => q.id === x.playerId);
      return { playerId: x.playerId, sid: x.sid, info: x.info || {}, name: String(p.riotId || '').split('#')[0], role: p.role || '' };
    });
    if (viewer.win && !viewer.win.isDestroyed()) {
      const watched = new Set([...viewer.tiles.values()].map(v => v.view.gameId));
      let changed = false;
      for (const [id, v] of viewer.tiles) {
        const now = live.find(x => x.playerId === id);
        if (!now) { if (!v.endedSent) { v.endedSent = true; povToViewer({ playerId: id, kind: 'state', data: { s: 'ended' } }); } continue; }
        if (now.sid !== v.sid) { povAddTile(now); changed = true; } // nouvelle partie : on le suit
      }
      // les autres joueurs de la même partie qui partagent leur écran arrivent tout seuls
      for (const x of live) if (!viewer.tiles.has(x.playerId) && !viewer.dismissed.has(x.playerId) && watched.has(povPlayerView(x).gameId)) { povAddTile(x); changed = true; }
      if (changed) povPushPlayers();
    }
    const sig = JSON.stringify(live.map(x => [x.playerId, x.sid, x.info.champ]));
    const before = JSON.stringify(povList.map(x => [x.playerId, x.sid, x.info.champ]));
    povList = live;
    if (sig !== before) refreshView();
  } catch (e) { /* serveur indisponible : liste gardée */ } finally { povListBusy = false; }
}
const povToViewer = m => { if (viewer.ready && viewer.win && !viewer.win.isDestroyed()) viewer.win.webContents.send('pov:signal', m); };
function povPushPlayers() {
  if (!viewer.ready || !viewer.win || viewer.win.isDestroyed()) return;
  viewer.win.webContents.send('pov:players', [...viewer.tiles.values()].map(v => v.view));
  viewer.win.webContents.send('pov:notes', povNotesFor([...new Set([...viewer.tiles.values()].map(v => v.view.gameId))]));
}
function povViewerWin() {
  if (viewer.win && !viewer.win.isDestroyed()) return viewer.win;
  const win = new BrowserWindow({ width: 1280, height: 760, minWidth: 640, minHeight: 420, title: 'Écrans en direct', backgroundColor: '#0b0e10', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'pov-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } });
  Object.assign(viewer, { win, ready: false, dismissed: new Set() });
  viewer.readyP = win.loadFile(path.join(__dirname, 'renderer', 'pov-view.html')).then(() => {
    viewer.ready = true;
    win.webContents.send('pov:init', { mode: 'live', me: 'coach' });
    povPushPlayers();
  });
  win.on('closed', () => {
    for (const [id, v] of viewer.tiles) { v.stopped = true; clearTimeout(v.timer); cloud.coachPovSend(getPushToken(), id, v.sid, 'bye', {}).catch(() => {}); }
    viewer.tiles.clear();
    Object.assign(viewer, { win: null, ready: false, readyP: null });
    recAbortAll();
    refreshView();
  });
  return win;
}
function povAddTile(x) {
  const cur = viewer.tiles.get(x.playerId);
  if (cur && cur.sid === x.sid) { cur.view = povPlayerView(x); return cur; }
  if (cur) { cur.stopped = true; clearTimeout(cur.timer); }
  const v = { playerId: x.playerId, sid: x.sid, view: povPlayerView(x), after: 0, timer: null, busy: false, fastUntil: Date.now() + 60e3, state: 'connecting', frames: null, askedAt: Date.now(), replied: false, stopped: false };
  viewer.tiles.set(x.playerId, v);
  (async () => {
    await viewer.readyP;
    if (v.stopped) return;
    try { await cloud.coachPovSend(getPushToken(), x.playerId, v.sid, 'watch', { at: Date.now(), v: 'mac' }); } catch (e) { /* nouvel essai par le joueur */ }
    const tick = async () => {
      if (v.stopped || !viewer.win || viewer.win.isDestroyed()) return;
      if (!v.busy) {
        v.busy = true;
        try {
          const r = await cloud.coachPovRecv(getPushToken(), x.playerId, v.sid, v.after);
          for (const m of (r && r.messages) || []) { v.after = Math.max(v.after, m.id); v.replied = true; if (!v.stopped) povToViewer(Object.assign({ playerId: x.playerId }, m)); }
        } catch (e) { /* on réessaie */ } finally { v.busy = false; }
      }
      if (!v.replied && !v.noreply && Date.now() - v.askedAt > 30e3) { v.noreply = true; povToViewer({ playerId: x.playerId, kind: 'state', data: { s: 'noreply' } }); }
      v.timer = setTimeout(tick, Date.now() < v.fastUntil ? (FAST ? 300 : 1000) : (FAST ? 800 : 3000));
    };
    tick();
  })();
  return v;
}
// « Voir son écran » : le joueur agrandi, et avec lui ceux de la même partie ; « Tout voir » : la partie en mosaïque
function povOpen(playerId, opts = {}) {
  const x = povList.find(y => y.playerId === playerId);
  if (!x) throw new Error('Ce joueur ne partage plus son écran (partie finie ?).');
  const win = povViewerWin();
  const gid = povPlayerView(x).gameId;
  viewer.dismissed.delete(playerId);
  for (const y of povList) if (y.playerId === playerId || (povPlayerView(y).gameId === gid && (opts.all || !viewer.dismissed.has(y.playerId)))) { viewer.dismissed.delete(y.playerId); povAddTile(y); }
  povPushPlayers();
  viewer.readyP.then(() => { if (!win.isDestroyed()) win.webContents.send('pov:focus', { gameId: gid, playerId: opts.all ? null : playerId, layout: opts.all ? 'mosaic' : 'focus' }); });
  win.show(); win.focus();
  refreshView();
  return { ok: true };
}
const fromViewer = e => !!(viewer.win && !viewer.win.isDestroyed() && e.sender === viewer.win.webContents);
ipcMain.on('pov:out', (e, m) => {
  if (!m || typeof m.kind !== 'string') return;
  if (pov.win && !pov.win.isDestroyed() && e.sender === pov.win.webContents) {
    if (['offer', 'ice'].includes(m.kind)) { pov.fastUntil = Date.now() + 60e3; povSay(m.kind, m.data).catch(() => {}); }
    return;
  }
  if (!fromViewer(e)) return;
  const v = viewer.tiles.get(m.playerId);
  if (v && ['answer', 'ice'].includes(m.kind)) { v.fastUntil = Date.now() + 60e3; cloud.coachPovSend(getPushToken(), v.playerId, v.sid, m.kind, Object.assign({}, m.data, { v: 'mac' })).catch(() => {}); }
});
ipcMain.on('pov:state', (e, st) => {
  if (!st) return;
  if (pov.win && !pov.win.isDestroyed() && e.sender === pov.win.webContents) {
    pov.state = st.s;
    if (st.s === 'error') pov.err = st.detail;
    // fenêtre du jeu noire ou muette (jeu en « Plein écran ») : on filme l'écran entier, sans couper la liaison
    if (st.s === 'noimage') povSource(true).then(src => { if (pov.win && !pov.win.isDestroyed()) { pov.display = Object.assign({}, pov.display, { source: src }); pov.win.webContents.send('pov:signal', { kind: 'source', sourceId: src.id }); } }).catch(() => {});
    if (st.s === 'stillblack' && !pov.blackWarned) { pov.blackWarned = true; notifyCoach('Ton coach voit un écran noir', 'Mets le jeu en « Sans bordure » : Échap › Vidéo › Mode fenêtre.'); }
    if (['failed', 'closed'].includes(st.s)) { pov.watched = false; refreshView(); }
    return;
  }
  if (!fromViewer(e)) return;
  const v = viewer.tiles.get(st.playerId);
  if (!v) return;
  if (st.s === 'frames') { try { v.frames = JSON.parse(st.detail); } catch (x) { /* ignoré */ } } else v.state = st.s;
  if (st.s === 'taken') v.taken = true; // regardé depuis le téléphone (1.6.86)
  // liaison perdue : on redemande son écran (son app relance l'envoi), au plus toutes les 20 s
  if (st.s === 'retry' && Date.now() - (v.retryAt || 0) > (FAST ? 3000 : 20e3)) {
    v.retryAt = Date.now(); v.fastUntil = Date.now() + 60e3;
    if (v.taken) return; // regardé depuis le téléphone : l'app Mac ne reprend pas la main toute seule
    cloud.coachPovSend(getPushToken(), v.playerId, v.sid, 'watch', { at: Date.now(), retry: true, v: 'mac' }).catch(() => {});
  }
});
ipcMain.on('pov:close-tile', (e, id) => {
  if (!fromViewer(e)) return;
  const v = viewer.tiles.get(id);
  if (v) { v.stopped = true; clearTimeout(v.timer); viewer.tiles.delete(id); cloud.coachPovSend(getPushToken(), id, v.sid, 'bye', {}).catch(() => {}); }
  viewer.dismissed.add(id);
  refreshView();
});

// ---- notes du coach pendant le direct (ordinateur du coach), rangées dans les moments clés de la partie perso
function povNotesFor(gameIds) {
  const all = store.data.povNotes || {}, out = {};
  for (const g of gameIds) out[g] = ((all[g] && all[g].notes) || []).map(n => ({ t: n.t, approx: !!n.approx, text: n.text, playerId: n.playerId || null }));
  return out;
}
// notes d'une partie (perso ou SoloQ) pour un joueur (les siennes et celles de toute la partie), d'après l'identifiant Riot
function liveNotesFor(playerId, matchId) {
  const gid = String(matchId || '').split('_')[1];
  const G = gid && (store.data.povNotes || {})[gid];
  if (!G) return [];
  return G.notes.filter(n => !n.playerId || n.playerId === playerId).map(n => ({ t: n.t, approx: !!n.approx, text: n.text })).sort((a, b) => a.t - b.t);
}
function withLiveNotes(playerId, matchId, m) {
  if (!m || !isCoachMachine()) return m;
  const ln = liveNotesFor(playerId, matchId);
  if (JSON.stringify(ln) !== JSON.stringify(m.liveNotes || [])) {
    if (ln.length) m.liveNotes = ln; else delete m.liveNotes;
    try { writeMoments(playerId, m); } catch (e) { /* moments gardés en mémoire */ }
  }
  return m;
}
// app mobile du coach (1.6.86) : notes prises sur le téléphone pendant un direct, rangées avec celles du Mac
let phoneNotesBusy = false;
async function pullPhoneNotes() {
  if (!cloud || !isCoachMachine() || phoneNotesBusy || !getPushToken()) return;
  phoneNotesBusy = true;
  try {
    const r = await cloud.coachPhoneNotes(getPushToken(), store.data.phoneNotesAfter || 0);
    const list = (r && r.notes) || [];
    if (!list.length) return;
    store.data.povNotes = store.data.povNotes || {};
    const games = new Set();
    for (const n of list) {
      store.data.phoneNotesAfter = Math.max(store.data.phoneNotesAfter || 0, Number(n.id) || 0);
      const gid = String(n.gameId || ''), text = String(n.text || '').trim().slice(0, 400);
      if (!gid || !text || gid === 'inconnue') continue;
      const G = store.data.povNotes[gid] || (store.data.povNotes[gid] = { date: Date.now(), notes: [] });
      const id = 'tel-' + n.id;
      if (G.notes.some(x => x.id === id)) continue;
      G.notes.push({ id, t: Math.max(0, Number(n.t) || 0), approx: !!n.approx, text, playerId: n.playerId ? String(n.playerId) : null, at: Date.parse(n.at) || Date.now(), phone: true });
      G.notes.sort((a, b) => a.t - b.t);
      games.add(gid);
    }
    store.save();
    for (const gid of games) vodSyncNotes(gid);
    if (games.size) { setTimeout(pushMoments, FAST ? 300 : 3000); povPushPlayers(); refreshView(); }
  } catch (e) { /* hors ligne : au prochain tour */ } finally { phoneNotesBusy = false; }
}
// relier un téléphone : code de 8 caractères (sans 0/O ni 1/I), valable 15 min, et son QR code (adresse de la web app)
const MOBILE_URL = process.env.COACHING_LOL_MOBILE_URL || 'https://theofauviaux-stack.github.io/coaching-lol/';
const PHONE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
async function phoneCode() {
  if (!cloud || !isCoachMachine() || !getPushToken()) return { ok: false, message: 'Réservé à l\'app du coach, reliée au serveur.' };
  const b = crypto.randomBytes(8);
  const raw = [...b].map(x => PHONE_ABC[x % PHONE_ABC.length]).join('');
  const r = await cloud.coachPhoneCode(getPushToken(), crypto.createHash('sha256').update(raw).digest('hex'));
  if (r && r.error) return { ok: false, message: r.error };
  const code = raw.slice(0, 4) + '-' + raw.slice(4);
  const url = MOBILE_URL + '#code=' + code;
  const qrGen = require('qrcode-generator');
  const q = qrGen(0, 'M'); q.addData(url); q.make();
  const n = q.getModuleCount(), cell = 6, pad = 4, size = (n + pad * 2) * cell;
  let path = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) path += `M${(x + pad) * cell} ${(y + pad) * cell}h${cell}v${cell}h-${cell}z`;
  const qr = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="220" height="220" role="img" aria-label="QR code pour relier ton iPhone"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#0f1214"/></svg>`;
  return { ok: true, code, url, site: MOBILE_URL, qr, until: Date.now() + 15 * 60e3 };
}
async function phoneList() {
  if (!cloud || !isCoachMachine() || !getPushToken()) return { ok: true, phones: [] };
  try { const r = await cloud.coachPhoneList(getPushToken()); return { ok: true, phones: (r && r.phones) || [] }; } catch (e) { return { ok: false, phones: [], message: e.message }; }
}

ipcMain.handle('pov:note', (e, n) => {
  if (!isCoachMachine() || !n) return { ok: false, message: 'Réservé au coach.' };
  const gid = String(n.gameId || ''), text = String(n.text || '').trim().slice(0, 400);
  if (!gid || !text) return { ok: false, message: 'Note vide.' };
  store.data.povNotes = store.data.povNotes || {};
  const G = store.data.povNotes[gid] || (store.data.povNotes[gid] = { date: Date.now(), notes: [] });
  G.notes.push({ id: crypto.randomBytes(6).toString('hex'), t: Math.max(0, Number(n.t) || 0), approx: !!n.approx, text, playerId: n.playerId ? String(n.playerId) : null, at: Date.now() });
  for (const [k, v] of Object.entries(store.data.povNotes)) if (v.date < Date.now() - 180 * 86400e3) delete store.data.povNotes[k];
  store.save();
  vodSyncNotes(gid);
  setTimeout(pushMoments, FAST ? 300 : 3000);
  const ids = fromViewer(e) ? [...new Set([...viewer.tiles.values()].map(v => v.view.gameId).concat(gid))] : [gid];
  return { ok: true, notes: povNotesFor(ids) };
});

// ---- enregistrement des écrans (disque du coach, jamais le serveur) et directs enregistrés (multi-VOD)
const vodWhere = () => (process.platform === 'darwin' ? 'Films' : 'Vidéos') + ' › Coaching LoL › Directs'; // nom affiché par le Finder / l'Explorateur
const vodRoot = () => process.env.COACHING_LOL_VOD || path.join(app.getPath('videos'), 'Coaching LoL', 'Directs');
const recs = new Map(); // id → { dir, meta, parts: Map(partId → { fd, entry }) }
const safeName = s => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
const two = n => String(n).padStart(2, '0');
function recWrite(R) { try { fs.writeFileSync(path.join(R.dir, 'partie.json'), JSON.stringify(R.meta)); } catch (e) { /* prochaine écriture */ } vodCache = null; }
ipcMain.handle('pov:rec-start', (e, o) => {
  if (!fromViewer(e) || !isCoachMachine()) return { ok: false, message: 'Réservé au coach.' };
  const gid = String((o && o.gameId) || '');
  const tiles = [...viewer.tiles.values()].filter(v => v.view.gameId === gid);
  if (!tiles.length) return { ok: false, message: 'Aucun écran dans cette partie.' };
  const d = new Date(), id = crypto.randomBytes(8).toString('hex');
  const queue = tiles[0].view.queue || 'perso';
  const dir = path.join(vodRoot(), `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}h${two(d.getMinutes())} ${queue} ${id.slice(0, 6)}`);
  try { fs.mkdirSync(dir, { recursive: true }); } catch (err) { return { ok: false, message: 'Dossier impossible à créer : ' + err.message }; }
  const meta = { v: 1, id, gameId: gid, queue, date: Date.now(), since: Math.min(...tiles.map(v => v.view.since || Date.now())), size: tiles[0].view.size, players: {}, parts: [], clock: [], notes: [] };
  for (const v of tiles) meta.players[v.playerId] = { name: v.view.name, champ: v.view.champ, champName: v.view.champName, role: v.view.role, icon: v.view.icon };
  const R = { dir, meta, parts: new Map() };
  recs.set(id, R);
  recWrite(R);
  return { ok: true, id };
});
ipcMain.handle('pov:rec-part', (e, o) => {
  const R = fromViewer(e) && o && recs.get(o.id);
  if (!R) return {};
  const v = viewer.tiles.get(o.playerId);
  if (!R.meta.players[o.playerId] && v) R.meta.players[o.playerId] = { name: v.view.name, champ: v.view.champ, champName: v.view.champName, role: v.view.role, icon: v.view.icon };
  const who = (R.meta.players[o.playerId] || {}).name || 'joueur';
  const n = R.meta.parts.filter(p => p.playerId === o.playerId).length;
  const file = `${safeName(who) || 'joueur'}${n ? ' (' + (n + 1) + ')' : ''}.webm`;
  const partId = o.id + ':' + R.meta.parts.length;
  let fd;
  try { fd = fs.openSync(path.join(R.dir, file), 'w'); } catch (err) { return {}; }
  const entry = { id: partId, playerId: String(o.playerId), file, wallStart: Number(o.wallStart) || Date.now(), wallEnd: 0, mime: String(o.mime || 'video/webm'), audio: !!o.audio, bytes: 0 };
  R.meta.parts.push(entry);
  R.parts.set(partId, { fd, entry });
  recWrite(R);
  return { part: partId };
});
ipcMain.on('pov:rec-chunk', (e, m) => {
  if (!fromViewer(e) || !m || typeof m.part !== 'string') return;
  const R = recs.get(m.part.split(':')[0]), P = R && R.parts.get(m.part);
  if (!P || !P.fd) return;
  try { const b = Buffer.from(m.buf); fs.writeSync(P.fd, b); P.entry.bytes += b.length; P.entry.wallEnd = Date.now(); } catch (err) { /* disque plein : la suite est perdue */ }
});
function recClosePart(R, partId) {
  const P = R.parts.get(partId);
  if (!P) return;
  try { if (P.fd) fs.closeSync(P.fd); } catch (e) { /* déjà fermé */ }
  P.fd = null;
  if (!P.entry.wallEnd) P.entry.wallEnd = Date.now();
  R.parts.delete(partId);
}
ipcMain.handle('pov:rec-end', (e, part) => {
  const R = fromViewer(e) && typeof part === 'string' && recs.get(part.split(':')[0]);
  if (!R) return {};
  recClosePart(R, part);
  recWrite(R);
  return { ok: true };
});
ipcMain.on('pov:rec-clock', (e, o) => {
  const R = fromViewer(e) && o && recs.get(o.id);
  if (!R || typeof o.t !== 'number') return;
  R.meta.clock.push({ t: Math.round(o.t * 100) / 100, at: Number(o.at) || Date.now() });
  if (R.meta.clock.length % 6 === 1) recWrite(R);
});
function recFinish(id) {
  const R = recs.get(id);
  if (!R) return null;
  for (const k of [...R.parts.keys()]) recClosePart(R, k);
  R.meta.parts = R.meta.parts.filter(p => p.bytes > 0);
  R.meta.stoppedAt = Date.now();
  R.meta.notes = povNotesFor([R.meta.gameId])[R.meta.gameId] || [];
  recWrite(R);
  recs.delete(id);
  // vidéos navigables (durée + index) : réparées une à une, sans bloquer d'un coup
  const files = R.meta.parts.map(p => path.join(R.dir, p.file));
  const next = () => { const f = files.shift(); if (!f) return; try { if (fs.statSync(f).size < 1.5e9) ensureSeekableFile(f); } catch (e) { /* laissée telle quelle */ } setTimeout(next, 50); };
  setTimeout(next, 200);
  vodCache = null;
  refreshView();
  return R;
}
const humanBytes = n => (n >= 1e9 ? (n / 1e9).toFixed(1).replace('.', ',') + ' Go' : Math.max(1, Math.round(n / 1e6)) + ' Mo');
ipcMain.handle('pov:rec-stop', (e, o) => {
  if (!fromViewer(e) || !o) return { ok: false };
  const R = recFinish(o.id);
  if (!R) return { ok: false, message: 'Enregistrement introuvable.' };
  if (!R.meta.parts.length) { try { fs.rmSync(R.dir, { recursive: true, force: true }); } catch (err) { /* ignoré */ } return { ok: false, message: 'Rien n\'a été enregistré (aucune image reçue).' }; }
  return { ok: true, size: humanBytes(R.meta.parts.reduce((a, p) => a + p.bytes, 0)) };
});
function recAbortAll() { for (const id of [...recs.keys()]) recFinish(id); }
// liste des directs enregistrés (ou reçus du coach, chez le joueur)
let vodCache = null;
function vodScan() {
  if (vodCache) return vodCache;
  const out = [];
  let dirs = [];
  try { dirs = fs.readdirSync(vodRoot(), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name); } catch (e) { /* pas encore de dossier */ }
  for (const name of dirs) {
    try {
      const meta = JSON.parse(fs.readFileSync(path.join(vodRoot(), name, 'partie.json'), 'utf8'));
      if (!meta || !meta.id || !Array.isArray(meta.parts)) continue;
      out.push({ dir: name, meta });
    } catch (e) { /* dossier sans partie.json : ignoré */ }
  }
  out.sort((a, b) => b.meta.date - a.meta.date);
  vodCache = out;
  return out;
}
const vodFind = id => vodScan().find(x => x.meta.id === id) || null;
function vodList() {
  return vodScan().filter(x => !recs.has(x.meta.id)).slice(0, 40).map(({ dir, meta }) => {
    const parts = meta.parts.filter(p => p.bytes > 0 || p.file);
    const start = Math.min(...parts.map(p => p.wallStart)), end = Math.max(...parts.map(p => p.wallEnd || p.wallStart));
    const byPlayer = Object.keys(meta.players || {}).filter(pid => parts.some(p => p.playerId === pid));
    return {
      id: meta.id, dir, date: meta.date, gameId: meta.gameId, queue: meta.queue || 'perso', size: meta.size || '', duration: isFinite(end - start) ? Math.round((end - start) / 1000) : 0,
      bytes: parts.reduce((a, p) => a + (p.bytes || 0), 0), notes: (meta.notes || []).length, received: !!meta.received, from: meta.from || '',
      players: byPlayer.map(pid => Object.assign({ playerId: pid }, meta.players[pid]))
    };
  });
}
function vodSyncNotes(gid) {
  for (const x of vodScan()) {
    if (String(x.meta.gameId) !== String(gid) || x.meta.received) continue;
    x.meta.notes = povNotesFor([gid])[gid];
    try { fs.writeFileSync(path.join(vodRoot(), x.dir, 'partie.json'), JSON.stringify(x.meta)); } catch (e) { /* ignoré */ }
  }
  vodCache = null;
}
const vodWins = new Map();
function vodOpen(id) {
  const x = vodFind(id);
  if (!x) throw new Error('Partie enregistrée introuvable (dossier déplacé ou supprimé ?).');
  const cur = vodWins.get(id);
  if (cur && !cur.isDestroyed()) { cur.show(); cur.focus(); return { ok: true }; }
  const win = new BrowserWindow({ width: 1280, height: 760, minWidth: 640, minHeight: 420, title: 'Partie enregistrée', backgroundColor: '#0b0e10', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'pov-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, autoplayPolicy: 'no-user-gesture-required' } });
  vodWins.set(id, win);
  win.on('closed', () => vodWins.delete(id));
  win.loadFile(path.join(__dirname, 'renderer', 'pov-view.html')).then(() => win.webContents.send('pov:init', { mode: 'vod', id, me: isCoachMachine() ? 'coach' : 'joueur' }));
  return { ok: true };
}
const fromVodWin = e => [...vodWins.values()].some(w => !w.isDestroyed() && w.webContents === e.sender);
ipcMain.handle('pov:vod-load', (e, id) => {
  if (!fromVodWin(e)) return { ok: false };
  const x = vodFind(String(id));
  if (!x) return { ok: false, message: 'Dossier déplacé ou supprimé.' };
  const M = x.meta, d = new Date(M.date);
  const coach = isCoachMachine() && !M.received;
  return {
    ok: true, meta: M, base: `vod://f/${encodeURIComponent(x.dir)}/`, canNote: coach, canFolder: true,
    notes: coach ? povNotesFor([String(M.gameId)]) : { [String(M.gameId)]: M.notes || [] },
    title: `Partie ${POV_QLABEL[povQueue(M.queue)]} du ${d.toLocaleDateString('fr-FR')} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
  };
});
ipcMain.handle('pov:folder', (e, id) => {
  if (!fromViewer(e) && !fromVodWin(e)) return { ok: false };
  const x = vodFind(String(id));
  if (x) shell.openPath(path.join(vodRoot(), x.dir));
  return { ok: !!x };
});

// ---------------------------------------------------------------- transfert direct des parties enregistrées (1.6.78)
// Du disque du coach à celui du joueur, d'ordinateur à ordinateur (canal de données WebRTC, fenêtre cachée
// renderer/vod-xfer.html). Le serveur (supabase/vod.sql) garde la proposition et sert à la mise en relation ; les vidéos
// n'y passent jamais. Les deux apps doivent être ouvertes ; si la liaison coupe, le joueur reprend là où il en était.
const xfer = { list: [], mine: [], busy: false, mineBusy: false, sessions: new Map() }; // sessions : id → { win, nonce, after, timer, … }
function sha256File(f) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(f).on('data', d => h.update(d)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}
function xferView() {
  if (isCoachMachine()) return xfer.list.map(x => ({ id: x.id, playerId: x.playerId, vodId: x.vodId, status: x.status, progress: x.progress, name: (store.data.players.find(p => p.id === x.playerId) || { riotId: '' }).riotId.split('#')[0] }));
  return xfer.mine.filter(x => ['attente', 'en_cours', 'pause'].includes(x.status)).map(x => {
    const s = xfer.sessions.get(x.id), m = x.meta || {};
    const total = (m.files || []).reduce((a, f) => a + (f.size || 0), 0);
    return {
      id: x.id, status: x.status, title: m.title || 'Partie perso', date: m.date || 0, bytes: total, files: (m.files || []).length, notes: (m.notes || []).length,
      all: !!m.all, progress: s && s.total ? s.got / s.total : x.progress || 0, waiting: !!(s && !s.connected), err: s ? s.err || '' : ''
    };
  });
}
function xferWin(onClose) {
  const w = new BrowserWindow({ show: false, width: 300, height: 200, webPreferences: { preload: path.join(__dirname, 'pov-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } });
  w.on('closed', onClose);
  return w;
}
const xferOf = e => [...xfer.sessions.values()].find(s => s.win && !s.win.isDestroyed() && s.win.webContents === e.sender) || null;
function xferClose(id) {
  const s = xfer.sessions.get(id);
  if (!s) return;
  s.stopped = true;
  clearTimeout(s.timer);
  for (const fd of Object.values(s.fds || {})) { try { fs.closeSync(fd); } catch (e) { /* déjà fermé */ } }
  s.fds = {};
  try { if (s.win && !s.win.isDestroyed()) s.win.destroy(); } catch (e) { /* déjà fermée */ }
  xfer.sessions.delete(id);
}

// ---- coach : proposer, puis envoyer quand le joueur accepte
async function vodOffer({ vodId, playerIds, all }) {
  if (!cloud || !isCoachMachine()) throw new Error('Réservé à l\'ordinateur du coach.');
  const x = vodFind(String(vodId || ''));
  if (!x) throw new Error('Partie enregistrée introuvable.');
  const M = x.meta, d = new Date(M.date);
  const ids = (playerIds || []).filter(pid => store.data.players.some(p => p.id === pid));
  if (!ids.length) throw new Error('Choisis au moins un joueur.');
  let n = 0;
  const skipped = [];
  for (const pid of ids) {
    const parts = M.parts.filter(p => (all || p.playerId === pid) && p.bytes > 0);
    if (!parts.length) { skipped.push(pid); continue; }
    const files = [];
    for (const p of parts) {
      const f = path.join(vodRoot(), x.dir, p.file);
      ensureSeekableFile(f);
      files.push({ name: p.file, size: fs.statSync(f).size, sha256: await sha256File(f) });
    }
    const players = {};
    for (const p of parts) players[p.playerId] = M.players[p.playerId];
    let clock = M.clock || [];
    while (clock.length > 300) clock = clock.filter((c, i) => i % 2 === 0);
    const meta = {
      vodId: M.id, queue: M.queue || 'perso', title: `Partie ${POV_QLABEL[povQueue(M.queue)]} du ${d.toLocaleDateString('fr-FR')} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`, date: M.date, gameId: M.gameId,
      size: M.size, since: M.since, all: !!all, files, players, clock,
      parts: parts.map(p => ({ playerId: p.playerId, file: p.file, wallStart: p.wallStart, wallEnd: p.wallEnd, mime: p.mime, audio: p.audio, bytes: p.bytes })),
      notes: (M.notes || []).filter(nt => all || !nt.playerId || nt.playerId === pid).slice(0, 150).map(nt => ({ t: nt.t, approx: nt.approx, text: nt.text, playerId: nt.playerId || null }))
    };
    const r = await cloud.coachVodOffer(getPushToken(), pid, meta);
    if (r && r.error) throw new Error(r.error === 'trop_de_transferts' ? 'Trop de vidéos en attente pour ce joueur.' : r.error);
    store.data.vodOffers = store.data.vodOffers || {};
    store.data.vodOffers[r.id] = { vodId: M.id, dir: x.dir, playerId: pid, files };
    n++;
  }
  store.save();
  pollVodXfers();
  if (!n) throw new Error('Ce joueur n\'a pas d\'écran dans cette partie : coche « tous les écrans de la partie ».');
  return { ok: true, message: `Proposé à ${n} joueur${n > 1 ? 's' : ''}. ${n > 1 ? 'Ils doivent' : 'Il doit'} cliquer sur « Recevoir » ; vos deux apps doivent être ouvertes pendant l'envoi.` };
}
async function pollVodXfers() {
  if (xfer.busy || !cloud || !isCoachMachine()) return;
  xfer.busy = true;
  try {
    const r = await cloud.coachVodList(getPushToken());
    if (!r || r.error) return;
    const before = JSON.stringify(xfer.list.map(x => [x.id, x.status, Math.round(x.progress * 100)]));
    xfer.list = r.xfers || [];
    for (const x of xfer.list) if (x.status === 'en_cours' && (store.data.vodOffers || {})[x.id]) coachXferSession(x.id);
    for (const [id, s] of xfer.sessions) { const x = xfer.list.find(y => y.id === id); if (s.role === 'send' && (!x || !['en_cours', 'pause'].includes(x.status))) xferClose(id); }
    if (JSON.stringify(xfer.list.map(x => [x.id, x.status, Math.round(x.progress * 100)])) !== before) refreshView();
  } catch (e) { /* serveur indisponible */ } finally { xfer.busy = false; }
}
function coachXferSession(id) {
  if (xfer.sessions.has(id)) return;
  const o = store.data.vodOffers[id];
  const s = { id, role: 'send', after: 0, nonce: null, win: null, timer: null, stopped: false, offer: o };
  xfer.sessions.set(id, s);
  const tick = async () => {
    if (s.stopped) return;
    try {
      const r = await cloud.coachVodRecv(getPushToken(), id, s.after);
      for (const m of (r && r.messages) || []) {
        s.after = Math.max(s.after, m.id);
        const d = m.data || {};
        if (m.kind === 'ready' && d.nonce && d.nonce !== s.nonce) {
          // le joueur est prêt (ou reprend) : nouvelle liaison, chaque fichier repart de ce qu'il a déjà
          s.nonce = d.nonce;
          if (s.win && !s.win.isDestroyed()) s.win.destroy();
          s.win = xferWin(() => { if (s.win && s.win.isDestroyed()) s.win = null; });
          const have = d.have || {};
          const files = o.files.map(f => ({ name: f.name, size: f.size, from: Math.max(0, Math.min(f.size, Number(have[f.name]) || 0)) }));
          await s.win.loadFile(path.join(__dirname, 'renderer', 'vod-xfer.html'));
          s.win.webContents.send('vod:xfer', { type: 'init', role: 'send', files });
        } else if (d.nonce === s.nonce && s.win && !s.win.isDestroyed()) {
          if (m.kind === 'answer') s.win.webContents.send('vod:xfer', { type: 'answer', data: { type: d.type, sdp: d.sdp } });
          if (m.kind === 'ice') { const { nonce, ...c } = d; s.win.webContents.send('vod:xfer', { type: 'ice', data: c }); } // eslint-disable-line no-unused-vars
        }
      }
    } catch (e) { /* on réessaie */ }
    s.timer = setTimeout(tick, FAST ? 300 : 1000);
  };
  tick();
}
ipcMain.handle('vod:read', (e, q) => {
  const s = xferOf(e);
  if (!s || s.role !== 'send' || !q) return null;
  const f = s.offer.files.find(x => x.name === q.name);
  if (!f) return null;
  const len = Math.max(0, Math.min(Number(q.len) || 0, 4 * 1024 * 1024)), pos = Math.max(0, Number(q.pos) || 0);
  const fd = fs.openSync(path.join(vodRoot(), s.offer.dir, f.name), 'r');
  try { const b = Buffer.alloc(len); const n = fs.readSync(fd, b, 0, len, pos); return b.buffer.slice(b.byteOffset, b.byteOffset + n); } finally { fs.closeSync(fd); }
});

// ---- joueur : propositions, réception
async function pollVodMine() {
  if (xfer.mineBusy || !povIsPlayer()) return;
  xfer.mineBusy = true;
  try {
    const r = await cloud.vodMine(session.token);
    if (!r || r.error) return;
    const before = JSON.stringify(xfer.mine.map(x => [x.id, x.status]));
    xfer.mine = r.xfers || [];
    store.data.vodRecv = store.data.vodRecv || {};
    for (const x of xfer.mine) {
      const loc = store.data.vodRecv[x.id];
      // en cours chez nous : on reprend (l'app a été relancée, la liaison a coupé…)
      if (loc && !loc.done && ['en_cours', 'pause'].includes(x.status)) playerXferSession(x);
    }
    for (const id of [...xfer.sessions.keys()]) if (!xfer.mine.some(x => x.id === id && ['en_cours', 'pause'].includes(x.status))) xferClose(id);
    if (JSON.stringify(xfer.mine.map(x => [x.id, x.status])) !== before) refreshView();
  } catch (e) { /* serveur indisponible */ } finally { xfer.mineBusy = false; }
}
function recvDir(x) { return path.join(vodRoot(), (store.data.vodRecv[x.id] || {}).dir || ''); }
const recvHave = (x, files) => { const h = {}; for (const f of files) { try { h[f.name] = fs.statSync(path.join(recvDir(x), f.name)).size; } catch (e) { h[f.name] = 0; } } return h; };
function playerXferSession(x) {
  if (xfer.sessions.has(x.id)) return xfer.sessions.get(x.id);
  const files = ((x.meta || {}).files || []).filter(f => f && typeof f.name === 'string' && /^[^\\/]+\.webm$/i.test(f.name) && !f.name.startsWith('.'));
  const s = { id: x.id, role: 'recv', x, files, after: 0, nonce: null, win: null, timer: null, stopped: false, fds: {}, pos: {}, cur: null, got: 0, total: files.reduce((a, f) => a + f.size, 0), connected: false, readyAt: 0, progAt: 0, err: '' };
  xfer.sessions.set(x.id, s);
  const ready = async () => {
    s.nonce = crypto.randomBytes(8).toString('hex');
    s.readyAt = Date.now(); s.connected = false; s.after = s.after || 0;
    const have = recvHave(x, files);
    s.got = Object.values(have).reduce((a, n) => a + n, 0);
    if (s.win && !s.win.isDestroyed()) s.win.destroy();
    s.win = xferWin(() => {});
    await s.win.loadFile(path.join(__dirname, 'renderer', 'vod-xfer.html'));
    s.win.webContents.send('vod:xfer', { type: 'init', role: 'recv' });
    await cloud.vodSend(session.token, x.id, 'ready', { nonce: s.nonce, have });
  };
  const tick = async () => {
    if (s.stopped) return;
    try {
      // l'app du coach n'a pas répondu (fermée ?) : on redemande régulièrement
      if (!s.connected && Date.now() - s.readyAt > (FAST ? 8000 : 45e3)) await ready();
      const r = await cloud.vodRecv(session.token, x.id, s.after);
      for (const m of (r && r.messages) || []) {
        s.after = Math.max(s.after, m.id);
        const d = m.data || {};
        if (d.nonce !== s.nonce || !s.win || s.win.isDestroyed()) continue;
        if (m.kind === 'offer') s.win.webContents.send('vod:xfer', { type: 'offer', data: { type: d.type, sdp: d.sdp } });
        if (m.kind === 'ice') { const { nonce, ...c } = d; s.win.webContents.send('vod:xfer', { type: 'ice', data: c }); } // eslint-disable-line no-unused-vars
      }
    } catch (e) { /* on réessaie */ }
    s.timer = setTimeout(tick, s.connected ? 3000 : FAST ? 300 : 1000);
  };
  s.timer = setTimeout(tick, 10);
  return s;
}
async function vodAccept(id) {
  if (!povIsPlayer()) throw new Error('Connecte-toi avec ton code.');
  const x = xfer.mine.find(y => y.id === Number(id));
  if (!x) throw new Error('Proposition introuvable.');
  const m = x.meta || {}, d = new Date(m.date || Date.now());
  store.data.vodRecv = store.data.vodRecv || {};
  if (!store.data.vodRecv[x.id]) {
    const dir = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}h${two(d.getMinutes())} ${povQueue(m.queue)} (coach ${x.id})`;
    fs.mkdirSync(path.join(vodRoot(), dir), { recursive: true });
    store.data.vodRecv[x.id] = { dir, at: Date.now() };
    store.save();
  }
  await cloud.vodSet(session.token, x.id, 'en_cours', 0);
  x.status = 'en_cours';
  playerXferSession(x);
  refreshView();
  return { ok: true, message: 'Réception en cours. Garde l\'app ouverte ; celle de ton coach doit l\'être aussi.' };
}
async function vodRefuse(id) {
  await cloud.vodSet(session.token, Number(id), 'refuse', 0);
  xferClose(Number(id));
  await pollVodMine();
  return { ok: true };
}
// la fin : tailles et empreintes vérifiées, puis la partie apparaît dans « Vidéos de ton coach »
async function recvDone(s) {
  const x = s.x, dir = recvDir(x), bad = [];
  for (const f of s.files) {
    const p = path.join(dir, f.name);
    let ok = false;
    try { ok = fs.statSync(p).size === f.size && (!f.sha256 || await sha256File(p) === f.sha256); } catch (e) { /* manquant */ }
    if (!ok) { bad.push(f.name); try { fs.truncateSync(p, 0); } catch (e) { /* absent */ } }
  }
  if (s.win && !s.win.isDestroyed()) s.win.webContents.send('vod:xfer', { type: 'tell', data: { type: bad.length ? 'bad' : 'ok', bad } });
  if (bad.length) { s.err = 'Vérification ratée, nouvel essai…'; s.readyAt = 0; refreshView(); return; }
  const m = x.meta || {};
  const meta = { v: 1, id: `${m.vodId || 'vod'}-${x.id}`, gameId: m.gameId, queue: m.queue || 'perso', date: m.date, since: m.since, size: m.size, players: m.players || {}, parts: m.parts || [], clock: m.clock || [], notes: m.notes || [], received: true, from: 'coach', xferId: x.id };
  fs.writeFileSync(path.join(dir, 'partie.json'), JSON.stringify(meta));
  store.data.vodRecv[x.id].done = true;
  store.save();
  await cloud.vodSet(session.token, x.id, 'fini', 1).catch(() => {});
  setTimeout(() => xferClose(x.id), 1500);
  vodCache = null;
  notifyCoach('Vidéo de ton coach reçue', (m.title || 'Partie') + ' : Séances › Vidéos de ton coach.');
  pollVodMine();
  refreshView();
}
ipcMain.on('vod:chunk', (e, m) => {
  const s = xferOf(e);
  if (!s || s.role !== 'recv' || !m) return;
  try {
    if (m.name === '#ctl') {
      const c = JSON.parse(String(m.buf));
      if (c.type === 'file') {
        const f = s.files.find(y => y.name === c.name);
        if (!f) return;
        if (s.cur && s.fds[s.cur]) { fs.closeSync(s.fds[s.cur]); delete s.fds[s.cur]; }
        const p = path.join(recvDir(s.x), f.name);
        const from = Math.max(0, Math.min(Number(c.from) || 0, f.size));
        if (!fs.existsSync(p)) fs.writeFileSync(p, Buffer.alloc(0));
        fs.truncateSync(p, from);
        s.fds[f.name] = fs.openSync(p, 'r+');
        s.pos[f.name] = from; s.cur = f.name; s.connected = true; s.err = '';
        refreshView();
      } else if (c.type === 'end') {
        if (s.fds[c.name]) { fs.closeSync(s.fds[c.name]); delete s.fds[c.name]; }
        if (s.cur === c.name) s.cur = null;
      } else if (c.type === 'done') recvDone(s);
      return;
    }
    const fd = s.cur && s.fds[s.cur];
    if (!fd) return;
    const b = Buffer.from(m.buf);
    fs.writeSync(fd, b, 0, b.length, s.pos[s.cur]);
    s.pos[s.cur] += b.length;
    s.got += b.length;
    if (Date.now() - s.progAt > 2000) {
      s.progAt = Date.now();
      cloud.vodSet(session.token, s.id, 'en_cours', s.total ? s.got / s.total : 0).catch(() => {});
      refreshView();
    }
  } catch (err) { s.err = err.message; }
});
ipcMain.on('vod:out', (e, m) => {
  const s = xferOf(e);
  if (!s || !m) return;
  const d = m.data || {};
  if (s.role === 'send') {
    if (['offer', 'ice'].includes(m.kind)) cloud.coachVodSend(getPushToken(), s.id, m.kind, Object.assign({}, d, { nonce: s.nonce })).catch(() => {});
    if (m.kind === 'reply' && d.type === 'ok') setTimeout(() => { pollVodXfers(); }, 500);
    return;
  }
  if (['answer', 'ice'].includes(m.kind)) cloud.vodSend(session.token, s.id, m.kind, Object.assign({}, d, { nonce: s.nonce })).catch(() => {});
  if (m.kind === 'state') {
    if (d.s === 'connected') { s.connected = true; refreshView(); }
    if (['failed', 'disconnected', 'closed'].includes(d.s) && !(store.data.vodRecv[s.id] || {}).done) {
      s.connected = false; s.readyAt = Date.now() - (FAST ? 6000 : 30e3); // on redemande bientôt
      cloud.vodSet(session.token, s.id, 'pause', s.total ? s.got / s.total : 0).catch(() => {});
      refreshView();
    }
  }
});

// ---------------------------------------------------------------- pros en direct (1.6.72)
// Ordinateur du coach : parties classées en cours des pros (src/prolive.js, clé Riot). Les joueurs les reçoivent
// par la boîte des moments clés (une ligne « pros-en-direct » par joueur, coach_moments_push / moments_get) :
// léger, sans toucher au serveur ; l'instantané complet, lui, part rarement.
const PROS_LIVE_ROW = 'pros-en-direct';
let proLive = null, proLiveTimer = null, proLivePushAt = 0, proLivePushT = null, proLivePulled = null;
function proAccounts() {
  const pt = matchups && matchups.pros;
  if (!pt || !pt.index) return [];
  const out = [];
  for (const region of Object.keys(pt.data.apex || {})) {
    for (const t of pt.tracked(region)) if (t.pro) out.push({ puuid: t.puuid, region, rid: t.rid, tier: t.tier, pro: t.pro });
  }
  return out;
}
function prosLiveView() {
  if (process.env.COACHING_LOL_TEST && process.env.COACHING_LOL_PROSLIVE) { try { return JSON.parse(fs.readFileSync(process.env.COACHING_LOL_PROSLIVE, 'utf8')); } catch (e) { return null; } }
  if (proLive) return proLive.view();
  return proLivePulled; // joueur : dernière vue reçue du coach
}
function startProLive() {
  if (proLive || process.env.COACHING_LOL_TEST || !isCoachMachine() || !matchups || !matchups.pros) return;
  proLive = new proLiveMod.ProLive({
    accounts: proAccounts,
    apex: () => { const pt = matchups && matchups.pros; return pt ? [].concat(...Object.values(pt.data.apex || {}).map(x => x.list || [])) : []; },
    lastPlayed: () => {
      const pt = matchups && matchups.pros, out = {};
      for (const [k, t] of Object.entries((pt && pt.data.seen) || {})) { const p = k.split('|')[1]; if (p && (!out[p] || t > out[p])) out[p] = t; }
      return out;
    },
    client: () => new RiotClient(getSecret('apiKey'), { delayMs: 250, base: RIOT_BASE }),
    champKeys: () => store.data.settings.champKeys || {},
    rates: () => store.data.settings.roleRates || null,
    // pros en live sur Twitch (1.6.75) : leurs comptes vérifiés en premier, toutes les 90 s
    streaming: () => { try { const v = streams && streams.view(); return new Set(((v && v.live) || []).map(x => x.id)); } catch (e) { return new Set(); } },
    onChange: () => { if (session && session.source === 'local') refreshView(); pushProsLive(); }
  });
  const tick = () => { if (getSecret('apiKey') && matchups) proLive.tick().catch(() => {}); };
  proLiveTimer = setInterval(tick, 5000);
}
// envoi aux joueurs : quand la liste des parties change, au plus toutes les 2 min
function pushProsLive() {
  if (!cloud || !isCoachMachine() || !proLive || proLivePushT) return;
  const wait = Math.max(0, proLivePushAt + 2 * 60e3 - Date.now());
  proLivePushT = setTimeout(async () => {
    proLivePushT = null;
    proLivePushAt = Date.now();
    const v = proLive.view();
    // 1.6.86 : avec les pros en live sur Twitch (leur chaîne), pour le bouton « Voir son stream » du téléphone
    let live = [];
    try { live = (((streams && streams.view()) || {}).live || []).map(s => ({ id: s.id, login: s.login })).filter(s => s.id && s.login).slice(0, 60); } catch (e) { live = []; }
    const data = { at: v.at, n: v.n, regions: v.regions, games: v.games.slice(0, 30), live };
    const items = store.data.players.map(p => ({ playerId: p.id, matchId: PROS_LIVE_ROW, date: Date.now(), data }));
    try { for (let i = 0; i < items.length; i += 40) await cloud.coachMomentsPush(getPushToken(), items.slice(i, i + 40)); } catch (e) { /* prochain changement */ }
  }, wait);
}
// joueur relié : relit les pros en direct toutes les 2 min
async function pullProsLive() {
  if (!cloud || !session || session.source !== 'cloud' || session.role !== 'joueur') return;
  try {
    const r = await cloud.momentsGet(session.token, PROS_LIVE_ROW);
    const v = r && r.moments;
    if (v && JSON.stringify(v) !== JSON.stringify(proLivePulled)) { proLivePulled = v; send('prosLive', v); }
  } catch (e) { /* pas encore envoyé par le coach, ou hors ligne */ }
}
// cadrage d'un logo d'équipe (1.6.73) : sombre (pastille claire) et/ou large (pastille plus large), d'après ses pixels
async function logoTone(url) {
  if (!/^https:\/\/static\.wikia\.nocookie\.net\//.test(url)) return null;
  const { nativeImage } = require('electron');
  // les miniatures de Fandom arrivent en WebP, que nativeImage ne lit pas : « format=original » donne le PNG
  const res = await net.fetch(url + (url.includes('?') ? '&' : '?') + 'format=original');
  if (!res.ok) return null;
  const img = nativeImage.createFromBuffer(Buffer.from(await res.arrayBuffer()));
  if (img.isEmpty()) return null;
  return streamsMod.toneOf(img.toBitmap(), img.getSize());
}
function startStreams() {
  if (streams || process.env.COACHING_LOL_TEST) return;
  streams = new streamsMod.StreamWatcher({ dir: path.join(app.getPath('userData'), 'streams'), fetchFn: (u, o) => net.fetch(u, o), onChange: v => send('streams', v), analyze: logoTone });
  streams.start(8000);
}
const debriefMod = require('./src/debrief');
const claudeMod = require('./src/claude');
const trendsMod = require('./src/trends');
const Stats = require('./renderer/stats');
const { pathToFileURL } = require('url');
// vidéos des moments : lues dans l'app par l'adresse clip://v/<joueur_partie>/<fichier>.webm
protocol.registerSchemesAsPrivileged([
  { scheme: 'clip', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } },
  { scheme: 'vod', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } } // directs enregistrés (1.6.78)
]);
// son de l'ordinateur avec l'écran (option du joueur, 1.6.78) : sur macOS 13 ou plus, ScreenCaptureKit
if (process.platform === 'darwin') app.commandLine.appendSwitch('enable-features', 'MacLoopbackAudioForScreenShare,MacSckSystemAudioLoopbackOverride');
// tests : micro factice de Chromium (un bip), pour vérifier que la voix du joueur arrive chez le coach
if (process.env.COACHING_LOL_TEST && process.env.COACHING_LOL_FAKE_MIC) app.commandLine.appendSwitch('use-fake-device-for-media-stream');
const { spawn } = require('child_process');

const REPO = 'theofauviaux-stack/coaching-lol';
let win = null;
let store = null;
let syncing = false;
let syncTimer = null;
let pushTimer = null;
let remoteTimer = null;

// Session ouverte avec un code : { role: 'coach' | 'joueur', playerId, source: 'local' | 'cloud', token }
let session = null;
let remoteData = null; // données lues sur le serveur (ordinateur d'un joueur)
const limiter = new access.Limiter();
const cloudConfig = process.env.COACHING_LOL_CLOUD ? JSON.parse(process.env.COACHING_LOL_CLOUD) : cloudMod.loadConfig(path.join(__dirname, 'src'));
const cloud = cloudConfig ? new cloudMod.CloudClient(cloudConfig) : null;

// ---------------------------------------------------------------- secrets (chiffrés par le système si possible)
// apiKey : clé Riot · coachCode : code coach · cloudSecret : clé secrète du projet Supabase
function getSecret(name) {
  const s = store.data.settings;
  if (s[name + 'Enc'] && safeStorage.isEncryptionAvailable()) {
    try { return safeStorage.decryptString(Buffer.from(s[name + 'Enc'], 'base64')); } catch (e) { return ''; }
  }
  return s[name] || '';
}
function setSecret(name, value) {
  const s = store.data.settings;
  if (value && safeStorage.isEncryptionAvailable()) {
    s[name + 'Enc'] = safeStorage.encryptString(value).toString('base64');
    s[name] = '';
  } else {
    delete s[name + 'Enc'];
    s[name] = value || '';
  }
  store.save();
}
const SECRET_FIELDS = ['apiKey', 'apiKeyEnc', 'coachCode', 'coachCodeEnc', 'cloudSecret', 'cloudSecretEnc', 'pushToken', 'pushTokenEnc'];

// Jeton d'envoi propre à l'ordinateur du coach : généré ici, jamais affiché ; seule son empreinte
// (SHA-256) est enregistrée dans la base (table push_keys). Remplace la clé secrète du projet.
function getPushToken() {
  let t = getSecret('pushToken');
  if (!t) { t = crypto.randomBytes(32).toString('hex'); setSecret('pushToken', t); }
  return t;
}
const pushKeyHash = () => crypto.createHash('sha256').update(getPushToken()).digest('hex');

const isCoachMachine = () => !!getSecret('coachCode');
function ensurePlayerCodes() {
  let n = 0;
  for (const p of store.data.players) if (!p.code) { p.code = access.randomCode(store.data, getSecret('coachCode')); n++; }
  if (n) store.save();
}
// Ordinateur déjà utilisé par le coach (versions 1.0.x) mais sans code coach : on le fait créer
const needsCoachSetup = () => !isCoachMachine() && (store.data.players.length > 0 || !!getSecret('apiKey'));
const isCoach = () => session && session.role === 'coach';
const canEdit = () => isCoach() && session.source === 'local';

// ---------------------------------------------------------------- données envoyées à l'interface
function viewData() {
  const base = { appVersion: app.getVersion(), cloudConfigured: !!cloud, update: updateView() };
  if (!session) {
    return Object.assign(base, { locked: true, setup: needsCoachSetup(), coachMachine: isCoachMachine(), blockedMs: limiter.blockedFor() });
  }
  let d;
  if (session.source === 'cloud') {
    d = JSON.parse(JSON.stringify(remoteData));
    d.settings.ddVersion = store.data.settings.ddVersion;
    d.settings.champs = store.data.settings.champs;
    d.settings.ranges = store.data.settings.ranges;
    for (const k of ['champTags', 'runeTrees', 'items', 'itemCats', 'perkIcons', 'spellKeys', 'champSpells']) d.settings[k] = store.data.settings[k];
  } else {
    d = access.filterForSession(store.data, session);
  }
  for (const k of SECRET_FIELDS) delete d.settings[k];
  d.settings.overlayPos = store.data.settings.overlayPos || null; // note de l'exercice placée sur cet ordinateur (1.6.71)
  // ordinateur du coach : les matchups ADC en direct (la collecte tourne), pas seulement le dernier résumé enregistré
  if (matchups && isCoachMachine() && session.source !== 'cloud') d.settings.matchups = matchups.summary();
  d.session = { role: session.role, playerId: session.playerId, source: session.source, readOnly: !canEdit() };
  d.bookings = bookingsView();
  d.analyses = analysesView();
  d.claude = claudeView();
  d.bilanDrafts = bilansView();
  d.drill = drillView();
  d.skins = skinsView();
  d.champSelect = champSel.state;
  d.streams = streamsView();
  d.prosLive = prosLiveView();
  Object.assign(d, povViewData()); // écran du joueur en direct (1.6.77)
  for (const pl of d.players || []) if (pl.courses && pl.courses.skins) pl.courses.skins = fixServerSkins(pl.courses.skins);
  if (canEdit()) d.matchupsView = matchupsView();
  if (session.role === 'joueur') mergePendingCustoms(d);
  if (session.role === 'joueur' && session.source === 'cloud') mergeMyCourses(d);
  if (session.source === 'cloud') d.reports = session.role === 'joueur' ? reports.mine.map(r => Object.assign({ playerId: session.playerId }, r)) : [];
  if (canEdit()) {
    const k = getSecret('apiKey');
    d.coach = {
      hasKey: !!k, keyPreview: k ? k.slice(0, 11) + '…' + k.slice(-4) : '',
      coachCode: getSecret('coachCode'),
      cloud: {
        configured: !!cloud, hasSecret: !!getSecret('cloudSecret'),
        lastPush: store.data.settings.lastPush || null, lastError: store.data.settings.pushError || '',
        linked: !!store.data.settings.lastPush && !store.data.settings.pushError,
        everLinked: !!store.data.settings.lastPush, // 1.6.76 : déjà relié, seul le dernier envoi a échoué
        keyHash: pushKeyHash()
      },
      update: updateInfo,
      lol: lolInstallView()
    };
    d.live = { enabled: !!k, games: live.games, checkedAt: live.checkedAt, error: live.error, checking: live.checking };
  }
  return Object.assign(base, d, { locked: false });
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}
const refreshView = () => send('data:changed', viewData());

function requireEdit() {
  if (!canEdit()) throw new Error('Action réservée au coach.');
}
// chaque modification : enregistrer, rafraîchir l'écran, envoyer au serveur un peu plus tard
function changed(pushDelay = 8000) {
  store.save();
  schedulePush(pushDelay);
  return viewData();
}

// ---------------------------------------------------------------- connexion par code
async function login(code) {
  code = String(code || '');
  const wait = limiter.blockedFor();
  if (wait) return { ok: false, message: 'Trop d\'essais. Réessaie dans ' + Math.ceil(wait / 1000) + ' s.' };

  const local = access.checkLocalCode(store.data, code, getSecret('coachCode'));
  if (local) {
    limiter.ok();
    session = Object.assign(local, { source: 'local' });
    // joueur sur l'ordinateur du coach : on ouvre aussi sa session sur le serveur (analyses, envoi de vidéos)
    if (session.role === 'joueur' && cloud) {
      try {
        const r = await cloud.login(code);
        if (r.role === 'joueur' && r.playerId === session.playerId) session.cloudToken = r.token;
      } catch (e) { /* serveur injoignable : analyses indisponibles pour cette session */ }
    }
    if (canEdit()) setTimeout(pollLive, 1500);
    return { ok: true, data: viewData() };
  }
  // Ordinateur du coach : tous les codes sont connus ici, inutile d'interroger le serveur
  if (isCoachMachine() || !cloud) {
    limiter.fail();
    return { ok: false, message: cloud || isCoachMachine() ? 'Code inconnu.' : 'Cet ordinateur n\'est pas encore relié au serveur du coach.' };
  }
  try {
    const r = await cloud.login(code);
    const remote = await cloud.getData(r.token);
    limiter.ok();
    session = { role: r.role, playerId: r.playerId, source: 'cloud', token: r.token };
    proLivePulled = null; setTimeout(pullProsLive, 1500); // pros en direct du nouveau compte
    remoteData = cloudMod.dataFromCloud(remote, store.data);
    startRemoteRefresh();
    setTimeout(scanGameLogs, 2000); // skins de ses parties (journaux de LoL)
    await refreshBookings();
    await refreshReports();
    await refreshCourses();
    await refreshAnalyses();
    return { ok: true, data: viewData() };
  } catch (e) {
    if (e.code === 'code_inconnu') limiter.fail();
    return { ok: false, message: e.message };
  }
}

function logout() {
  if (drill) drillStop();
  if (session && session.token && cloud) cloud.logout(session.token);
  if (session && session.cloudToken && cloud) cloud.logout(session.cloudToken);
  session = null;
  remoteData = null;
  bookings.mine = []; bookings.busy = [];
  reports.mine = [];
  coursesState.mine = {};
  if (!isCoachMachine()) Object.assign(analyses, { list: [], loaded: false, error: '' });
  if (remoteTimer) clearInterval(remoteTimer);
  Object.assign(live, { games: [], checkedAt: null, error: '', first: true });
  return viewData();
}

// Ordinateur d'un joueur : on relit le serveur toutes les 5 minutes, sans rien afficher
function startRemoteRefresh() {
  if (remoteTimer) clearInterval(remoteTimer);
  remoteTimer = setInterval(async () => {
    if (!session || session.source !== 'cloud') return clearInterval(remoteTimer);
    try {
      const seen = new Set(((((remoteData && remoteData.players) || []).find(p => p.id === session.playerId) || {}).bilans || []).map(b => b.id));
      const before = new Set(Object.entries(((((remoteData && remoteData.players) || []).find(p => p.id === session.playerId) || {}).courses) || {}).filter(([, c]) => c && c.assigned).map(([id]) => id));
      remoteData = cloudMod.dataFromCloud(await cloud.getData(session.token), store.data);
      const me = ((remoteData.players || []).find(p => p.id === session.playerId) || {});
      for (const b of me.bilans || []) if (!seen.has(b.id) && session.role === 'joueur') notifyCoach('Nouveau bilan de ton coach', 'Bilan de ' + (b.label || 'ce mois') + ' : il est sur ton tableau de bord.');
      for (const [id, c] of Object.entries(me.courses || {})) if (c && c.assigned && !before.has(id) && session.role === 'joueur') notifyCoach('Nouveau cours de ton coach', '« ' + courseTitle(id) + ' » t\'attend dans Cours.');
      refreshView();
    } catch (e) {
      if (e.code === 'session_expiree') { logout(); refreshView(); }
    }
  }, 5 * 60 * 1000);
}

// ---------------------------------------------------------------- envoi vers le serveur (ordinateur du coach)
let pushFails = 0;
function schedulePush(delay = 8000) {
  if (!cloud || !isCoachMachine()) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(pushNow, delay);
}
async function pushNow() {
  if (!cloud || !isCoachMachine()) return { ok: false, message: 'Serveur non configuré.' };
  const secret = getSecret('cloudSecret');
  const snapshot = cloudMod.buildSnapshot(store.data, getSecret('coachCode'));
  try {
    if (secret) await cloud.push(snapshot, secret);
    else await cloud.pushWithToken(snapshot, getPushToken());
    store.data.settings.lastPush = Date.now();
    store.data.settings.pushError = '';
    pushFails = 0;
    store.save();
    return { ok: true };
  } catch (e) {
    store.data.settings.pushError = e.message;
    store.save();
    clearTimeout(pushTimer);
    // nouvel essai : 2 min après un premier échec (souvent passager : serveur occupé), puis toutes les 10 min (1.6.76)
    pushTimer = setTimeout(pushNow, (pushFails++ ? 10 : 2) * 60 * 1000);
    return { ok: false, message: e.message };
  } finally {
    if (canEdit()) refreshView();
  }
}

// ---------------------------------------------------------------- réservations de coaching
// Elles vivent sur le serveur (les joueurs réservent depuis leur ordinateur). L'app du coach les lit avec
// le jeton d'envoi de son ordinateur ; l'app d'un joueur avec son jeton de session.
const FAST = !!process.env.COACHING_LOL_FAST; // tests : rafraîchissements rapides
const ACTIVE = ['en_attente', 'proposee', 'acceptee', 'en_cours'];
const bookings = { all: [], mine: [], busy: [], loaded: false, error: '' };
const notifiedRequests = new Set();
const warnedEnds = new Set();
let bookingsKey = '';
const slotOf = b => (b.status === 'proposee' ? b.proposed : b.start);
const playerName = id => ((store.data.players.find(p => p.id === id) || {}).riotId || 'Un joueur').split('#')[0];
const fmtSlot = iso => {
  const d = new Date(iso);
  const day = d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long' });
  const h = parseInt(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).format(d), 10);
  return day + ', ' + h + ' h – ' + ((h + 1) % 24) + ' h';
};

function notifyCoach(title, body) {
  try {
    if (Notification.isSupported()) {
      const n = new Notification({ title, body });
      n.on('click', () => { if (win) { win.show(); win.focus(); } });
      n.show();
    }
  } catch (e) { /* notifications indisponibles */ }
  send('coach:alert', { title, body });
}

async function refreshBookings() {
  if (!cloud) return;
  const before = JSON.stringify([bookings.all, bookings.mine, bookings.busy, bookings.error]);
  try {
    if (isCoachMachine()) {
      const r = await cloud.coachBookings(getPushToken());
      bookings.all = r.all || [];
      for (const b of bookings.all) {
        if (b.status === 'en_attente' && !notifiedRequests.has(b.id)) {
          notifiedRequests.add(b.id);
          if (bookings.loaded) notifyCoach('Nouvelle demande de coaching', playerName(b.playerId) + ' : ' + fmtSlot(b.start));
        }
      }
      bookings.loaded = true;
    } else if (session && session.source === 'cloud' && session.role === 'joueur') {
      const r = await cloud.bookingsMine(session.token);
      bookings.mine = r.mine || [];
      bookings.busy = r.busy || [];
    }
    bookings.error = '';
  } catch (e) {
    bookings.error = e.message;
  }
  if (session && JSON.stringify([bookings.all, bookings.mine, bookings.busy, bookings.error]) !== before) refreshView();
}

// ---------------------------------------------------------------- fiches de séance remplies par les joueurs
// Ordinateur d'un joueur : il remplit sa fiche, envoyée au serveur. Ordinateur du coach : les fiches du serveur
// sont recopiées ici (store.data.reports) ; une fiche remplie sur cet ordinateur part au serveur dès que possible.
const reports = { mine: [], loaded: false };
const sameReport = (a, b) => a.playerId === b.playerId && a.sessionId === b.sessionId;
function cleanReport(data) {
  const d = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  const json = JSON.stringify(d);
  if (json.length > 20000) throw new Error('Fiche trop longue.');
  return JSON.parse(json);
}
async function refreshReports() {
  if (!cloud || !session) return;
  let dirty = false;
  try {
    if (isCoachMachine()) {
      const key = getPushToken();
      for (const r of store.data.reports.filter(x => x.pending)) {
        const res = await cloud.coachReportSave(key, r.playerId, r.sessionId, r.data);
        r.updatedAt = res.updatedAt || r.updatedAt;
        delete r.pending;
        dirty = true;
      }
      const res = await cloud.coachReports(key);
      for (const r of res.reports || []) {
        const cur = store.data.reports.find(x => sameReport(x, r));
        if (cur && (cur.pending || new Date(r.updatedAt) <= new Date(cur.updatedAt))) continue;
        if (cur) Object.assign(cur, r); else store.data.reports.push(r);
        dirty = true;
        const s = store.data.sessions.find(x => x.id === r.sessionId);
        if (reports.loaded) notifyCoach('Fiche de séance remplie', playerName(r.playerId) + (cur ? ' a modifié sa fiche' : ' a rempli sa fiche') + (s && s.date ? ' (séance du ' + new Date(s.date).toLocaleDateString('fr-FR') + ').' : '.'));
      }
      reports.loaded = true;
      if (dirty) store.save();
    } else if (session.source === 'cloud' && session.role === 'joueur') {
      const res = await cloud.reportsMine(session.token);
      const next = res.reports || [];
      dirty = JSON.stringify(next) !== JSON.stringify(reports.mine);
      reports.mine = next;
    }
  } catch (e) { /* serveur injoignable : on réessaie au prochain passage */ }
  if (dirty) refreshView();
}
async function saveReport({ sessionId, data }) {
  if (!session || session.role !== 'joueur') throw new Error('La fiche se remplit depuis l\'espace du joueur.');
  const clean = cleanReport(data);
  if (session.source === 'cloud') {
    if (!(remoteData.sessions || []).some(s => s.id === sessionId)) throw new Error('Cette séance n\'existe plus.');
    await cloud.reportSave(session.token, sessionId, clean);
    const res = await cloud.reportsMine(session.token);
    reports.mine = res.reports || [];
    return viewData();
  }
  if (!store.data.sessions.some(s => s.id === sessionId && s.playerId === session.playerId)) throw new Error('Cette séance n\'existe plus.');
  const r = { playerId: session.playerId, sessionId, data: clean, updatedAt: new Date().toISOString(), pending: true };
  const cur = store.data.reports.find(x => sameReport(x, r));
  if (cur) Object.assign(cur, r); else store.data.reports.push(r);
  store.save();
  refreshReports(); // envoi au serveur en arrière-plan
  return viewData();
}

// ---------------------------------------------------------------- cours : progression des joueurs, cours assignés
// Ordinateur d'un joueur : sa progression (leçons vues, quiz, réponses gardées) part au serveur (course_progress).
// Ordinateur du coach : cette progression est recopiée dans la fiche du joueur (players[].courses), à côté des
// cours que le coach lui assigne ; tout repart chez le joueur avec les données du coach.
const coursesData = require('./renderer/courses');
const coursMod = require('./src/cours-progress');
const coursesState = { mine: {}, loaded: false };
const courseTitle = id => { const c = coursesData.byId(id); return c ? c.t : id; };
async function courseProgress({ playerId, courseId, patch }) {
  if (!session) throw new Error('Session expirée : entre à nouveau ton code.');
  if (!coursMod.validId(String(courseId || '')) || !coursesData.byId(courseId)) throw new Error('Cours inconnu.');
  const raw = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
  if ('assigned' in raw) { // le coach assigne (ou retire) un cours
    requireEdit();
    const p = playerOf(playerId);
    p.courses = p.courses || {};
    const cur = Object.assign({}, p.courses[courseId] || {});
    if (raw.assigned) cur.assigned = Date.now(); else delete cur.assigned;
    p.courses[courseId] = cur;
    return { ok: true, data: changed(1500) };
  }
  if (session.role !== 'joueur' || session.playerId !== playerId) throw new Error('La progression se garde depuis l\'espace du joueur.');
  const clean = coursMod.cleanPatch(raw);
  if (session.source === 'cloud') {
    const next = coursMod.apply(coursesState.mine[courseId], clean);
    const res = await cloud.courseSave(session.token, courseId, coursMod.playerPart(next));
    coursesState.mine[courseId] = Object.assign(next, { updatedAt: res.updatedAt || null });
    return { ok: true, data: viewData() };
  }
  const p = playerOf(playerId); // joueur connecté sur l'ordinateur du coach
  p.courses = p.courses || {};
  p.courses[courseId] = coursMod.apply(p.courses[courseId], clean);
  return { ok: true, data: changed(4000) };
}
// vue du joueur relié au serveur : sa progression récente, réunie avec celle que le coach a renvoyée
function mergeMyCourses(d) {
  const me = (d.players || []).find(p => p.id === session.playerId);
  if (!me) return;
  const all = Object.assign({}, me.courses || {});
  for (const [id, pr] of Object.entries(coursesState.mine)) all[id] = coursMod.combine(all[id], coursMod.playerPart(pr));
  me.courses = all;
}
async function refreshCourses() {
  if (!cloud || !session) return;
  let dirty = false;
  try {
    if (isCoachMachine()) {
      const res = await cloud.coachCourses(getPushToken());
      for (const r of res.courses || []) {
        const p = store.data.players.find(x => x.id === r.playerId);
        if (!p || !coursMod.validId(String(r.courseId || ''))) continue;
        p.courses = p.courses || {};
        const cur = p.courses[r.courseId] || {};
        if (cur.syncedAt === r.updatedAt) continue;
        const next = Object.assign(coursMod.combine(cur, r.data), { syncedAt: r.updatedAt });
        if (coursesState.loaded && !coursMod.passed(cur) && coursMod.passed(next)) notifyCoach('Cours validé', playerName(p.id) + ' a validé « ' + courseTitle(r.courseId) + ' ».');
        p.courses[r.courseId] = next;
        dirty = true;
      }
      coursesState.loaded = true;
      if (dirty) store.save();
    } else if (session.source === 'cloud' && session.role === 'joueur') {
      await flushDrillPending();
      const res = await cloud.coursesMine(session.token);
      const next = {};
      for (const r of res.courses || []) if (coursMod.validId(String(r.courseId || ''))) next[r.courseId] = Object.assign({}, r.data, { updatedAt: r.updatedAt });
      for (const row of drillQueue().rows(session.playerId)) next[row] = runQ.mergeRuns(next[row], drillQueue().get(session.playerId, row), drillMod.KEEP); // pas encore reçus par le serveur
      dirty = JSON.stringify(next) !== JSON.stringify(coursesState.mine);
      coursesState.mine = next;
    }
  } catch (e) { /* serveur injoignable : on réessaie au prochain passage */ }
  if (dirty) refreshView();
}

// séances en cours, par joueur (un créneau accepté qui suit immédiatement est inclus : 2 h)
function coachingNow() {
  const groups = {};
  for (const b of bookings.all) {
    if (b.status !== 'en_cours' || !b.startedAt) continue;
    const g = groups[b.playerId] || (groups[b.playerId] = { playerId: b.playerId, id: b.id, startedAt: new Date(b.startedAt).getTime(), minutes: 0 });
    g.minutes += b.duration || 60;
  }
  return Object.values(groups).map(g => Object.assign(g, { endsAt: g.startedAt + g.minutes * 60000 }));
}

// timer du coach : prévenir 5 minutes avant la fin, puis terminer la séance à l'heure
async function watchCoaching() {
  if (!isCoachMachine()) return;
  for (const g of coachingNow()) {
    const left = g.endsAt - Date.now();
    const key = g.playerId + ':' + g.startedAt;
    if (left <= 5 * 60000 && left > 0 && !warnedEnds.has(key)) {
      warnedEnds.add(key);
      notifyCoach('Coaching : plus que 5 minutes', 'Séance avec ' + playerName(g.playerId) + ', fin à ' + new Date(g.endsAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + '.');
    }
    if (left <= 0) {
      try { await cloud.coachBook(getPushToken(), 'terminer', g.id); } catch (e) { /* nouvel essai au prochain passage */ }
      notifyCoach('Coaching terminé', 'Fin de la séance avec ' + playerName(g.playerId) + '.');
      await refreshBookings();
    }
  }
}

function bookingsView() {
  if (!session || !cloud) return null;
  const linked = isCoachMachine() ? !!store.data.settings.lastPush : session.source === 'cloud'; // un envoi raté ne coupe pas les réservations
  if (session.role === 'coach') {
    if (session.source !== 'local') return null;
    return { linked, all: bookings.all, coaching: coachingNow(), error: bookings.error };
  }
  if (session.source === 'local') {
    const id = session.playerId;
    return {
      linked, mine: bookings.all.filter(b => b.playerId === id).map(({ playerId, ...b }) => b), // eslint-disable-line no-unused-vars
      busy: bookings.all.filter(b => b.playerId !== id && ACTIVE.includes(b.status)).map(slotOf), error: bookings.error
    };
  }
  return { linked, mine: bookings.mine, busy: bookings.busy, error: bookings.error };
}

async function bookingAction({ action, id, start }) {
  if (!session) throw new Error('Session fermée.');
  if (!cloud) throw new Error('Serveur non configuré.');
  const playerActions = ['demander', 'annuler', 'accepter_proposition', 'refuser_proposition'];
  const coachActions = ['accepter', 'proposer', 'annuler', 'demarrer', 'terminer'];
  if (session.role === 'joueur') {
    if (!playerActions.includes(action)) throw new Error('Action réservée au coach.');
    if (session.source === 'cloud') await cloud.book(session.token, action, id, start);
    else await cloud.coachBook(getPushToken(), action === 'annuler' ? 'annuler_joueur' : action, id, start, session.playerId);
  } else {
    if (!canEdit()) throw new Error('Action réservée au coach, sur son ordinateur.');
    if (!coachActions.includes(action)) throw new Error('Action inconnue.');
    await cloud.coachBook(getPushToken(), action, id, start);
    if (action === 'demarrer') warnedEnds.clear();
  }
  await refreshBookings();
  return { ok: true, data: viewData() };
}

// ---------------------------------------------------------------- synchro Riot (silencieuse, ordinateur du coach)
async function runSync(playerIds) {
  const key = getSecret('apiKey');
  if (syncing || polling || !key || maintenanceOn()) return; // maintenance : l'API Riot sert aux Counterpicks
  syncing = true;
  const client = new RiotClient(key, { base: RIOT_BASE });
  const players = store.data.players.filter(p => !playerIds || playerIds.includes(p.id));
  try {
    for (const p of players) {
      try {
        // lots de 30 parties, enregistrés au fur et à mesure, jusqu'à ce que tout l'historique soit vérifié
        let r, guard = 0;
        do {
          r = await syncPlayer(store.data, client, p, { maxGames: store.data.settings.maxGamesPerSync || 30, onTimeline: saveMomentsFrom });
          store.save();
          if (session && session.source === 'local') refreshView();
        } while (r.remaining > 0 && ++guard < 20);
      } catch (e) {
        p.status = 'error';
        p.statusText = e.message;
        if (e.code === 'KEY' || e.code === 'NO_KEY') break;
      }
      store.save();
      if (session && session.source === 'local') refreshView();
    }
    store.data.settings.lastSync = Date.now();
    store.save();
  } finally {
    syncing = false;
    if (session && session.source === 'local') refreshView();
    schedulePush(1000);
    setTimeout(pushMoments, 3000); // moments des nouvelles parties, pour les joueurs
    setTimeout(() => { try { refreshTrends(); } catch (e) { /* au prochain passage */ } }, 1500);
  }
}

// Relevé du rang toutes les 5 minutes (une requête par joueur) : c'est ce qui permet de connaître
// les LP de chaque partie. Si de nouvelles parties sont comptées, on les récupère quelques minutes après
// (le temps que Riot les publie).
let polling = false;
async function pollRanks() {
  const key = getSecret('apiKey');
  if (!key || syncing || polling || !store.data.players.length || maintenanceOn()) return;
  polling = true;
  const client = new RiotClient(key, { delayMs: 300, base: RIOT_BASE });
  const newGames = [];
  let changedAny = false;
  try {
    for (const p of store.data.players) {
      if (!p.puuid) continue;
      try {
        const r = lpMod.recordRank(store.data, p, await client.leagues(p.puuid, p.region));
        if (r.recorded) { changedAny = true; lpMod.attributeLp(store.data, p.id); }
        if (r.newGames > 0) newGames.push(p.id);
      } catch (e) { if (e.code === 'KEY') break; }
    }
  } finally {
    polling = false;
  }
  if (changedAny) {
    store.save();
    if (session && session.source === 'local') refreshView();
    schedulePush(2000);
  }
  if (newGames.length) {
    setTimeout(() => runSync(newGames), 3 * 60 * 1000);
    setTimeout(() => runSync(newGames), 8 * 60 * 1000); // seconde chance si Riot tarde à publier la partie
  }
}

// ---------------------------------------------------------------- parties en direct (ordinateur du coach)
// Toutes les minutes : partie en cours de chaque joueur suivi (classée Solo/Duo uniquement), avec les
// 10 participants et leur rang (rangs gardés 30 min). Notification quand une partie commence ; quand elle
// se termine, relevé de rang 2 minutes plus tard (LP de la partie au plus juste).
const live = { games: [], checkedAt: null, error: '', checking: false, first: true };
const rankCache = new Map();
const RIOT_BASE = process.env.COACHING_LOL_TEST ? process.env.COACHING_LOL_RIOT : undefined;
const champName = id => { const c = id && store.data.settings.champs && store.data.settings.champs[id.toLowerCase()]; return c ? c[1] : id || '?'; };

async function pollLive() {
  const key = getSecret('apiKey');
  if (!canEdit() || !key || live.checking || maintenanceOn()) return;
  live.checking = true;
  const client = new RiotClient(key, { delayMs: 250, base: RIOT_BASE });
  const found = new Map();
  let error = '';
  try {
    // smurfs ajoutés sans clé API : on cherche leur puuid maintenant
    for (const p of store.data.players) {
      for (const sm of p.smurfs || []) {
        if (sm.puuid || sm.missing) continue;
        try {
          const [gameName, tagLine] = sm.riotId.split('#');
          const acc = await client.account(gameName, tagLine, p.region);
          if (acc && acc.puuid) sm.puuid = acc.puuid; else sm.missing = true;
          store.save();
        } catch (e) { if (e.code === 'KEY') break; }
      }
    }
    const seen = new Set();
    for (const a of liveMod.trackedAccounts(store.data.players)) {
      if (seen.has(a.puuid)) continue;
      seen.add(a.puuid);
      // déjà vu dans une partie trouvée (deux comptes suivis dans la même partie) : inutile de redemander
      if ([...found.values()].some(f => (f.raw.participants || []).some(x => x.puuid === a.puuid))) continue;
      try {
        const raw = await client.activeGame(a.puuid, a.region);
        if (raw && raw.gameQueueConfigId === liveMod.QUEUE_SOLO && !found.has(raw.gameId)) found.set(raw.gameId, { raw, region: a.region });
      } catch (e) {
        error = e.message;
        if (e.code === 'KEY' || e.code === 'NO_KEY') break;
      }
    }
    const games = [];
    for (const [, f] of found) {
      const ranks = {};
      for (const x of f.raw.participants || []) {
        if (!x.puuid) continue;
        const c = rankCache.get(x.puuid);
        if (c && Date.now() - c.at < 30 * 60 * 1000) { ranks[x.puuid] = c.rank; continue; }
        try {
          const rk = liveMod.soloRank(await client.leagues(x.puuid, f.region));
          rankCache.set(x.puuid, { at: Date.now(), rank: rk });
          ranks[x.puuid] = rk;
        } catch (e) { if (e.code === 'KEY') break; }
      }
      games.push(Object.assign(liveMod.buildGame(f.raw, store.data.players, ranks, store.data.settings.champKeys || {}, Date.now(), store.data.settings.roleRates || null), { region: f.region }));
    }
    const before = new Set(live.games.map(g => g.gameId));
    const after = new Set(games.map(g => g.gameId));
    if (!live.first && isCoach()) {
      for (const g of games.filter(x => !before.has(x.gameId))) {
        const who = g.allies.concat(g.enemies).filter(x => x.playerId).map(x => (x.smurf ? playerName(x.playerId) + ' sur son smurf ' + x.smurf : x.gameName || playerName(x.playerId)) + ' (' + champName(x.champion) + ')');
        notifyCoach('Partie classée en cours', who.join(', ') + ' · ouvre « En direct » pour la suivre');
      }
    }
    if (live.games.some(g => !after.has(g.gameId))) setTimeout(pollRanks, FAST ? 2000 : 2 * 60 * 1000);
    if (isCoach()) for (const g of live.games.filter(x => !after.has(x.gameId))) trackEnded(g);
    for (const id of after) ended.delete(id); // revenue dans la liste (erreur passagère de Riot) : pas finie
    const sig = JSON.stringify([games.map(g => g.gameId + ':' + g.allies.concat(g.enemies).map(x => x.rank ? x.rank.lp : '').join()), error]);
    const changed = sig !== live.sig || live.first;
    Object.assign(live, { games, checkedAt: Date.now(), error, first: false, sig });
    if (changed && session && session.source === 'local') refreshView();
  } finally {
    live.checking = false;
  }
}

// ---------------------------------------------------------------- fin de partie : résultat en pop-up
// Quand une partie suivie disparaît d'« En direct », on la cherche chez Riot chaque minute (publiée en général 1 à 5
// minutes après la fin ; abandon au bout de 30 minutes). Victoire ou défaite et K/D/A de chaque joueur suivi
// arrivent en pop-up dans l'app et en notification de l'ordinateur, puis la partie est ajoutée à « Parties ».
const ended = new Map();
let checkingEnded = false;
function trackEnded(g) {
  const players = g.allies.concat(g.enemies).filter(x => x.playerId && x.puuid).map(x => ({ playerId: x.playerId, puuid: x.puuid, smurf: x.smurf || null }));
  if (!players.length) return;
  if (ended.has(g.gameId)) { ended.get(g.gameId).endedAt = Date.now(); return; }
  ended.set(g.gameId, { gameId: g.gameId, matchId: (g.platformId || 'EUW1') + '_' + g.gameId, region: g.region || 'euw', players, endedAt: Date.now() });
  setTimeout(checkEnded, FAST ? 1000 : 60 * 1000);
}
async function checkEnded() {
  const key = getSecret('apiKey');
  if (!key || !ended.size || checkingEnded) return;
  checkingEnded = true;
  const client = new RiotClient(key, { delayMs: 250, base: RIOT_BASE });
  const done = [];
  try {
    for (const e of [...ended.values()]) {
      if (Date.now() - e.endedAt > 30 * 60 * 1000) { ended.delete(e.gameId); continue; }
      let m = null;
      try { m = await client.match(e.matchId, e.region); } catch (err) { if (err.code === 'KEY') break; continue; }
      if (!m || !m.info) continue; // pas encore publiée : on réessaie à la prochaine minute
      ended.delete(e.gameId);
      const r = liveMod.gameResult(m, e.players);
      if (!r) continue;
      for (const p of r.players) p.name = playerName(p.playerId);
      done.push(r);
      announceResult(r);
    }
  } finally {
    checkingEnded = false;
  }
  if (done.length) setTimeout(() => runSync([...new Set(done.flatMap(r => r.players.map(p => p.playerId)))]), FAST ? 500 : 5000);
  if (ended.size) setTimeout(checkEnded, FAST ? 1500 : 60 * 1000);
}
function announceResult(r) {
  if (!canEdit()) return; // pop-up et notification de fin de partie : seulement le coach, sur son ordinateur
  const verdict = p => (r.remake ? 'Partie annulée (remake)' : p.win ? 'Victoire' : 'Défaite');
  const title = r.remake ? 'Partie annulée' : r.players.every(p => p.win) ? 'Victoire' : r.players.every(p => !p.win) ? 'Défaite' : 'Partie terminée';
  const names = r.players.map(p => p.name).join(' et ');
  const body = r.players.map(p => (r.players.length > 1 ? p.name + ' : ' : '') + verdict(p) + ' · ' + champName(p.champion) + ' ' + p.k + '/' + p.d + '/' + p.a + ' · ' + Math.round(r.duration / 60) + ' min').join('\n');
  try {
    if (Notification.isSupported()) {
      const n = new Notification({ title: title + ' — ' + names, body });
      n.on('click', () => { if (win) { win.show(); win.focus(); } });
      n.show();
    }
  } catch (e) { /* notifications indisponibles */ }
  send('live:result', r);
}

// Smurfs d'un joueur (page En direct seulement) : pseudos saisis → { riotId, puuid }. Sans clé API, le puuid
// est cherché plus tard (pollLive). Un pseudo inconnu chez Riot est refusé tout de suite.
async function resolveSmurfs(text, region, previous, mainRiotId) {
  const { list, bad, tooMany } = liveMod.parseSmurfs(text);
  if (bad.length) throw new Error('Smurf au mauvais format : ' + bad.join(', ') + ' (il faut Nom#TAG).');
  if (tooMany) throw new Error(liveMod.MAX_SMURFS + ' smurfs au maximum par joueur.');
  const key = getSecret('apiKey');
  const client = key ? new RiotClient(key, { delayMs: 200, base: RIOT_BASE }) : null;
  const out = [];
  for (const riotId of list) {
    if (mainRiotId && riotId.toLowerCase() === String(mainRiotId).toLowerCase()) continue;
    const old = previous.find(x => x.riotId.toLowerCase() === riotId.toLowerCase());
    if (old && old.puuid) { out.push({ riotId, puuid: old.puuid }); continue; }
    let puuid = '';
    if (client) {
      const [gameName, tagLine] = riotId.split('#');
      const acc = await client.account(gameName, tagLine, region);
      if (!acc || !acc.puuid) throw new Error('Smurf introuvable chez Riot : ' + riotId + ' (vérifie le pseudo et la région).');
      puuid = acc.puuid;
    }
    out.push({ riotId, puuid });
  }
  return out;
}

// ---------------------------------------------------------------- moments clés d'une partie
// Un fichier par partie et par joueur (moments/<joueur>_<partie>.json) : calculé à la synchro (la timeline est
// déjà téléchargée), sinon à la demande (2 requêtes Riot). Reste sur l'ordinateur du coach.
const momentsDir = () => path.join(process.env.COACHING_LOL_DATA || app.getPath('userData'), 'moments');
const momentsFile = (playerId, matchId) => path.join(momentsDir(), String(playerId).replace(/[^\w-]/g, '') + '_' + String(matchId).replace(/[^\w-]/g, '') + '.json');
function saveMomentsFrom(match, tl, player) {
  const m = momentsMod.buildMoments(match, tl, player.puuid, store.data.settings.items || {});
  if (!m) return null;
  fs.mkdirSync(momentsDir(), { recursive: true });
  fs.writeFileSync(momentsFile(player.id, m.matchId), JSON.stringify(m));
  return m;
}
// joueur connecté sur son propre ordinateur (données lues sur le serveur) : il voit, filme et envoie ses parties
const isPlayerCloud = () => !!(session && session.role === 'joueur' && session.source === 'cloud');
const isPlayer = () => !!(session && session.role === 'joueur');
const playerToken = () => (isPlayer() ? (session.source === 'cloud' ? session.token : session.cloudToken) || null : null);
const isPlayerOnline = () => !!(cloud && playerToken());
function readMoments(playerId, matchId) {
  try { return JSON.parse(fs.readFileSync(momentsFile(playerId, matchId), 'utf8')); } catch (e) { return null; }
}
function writeMoments(playerId, m) {
  fs.mkdirSync(momentsDir(), { recursive: true });
  fs.writeFileSync(momentsFile(playerId, m.matchId), JSON.stringify(m));
}
// ordinateur du coach : 2 requêtes Riot (partie + timeline)
async function computeMoments(player, matchId) {
  const key = getSecret('apiKey');
  if (!key) throw new Error('Ajoute ta clé API Riot dans Paramètres pour calculer les moments clés.');
  if (!player.puuid) throw new Error('Compte Riot du joueur pas encore trouvé : lance une synchronisation.');
  const client = new RiotClient(key, { delayMs: 200, base: RIOT_BASE });
  const match = await client.match(matchId, player.region);
  const tl = match ? await client.timeline(matchId, player.region) : null;
  if (!match || !tl) throw new Error('Riot ne donne plus le détail de cette partie (trop ancienne ?).');
  const m = saveMomentsFrom(match, tl, player);
  if (!m) throw new Error('Le joueur n\'apparaît pas dans cette partie.');
  return m;
}
async function getMoments({ playerId, matchId }) {
  if (isPlayer()) {
    if (playerId !== session.playerId) throw new Error('Partie introuvable.');
    let m = readMoments(playerId, matchId);
    if (!m && session.source === 'local') { // ordinateur du coach : calcul avec sa clé Riot
      const player = store.data.players.find(p => p.id === playerId);
      if (!player) throw new Error('Joueur introuvable.');
      m = await computeMoments(player, matchId);
    }
    if (!m) {
      if (!cloud) throw new Error('Pas de serveur configuré.');
      m = (await cloud.momentsGet(session.token, matchId)).moments;
      writeMoments(playerId, m);
    }
    const an = analyses.list.find(a => a.matchId === matchId && a.playerId === playerId);
    return {
      ok: true, moments: m, videoKey: videoKey(playerId, matchId), canFilm: true,
      filming: !!(videoJob && videoJob.matchId === matchId) && (videoJob.cancelled ? 'Annulation…' : videoJob.status), filmingProgress: videoJob ? videoJob.progress : 0, filmingCancelling: !!(videoJob && videoJob.cancelled),
      sending: !!(sendJob && sendJob.matchId === matchId) && sendJob.status,
      analysisId: an ? an.id : null, analysisClosed: !!(an && an.status === 'terminee'), lol: lolInstallView()
    };
  }
  requireEdit();
  const player = store.data.players.find(p => p.id === playerId);
  if (!player) throw new Error('Joueur introuvable.');
  const m = withLiveNotes(playerId, matchId, readMoments(playerId, matchId) || await computeMoments(player, matchId));
  const text = momentsMod.toText(m, { player: player.riotId, champName });
  const an = analyses.list.find(a => a.matchId === matchId && a.playerId === playerId);
  return { ok: true, moments: m, text, analysisId: an ? an.id : null };
}

// ---------------------------------------------------------------- moments envoyés au serveur (ordinateur du coach)
// Parties des 30 derniers jours : le joueur peut les voir et les filmer chez lui. Moments manquants calculés
// au fil de l'eau (10 parties au plus par passage, 2 requêtes Riot chacune).
let momentsPushing = false;
async function pushMoments() {
  if (!cloud || !isCoachMachine() || momentsPushing) return;
  momentsPushing = true;
  try {
    const key = getPushToken();
    const sentFile = path.join(momentsDir(), 'envoyes.json');
    let sent = {};
    try { sent = JSON.parse(fs.readFileSync(sentFile, 'utf8')); } catch (e) { /* premier envoi */ }
    const have = new Set((await cloud.coachMomentsPush(key, [])).have || []);
    for (const k of Object.keys(sent)) if (!have.has(k)) delete sent[k]; // serveur vidé ou parties retirées
    const since = Date.now() - 30 * 86400e3;
    const items = [];
    let computed = 0;
    for (const g of store.data.games.filter(x => x.date >= since).sort((a, b) => b.date - a.date)) {
      const player = store.data.players.find(p => p.id === g.playerId);
      if (!player) continue;
      const k = g.playerId + '/' + g.matchId;
      let m = readMoments(g.playerId, g.matchId);
      if (!m && !g.custom && getSecret('apiKey') && player.puuid && computed < 10 && !maintenanceOn()) {
        computed++;
        try { m = await computeMoments(player, g.matchId); } catch (e) { /* partie indisponible chez Riot */ }
      }
      if (!m) continue;
      withLiveNotes(g.playerId, g.matchId, m); // notes du coach pendant le direct (perso et SoloQ)
      const mt = Math.round(fs.statSync(momentsFile(g.playerId, g.matchId)).mtimeMs);
      if (sent[k] === mt) continue;
      const { clips, camera, sent: _s, pending: _p, ...data } = m; // eslint-disable-line no-unused-vars
      items.push({ k, mt, item: { playerId: g.playerId, matchId: g.matchId, date: g.date, data } });
    }
    for (let i = 0; i < items.length; i += 10) {
      const batch = items.slice(i, i + 10);
      await cloud.coachMomentsPush(key, batch.map(x => x.item));
      for (const x of batch) sent[x.k] = x.mt;
      fs.mkdirSync(momentsDir(), { recursive: true });
      fs.writeFileSync(sentFile, JSON.stringify(sent));
    }
  } catch (e) {
    /* serveur injoignable ou pas encore à jour : nouvel essai au prochain passage */
  } finally {
    momentsPushing = false;
    try { refreshTrends(); } catch (e) { /* tendances : au prochain passage */ }
  }
}

// ---------------------------------------------------------------- analyses de parties (joueur ↔ coach)
// Le joueur filme ses moments chez lui, choisit les extraits, les commente et envoie la partie ; le coach et le
// joueur en discutent moment par moment ; le coach termine l'analyse (les vidéos sont alors effacées du serveur).
const analyses = { list: [], loaded: false, error: '' };
let sendJob = null;
const analysisRole = () => (canEdit() ? 'coach' : isPlayerOnline() ? 'joueur' : null);
// messages lus : un registre pour le coach, un par joueur (plusieurs profils peuvent servir sur le même ordinateur)
function seenMap(me = analysisRole()) {
  const all = store.data.settings.analysesLus || (store.data.settings.analysesLus = {});
  const k = me === 'coach' ? 'coach' : 'joueur:' + (session && session.playerId);
  return all[k] || (all[k] = {});
}
const lastId = (a, who) => a.comments.filter(c => !who || c.author === who).reduce((n, c) => Math.max(n, c.id), 0);
function unreadOf(a, me) {
  const seen = seenMap(me);
  if (me === 'coach' && !(a.id in seen)) return true;
  return lastId(a, me === 'coach' ? 'joueur' : 'coach') > (seen[a.id] || 0);
}
function gameLabel(a) {
  const games = session && session.source === 'cloud' && remoteData ? remoteData.games : store.data.games;
  const g = (games || []).find(x => x.matchId === a.matchId && x.playerId === a.playerId);
  return g ? champName(g.champion) + (g.opponent ? ' contre ' + champName(g.opponent) : '') : 'une partie';
}
const excerpt = t => (t.length > 120 ? t.slice(0, 117) + '…' : t);
async function refreshAnalyses() {
  if (!cloud) return;
  const me = isCoachMachine() ? 'coach' : isPlayerCloud() ? 'joueur' : null;
  if (!me) return;
  const before = JSON.stringify([analyses.list, analyses.error]);
  try {
    const r = me === 'coach' ? await cloud.coachAnalyses(getPushToken()) : await cloud.analysesMine(session.token);
    const list = r.analyses || [];
    if (analyses.loaded) {
      for (const a of list) {
        const old = analyses.list.find(x => x.id === a.id);
        const fresh = a.comments.filter(c => c.author !== me && (!old || c.id > lastId(old)));
        if (!old && me === 'coach') notifyCoach('Partie à analyser', playerName(a.playerId) + ' t\'envoie ' + gameLabel(a) + (a.clips.length ? ' (' + a.clips.length + ' vidéo' + (a.clips.length > 1 ? 's' : '') + ').' : '.'));
        else if (old && fresh.length) notifyCoach(me === 'coach' ? 'Réponse de ' + playerName(a.playerId) : 'Réponse du coach', excerpt(fresh[fresh.length - 1].text));
        else if (old && me === 'joueur' && old.status !== 'terminee' && a.status === 'terminee') notifyCoach('Analyse terminée', 'Le coach a terminé l\'analyse de ' + gameLabel(a) + '.');
      }
      if (me === 'joueur') for (const old of analyses.list) if (!list.some(a => a.id === old.id)) notifyCoach('Analyse supprimée', 'Le coach a supprimé l\'analyse de ' + gameLabel(old) + '.');
    }
    analyses.list = list;
    analyses.loaded = true;
    analyses.error = '';
  } catch (e) {
    analyses.error = e.message;
  }
  if (session && JSON.stringify([analyses.list, analyses.error]) !== before) refreshView();
  if (me === 'coach') { syncClaudeFolder(); syncBilans(); checkStorage(); refreshFilmReports(); }
  cleanServerClips();
}
function analysesView() {
  const me = analysisRole();
  if (!me) return null;
  const list = analyses.list.filter(a => me === 'coach' || a.playerId === session.playerId).map(a => Object.assign({}, a, { unread: unreadOf(a, me), label: gameLabel(a) }));
  const extra = me === 'coach' && isCoachMachine() ? { storage: { used: storageUsed(), limit: STORAGE_LIMIT }, filmReports: filmReportsView() } : {};
  return Object.assign({ me, list, unread: list.filter(a => a.unread).length, error: analyses.error || (me === 'coach' && analyses.purgeError) || '', loaded: analyses.loaded }, extra);
}
function keepAnalysis(a, seen) {
  const i = analyses.list.findIndex(x => x.id === a.id);
  const light = Object.assign({}, a);
  delete light.moments;
  if (i >= 0) analyses.list[i] = light; else analyses.list.unshift(light);
  if (seen) { seenMap()[a.id] = lastId(a); store.save(); }
}
async function getAnalysis({ id }) {
  const me = analysisRole();
  if (!me || !cloud) throw new Error('Analyses indisponibles ici.');
  const r = me === 'coach' ? await cloud.coachAnalysisGet(getPushToken(), id) : await cloud.analysisGet(playerToken(), id);
  keepAnalysis(r.analysis, true);
  setTimeout(refreshView, 0);
  prefetchServerClips(r.analysis); // vidéos téléchargées sur l'ordinateur pendant qu'on lit
  const cd = me === 'coach' ? readClaudeDrafts()[id] : null;
  return { ok: true, analysis: r.analysis, me, label: gameLabel(r.analysis), playerName: playerName(r.analysis.playerId), claude: cd ? { general: cd.general, moments: cd.moments, used: cd.used || {}, priorities: cd.priorities || [] } : null, goals: me === 'coach' ? goalsOfAnalysis(r.analysis) : [] };
}
// Dessin joint à un message : formes ramenées à des coordonnées 0..1 de l'image, couleurs connues, taille bornée
const DRAW_COLORS = ['#ff5c5c', '#f5d547', '#c3ec7f', '#69c3d8', '#ffffff'];
function cleanDrawing(d) {
  if (!d || typeof d !== 'object') return null;
  const n = v => Math.round(Math.max(0, Math.min(1, Number(v) || 0)) * 1000) / 1000;
  let shapes = (Array.isArray(d.shapes) ? d.shapes : []).slice(0, 20).map(x => {
    const c = DRAW_COLORS.includes(x && x.c) ? x.c : DRAW_COLORS[0];
    if (x && x.k === 'trait') { const pts = (Array.isArray(x.pts) ? x.pts : []).filter(q => Array.isArray(q)).slice(0, 60).map(q => [n(q[0]), n(q[1])]); return pts.length >= 2 ? { k: 'trait', c, pts } : null; }
    if (x && (x.k === 'fleche' || x.k === 'cercle')) { const q = (Array.isArray(x.p) ? x.p : []).slice(0, 4).map(n); return q.length === 4 ? { k: x.k, c, p: q } : null; }
    return null;
  }).filter(Boolean);
  const out = () => ({ file: /^[\w-]+\.webm$/.test(d.file) ? d.file : null, v: Math.round(Math.max(0, Number(d.v) || 0) * 10) / 10, g: Math.round(Math.max(0, Number(d.g) || 0) * 10) / 10,
    w: Math.max(0, Math.round(Number(d.w) || 0)), h: Math.max(0, Math.round(Number(d.h) || 0)), shapes });
  while (shapes.length && JSON.stringify(out()).length > 7500) shapes = shapes.slice(0, -1); // limite du serveur
  return shapes.length ? out() : null;
}
async function commentAnalysis({ id, t, text, drawing }) {
  const me = analysisRole();
  if (!me || !cloud) throw new Error('Analyses indisponibles ici.');
  const msg = String(text || '').trim();
  const dr = cleanDrawing(drawing);
  if (!msg && !dr) throw new Error('Message vide.');
  const tt = t === null || t === undefined || t === '' ? null : Math.round(Number(t));
  const r = me === 'coach' ? await cloud.coachAnalysisComment(getPushToken(), id, tt, msg, dr) : await cloud.analysisComment(playerToken(), id, tt, msg, dr);
  keepAnalysis(r.analysis, true);
  if (me === 'coach') claudeDraftUsed(id, tt);
  refreshView();
  return { ok: true, analysis: r.analysis };
}
async function closeAnalysis({ id }) {
  requireEdit();
  const r = await cloud.coachAnalysisClose(getPushToken(), id);
  keepAnalysis(r.analysis, true);
  refreshView();
  purgeClips();
  return { ok: true, analysis: r.analysis };
}
// ---------------------------------------------------------------- parties personnalisées (scrims)
// Riot ne les donne pas par son API : le joueur les importe depuis l'historique de son client LoL. Elles partent sur
// le serveur (résumé + moments clés) ; l'app du coach les reprend dans ses parties. En attendant, l'app du joueur
// les garde dans « perso-en-attente.json » pour les montrer tout de suite.
const pendingCustomFile = () => path.join(process.env.COACHING_LOL_DATA || app.getPath('userData'), 'perso-en-attente.json');
function readPendingCustoms() {
  try { const a = JSON.parse(fs.readFileSync(pendingCustomFile(), 'utf8')); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}
function writePendingCustoms(a) {
  fs.mkdirSync(path.dirname(pendingCustomFile()), { recursive: true });
  fs.writeFileSync(pendingCustomFile(), JSON.stringify(a));
}
function mergePendingCustoms(d) {
  const pend = readPendingCustoms();
  if (!pend.length) return;
  const left = pend.filter(g => !d.games.some(x => x.matchId === g.matchId && x.playerId === g.playerId));
  for (const g of left) if (g.playerId === session.playerId) d.games.push(Object.assign({}, g, { pending: true }));
  if (left.length !== pend.length) writePendingCustoms(left); // reprise par le coach : elle arrive par le serveur
}
function sessionPlayer() {
  const list = session && session.source === 'cloud' ? (remoteData && remoteData.players) || [] : store.data.players;
  return (list || []).find(p => p.id === (session && session.playerId)) || null;
}
// client LoL du joueur, connecté sur son compte
async function playerLcu() {
  if (!isPlayer()) throw new Error('Réservé à l\'espace joueur.');
  if (!isPlayerOnline()) throw new Error('Connexion au serveur nécessaire : reconnecte-toi avec ton code.');
  const creds = await lcuCreds();
  if (!creds) throw new Error('Ouvre le client League of Legends (connecté à ton compte), puis réessaie.');
  const lcu = p => localJson(creds.base, 'GET', p, undefined, creds.password);
  const me = await lcu('/lol-summoner/v1/current-summoner').catch(() => null);
  if (!me || !me.puuid) throw new Error('Le client League of Legends ne répond pas encore : attends qu\'il soit complètement ouvert, puis réessaie.');
  const pl = sessionPlayer();
  const norm = s => String(s || '').toLowerCase().replace(/\s+/g, '');
  if (pl && pl.riotId && norm(me.gameName + '#' + me.tagLine) !== norm(pl.riotId)) {
    throw new Error(`Ton client LoL est connecté sur ${me.gameName}#${me.tagLine} : connecte-toi avec ${pl.riotId} pour importer tes parties.`);
  }
  return { lcu, me, player: pl || { id: session.playerId } };
}
async function listCustomGames() {
  const { lcu, player } = await playerLcu();
  const resp = await lcu('/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=49');
  const mine = (session.source === 'cloud' ? (remoteData && remoteData.games) || [] : store.data.games).concat(readPendingCustoms()).filter(g => g.playerId === player.id);
  const games = customMod.listCustoms(resp, store.data.settings.champKeys || {}).map(g => Object.assign(g, { added: mine.some(x => String(x.matchId).endsWith('_' + g.gameId)) }));
  return { ok: true, games };
}
async function addCustomGame({ gameId }) {
  const { lcu, me, player } = await playerLcu();
  const id = String(gameId || '');
  if (!/^\d{5,15}$/.test(id)) throw new Error('Partie inconnue.');
  const game = await lcu('/lol-match-history/v1/games/' + id).catch(() => null);
  if (!game) throw new Error('Le client LoL ne donne pas cette partie (trop ancienne ?).');
  const head = game.info || game;
  if (!customMod.isCustom(head)) throw new Error('Ce n\'est pas une partie personnalisée : les classées arrivent toutes seules.');
  if (head.mapId !== customMod.SR) throw new Error('Seules les parties sur la Faille de l\'invocateur peuvent être ajoutées.');
  const rawTl = await lcu('/lol-match-history/v1/game-timelines/' + id).catch(() => null);
  const { match, tl } = customMod.toV5(game, rawTl, store.data.settings.champKeys || {}, store.data.settings.roleRates || null);
  const meP = match.info.participants.find(p => p.puuid === me.puuid);
  if (!meP) throw new Error('Tu n\'apparais pas dans cette partie.');
  const g = customMod.cleanGame(gameFromMatch(match, tl, meP, player.id));
  if (!g) throw new Error('Partie illisible dans le client LoL.');
  const m = tl ? momentsMod.buildMoments(match, tl, me.puuid, store.data.settings.items || {}) : null;
  if (m) m.custom = true;
  try {
    await cloud.customGameAdd(playerToken(), g.matchId, g, m);
  } catch (e) {
    if (e.code === 'MISSING') throw new Error('Le serveur n\'est pas encore prêt pour les parties perso : préviens ton coach.');
    throw e;
  }
  if (m) writeMoments(player.id, m);
  writePendingCustoms(readPendingCustoms().filter(x => !(x.matchId === g.matchId && x.playerId === g.playerId)).concat([g]));
  refreshView();
  return { ok: true, data: viewData(), matchId: g.matchId, moments: !!m };
}
// ordinateur du coach : reprend les parties envoyées par les joueurs, puis les efface du serveur
let customPulling = false;
async function pullCustomGames() {
  if (!cloud || !isCoachMachine() || customPulling) return;
  const key = getPushToken();
  if (!key) return;
  customPulling = true;
  try {
    const r = await cloud.coachCustomGames(key);
    const done = [], added = [];
    for (const x of r.games || []) {
      const g = customMod.cleanGame(x && x.game);
      if (!g) continue;
      done.push({ playerId: g.playerId, matchId: g.matchId });
      if (!store.data.players.some(p => p.id === g.playerId)) continue;
      if (x.moments && typeof x.moments === 'object' && x.moments.matchId === g.matchId) writeMoments(g.playerId, Object.assign({}, x.moments, { custom: true }));
      if (store.data.games.some(y => y.matchId === g.matchId && y.playerId === g.playerId)) continue;
      store.data.ignored = (store.data.ignored || []).filter(y => !(y.matchId === g.matchId && y.playerId === g.playerId));
      store.data.games.push(g);
      added.push(g);
    }
    if (added.length) {
      store.save();
      schedulePush(1500);
      for (const g of added) notifyCoach('Partie personnalisée ajoutée', playerName(g.playerId) + ' : ' + champName(g.champion) + (g.opponent ? ' contre ' + champName(g.opponent) : '') + ' (' + (g.win ? 'victoire' : 'défaite') + ')');
      if (session) refreshView();
    }
    if (done.length) await cloud.coachCustomGamesDone(key, done);
  } catch (e) {
    /* serveur pas encore à jour ou injoignable : nouvel essai au prochain passage */
  } finally {
    customPulling = false;
  }
}

// ---------------------------------------------------------------- exercices en jeu (practice tool)
// « Lancer dans LoL » : l'app crée un practice tool dans le client (seul, ou en attendant le partenaire invité),
// le joueur choisit son champion ; en partie, une note s'affiche à côté du jeu (fenêtre transparente, sans
// clic, toujours devant) avec la consigne et les mesures de l'API officielle de la partie. Le résultat part au
// serveur (ligne « jeu-<exercice> » de course_progress) : le coach le voit, la fiche de séance se remplit.
let drill = null; // exercice en cours (ou le dernier, terminé)
let overlayWin = null;
const DRILL_TIMES = FAST ? { poll: 150, lobby: 400, phase: 300, wait: 60000, gone: 2500, keep: 4000 } : { poll: 1000, lobby: 1500, phase: 1000, wait: 15 * 60000, gone: 8000, keep: 60000 };
function drillView() {
  if (!drill) return null;
  const d = drillMod.byId(drill.id);
  return { id: drill.id, t: d.t, duo: d.duo, join: drill.join, step: drill.step, msg: drill.msg, error: drill.error || null, result: drill.result || null, saved: drill.saved || null, running: !drill.over, undo: drill.id === 'esquive' && drill.step === 'jeu' && !drill.over, undone: drill.undone || 0 };
}
function drillSet(patch) { if (!drill) return; Object.assign(drill, patch); refreshView(); }
const drillSleep = ms => new Promise(r => setTimeout(r, ms));
// note de l'exercice (1.6.71) : taille et place proportionnelles à l'écran du jeu (n'importe quel format : 16:9, 16:10 du Mac…).
// Sans réglage : à droite, sous le tableau des scores. Avec « Placer la note » : là où le joueur l'a mise, en fraction de l'écran.
const OV_W = 300, OV_H = 470; // zone transparente sous la note : invisible et sans clic
let overlayCalib = null; // { k } pendant le placement
function overlayDisplay() {
  const { screen } = require('electron');
  // l'écran du jeu (celui de la souris : on vient de lancer la partie), pas forcément l'écran principal (1.6.70)
  try { return screen.getDisplayNearestPoint(screen.getCursorScreenPoint()); } catch (e) { return screen.getPrimaryDisplay(); }
}
function overlayGeom(disp, kOver) {
  const b = disp.bounds; // en plein écran, le jeu couvre tout l'écran (barre des menus et encoche comprises)
  const pos = store.data.settings.overlayPos;
  const fit = Math.max(0.75, Math.min(1.6, b.height / 1080)); // écran plus petit ou plus grand qu'un 1080p : la note suit
  const k = Math.max(0.6, Math.min(2, kOver || (pos && Number(pos.k)) || fit));
  const w = Math.round(OV_W * k), h = Math.round(OV_H * k);
  let x = pos ? b.x + Math.round(Number(pos.fx) * b.width) : b.x + b.width - w - Math.round(b.width * 0.012);
  let y = pos ? b.y + Math.round(Number(pos.fy) * b.height) : b.y + Math.round(b.height * 0.16);
  x = Math.max(b.x, Math.min(b.x + b.width - w, x || 0));
  y = Math.max(b.y, Math.min(b.y + b.height - Math.round(140 * k), y || 0));
  return { x, y, width: w, height: h, k };
}
function overlayPlace() {
  if (!overlayWin || overlayWin.isDestroyed()) return;
  const g = overlayGeom(overlayCalib ? require('electron').screen.getDisplayMatching(overlayWin.getBounds()) : overlayDisplay(), overlayCalib && overlayCalib.k);
  overlayWin.setBounds({ x: g.x, y: g.y, width: g.width, height: g.height });
  overlayWin.webContents.send('overlay:zoom', g.k); // zoom CSS : pas celui de Chromium, partagé avec la fenêtre principale
}
function overlayCreate(calib) {
  const g = overlayGeom(overlayDisplay(), calib && calib.k);
  const w = new BrowserWindow({
    // Mac (1.6.70) : une fenêtre « panel » (NSPanel) peut flotter au-dessus d'un jeu en plein écran
    ...(process.platform === 'darwin' && !calib ? { type: 'panel' } : {}),
    x: g.x, y: g.y, width: g.width, height: g.height, show: false, frame: false, transparent: true,
    resizable: false, movable: !!calib, minimizable: false, maximizable: false, focusable: !!calib, skipTaskbar: true, hasShadow: false, alwaysOnTop: true,
    title: 'Coaching LoL · exercice', backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'overlay-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false }
  });
  if (!calib) w.setIgnoreMouseEvents(true);
  w.setAlwaysOnTop(true, 'screen-saver');
  // sans changer le type de l'app (sinon la fenêtre principale et l'icône du Dock clignotent)
  if (process.platform === 'darwin') w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  w.loadFile(path.join(__dirname, 'renderer', 'overlay.html'));
  return { w, k: g.k };
}
function overlayOpen(title) {
  if (overlayCalib) overlayClose();
  if (!overlayWin || overlayWin.isDestroyed()) {
    const { w, k } = overlayCreate(null);
    overlayWin = w;
    w.webContents.once('did-finish-load', () => { if (overlayWin === w && !w.isDestroyed()) { w.webContents.send('overlay:zoom', k); w.webContents.send('overlay:state', { title, note: [], rows: [], status: 'Chargement de la partie…' }); w.showInactive(); } });
  }
}
// « Placer la note » : la note d'exemple se déplace à la souris, − / + pour sa taille, Valider pour la garder
function overlayCalibrate() {
  if (drill && !drill.over) throw new Error('Un exercice est en cours : place la note quand il est fini.');
  overlayClose();
  const { w, k } = overlayCreate({});
  overlayWin = w; overlayCalib = { k };
  w.webContents.once('did-finish-load', () => {
    if (overlayWin !== w || w.isDestroyed()) return;
    w.webContents.send('overlay:zoom', k);
    w.webContents.send('overlay:calib', true);
    w.webContents.send('overlay:state', { title: 'Duel de cartes', note: ['Exemple : ta consigne s\'affiche ici pendant l\'exercice.'], rows: [{ l: 'Touches', v: '2 / 3', k: 'ok' }, { l: 'Esquives', v: '5' }], progress: 0.6, status: 'Glisse la note à l\'endroit voulu, puis Valider.' });
    w.show(); w.focus();
  });
  w.on('closed', () => { if (overlayWin === w) { overlayWin = null; overlayCalib = null; } });
  return { ok: true, message: 'Glisse la note où tu veux sur l\'écran du jeu, choisis sa taille, puis « Valider ».' };
}
function overlayCalibAction(a) {
  if (!overlayCalib || !overlayWin || overlayWin.isDestroyed()) return;
  if (a === 'smaller' || a === 'bigger') {
    overlayCalib.k = Math.max(0.6, Math.min(2, Math.round((overlayCalib.k + (a === 'bigger' ? 0.1 : -0.1)) * 10) / 10));
    const b = overlayWin.getBounds();
    overlayWin.setBounds({ x: b.x, y: b.y, width: Math.round(OV_W * overlayCalib.k), height: Math.round(OV_H * overlayCalib.k) });
    overlayWin.webContents.send('overlay:zoom', overlayCalib.k);
  } else if (a === 'save') {
    const b = overlayWin.getBounds();
    const d = require('electron').screen.getDisplayMatching(b).bounds;
    store.data.settings.overlayPos = { fx: Math.round((b.x - d.x) / d.width * 1e4) / 1e4, fy: Math.round((b.y - d.y) / d.height * 1e4) / 1e4, k: overlayCalib.k };
    store.save();
    overlayClose(); refreshView();
  } else if (a === 'reset') {
    delete store.data.settings.overlayPos; store.save();
    overlayClose(); refreshView();
  } else if (a === 'cancel') overlayClose();
}
function overlaySend(state) { if (overlayWin && !overlayWin.isDestroyed()) overlayWin.webContents.send('overlay:state', state); }
function overlayClose() { try { if (overlayWin && !overlayWin.isDestroyed()) overlayWin.destroy(); } catch (e) { /* déjà fermée */ } overlayWin = null; overlayCalib = null; }

// duel de cartes : le joueur touché par la carte du milieu annule la touche (Ctrl+Maj+Z en jeu, ou le bouton de l'app)
function drillUndo() {
  const tr = drill && !drill.over && drill.tr;
  if (!tr || !tr.undo || drill.id !== 'esquive') return { ok: false, message: 'Pas de duel de cartes en cours.', data: viewData() };
  if (!tr.undo()) return { ok: false, message: 'Aucune touche à annuler.', data: viewData() };
  drill.undone = (drill.undone || 0) + 1;
  refreshView();
  return { ok: true, message: 'Touche annulée : carte du milieu.', data: viewData() };
}
function undoKey(on) {
  const { globalShortcut } = require('electron');
  try {
    if (on && !globalShortcut.isRegistered(drillMod.UNDO_KEY)) globalShortcut.register(drillMod.UNDO_KEY, () => { drillUndo(); });
    if (!on && globalShortcut.isRegistered(drillMod.UNDO_KEY)) globalShortcut.unregister(drillMod.UNDO_KEY);
  } catch (e) { /* raccourci déjà pris par une autre app : le bouton de l'app reste */ }
}

// lancement : vérifie le client, crée le salon (sauf pour rejoindre un partenaire), puis suit tout le reste en fond
async function drillStart({ id, target, join } = {}) {
  const d = drillMod.byId(String(id || ''));
  if (!d) throw new Error('Exercice inconnu.');
  if (drill && !drill.over) throw new Error('Un exercice est déjà en cours : arrête-le d\'abord.');
  if (!session) throw new Error('Session expirée : entre à nouveau ton code.');
  if (session.role === 'joueur' && session.source === 'cloud' && !isPlayerOnline()) throw new Error('Connexion au serveur nécessaire pour enregistrer tes résultats : reconnecte-toi avec ton code.');
  const creds = await lcuCreds();
  if (!creds) throw new Error('Ouvre le client League of Legends (connecté à ton compte), puis relance l\'exercice.');
  const lcu = (m, p, b) => localJson(creds.base, m, p, b, creds.password);
  const phase = await lcu('GET', '/lol-gameflow/v1/gameflow-phase').catch(() => null);
  if (phase === null) throw new Error('Le client League of Legends ne répond pas encore : attends qu\'il soit complètement ouvert, puis relance.');
  const joining = !!(d.duo && join);
  const busy = joining ? ['Matchmaking', 'ReadyCheck'] : ['Matchmaking', 'ReadyCheck', 'ChampSelect', 'GameStart', 'InProgress', 'Reconnect', 'WaitingForStats'];
  if (busy.includes(phase)) throw new Error(joining ? 'Tu es en file d\'attente : annule-la, puis rejoins ton partenaire.' : 'Tu es déjà en file d\'attente, en sélection ou en partie : termine d\'abord, puis relance l\'exercice.');
  const tgt = target === undefined || target === null || target === '' ? null : target;
  drill = { id: d.id, target: tgt, join: !!(d.duo && join), host: !!(d.duo && !join), step: 'salon', msg: d.duo && join ? 'En attente de la partie de ton partenaire.' : 'Création du practice tool…', over: false, cancelled: false };
  const me = drill;
  drillRun(me, d, lcu).catch(e => { if (me === drill && !me.cancelled) drillSet({ step: 'erreur', error: e.message, msg: e.message, over: true }); }).finally(() => { undoKey(false); if (me === drill) overlayClose(); });
  return { ok: true, data: viewData() };
}
function drillStop() {
  if (drill) { drill.cancelled = true; drill.over = true; }
  undoKey(false);
  overlayClose();
  drill = null;
  return { ok: true, data: viewData() };
}
// Salon practice tool. Depuis le patch 26.22 environ, le client exige le queueId de la file practice tool
// (sinon 500 INVALID_LOBBY) : on le lit dans /lol-game-queues/v1/queues (3140 par défaut), puis on essaie
// l'ancien format pour les clients plus vieux.
const PRACTICE_QUEUE = { id: 3140, type: 19 };
async function createPracticeLobby(lcu, name) {
  let q = PRACTICE_QUEUE;
  try {
    const list = await lcu('GET', '/lol-game-queues/v1/queues');
    const f = (Array.isArray(list) ? list : []).filter(x => x && x.gameMode === 'PRACTICETOOL' && (!x.mapId || x.mapId === 11));
    const best = f.find(x => x.queueAvailability === 'Available') || f[0];
    if (best && best.id) q = { id: best.id, type: (best.gameTypeConfig && best.gameTypeConfig.id) || PRACTICE_QUEUE.type };
  } catch (e) { /* liste des files indisponible : valeurs par défaut */ }
  const lobby = mutators => ({ gameMode: 'PRACTICETOOL', gameMutator: '', gameServerRegion: '', mapId: 11, mutators: { id: mutators }, spectatorPolicy: 'AllAllowed', teamSize: 5 });
  const pass = String(Math.floor(100000 + Math.random() * 900000));
  const bodies = [
    { queueId: q.id, isCustom: true, customGameLobby: { configuration: lobby(q.type), lobbyName: name, lobbyPassword: pass } },
    { isCustom: true, customGameLobby: { configuration: lobby(1), lobbyName: name, lobbyPassword: pass } } // anciens clients
  ];
  let last = null;
  for (const b of bodies) {
    try { return await lcu('POST', '/lol-lobby/v2/lobby', b); } catch (e) { last = e; if (!e.status) break; }
  }
  throw new Error('Le client LoL a refusé de créer le practice tool' + (last && last.status ? ' (erreur ' + last.status + (last.riot ? ', ' + last.riot : '') + ')' : '') + '. Ferme le salon ou la file en cours dans le client et réessaie.');
}

async function drillRun(me, d, lcu) {
  const alive = () => me === drill && !me.cancelled;
  const stepTo = (step, msg) => { if (alive()) drillSet({ step, msg }); };
  // 1. salon practice tool (le créateur) ou attente de l'invitation (le partenaire)
  if (!me.join) {
    await createPracticeLobby(lcu, 'Coaching LoL · ' + d.t);
    if (d.duo) {
      stepTo('attente', 'Invite ton partenaire dans le salon (bouton Inviter du client) : la partie se lance dès qu\'il est là. Mettez-vous chacun dans une équipe.');
      const t0 = Date.now();
      for (;;) {
        if (!alive()) return;
        const lobby = await lcu('GET', '/lol-lobby/v2/lobby').catch(() => null);
        if (!lobby) throw new Error('Le salon a été fermé dans le client.');
        const gc = lobby.gameConfig || {};
        const teams = Array.isArray(gc.customTeam100) && Array.isArray(gc.customTeam200) ? [gc.customTeam100.length, gc.customTeam200.length] : null;
        if ((lobby.members || []).length >= 2) {
          if (!teams || (teams[0] >= 1 && teams[1] >= 1)) break;
          stepTo('attente', 'Ton partenaire est là : mettez-vous chacun dans une équipe (« Changer d\'équipe » dans le client). La partie se lance ensuite.');
        }
        if (Date.now() - t0 > DRILL_TIMES.wait) throw new Error('Ton partenaire n\'a pas rejoint le salon : relance l\'exercice quand il est prêt.');
        await drillSleep(DRILL_TIMES.lobby);
      }
      stepTo('attente', 'Ton partenaire est là : la sélection des champions démarre.');
      await drillSleep(DRILL_TIMES.lobby * 2);
    }
    if (!alive()) return;
    await lcu('POST', '/lol-lobby/v1/lobby/custom/start-champ-select', {}).catch(e => { throw new Error('Le client LoL n\'a pas lancé la sélection des champions' + (e.status ? ' (erreur ' + e.status + ')' : '') + '.'); });
    stepTo('champion', 'Choisis ton champion dans le client LoL.');
  } else stepTo('attente', 'Accepte l\'invitation de ton partenaire dans le client LoL : l\'exercice démarre avec la partie.');
  // 2. sélection des champions puis chargement de la partie
  let t0 = Date.now(), seenSelect = false;
  for (;;) {
    if (!alive()) return;
    const ph = await lcu('GET', '/lol-gameflow/v1/gameflow-phase').catch(() => null);
    if (ph === 'ChampSelect') { if (!seenSelect && me.join) stepTo('champion', 'Choisis ton champion dans le client LoL.'); seenSelect = true; }
    if (ph === 'InProgress' || ph === 'GameStart') break;
    if (seenSelect && (ph === 'Lobby' || ph === 'None')) throw new Error('La sélection des champions a été annulée : relance l\'exercice.');
    if (Date.now() - t0 > DRILL_TIMES.wait) throw new Error('La partie n\'a pas démarré : relance l\'exercice.');
    await drillSleep(DRILL_TIMES.phase);
  }
  stepTo('chargement', 'Chargement de la partie…');
  const game = () => localJson(REPLAY_BASE, 'GET', '/liveclientdata/allgamedata');
  t0 = Date.now();
  let snap = null;
  for (;;) {
    if (!alive()) return;
    snap = await game().catch(() => null);
    if (snap && snap.gameData && snap.gameData.gameTime > 0) break;
    if (Date.now() - t0 > DRILL_TIMES.wait) throw new Error('La partie ne répond pas : relance l\'exercice.');
    await drillSleep(DRILL_TIMES.phase);
  }
  if (snap.gameData.gameMode && snap.gameData.gameMode !== 'PRACTICETOOL') throw new Error('Ce n\'est pas un practice tool : l\'exercice ne compte que dans le practice tool.');
  // 3. en partie : la note à côté du jeu, mise à jour en continu
  const tr = drillMod.tracker(d.id, { target: me.target, host: me.host });
  me.tr = tr;
  if (d.id === 'esquive') undoKey(true);
  overlayOpen(d.t);
  stepTo('jeu', 'En partie : la note est affichée à droite de l\'écran.');
  let lastOk = Date.now(), doneAt = 0, lastV = null, lastT = 0;
  const endT = 0;
  const every = d.id === 'esquive' ? Math.max(100, Math.round(DRILL_TIMES.poll / 4)) : Math.round(DRILL_TIMES.poll / 2);
  for (;;) {
    if (!alive()) return;
    const s = await game().catch(() => null);
    if (s && s.gameData) {
      lastOk = Date.now();
      lastT = Number(s.gameData.gameTime) || 0;
      const v = tr.update(s);
      lastV = v;
      overlaySend({ title: d.t, note: d.note, rows: v.rows, status: v.status, k: v.k, progress: v.progress, done: v.done, target: me.target });
      if (v.done && !doneAt) {
        doneAt = Date.now();
        undoKey(false);
        const saved = await drillSave(d.id, v.result).catch(e => 'erreur : ' + e.message);
        drillSet({ step: 'fini', result: v.result, saved, msg: drillMod.runText(d.id, v.result) });
      }
      if (doneAt && Date.now() - doneAt > DRILL_TIMES.keep && lastT >= endT) break;
    } else if (Date.now() - lastOk > DRILL_TIMES.gone) {
      // partie quittée
      if (!doneAt) {
        const fin = tr.end(); // duel de cartes : celui qui n'a pas été touché 3 fois a gagné
        if (fin) {
          const saved = await drillSave(d.id, fin).catch(e => 'erreur : ' + e.message);
          drillSet({ step: 'fini', result: fin, saved, msg: drillMod.runText(d.id, fin) });
        } else {
          const partial = lastV && (lastV.champion || '') ? { c: lastV.champion, inc: true } : null;
          if (partial) await drillSave(d.id, partial).catch(() => null);
          drillSet({ step: 'fini', result: partial, msg: 'Partie quittée avant la fin : cet essai ne compte pas.' });
        }
      }
      break;
    }
    await drillSleep(every);
  }
  if (me === drill) drillSet({ over: true });
}
// enregistre un essai : serveur (joueur relié), données locales (joueur sur l'ordinateur du coach), rien pour le coach
async function drillSave(id, result) {
  const run = { at: Date.now(), r: result };
  const row = drillMod.rowId(id);
  if (!session || session.role !== 'joueur') return 'essai';
  if (session.source === 'cloud') {
    // 1.6.71 : gardé sur le disque tant que le serveur ne l'a pas reçu, et fusionné avec la version du serveur
    // (avant : en mémoire seulement, et l'historique local pouvait écraser celui du serveur)
    drillQueue().add(session.playerId, row, run);
    coursesState.mine[row] = runQ.mergeRuns(coursesState.mine[row], [run], drillMod.KEEP); // affiché tout de suite
    try {
      await drillPush(row);
      return drillQueue().get(session.playerId, row).length ? 'local' : 'serveur';
    } catch (e) {
      drillRetrySoon();
      return 'local';
    } finally { refreshView(); }
  }
  const p = playerOf(session.playerId);
  p.courses = p.courses || {};
  p.courses[row] = drillMod.addRun(p.courses[row], run);
  changed(4000);
  refreshView();
  return 'local';
}
let drillQ = null;
function drillQueue() { if (!drillQ) drillQ = new runQ.RunQueue(store.dir); return drillQ; }
async function drillPush(row) {
  if (!session || session.source !== 'cloud' || session.role !== 'joueur' || !cloud) return;
  const next = await runQ.push({ queue: drillQueue(), cloud, token: session.token, player: session.playerId, row, keep: drillMod.KEEP });
  if (next) coursesState.mine[row] = runQ.mergeRuns(next, drillQueue().get(session.playerId, row), drillMod.KEEP);
}
// envoi raté : nouvel essai dans 5 s, 20 s puis 1 min (ensuite, à chaque passage de synchro et au prochain lancement)
let drillRetryT = null;
function drillRetrySoon(i = 0) {
  if (drillRetryT || i > 2) return;
  drillRetryT = setTimeout(async () => {
    drillRetryT = null;
    const ok = await flushDrillPending();
    if (!ok) drillRetrySoon(i + 1); else refreshView();
  }, [5e3, 20e3, 60e3][i]);
}
async function flushDrillPending() {
  if (!session || session.source !== 'cloud' || session.role !== 'joueur') return true;
  let ok = true;
  for (const row of drillQueue().rows(session.playerId)) {
    try { await drillPush(row); } catch (e) { ok = false; }
  }
  if (ok && drill && drill.saved === 'local') drillSet({ saved: 'serveur' });
  return ok;
}

// suppression par le coach : l'analyse disparaît chez lui et chez le joueur ; messages effacés aussitôt,
// vidéos effacées par la purge (lancée tout de suite), dossier pour Claude retiré
async function deleteAnalysis({ id }) {
  requireEdit();
  if (!cloud || !isCoachMachine()) throw new Error('La suppression se fait depuis l\'ordinateur du coach.');
  const key = String(id || '');
  try {
    await cloud.coachAnalysisDelete(getPushToken(), key);
  } catch (e) {
    if (e.code === 'MISSING') throw new Error('Le serveur n\'est pas encore à jour pour la suppression : relance supabase/analyses.sql dans Supabase.');
    if (!/n'existe plus/.test(e.message)) throw e;
  }
  analyses.list = analyses.list.filter(a => a.id !== key);
  const all = readClaudeDrafts();
  if (all[key]) { delete all[key]; writeClaudeDrafts(all); }
  try {
    const base = claudeDir();
    const name = fs.existsSync(base) ? claudeFolders(base).get(key.slice(0, 8)) : null;
    if (name) fs.rmSync(path.join(base, name), { recursive: true, force: true });
  } catch (e) { /* dossier occupé : la prochaine passe retirera les vidéos */ }
  delete claudeState.ready[key];
  refreshView();
  purgeClips();
  return { ok: true, data: viewData() };
}
// vidéos à effacer du serveur (analyses terminées, plus de 30 jours, envois abandonnés)
async function purgeClips() {
  if (!cloud || !isCoachMachine()) return;
  try {
    const key = getPushToken();
    const r = await cloud.coachClipsPurge(key);
    let left = 0;
    for (const x of r.purge || []) {
      const deleted = x.files.length ? await cloud.deleteClips(x.files.map(f => x.id + '/' + f)) : [];
      const done = new Set((Array.isArray(deleted) ? deleted : []).map(o => String(o.name || '').split('/').pop()));
      let still = 0;
      for (const f of x.files) if (!done.has(f) && await cloud.clipExists(x.id, f)) still++; // jamais envoyée : rien à effacer
      if (still) { left += still; continue; } // nouvel essai au prochain passage
      await cloud.coachClipsGone(key, x.id);
    }
    const err = left ? left + ' vidéo' + (left > 1 ? 's' : '') + ' n\'a pas pu être effacée du serveur (nouvel essai dans une heure).' : '';
    if (err !== analyses.purgeError) { analyses.purgeError = err; if (canEdit()) refreshView(); }
  } catch (e) { /* nouvel essai au prochain passage */ }
}
// Export par le joueur d'une analyse terminée : vidéos + debrief.html dans un dossier de son ordinateur, puis
// l'analyse est supprimée du serveur (vidéos et messages) et ses vidéos locales de l'app, pour ne pas encombrer.
let exportJob = null;
const playerNameFor = id => String((((session && session.source === 'cloud' && remoteData ? remoteData.players : store.data.players) || []).find(p => p.id === id) || {}).riotId || 'Joueur').split('#')[0];
// ---------------------------------------------------------------- analyses par Claude (ordinateur du coach, sans API)
// Chaque partie envoyée par un joueur est préparée dans un dossier (vidéos, dossier de partie, fiche). Claude, dans une
// conversation reliée à cet ordinateur, y écrit « analyse-claude.json » ; l'app le reprend comme brouillons de réponses.
// dans le dossier personnel, pas dans Documents : pas d'autorisation macOS à demander, pas de copie des vidéos vers iCloud
const claudeDir = () => process.env.COACHING_LOL_CLAUDE_DIR || path.join(app.getPath('home'), 'Coaching LoL', 'Analyses pour Claude');
const claudeDraftsFile = () => path.join(process.env.COACHING_LOL_DATA || app.getPath('userData'), 'claude-brouillons.json');
const claudeState = { busy: false, error: '', waiting: 0, ready: {} };
function readClaudeDrafts() {
  try { return JSON.parse(fs.readFileSync(claudeDraftsFile(), 'utf8')) || {}; } catch (e) { return {}; }
}
function writeClaudeDrafts(d) {
  fs.mkdirSync(path.dirname(claudeDraftsFile()), { recursive: true });
  fs.writeFileSync(claudeDraftsFile() + '.tmp', JSON.stringify(d));
  fs.renameSync(claudeDraftsFile() + '.tmp', claudeDraftsFile());
}
function claudeDraftUsed(id, t) {
  const all = readClaudeDrafts();
  if (!all[id]) return;
  (all[id].used || (all[id].used = {}))[t === null ? 'g' : t] = true;
  writeClaudeDrafts(all);
}
const claudeUnused = d => !!d && ((d.general && !(d.used || {}).g) || Object.keys(d.moments || {}).some(t => !(d.used || {})[t]));
function claudeView() {
  if (!isCoachMachine() || !canEdit() || !cloud) return null;
  return { dir: claudeDir(), waiting: claudeState.waiting, ready: claudeState.ready, error: claudeState.error };
}
function claudeFolders(base) {
  const map = new Map();
  for (const e of fs.readdirSync(base, { withFileTypes: true })) {
    const id8 = e.isDirectory() && !e.name.startsWith('.') ? claudeMod.idFromFolder(e.name) : null;
    if (id8) map.set(id8, e.name);
  }
  return map;
}
async function prepareClaudeFolder(base, a) {
  const full = (await cloud.coachAnalysisGet(getPushToken(), a.id)).analysis;
  if (!full.moments || !full.moments.moments) return null;
  const label = gameLabel(full);
  const name = claudeMod.folderName(full, { playerName: playerName(full.playerId), label });
  const tmp = path.join(base, '.prep-' + full.id.slice(0, 8));
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(path.join(tmp, 'videos'), { recursive: true });
  const localDir = path.join(videosDir(), videoKey(full.playerId, full.matchId));
  for (const c of full.clips || []) {
    if (!/^[\w-]+\.webm$/.test(c.file)) continue;
    const out = path.join(tmp, 'videos', c.file);
    const local = path.join(localDir, c.file);
    const kept = path.join(serverClipsDir(), full.id, c.file);
    if (fs.existsSync(local) && fs.statSync(local).size > 0) { ensureSeekableFile(local); fs.copyFileSync(local, out); } else if (fs.existsSync(kept)) fs.copyFileSync(kept, out);
    else {
      const res = await fetch(cloud.clipUrl(full.id, c.file));
      if (!res.ok) throw new Error('vidéo ' + c.file + ' introuvable (' + res.status + ')');
      fs.writeFileSync(out, seekableBuffer(Buffer.from(await res.arrayBuffer())));
    }
  }
  const m = full.moments;
  fs.writeFileSync(path.join(tmp, 'dossier.txt'), momentsMod.toText(m, { player: playerName(full.playerId), champName }));
  fs.writeFileSync(path.join(tmp, 'partie.json'), JSON.stringify(m, null, 1));
  fs.writeFileSync(path.join(tmp, claudeMod.MANIFEST), JSON.stringify(claudeMod.manifest(full, m, { playerName: playerName(full.playerId), label, champName }), null, 2));
  if (!analyses.list.some(x => x.id === full.id && x.status === 'ouverte')) { fs.rmSync(tmp, { recursive: true, force: true }); return null; } // supprimée entre-temps
  fs.renameSync(tmp, path.join(base, name)); // le dossier n'apparaît qu'une fois complet
  return name;
}
async function syncClaudeFolder() {
  if (!cloud || !isCoachMachine() || !canEdit() || !analyses.loaded || analyses.error || claudeState.busy) return;
  claudeState.busy = true;
  const before = JSON.stringify([claudeState.waiting, claudeState.ready, claudeState.error]);
  let err = '';
  try {
    const base = claudeDir();
    fs.mkdirSync(base, { recursive: true });
    { const f = path.join(base, 'LISEZ-MOI.txt'); let cur = null; try { cur = fs.readFileSync(f, 'utf8'); } catch (e) { /* absent */ } if (cur !== claudeMod.README) fs.writeFileSync(f, claudeMod.README); } // tenu à jour par l'app
    if (!fs.existsSync(path.join(base, 'methode-coach.md'))) fs.writeFileSync(path.join(base, 'methode-coach.md'), claudeMod.METHOD);
    const folders = claudeFolders(base);
    const drafts = readClaudeDrafts();
    let changed = false, waiting = 0;
    const ready = {};
    for (const a of analyses.list) {
      const id8 = a.id.slice(0, 8);
      const open = a.status === 'ouverte';
      let name = folders.get(id8);
      if (!name && open && a.clipsState === 'en_ligne') {
        try { name = await prepareClaudeFolder(base, a); } catch (e) { err = 'Préparation pour Claude de ' + gameLabel(a) + ' : ' + e.message; }
      }
      if (!name) continue;
      const dir = path.join(base, name);
      const rf = path.join(dir, claudeMod.RESULT);
      if (open) {
        if (!fs.existsSync(rf)) waiting++;
        else {
          const mtime = fs.statSync(rf).mtimeMs;
          if (!drafts[a.id] || drafts[a.id].mtime !== mtime) {
            let r;
            try { r = claudeMod.parseResult(JSON.parse(fs.readFileSync(rf, 'utf8')), JSON.parse(fs.readFileSync(path.join(dir, claudeMod.MANIFEST), 'utf8'))); } catch (e) { r = { ok: false, errors: ['Fichier illisible : ' + e.message] }; }
            if (r.ok) {
              drafts[a.id] = Object.assign({ mtime, at: Date.now(), used: {} }, r.draft);
              changed = true;
              notifyCoach('Analyse de Claude prête', gameLabel(a) + ' de ' + playerName(a.playerId) + ' : ses propositions t\'attendent en brouillon dans « Analyses ».');
            } else drafts[a.id] = { mtime, error: r.errors.join(' ') };
            if (r.errors && r.errors.length) fs.writeFileSync(path.join(dir, 'erreurs-import.txt'), r.errors.join('\n') + '\n');
            changed = true;
          }
          if (claudeUnused(drafts[a.id])) ready[a.id] = true;
          if (drafts[a.id] && drafts[a.id].error) err = 'La réponse de Claude pour ' + gameLabel(a) + ' n\'a pas pu être lue : ' + drafts[a.id].error;
        }
      } else {
        // analyse terminée : les vidéos (copies) quittent le dossier, le texte reste ; plus de brouillon
        fs.rmSync(path.join(dir, 'videos'), { recursive: true, force: true });
        if (drafts[a.id]) { delete drafts[a.id]; changed = true; }
      }
    }
    // analyses exportées par le joueur (disparues de la liste) : idem
    for (const [id8, name] of folders) {
      if (analyses.list.some(a => a.id.startsWith(id8))) continue;
      fs.rmSync(path.join(base, name, 'videos'), { recursive: true, force: true });
      for (const id of Object.keys(drafts)) if (id.startsWith(id8)) { delete drafts[id]; changed = true; }
    }
    if (changed) writeClaudeDrafts(drafts);
    Object.assign(claudeState, { waiting, ready });
  } catch (e) {
    err = 'Dossier pour Claude : ' + e.message;
  } finally {
    claudeState.busy = false;
    claudeState.error = err;
  }
  if (session && JSON.stringify([claudeState.waiting, claudeState.ready, claudeState.error]) !== before) refreshView();
}

// ---------------------------------------------------------------- objectifs de travail (priorités suivies)
// player.goals : [{ id, text, kpi, target, since, status, source: 'analyse'|'bilan'|'coach', analysisId, createdAt }]
// Envoyés au serveur avec le joueur : il les voit (et leur suivi) sur son tableau de bord.
function cleanGoal(g, base) {
  const text = String((g && g.text) || '').trim().slice(0, 300);
  if (!text) throw new Error('Objectif vide.');
  const kpi = g.kpi && Stats.GOAL_KPIS.includes(g.kpi) ? g.kpi : null;
  const n = g.target === '' || g.target === null || g.target === undefined ? null : Number(String(g.target).replace(',', '.'));
  return Object.assign({}, base, { text, kpi, target: kpi && Number.isFinite(n) ? n : null });
}
function playerOf(playerId) {
  const p = store.data.players.find(x => x.id === playerId);
  if (!p) throw new Error('Joueur introuvable.');
  return p;
}
function addGoals({ playerId, goals, source, analysisId }) {
  requireEdit();
  const p = playerOf(playerId);
  const now = Date.now();
  const list = (Array.isArray(goals) ? goals : []).filter(g => g && String(g.text || '').trim()).map(g => cleanGoal(g, {
    id: crypto.randomUUID(), since: now, status: 'actif', source: ['analyse', 'bilan'].includes(source) ? source : 'coach', analysisId: analysisId || null, createdAt: now }));
  if (!list.length) throw new Error('Écris au moins un objectif.');
  const active = (p.goals || []).filter(g => g.status === 'actif').length;
  if (active + list.length > 8) throw new Error('8 objectifs actifs au plus : marque d\'abord des objectifs comme atteints ou abandonnés.');
  p.goals = (p.goals || []).concat(list);
  return { ok: true, added: list.length, data: changed(1500) };
}
function updateGoal({ playerId, id, patch }) {
  requireEdit();
  const p = playerOf(playerId);
  const i = (p.goals || []).findIndex(g => g.id === id);
  if (i < 0) throw new Error('Objectif introuvable.');
  const g = p.goals[i];
  const q = patch || {};
  let next = g;
  if ('text' in q || 'kpi' in q || 'target' in q) next = cleanGoal(Object.assign({}, g, q), g);
  if (q.status && ['actif', 'atteint', 'abandonne'].includes(q.status)) next = Object.assign({}, next, { status: q.status, doneAt: q.status === 'actif' ? null : Date.now() });
  p.goals[i] = next;
  return { ok: true, data: changed(1500) };
}
function deleteGoal({ playerId, id }) {
  requireEdit();
  const p = playerOf(playerId);
  p.goals = (p.goals || []).filter(g => g.id !== id);
  return { ok: true, data: changed(1500) };
}
function goalsOfAnalysis(a) {
  const p = a && store.data.players.find(x => x.id === a.playerId);
  return p ? (p.goals || []).filter(g => g.analysisId === a.id) : [];
}

// ---------------------------------------------------------------- erreurs récurrentes (ordinateur du coach)
// Calculées à partir des moments clés des 20 dernières parties au rôle ; envoyées au serveur avec le joueur.
function refreshTrends() {
  if (!isCoachMachine()) return false;
  let dirty = false;
  const strip = t => (t ? JSON.stringify(Object.assign({}, t, { at: 0 })) : null);
  for (const p of store.data.players) {
    const gs = store.data.games.filter(g => g.playerId === p.id && g.role === p.role && !g.custom).sort((a, b) => b.date - a.date);
    const entries = [];
    for (const g of gs) {
      if (entries.length >= 20) break;
      const m = readMoments(p.id, g.matchId);
      if (m) entries.push({ matchId: g.matchId, date: g.date, m });
    }
    const tr = trendsMod.compute(entries, { role: p.role });
    if (strip(tr) === strip(p.trends)) continue;
    if (tr) p.trends = tr; else delete p.trends;
    dirty = true;
  }
  if (dirty) { changed(5000); if (session) refreshView(); }
  return dirty;
}

// ---------------------------------------------------------------- bilan du mois (préparé pour Claude)
const bilansFile = () => path.join(process.env.COACHING_LOL_DATA || app.getPath('userData'), 'claude-bilans.json');
function readBilans() { try { return JSON.parse(fs.readFileSync(bilansFile(), 'utf8')) || {}; } catch (e) { return {}; } }
function writeBilans(b) { fs.writeFileSync(bilansFile() + '.tmp', JSON.stringify(b)); fs.renameSync(bilansFile() + '.tmp', bilansFile()); }
const monthKey = (t = Date.now()) => new Date(t).toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit' }).slice(0, 7);
const monthLabel = k => { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }); };
function prepareBilan({ playerId }) {
  requireEdit();
  if (!isCoachMachine()) throw new Error('Le bilan se prépare sur l\'ordinateur du coach.');
  const p = playerOf(playerId);
  const now = Date.now(), from = now - 30 * 86400e3, month = monthKey(now);
  const gs = store.data.games.filter(g => g.playerId === p.id && g.role === p.role && !g.custom && g.date >= from).sort((a, b) => a.date - b.date);
  if (gs.length < 3) throw new Error('Pas assez de parties ce mois-ci (3 au moins) pour un bilan.');
  const base = path.join(claudeDir(), claudeMod.BILAN_DIR);
  const name = claudeMod.bilanFolderName(p.id, month, String(p.riotId || '').split('#')[0]);
  const dir = path.join(base, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.rmSync(path.join(dir, claudeMod.BILAN_RESULT), { force: true }); // nouveau bilan : l'ancienne réponse ne vaut plus
  const kpis = Stats.kpiTable(store.data, p, '', gs).filter(r => r.label !== 'Parties jouées').map(r => ({
    indicateur: r.label, valeur: r.value === null ? null : Stats.fmt(r.value, r.format), objectif: r.obj.value === null ? null : r.obj.sens + ' ' + Stats.fmt(r.obj.value, r.format),
    atteint: r.ok, dixDernieres: r.v10 === null ? null : Stats.fmt(r.v10, r.format), tendance: r.trend === 1 ? 'mieux' : r.trend === -1 ? 'moins bien' : r.trend === 0 ? 'stable' : null }));
  const entries = gs.slice().reverse().map(g => ({ matchId: g.matchId, date: g.date, m: readMoments(p.id, g.matchId) })).filter(e => e.m);
  const tr = trendsMod.compute(entries, { limit: 40, role: p.role });
  const goals = (p.goals || []).map(g => { const pr = Stats.goalProgress(store.data, p, g); return {
    texte: g.text, indicateur: g.kpi, cible: g.target, depuis: new Date(g.since).toISOString().slice(0, 10), statut: g.status,
    suivi: { parties: pr.games, avant: pr.before === undefined || pr.before === null ? null : Stats.fmt(pr.before, pr.format), maintenant: pr.now === undefined || pr.now === null ? null : Stats.fmt(pr.now, pr.format),
      reussite: pr.rate === undefined || pr.rate === null ? null : Math.round(pr.rate * 100) + ' %', etat: pr.state } }; });
  const ans = analyses.list.filter(a => a.playerId === p.id && new Date(a.createdAt).getTime() >= from).map(a => ({
    partie: gameLabel(a), envoyeeLe: a.createdAt, statut: a.status, noteDuJoueur: a.note || '',
    messagesDuCoach: (a.comments || []).filter(c => c.author === 'coach').map(c => (c.t === null ? '' : momentsMod.mmss(c.t) + ' : ') + c.text).slice(0, 20) }));
  const sess = store.data.sessions.filter(x => x.playerId === p.id && new Date(x.date).getTime() >= from).map(x => {
    const r = Stats.sessionResult(store.data, x, p);
    const cut = v => String(v || '').slice(0, 600);
    return { date: x.date, axe: x.axis || '', indicateur: x.kpi || null, cible: x.target || null, avant: r.before, apres: r.after,
      constats: cut(x.findings), points: cut(x.points), devoirs: cut(x.homework), suite: cut(x.next) };
  });
  const parties = gs.map(g => ({ date: new Date(g.date).toISOString().slice(0, 10), champion: champName(g.champion), contre: g.opponent ? champName(g.opponent) : null, resultat: g.win ? 'victoire' : 'défaite',
    kda: g.kills + '/' + g.deaths + '/' + g.assists, csA10: g.cs10, ecartOrA15: g.goldDiff15, mortsAvant15: g.deaths15, vision: g.vision, lp: g.lpDelta }));
  const man = {
    version: 1, type: 'bilan', bilanId: claudeMod.bilanId(p.id, month), mois: monthLabel(month), joueur: p.riotId, role: p.role,
    periode: { du: new Date(from).toISOString().slice(0, 10), au: new Date(now).toISOString().slice(0, 10) }, rangActuel: (lastRankOf(p) || {}).label || null,
    indicateurs: kpis, erreursRecurrentes: tr ? { phrases: tr.sentences, zones: tr.zones, minutes: tr.windows, circonstances: tr.tags, objectifsPerdus: tr.objectives, mortsParPartie: Math.round(tr.perGame * 10) / 10 } : null,
    objectifsDeTravail: goals, analysesDuMois: ans, seancesDuMois: sess, parties,
    aRendre: {
      fichier: claudeMod.BILAN_RESULT,
      format: { bilanId: claudeMod.bilanId(p.id, month), general: 'Bilan du mois pour le joueur, en le tutoyant (moins de 1500 caractères).', pointsForts: ['2 ou 3 points forts, chiffrés'],
        axes: ['2 ou 3 axes de travail, concrets'], objectifs: [{ texte: 'Objectif pour le mois prochain', indicateur: 'un de « indicateurs » (ou null)', cible: 'nombre (ou null)' }] },
      indicateurs: Stats.GOAL_KPIS
    }
  };
  fs.writeFileSync(path.join(dir, claudeMod.MANIFEST), JSON.stringify(man, null, 1));
  const txt = ['BILAN DU MOIS (Coaching LoL) — ' + p.riotId + ' — ' + monthLabel(month), '', 'Erreurs récurrentes :', trendsMod.toText(tr), ''];
  for (const e of entries.slice(0, 10)) txt.push(momentsMod.toText(e.m, { player: p.riotId, champName }), '');
  fs.writeFileSync(path.join(dir, 'parties.txt'), txt.join('\n'));
  const all = readBilans();
  all[p.id] = { bilanId: man.bilanId, month, folder: path.join(claudeMod.BILAN_DIR, name), at: now };
  writeBilans(all);
  refreshView();
  return { ok: true, folder: dir, data: viewData() };
}
function lastRankOf(p) { const r = store.data.ranks.filter(x => x.playerId === p.id).sort((a, b) => a.date - b.date); return r[r.length - 1] || null; }
// réponses de Claude (bilan-claude.json) → brouillons
function syncBilans() {
  if (!isCoachMachine() || !canEdit()) return;
  const all = readBilans();
  let dirty = false;
  for (const [pid, b] of Object.entries(all)) {
    const p = store.data.players.find(x => x.id === pid);
    if (!p) { delete all[pid]; dirty = true; continue; }
    const dir = path.join(claudeDir(), b.folder || '');
    const rf = path.join(dir, claudeMod.BILAN_RESULT);
    if (!fs.existsSync(rf)) { if (b.draft || b.error) { delete b.draft; delete b.error; delete b.mtime; dirty = true; } continue; }
    const mtime = fs.statSync(rf).mtimeMs;
    if (b.mtime === mtime) continue;
    let r;
    try { r = claudeMod.parseBilan(JSON.parse(fs.readFileSync(rf, 'utf8')), JSON.parse(fs.readFileSync(path.join(dir, claudeMod.MANIFEST), 'utf8'))); } catch (e) { r = { ok: false, errors: ['Fichier illisible : ' + e.message] }; }
    b.mtime = mtime;
    if (r.ok) { b.draft = r.draft; delete b.error; notifyCoach('Bilan de Claude prêt', p.riotId + ' : relis-le sur son tableau de bord, puis envoie-le.'); } else { b.error = r.errors.join(' '); delete b.draft; }
    dirty = true;
  }
  if (dirty) { writeBilans(all); if (session) refreshView(); }
}
function bilansView() {
  if (!isCoachMachine() || !canEdit()) return null;
  const out = {};
  for (const [pid, b] of Object.entries(readBilans())) out[pid] = { month: b.month, monthLabel: monthLabel(b.month), state: b.draft ? 'pret' : b.error ? 'erreur' : 'attente', draft: b.draft || null, error: b.error || '', text: b.draft ? claudeMod.bilanText(b.draft) : '' };
  return out;
}
function sendBilan({ playerId, text, goals }) {
  requireEdit();
  const p = playerOf(playerId);
  const body = String(text || '').trim().slice(0, 4000);
  if (!body) throw new Error('Le bilan est vide.');
  const all = readBilans();
  const month = (all[p.id] && all[p.id].month) || monthKey();
  const list = (Array.isArray(goals) ? goals : []).filter(g => g && String(g.text || '').trim());
  if (list.length) addGoals({ playerId, goals: list, source: 'bilan' });
  p.bilans = [{ id: crypto.randomUUID(), month, label: monthLabel(month), text: body, at: Date.now() }].concat(p.bilans || []).slice(0, 12);
  delete all[p.id];
  writeBilans(all);
  return { ok: true, data: changed(1000) };
}
function dismissBilan({ playerId }) { requireEdit(); const all = readBilans(); delete all[playerId]; writeBilans(all); return { ok: true, data: viewData() }; }
function deleteBilan({ playerId, id }) { requireEdit(); const p = playerOf(playerId); p.bilans = (p.bilans || []).filter(b => b.id !== id); return { ok: true, data: changed(1000) }; }

// ---------------------------------------------------------------- journaux des tournages en échec (coach)
const filmReports = { list: [], loaded: false };
async function refreshFilmReports() {
  if (!cloud || !isCoachMachine()) return;
  try {
    const list = (await cloud.coachFilmReports(getPushToken())).reports || [];
    if (filmReports.loaded) for (const r of list) if (!filmReports.list.some(x => x.id === r.id)) notifyCoach('Tournage en échec — ' + playerName(r.playerId), excerpt(r.error));
    const before = JSON.stringify(filmReports.list.map(x => x.id));
    Object.assign(filmReports, { list, loaded: true });
    if (session && JSON.stringify(list.map(x => x.id)) !== before) refreshView();
  } catch (e) { /* serveur pas encore à jour (journaux.sql) : rien à montrer */ }
}
async function filmReportsDone({ ids }) {
  requireEdit();
  const list = (Array.isArray(ids) ? ids : [ids]).map(Number).filter(Number.isFinite);
  await cloud.coachFilmReportsDone(getPushToken(), list);
  filmReports.list = filmReports.list.filter(r => !list.includes(Number(r.id)));
  refreshView();
  return { ok: true };
}
function filmReportsView() {
  if (!filmReports.loaded) return [];
  return filmReports.list.map(r => {
    const g = store.data.games.find(x => x.matchId === r.matchId && x.playerId === r.playerId);
    return Object.assign({}, r, { playerName: playerName(r.playerId), label: g ? champName(g.champion) + (g.opponent ? ' contre ' + champName(g.opponent) : '') : r.matchId });
  });
}
// place des vidéos sur le serveur (900 Mo sur le plan gratuit) ; alerte à 80 %
const STORAGE_LIMIT = 900 * 1048576;
function storageUsed() { return analyses.list.filter(a => ['envoi', 'en_ligne', 'a_effacer'].includes(a.clipsState)).reduce((n, a) => n + (Number(a.bytes) || 0), 0); }
function checkStorage() {
  const used = storageUsed(), s = store.data.settings;
  if (used >= 0.8 * STORAGE_LIMIT && !s.storageAlerted) {
    s.storageAlerted = Date.now();
    store.save();
    notifyCoach('Stockage des vidéos presque plein', Math.round(used / 1048576) + ' Mo sur 900 Mo : termine des analyses (le joueur les exporte) ou supprimes-en, sinon les prochains envois seront refusés.');
  } else if (used < 0.7 * STORAGE_LIMIT && s.storageAlerted) { delete s.storageAlerted; store.save(); }
}

async function exportAnalysis({ id }) {
  if (!isPlayerOnline()) throw new Error('L\'export se fait depuis l\'espace du joueur, connecté au serveur du coach.');
  if (exportJob) throw new Error('Un export est déjà en cours.');
  const a = (await cloud.analysisGet(playerToken(), id)).analysis;
  if (a.status !== 'terminee') throw new Error('Tu pourras exporter l\'analyse quand le coach l\'aura terminée.');
  let base = process.env.COACHING_LOL_TEST ? process.env.COACHING_LOL_EXPORT_DIR : null;
  if (!base) {
    const res = await dialog.showOpenDialog(win, { title: 'Où enregistrer l\'analyse (vidéos + débrief) ?', buttonLabel: 'Exporter ici', properties: ['openDirectory', 'createDirectory'] });
    if (res.canceled || !res.filePaths || !res.filePaths[0]) return { ok: false, canceled: true };
    base = res.filePaths[0];
  }
  exportJob = { id };
  const say = (text, progress) => send('analysis:export', { id, text, progress });
  try {
    const label = gameLabel(a);
    const day = new Date(a.createdAt).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }).replace(/\//g, '-');
    const name = ('Analyse ' + label + ' ' + day).replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim();
    let dir = path.join(base, name);
    for (let k = 2; fs.existsSync(dir); k++) dir = path.join(base, name + ' (' + k + ')');
    fs.mkdirSync(dir, { recursive: true });
    const clips = a.clipsState === 'en_ligne' ? a.clips : [];
    const localDir = path.join(videosDir(), videoKey(a.playerId, a.matchId));
    const files = [];
    for (let i = 0; i < clips.length; i++) {
      const f = clips[i].file;
      if (!/^[\w-]+\.webm$/.test(f)) continue;
      say('Enregistrement de la vidéo ' + (i + 1) + '/' + clips.length + ' sur ton ordinateur…', 0.05 + 0.75 * i / clips.length);
      const out = path.join(dir, f);
      const local = path.join(localDir, f);
      const kept = path.join(serverClipsDir(), id, f);
      if (fs.existsSync(local) && fs.statSync(local).size > 0) { ensureSeekableFile(local); fs.copyFileSync(local, out); } else if (fs.existsSync(kept)) fs.copyFileSync(kept, out);
      else {
        const res = await fetch(cloud.clipUrl(id, f));
        if (!res.ok) throw new Error('La vidéo ' + f + ' est introuvable sur le serveur (' + res.status + ') : rien n\'a été supprimé.');
        fs.writeFileSync(out, seekableBuffer(Buffer.from(await res.arrayBuffer())));
      }
      if (!(fs.statSync(out).size > 0)) throw new Error('La vidéo ' + f + ' est vide : rien n\'a été supprimé.');
      files.push(f);
    }
    say('Écriture du débrief…', 0.84);
    const html = debriefMod.buildDebrief({ analysis: a, label, playerName: playerNameFor(a.playerId), champName, files });
    fs.writeFileSync(path.join(dir, 'debrief.html'), html);
    if (fs.readFileSync(path.join(dir, 'debrief.html'), 'utf8').length !== html.length) throw new Error('Le débrief n\'a pas pu être écrit : rien n\'a été supprimé.');
    // tout est sur l'ordinateur : l'analyse quitte le serveur et l'app
    say('Suppression de l\'analyse sur le serveur…', 0.9);
    const ex = await cloud.analysisExportDone(playerToken(), id);
    let left = 0;
    if (ex.files && ex.files.length) {
      await cloud.deleteClips(ex.files.map(f => id + '/' + f)).catch(() => null);
      for (const f of ex.files) if (await cloud.clipExists(id, f)) left++;
    }
    if (!left) await cloud.analysisForget(playerToken(), id).catch(() => null); // sinon la purge du coach finira
    fs.rmSync(localDir, { recursive: true, force: true });
    const mm = readMoments(a.playerId, a.matchId);
    if (mm) { delete mm.clips; delete mm.camera; delete mm.sent; delete mm.pending; writeMoments(a.playerId, mm); }
    analyses.list = analyses.list.filter(x => x.id !== id);
    refreshView();
    if (!process.env.COACHING_LOL_TEST) shell.showItemInFolder(path.join(dir, 'debrief.html'));
    return { ok: true, dir, files: files.length };
  } finally {
    exportJob = null;
  }
}

// Envoi d'une partie par le joueur : analyse créée, vidéos envoyées une à une, puis analyse ouverte au coach
async function sendAnalysis({ matchId, picks, note }) {
  if (!isPlayerOnline()) throw new Error(isPlayer() ? 'Pas de connexion au serveur du coach : réessaie dans un moment.' : 'L\'envoi se fait depuis l\'espace du joueur.');
  if (sendJob) throw new Error('Un envoi est déjà en cours.');
  if (videoJob) throw new Error('Attends la fin de l\'enregistrement.');
  const playerId = session.playerId;
  const m = readMoments(playerId, matchId);
  if (!m || !m.clips || !m.clips.length) throw new Error('Filme d\'abord les moments de la partie.');
  const dir = path.join(videosDir(), videoKey(playerId, matchId));
  const chosen = (Array.isArray(picks) ? picks : []).map(p => ({ c: m.clips.find(c => c.file === p.file), comment: String(p.comment || '').trim().slice(0, 2000) })).filter(x => x.c);
  if (!chosen.length) throw new Error('Choisis au moins une vidéo à envoyer.');
  const clips = chosen.map(({ c }) => {
    let bytes = 0;
    ensureSeekableFile(path.join(dir, c.file));
    try { bytes = fs.statSync(path.join(dir, c.file)).size; } catch (e) { /* vidéo supprimée */ }
    if (!bytes) throw new Error('Vidéo introuvable : refilme les moments.');
    return Object.assign({ file: c.file, start: c.start, end: c.end, times: c.times, bytes }, typeof c.lead === 'number' ? { lead: c.lead } : {}, Array.isArray(c.sync) ? { sync: c.sync.slice(0, 40) } : {});
  });
  const files = clips.map(c => c.file).join(',');
  const comments = chosen.filter(x => x.comment).map(x => ({ t: x.c.times[0], text: x.comment }));
  sendJob = { matchId, status: 'Préparation de l\'envoi…' };
  let id;
  try {
    // envoi interrompu il y a peu avec les mêmes vidéos : on reprend la même analyse
    if (m.pending && m.pending.files === files && Date.now() - m.pending.at < 2.5 * 3600e3) id = m.pending.id;
    else {
      if (session.source === 'local' && isCoachMachine()) { // ordinateur du coach : les moments de cette partie partent tout de suite
        const g = store.data.games.find(x => x.matchId === matchId && x.playerId === playerId);
        const { clips: _c, camera: _k, sent: _s, pending: _p, ...data } = m; // eslint-disable-line no-unused-vars
        await cloud.coachMomentsPush(getPushToken(), [{ playerId, matchId, date: g ? g.date : Date.now(), data }]);
      }
      id = (await cloud.analysisCreate(playerToken(), { matchId, clips, note: String(note || '').trim().slice(0, 2000), comments })).id;
      m.pending = { id, at: Date.now(), files };
      writeMoments(playerId, m);
    }
  } catch (e) {
    sendJob = null;
    throw e;
  }
  const status = (text, progress) => { sendJob.status = text; sendJob.progress = progress; send('analysis:status', { matchId, text, progress }); };
  (async () => {
    try {
      for (let i = 0; i < clips.length; i++) {
        status('Envoi de la vidéo ' + (i + 1) + '/' + clips.length + '…', 0.05 + 0.9 * i / clips.length);
        await cloud.uploadClip(id, clips[i].file, fs.readFileSync(path.join(dir, clips[i].file)));
        if (!session) throw new Error('Session fermée pendant l\'envoi.');
      }
      status('Envoi au coach…', 0.97);
      const r = await cloud.analysisReady(playerToken(), id);
      delete m.pending;
      m.sent = { id, at: Date.now() };
      writeMoments(playerId, m);
      keepAnalysis(r.analysis, true);
      sendJob = null;
      refreshView();
      send('analysis:status', { matchId, done: true, id, text: 'Partie envoyée au coach : il est prévenu.' });
    } catch (e) {
      sendJob = null;
      send('analysis:status', { matchId, error: e.message + ' Réessaie : les vidéos déjà envoyées ne repartent pas.' });
    }
  })();
  return { ok: true };
}

// ---------------------------------------------------------------- vidéos des moments (replay, ordinateur du coach)
// Le client LoL télécharge puis ouvre le replay ; la Replay API du jeu va à chaque moment avec la caméra sur
// le joueur ; l'app filme la fenêtre du jeu (fenêtre cachée « recorder ») ; voir src/replay.js.
const videosDir = () => path.join(process.env.COACHING_LOL_DATA || app.getPath('userData'), 'videos');
// Vidéos navigables (durée + index, voir src/webm.js) : l'enregistreur du navigateur n'en écrit pas ; sans elles la
// barre de lecture ne marche pas et chaque saut dans une vidéo du serveur oblige à tout télécharger depuis le début.
const webmMod = require('./src/webm');
const seekableBuffer = buf => (webmMod.isSeekable(buf.subarray(0, 16384)) ? buf : webmMod.makeSeekable(buf) || buf);
const seekableChecked = new Set();
function ensureSeekableFile(f) { // vidéos filmées avant la 1.6.16 : réparées sur place, une fois
  if (seekableChecked.has(f)) return;
  try {
    const fd = fs.openSync(f, 'r');
    const head = Buffer.alloc(16384);
    const n = fs.readSync(fd, head, 0, head.length, 0);
    fs.closeSync(fd);
    if (!webmMod.isSeekable(head.subarray(0, n))) {
      const fixed = webmMod.makeSeekable(fs.readFileSync(f));
      if (fixed) { fs.writeFileSync(f + '.tmp', fixed); fs.renameSync(f + '.tmp', f); }
    }
    seekableChecked.add(f);
  } catch (e) { /* laissée telle quelle */ }
}
// Réponse vidéo depuis un fichier, avec les demandes de plage (pour avancer dans la vidéo)
function fileResponse(f, range) {
  const { Readable } = require('stream');
  const size = fs.statSync(f).size;
  const m = range && /bytes=(\d*)-(\d*)/.exec(range);
  const headers = { 'Content-Type': 'video/webm', 'Accept-Ranges': 'bytes' };
  if (m && (m[1] || m[2])) {
    const s0 = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const e0 = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (s0 >= size || s0 > e0) return new Response('', { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
    return new Response(Readable.toWeb(fs.createReadStream(f, { start: s0, end: e0 })), { status: 206, headers: Object.assign(headers, { 'Content-Range': `bytes ${s0}-${e0}/${size}`, 'Content-Length': String(e0 - s0 + 1) }) });
  }
  return new Response(Readable.toWeb(fs.createReadStream(f)), { status: 200, headers: Object.assign(headers, { 'Content-Length': String(size) }) });
}
// Vidéos du serveur : téléchargées en entier sur cet ordinateur dès l'ouverture de l'analyse (une seconde par vidéo
// avec une connexion normale), réparées si besoin (envoyées avant la 1.6.16), puis lues depuis le disque et gardées
// tant que l'analyse existe. Les lire en flux à travers l'app (clip:// → serveur) pouvait se bloquer sur Mac :
// données au compte-gouttes, vidéo figée au bout de quelques secondes. Connexion lente : lecture directe en attendant.
const serverClipsDir = () => path.join(process.env.COACHING_LOL_DATA || app.getPath('userData'), 'videos-serveur');
const caching = new Map();
function cacheServerClip(id, file) {
  const f = path.join(serverClipsDir(), id, file);
  if (fs.existsSync(f)) return Promise.resolve(f);
  const key = id + '/' + file;
  if (!caching.has(key)) {
    caching.set(key, (async () => {
      const res = await net.fetch(cloud.clipUrl(id, file));
      if (!res.ok) throw new Error('vidéo ' + file + ' introuvable (' + res.status + ')');
      const buf = seekableBuffer(Buffer.from(await res.arrayBuffer()));
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f + '.tmp', buf);
      fs.renameSync(f + '.tmp', f);
      return f;
    })().finally(() => caching.delete(key)));
  }
  return caching.get(key);
}
const CLIP_WAIT_MS = 10000; // au-delà, on lit en flux pendant que le téléchargement continue
async function serverClip(id, file, range) {
  const f = path.join(serverClipsDir(), id, file);
  if (fs.existsSync(f)) return fileResponse(f, range);
  try {
    const got = await Promise.race([cacheServerClip(id, file), new Promise(r => setTimeout(() => r(null), CLIP_WAIT_MS))]);
    if (got) return fileResponse(got, range);
  } catch (e) { /* téléchargement impossible : lecture directe ci-dessous */ }
  return net.fetch(cloud.clipUrl(id, file), { headers: range ? { Range: range } : {} });
}
// analyse ouverte : toutes ses vidéos sont téléchargées d'avance, en arrière-plan, la première d'abord
function prefetchServerClips(a) {
  if (!cloud || !a || a.clipsState !== 'en_ligne') return;
  (async () => {
    for (const c of a.clips || []) {
      if (!/^[\w-]+\.webm$/.test(c.file)) continue;
      try { await cacheServerClip(a.id, c.file); } catch (e) { /* réessayé à la lecture */ }
    }
  })();
}
function cleanServerClips() { // vidéos gardées des analyses qui n'existent plus
  try {
    if (!analyses.loaded) return;
    const ids = new Set(analyses.list.map(a => a.id));
    for (const d of fs.readdirSync(serverClipsDir())) if (!ids.has(d)) fs.rmSync(path.join(serverClipsDir(), d), { recursive: true, force: true });
  } catch (e) { /* pas encore de dossier */ }
}
const videoKey = (playerId, matchId) => String(playerId).replace(/[^\w-]/g, '') + '_' + String(matchId).replace(/[^\w-]/g, '');
const REPLAY_BASE = (process.env.COACHING_LOL_TEST && process.env.COACHING_LOL_REPLAY) || 'https://127.0.0.1:2999';
let videoJob = null;

// Requête vers un service local de Riot (client LoL ou jeu). Leurs certificats sont auto-signés par Riot :
// on ne les vérifie pas, mais on n'accepte que 127.0.0.1.
function localJson(base, method, p, body, password) {
  return new Promise((resolve, reject) => {
    const u = new URL(p, base);
    if (!['127.0.0.1', 'localhost'].includes(u.hostname)) return reject(new Error('Adresse locale attendue.'));
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const headers = { Accept: 'application/json' };
    if (data) Object.assign(headers, { 'Content-Type': 'application/json', 'Content-Length': data.length });
    if (password) headers.Authorization = 'Basic ' + Buffer.from('riot:' + password).toString('base64');
    const req = (u.protocol === 'https:' ? require('https') : require('http')).request(u, { method, headers, rejectUnauthorized: false, timeout: 10000 }, res => {
      let txt = '';
      res.setEncoding('utf8');
      res.on('data', c => { txt += c; });
      res.on('end', () => {
        if (res.statusCode >= 400) { let j = null; try { j = JSON.parse(txt); } catch (e) { /* pas du JSON */ } return reject(Object.assign(new Error('HTTP ' + res.statusCode), { status: res.statusCode, riot: j && (j.message || j.errorCode) ? String(j.message || j.errorCode).slice(0, 80) : '' })); }
        try { resolve(txt ? JSON.parse(txt) : {}); } catch (e) { resolve({}); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('délai dépassé')));
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}
// Port et mot de passe du client LoL : fichier « lockfile », sinon arguments du processus LeagueClientUx
async function lcuCreds() {
  if (process.env.COACHING_LOL_TEST && process.env.COACHING_LOL_LCU) return { base: process.env.COACHING_LOL_LCU, password: 'test' };
  const ins = lolInstall();
  if (ins) {
    const f = LOL_OS === 'win32' ? path.join(ins.base, 'lockfile') : path.join(ins.base, 'Contents', 'LoL', 'lockfile');
    try { const i = replayMod.lockfileInfo(fs.readFileSync(f, 'utf8')); if (i) return { base: 'https://127.0.0.1:' + i.port, password: i.password }; } catch (e) { /* client fermé */ }
  }
  const out = await new Promise(resolve => {
    const { execFile } = require('child_process');
    if (process.platform === 'win32') execFile('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from("Get-CimInstance Win32_Process -Filter \"name='LeagueClientUx.exe'\" | Select-Object -ExpandProperty CommandLine", 'utf16le').toString('base64')], { windowsHide: true }, (e, o) => resolve(String(o || '')));
    else execFile('ps', ['-A', '-o', 'args'], { maxBuffer: 16 * 1024 * 1024 }, (e, o) => resolve(String(o || '').split('\n').filter(l => l.includes('LeagueClientUx')).join('\n')));
  });
  const i = replayMod.lcuFromArgs(out);
  return i ? { base: 'https://127.0.0.1:' + i.port, password: i.password } : null;
}
// ---------------------------------------------------------------- skins joués (1.6.59, journaux de partie en 1.6.60)
// L'API de Riot ne dit pas quel skin a été joué. Deux sources sur l'ordinateur :
//  - les journaux du jeu (Logs/GameLogs) : chaque partie jouée ou regardée, avec le skin des 10 joueurs ;
//  - le client LoL ouvert (API locale) : sélection des champions, partie en cours, fond de profil.
// Gardés dans skins.json pour les joueurs suivis ; l'app d'un joueur envoie les siens au serveur (ligne « skins »).
const skinsFile = () => path.join(process.env.COACHING_LOL_DATA || app.getPath('userData'), 'skins.json');
let skinsCache = null;
function skinsData() {
  if (!skinsCache) { let raw = null; try { raw = JSON.parse(fs.readFileSync(skinsFile(), 'utf8')); } catch (e) { /* première fois */ } skinsCache = skinsMod.load(raw); }
  return skinsCache;
}
function saveSkins() { try { fs.writeFileSync(skinsFile(), JSON.stringify(skinsCache)); } catch (e) { /* disque plein : tant pis */ } }
const skinNum = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n % 1000 : null; };
const champOfKey = k => (store.data.settings.champKeys || {})[String(k)] || null;
const champIdFix = c => { const v = (store.data.settings.champs || {})[String(c || '').toLowerCase()]; return v ? v[0] : c; };
function trackedPlayers() {
  const ps = (store.data.players || []).concat((remoteData && remoteData.players) || []);
  return ps.filter(p => p && p.riotId);
}
const myRiotId = () => { const p = session && session.role === 'joueur' ? trackedPlayers().find(x => x.id === session.playerId) : null; return p ? p.riotId : null; };
// pour l'interface : les 80 parties les plus récentes de chaque joueur suivi, skins préférés, fonds de profil
function skinsView() {
  const s = skinsData();
  const who = new Set(trackedPlayers().map(p => skinsMod.norm(p.riotId)));
  const per = {};
  for (const [k, v] of Object.entries(s.games)) { const w = k.split('|')[1]; if (who.has(w)) (per[w] = per[w] || []).push([k, v]); }
  const games = {};
  for (const list of Object.values(per)) list.sort((a, b) => b[0].localeCompare(a[0], 'en', { numeric: true })).slice(0, 80).forEach(([k, v]) => { games[k] = { c: v.c, n: skinFix(v.c, v.n) }; });
  const fav = skinsMod.favorites(s);
  for (const f of Object.values(fav)) for (const c of Object.keys(f)) f[c] = skinFix(c, f[c]);
  const profile = {};
  for (const [w, pr] of Object.entries(s.profile)) profile[w] = { c: pr.c, n: skinFix(pr.c, pr.n) };
  setTimeout(loadChampData, 0);
  return { games, fav, profile };
}
// journaux du jeu : un dossier par partie ; on ne lit que le début (la liste des joueurs arrive dans les premières secondes)
const gameLogsDir = () => { if (process.env.COACHING_LOL_TEST) return process.env.COACHING_LOL_GAMELOGS || null; const ins = lolInstall(); return !ins ? null : LOL_OS === 'win32' ? path.join(ins.base, 'Logs', 'GameLogs') : path.join(ins.base, 'Contents', 'LoL', 'Logs', 'GameLogs'); };
let logScanBusy = false;
async function scanGameLogs() {
  if (logScanBusy || !session) return;
  const dir = gameLogsDir();
  const who = new Set(trackedPlayers().map(p => skinsMod.norm(p.riotId)));
  if (!dir || !who.size) return;
  logScanBusy = true;
  let changed = false;
  try {
    const s = skinsData();
    const forWho = [...who].sort().join(',');
    if (s.scannedFor !== forWho || s.parser !== skinsMod.PARSER) { s.scanned = {}; s.scannedFor = forWho; s.parser = skinsMod.PARSER; } // nouveau joueur suivi ou lecteur corrigé : on relit tout
    const names = fs.readdirSync(dir);
    for (const k of Object.keys(s.scanned)) if (!names.includes(k)) delete s.scanned[k];
    for (const f of names.filter(x => !s.scanned[x]).sort().slice(-500)) {
      const fdir = path.join(dir, f);
      let st;
      try { st = fs.statSync(fdir); } catch (e) { continue; }
      if (!st.isDirectory()) { s.scanned[f] = 1; continue; }
      const old = Date.now() - st.mtimeMs > 6 * 3600e3;
      const file = (fs.readdirSync(fdir).find(x => /_r3dlog\.txt$/i.test(x)));
      let g = null;
      if (file) {
        try {
          const fd = fs.openSync(path.join(fdir, file), 'r');
          const buf = Buffer.alloc(256 * 1024);
          const len = fs.readSync(fd, buf, 0, buf.length, 0);
          fs.closeSync(fd);
          g = skinsMod.parseGameLog(buf.slice(0, len).toString('utf8'));
        } catch (e) { /* journal en cours d'écriture : plus tard */ }
      }
      if (g) for (const pl of g.players) if (who.has(skinsMod.norm(pl.riotId)) && skinsMod.record(s, g.gameId, pl.riotId, champIdFix(pl.champ), pl.skin, st.mtimeMs)) changed = true;
      if (g || old) s.scanned[f] = 1;
      await new Promise(r => setImmediate(r));
    }
    saveSkins();
  } catch (e) { /* dossier absent ou illisible */ }
  logScanBusy = false;
  if (changed) { refreshView(); scheduleSkinsUpload(); }
}
// l'app du joueur envoie ses skins au serveur (le coach les voit sur ses pages et son fond)
let skinsUpTimer = null, skinsUpLast = '';
function scheduleSkinsUpload() {
  if (!cloud || !session || session.role !== 'joueur' || session.source !== 'cloud') return;
  clearTimeout(skinsUpTimer);
  skinsUpTimer = setTimeout(async () => {
    const rid = myRiotId();
    if (!rid) return;
    const row = fixServerSkins(skinsMod.serverRow(skinsData(), rid));
    const txt = JSON.stringify(row);
    if (txt === skinsUpLast || !Object.keys(row.g).length) return;
    try { const res = await cloud.courseSave(session.token, 'skins', row); if (res && !res.error) skinsUpLast = txt; } catch (e) { /* plus tard */ }
  }, FAST ? 500 : 20000);
}
// le client LoL sans chercher son processus (trop lourd toutes les 15 s) : fichier « lockfile » seulement
function lcuLockfile() {
  if (process.env.COACHING_LOL_TEST && process.env.COACHING_LOL_LCU) return { base: process.env.COACHING_LOL_LCU, password: 'test' };
  const ins = lolInstall();
  if (!ins) return null;
  const f = LOL_OS === 'win32' ? path.join(ins.base, 'lockfile') : path.join(ins.base, 'Contents', 'LoL', 'lockfile');
  try { const i = replayMod.lockfileInfo(fs.readFileSync(f, 'utf8')); return i ? { base: 'https://127.0.0.1:' + i.port, password: i.password } : null; } catch (e) { return null; }
}
const skinWatch = { busy: false, pending: null, me: null, profileAt: 0 };
// Sélection des champions (1.6.65) : la sélection en cours dans le client LoL, lue toutes les 2 s (API locale du client).
// L'interface la reçoit seule (canal « champselect ») et propose des picks, puis les builds et les runes.
const champSel = { busy: false, state: { client: false }, sig: '', since: 0, riotId: '', last: null, live: null, liveAt: 0 };
// pendant la partie (1.6.66) : la page reste active avec la draft gardée, et mes objets lus dans l'API de la partie
const GAME_PHASES = new Set(['GameStart', 'InProgress', 'Reconnect', 'WaitingForStats', 'PreEndOfGame', 'EndOfGame']);
const champIdOfName = n => { const k = String(n || '').toLowerCase().replace(/[^a-z]/g, ''); const c = Object.values(store.data.settings.champs || {}).find(v => v[1].toLowerCase().replace(/[^a-z]/g, '') === k || v[0].toLowerCase() === k); return c ? c[0] : null; };
async function watchChampSelect() {
  if (champSel.busy || !session) return;
  champSel.busy = true;
  let st = { client: false };
  try {
    const c = lcuLockfile();
    if (c) {
      const get = p => localJson(c.base, 'GET', p, null, c.password);
      const phase = await get('/lol-gameflow/v1/gameflow-phase');
      st = { client: true, phase: typeof phase === 'string' ? phase : '' };
      if (!champSel.riotId) { const me = await get('/lol-summoner/v1/current-summoner').catch(() => null); if (me && me.gameName) champSel.riotId = me.gameName + '#' + me.tagLine; }
      st.riotId = champSel.riotId;
      if (st.phase === 'ChampSelect') {
        const cs = await get('/lol-champ-select/v1/session').catch(() => null);
        st.cs = champSelectMod.parse(cs, champOfKey);
        champSel.last = st.cs || null;
        champSel.live = null;
      } else if (GAME_PHASES.has(st.phase)) {
        st.game = true;
        // API de la partie : toutes les 10 s au plus (mes objets, chrono ; les équipes si la draft n'a pas été vue)
        if (st.phase === 'InProgress' && Date.now() - champSel.liveAt > (FAST ? 500 : 10000)) {
          champSel.liveAt = Date.now();
          const g = await localJson(REPLAY_BASE, 'GET', '/liveclientdata/allgamedata').catch(() => null);
          const lv = g ? champSelectMod.parseLive(g, champIdOfName) : null;
          champSel.live = lv && lv.mode === 'CLASSIC' ? lv : null; // Faille de l'invocateur seulement : pas le practice tool (exercices)
        }
        st.cs = champSel.last || (champSel.live && champSel.live.cs) || null;
        if (champSel.live) { st.items = champSel.live.items; st.min = champSel.live.min; }
      } else { champSel.last = null; champSel.live = null; }
    } else { champSel.riotId = ''; champSel.last = null; champSel.live = null; }
  } catch (e) { st = { client: false }; champSel.riotId = ''; } finally { champSel.busy = false; }
  if (st.cs && !champSel.since) champSel.since = Date.now(); // nouvelle sélection : l'interface ouvre la page une fois
  if (!st.cs) champSel.since = 0;
  st.since = champSel.since;
  const sig = JSON.stringify(st);
  if (sig === champSel.sig) return;
  champSel.sig = sig;
  champSel.state = st;
  send('champselect', st);
}
async function watchSkins() {
  if (skinWatch.busy || !session || session.role !== 'joueur') return;
  const c = lcuLockfile();
  if (!c) return;
  skinWatch.busy = true;
  let changed = false;
  try {
    const get = p => localJson(c.base, 'GET', p, null, c.password);
    const phase = await get('/lol-gameflow/v1/gameflow-phase');
    if (!skinWatch.me) { const me = await get('/lol-summoner/v1/current-summoner').catch(() => null); if (me && me.gameName) skinWatch.me = { puuid: me.puuid, riotId: me.gameName + '#' + me.tagLine }; }
    const rid = skinWatch.me && skinWatch.me.riotId;
    // seulement le compte du joueur connecté dans l'app
    if (!rid || skinsMod.norm(rid) !== skinsMod.norm(myRiotId())) return;
    const s = skinsData();
    if (Date.now() - skinWatch.profileAt > 30 * 60e3) {
      skinWatch.profileAt = Date.now();
      const pr = await get('/lol-summoner/v1/current-summoner/summoner-profile').catch(() => null);
      const id = Number(pr && pr.backgroundSkinId);
      const champ = id >= 1000 ? champOfKey(Math.floor(id / 1000)) : null;
      const cur = s.profile[skinsMod.norm(rid)];
      if (champ && (!cur || cur.c !== champ || cur.n !== id % 1000)) { s.profile[skinsMod.norm(rid)] = { c: champ, n: id % 1000 }; saveSkins(); changed = true; }
    }
    if (phase === 'ChampSelect') {
      const cs = await get('/lol-champ-select/v1/session').catch(() => null);
      const me = cs && (cs.myTeam || []).find(m => m.cellId === cs.localPlayerCellId);
      if (me && me.championId) skinWatch.pending = { championId: me.championId, skin: skinNum(me.selectedSkinId), at: Date.now() };
    } else if (['GameStart', 'InProgress', 'Reconnect', 'WaitingForStats', 'PreEndOfGame', 'EndOfGame'].includes(phase)) {
      const gs = await get('/lol-gameflow/v1/session').catch(() => null);
      const gd = (gs && gs.gameData) || {};
      const mode = (gd.queue && gd.queue.gameMode) || (gs && gs.map && gs.map.gameMode) || '';
      if (gd.gameId && mode !== 'PRACTICETOOL') {
        const sel = (gd.playerChampionSelections || []).find(x => skinWatch.me.puuid && x.puuid === skinWatch.me.puuid);
        const pend = skinWatch.pending && Date.now() - skinWatch.pending.at < 3 * 3600e3 ? skinWatch.pending : null;
        const champId = (sel && sel.championId) || (pend && pend.championId);
        const num = sel && sel.selectedSkinIndex !== undefined ? skinNum(sel.selectedSkinIndex) : pend && pend.championId === champId ? pend.skin : null;
        if (skinsMod.record(s, String(gd.gameId), rid, champOfKey(champId), num)) { saveSkins(); changed = true; }
      }
    } else if (!['Lobby', 'Matchmaking', 'ReadyCheck'].includes(phase)) skinWatch.pending = null;
  } catch (e) { /* client fermé ou occupé : on réessaiera */ } finally { skinWatch.busy = false; }
  if (changed) { refreshView(); scheduleSkinsUpload(); }
}
// skins d'un champion (Data Dragon), gardés par patch. 1.6.62 : Riot y mélange les chromas (« parentSkin »),
// qui n'ont pas d'image : on ne garde que les vrais skins, et un chroma joué est ramené à son skin d'origine.
const champDataCache = {};
let champDataWait = new Set();
async function champData(id) {
  const v = store.data.settings.ddVersion;
  const c = String(id || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 30);
  if (!v || !c) return null;
  const k = v + '/' + c;
  if (champDataCache[k]) return champDataCache[k];
  const j = await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/fr_FR/champion/${c}.json`)).json();
  const d = Object.values((j && j.data) || {})[0];
  const skins = ((d && d.skins) || []).filter(x => Number.isFinite(x.num));
  const list = skins.filter(x => x.parentSkin === undefined).map(x => ({ n: x.num, name: x.num === 0 ? (d.name || '') : String(x.name || '') }));
  const parent = {};
  for (const x of skins) if (x.parentSkin !== undefined) parent[x.num] = Number(x.parentSkin) || 0;
  if (!list.length) return null;
  champDataCache[k] = { list, parent, ok: new Set(list.map(x => x.n)) };
  return champDataCache[k];
}
async function champSkins(id) {
  const d = await champData(id).catch(() => null);
  return d ? d.list : [{ n: 0, name: '' }];
}
// numéro de skin qui a une image : chroma → son skin d'origine, inconnu → skin de base (liste chargée à la demande)
function skinFix(champ, n) {
  const v = store.data.settings.ddVersion;
  const d = champDataCache[v + '/' + champ];
  if (!d) { if (v && champ) champDataWait.add(champ); return n; }
  const m = d.parent[n] !== undefined ? d.parent[n] : n;
  return d.ok.has(m) ? m : 0;
}
let champDataBusy = false;
async function loadChampData() {
  if (champDataBusy || !champDataWait.size) return;
  champDataBusy = true;
  const todo = [...champDataWait].slice(0, 40);
  todo.forEach(c => champDataWait.delete(c));
  let any = false;
  for (const c of todo) { try { if (await champData(c)) any = true; } catch (e) { /* hors ligne : plus tard */ } }
  champDataBusy = false;
  if (any) { refreshView(); scheduleSkinsUpload(); }
}
// skins envoyés par l'app d'un joueur (ligne « skins ») : mêmes corrections
function fixServerSkins(row) {
  if (!row || typeof row !== 'object') return row;
  const out = Object.assign({}, row, { g: {}, f: {} });
  for (const [gid, v] of Object.entries(row.g || {})) { const [c, n] = String(v).split(':'); out.g[gid] = c + ':' + skinFix(c, Number(n) || 0); }
  for (const [c, n] of Object.entries(row.f || {})) out.f[c] = skinFix(c, Number(n) || 0);
  if (row.p) { const [c, n] = String(row.p).split(':'); out.p = c + ':' + skinFix(c, Number(n) || 0); }
  return out;
}
function killGame() {
  return new Promise(resolve => {
    if (process.env.COACHING_LOL_TEST) return resolve();
    const { execFile } = require('child_process');
    if (process.platform === 'win32') execFile('taskkill', ['/IM', 'League of Legends.exe', '/F'], () => resolve());
    else execFile('pkill', ['-x', 'LeagueofLegends'], () => resolve());
  });
}
// Fenêtre cachée qui filme (MediaRecorder) ; une seule, créée à la demande
let recWin = null;
function recorderWindow() {
  if (recWin && !recWin.isDestroyed()) return Promise.resolve(recWin);
  recWin = new BrowserWindow({ show: false, width: 320, height: 200, webPreferences: { preload: path.join(__dirname, 'recorder-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } });
  return recWin.loadFile(path.join(__dirname, 'renderer', 'recorder.html')).then(() => recWin);
}
function dropRecorder() { try { if (recWin && !recWin.isDestroyed()) recWin.destroy(); } catch (e) { /* déjà fermée */ } recWin = null; }
// Qualité des vidéos : 1600 × 900 au plus (texte du jeu lisible), 30 images/s, VP9 à 2,2 Mbit/s
// (≈ 12 Mo pour un extrait de 45 s, 25 Mo pour 90 s : sous la limite de 30 Mo du stockage).
const REC = { w: 1600, h: 900, fps: 30, bps: 2200000 };
const recordings = new Map(); // id → suivi d'un enregistrement (messages de la fenêtre cachée)
ipcMain.on('rec:event', (e, ev) => { const r = ev && recordings.get(ev.id); if (r) r.onEvent(ev); });
ipcMain.on('rec:done', (e, ev) => { const r = ev && recordings.get(ev.id); if (r) r.onDone(ev); });
// Démarre la capture du jeu ; la promesse est tenue quand la capture tourne vraiment (image reçue, enregistreur lancé).
async function startRecording(file, { source = 'fenetre', log = () => {} } = {}) {
  const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 0, height: 0 } });
  const game = process.env.COACHING_LOL_TEST ? null : sources.find(x => x.id.startsWith('window') && /League of Legends \(TM\)/i.test(x.name));
  const screen = sources.find(x => x.id.startsWith('screen'));
  const src = source === 'ecran' ? screen : (game || screen);
  if (!src) throw new Error('Aucune fenêtre à filmer.');
  if (source !== 'ecran' && !game && !process.env.COACHING_LOL_TEST) log('fenêtre du jeu introuvable, écran entier filmé', sources.filter(x => x.id.startsWith('window')).map(x => x.name).slice(0, 15));
  const rw = await recorderWindow();
  const id = crypto.randomUUID();
  const st = { n: 0, blackRun: 0, seenLight: false, frozenRun: 0, frozenMax: 0, changed: false, meanSum: 0, bytes: 0, info: null };
  let onStarted, onFinished;
  const started = new Promise((res, rej) => { onStarted = { res, rej }; });
  const finished = new Promise((res, rej) => { onFinished = { res, rej }; });
  finished.catch(() => {});
  recordings.set(id, {
    onEvent(ev) {
      if (ev.type === 'started') { st.info = { source: game && source !== 'ecran' ? 'fenêtre du jeu' : 'écran', largeur: ev.width, hauteur: ev.height, images: ev.frameRate, format: ev.mime, debit: ev.bps }; onStarted.res(); }
      if (ev.type === 'health') {
        st.bytes = ev.bytes || st.bytes;
        if (typeof ev.max !== 'number') return; // image pas encore lisible
        st.n++;
        st.meanSum += ev.mean;
        if (ev.max < 16) st.blackRun++; else { st.blackRun = 0; st.seenLight = true; }
        if (typeof ev.diff === 'number') {
          if (ev.diff > 2) { st.changed = true; st.frozenRun = 0; } else { st.frozenRun++; st.frozenMax = Math.max(st.frozenMax, st.frozenRun); }
        }
      }
    },
    onDone(ev) {
      recordings.delete(id);
      if (ev.error) { const err = new Error('Enregistrement impossible : ' + ev.error); onStarted.rej(err); onFinished.rej(err); } else { onStarted.res(); onFinished.res(ev); }
    }
  });
  rw.webContents.send('rec:start', Object.assign({ id, sourceId: src.id }, REC));
  const timeout = (p, ms, msg) => Promise.race([p, new Promise((res, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
  try {
    await timeout(started, 20000, 'L\'enregistreur ne démarre pas (capture de l\'écran refusée ou bloquée).');
  } catch (e) {
    recordings.delete(id);
    dropRecorder();
    throw e;
  }
  const stop = async discard => {
    if (!recWin || recWin.isDestroyed()) throw new Error('L\'enregistreur a été fermé.');
    recWin.webContents.send('rec:stop', { id, discard: !!discard });
    try { return await timeout(finished, 20000, 'L\'enregistreur ne répond plus.'); } catch (e) { recordings.delete(id); dropRecorder(); throw e; }
  };
  return {
    source: game && source !== 'ecran' ? 'fenetre' : 'ecran',
    info: () => st.info,
    // noire : aucune image claire depuis le début (2 s) ; figée : aucune différence entre les images depuis frozenSec
    // (seulement si l'analyse de l'image a déjà vu bouger quelque chose : « live »)
    health: () => ({ samples: st.n, black: !st.seenLight && st.blackRun >= 4, frozenSec: st.frozenRun / 2, frozenMaxSec: st.frozenMax / 2, live: st.changed, mean: st.n ? Math.round(st.meanSum / st.n) : null, bytes: st.bytes }),
    async stop() {
      const r = await stop(false);
      if (!r || r.cancelled || !r.data) throw new Error('Enregistrement vide.');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const raw = Buffer.from(r.data);
      const out = webmMod.makeSeekable(raw) || raw; // durée + index : barre de lecture et sauts rapides
      fs.writeFileSync(file, out);
      seekableChecked.add(file);
      return { bytes: out.length, info: st.info, seekable: out !== raw };
    },
    cancel: () => stop(true).catch(() => null)
  };
}
function sendVideo(v) { if (win && !win.isDestroyed()) win.webContents.send('video:status', v); }
// Sélection du joueur dans le replay : double appui sur sa touche de joueur (touches physiques : 1-5 pour l'équipe
// bleue, Q W E R T en QWERTY = A Z E R T en AZERTY pour la rouge). Le jeu le sélectionne et centre la caméra sur lui.
const SCAN_WIN = { 1: 0x02, 2: 0x03, 3: 0x04, 4: 0x05, 5: 0x06, q: 0x10, w: 0x11, e: 0x12, r: 0x13, t: 0x14 };
const KEYCODE_MAC = { 1: 18, 2: 19, 3: 20, 4: 21, 5: 23, q: 12, w: 13, e: 14, r: 15, t: 17 };
function selectPlayerInReplay(key) {
  return new Promise((resolve, reject) => {
    if (process.env.COACHING_LOL_TEST) {
      try { fs.appendFileSync(path.join(videosDir(), 'touches.txt'), key + '\n'); } catch (e) { /* test */ }
      return resolve();
    }
    const { execFile } = require('child_process');
    if (process.platform === 'win32') {
      const sc = SCAN_WIN[key];
      const ps = [
        "$sig = '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo); [DllImport(\"user32.dll\")] public static extern bool SetForegroundWindow(IntPtr hWnd);'",
        '$u = Add-Type -MemberDefinition $sig -Name Clavier -Namespace CoachingLoL -PassThru',
        "$p = Get-Process -Name 'League of Legends' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1",
        "if (-not $p) { Write-Output 'PAS_DE_JEU'; exit 2 }",
        '$u::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); $u::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)', // Alt : autorise le passage au premier plan
        '$u::SetForegroundWindow($p.MainWindowHandle) | Out-Null',
        'Start-Sleep -Milliseconds 350',
        'foreach ($i in 1..2) { $u::keybd_event(0, ' + sc + ', 8, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40; $u::keybd_event(0, ' + sc + ', 10, [UIntPtr]::Zero); Start-Sleep -Milliseconds 110 }',
        "Write-Output 'OK'"
      ].join('; ');
      execFile('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { timeout: 20000, windowsHide: true }, (e, out, err) => {
        const o = String(out || '');
        if (/OK/.test(o)) return resolve();
        reject(new Error(/PAS_DE_JEU/.test(o) ? 'La fenêtre du replay est introuvable.' : 'Impossible d\'envoyer la touche au replay (' + String(err || (e && e.message) || o).trim().slice(0, 200) + ').'));
      });
    } else if (process.platform === 'darwin') {
      const code = KEYCODE_MAC[key];
      execFile('pgrep', ['-x', 'LeagueofLegends'], (e1, out1) => {
        const pid = parseInt(String(out1 || '').trim().split('\n')[0], 10);
        const target = pid ? 'first process whose unix id is ' + pid : 'first process whose name is "LeagueofLegends"';
        const script = 'tell application "System Events"\nset frontmost of (' + target + ') to true\ndelay 0.35\nkey code ' + code + '\ndelay 0.11\nkey code ' + code + '\nend tell';
        execFile('osascript', ['-e', script], { timeout: 20000 }, (e, out, err) => {
          if (!e) return resolve();
          const msg = String(err || e.message);
          if (/not allowed|1002|-1719|-1743|assistive|accessibilit|autoris/i.test(msg)) return reject(new Error('ACCES: macOS n\'autorise pas encore Coaching LoL à utiliser le clavier dans le replay.'));
          reject(new Error('Impossible d\'envoyer la touche au replay (' + msg.trim().slice(0, 200) + ').'));
        });
      });
    } else resolve();
  });
}
async function checkScreenPermission() {
  if (process.platform !== 'darwin') return;
  if (systemPreferences.getMediaAccessStatus('screen') === 'granted') return;
  try { await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }); } catch (e) { /* ouvre la demande de macOS */ }
  throw new Error('ECRAN: macOS n\'autorise pas encore Coaching LoL à enregistrer l\'écran.');
}
// Replay laissé ouvert (tournage interrompu, app fermée…) : le client LoL le signale par la phase « WatchInProgress ».
// On ne ferme jamais une vraie partie (phase « InProgress »).
async function closeLeftoverReplay(creds) {
  if (process.env.COACHING_LOL_TEST || !await gameRunning()) return;
  const phase = creds ? await localJson(creds.base, 'GET', '/lol-gameflow/v1/gameflow-phase', undefined, creds.password).catch(() => null) : null;
  if (phase !== 'WatchInProgress') throw new Error('Une partie ou un replay est déjà ouvert : ferme-le puis réessaie.');
  await killGame();
  if (!await gameGone(10000)) throw new Error('Un replay est déjà ouvert et ne se ferme pas : ferme-le puis réessaie.');
}
async function gameGone(ms) {
  if (process.env.COACHING_LOL_TEST) return true;
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise(r => setTimeout(r, 500))) if (!await gameRunning()) return true;
  return false;
}
// Réglages de jeu du joueur (ceux du client LoL, synchronisés avec son compte) : photographiés avant le tournage, remis
// à l'identique après si le replay en a changé (interface, etc.). On ne renvoie que les parties qui ont changé.
async function readGameSettings(creds) {
  const s = await localJson(creds.base, 'GET', '/lol-game-settings/v1/game-settings', undefined, creds.password);
  return s && typeof s === 'object' && !Array.isArray(s) && Object.keys(s).length ? s : null;
}
function settingsDiff(before, after) {
  const out = {};
  for (const k of Object.keys(before)) {
    if (JSON.stringify(before[k]) === JSON.stringify(after ? after[k] : undefined)) continue;
    const b = before[k], a = (after && after[k]) || {};
    out[k] = b && typeof b === 'object' ? Object.keys(Object.assign({}, b, a)).filter(x => JSON.stringify(b[x]) !== JSON.stringify(a[x])) : [];
  }
  return out;
}
async function restoreGameSettings(creds, before, note) {
  if (!before) return null;
  const after = await readGameSettings(creds).catch(() => null);
  if (!after) { note('réglages du joueur', 'illisibles après le tournage'); return null; }
  const diff = settingsDiff(before, after);
  if (!Object.keys(diff).length) { note('réglages du joueur', 'inchangés'); return diff; }
  const patch = {};
  for (const k of Object.keys(diff)) patch[k] = before[k];
  await localJson(creds.base, 'PATCH', '/lol-game-settings/v1/game-settings', patch, creds.password);
  await localJson(creds.base, 'POST', '/lol-game-settings/v1/save', {}, creds.password).catch(() => null);
  const check = await readGameSettings(creds).catch(() => null);
  const left = check ? settingsDiff(before, check) : null;
  note('réglages du joueur remis comme avant', { changes: diff, restent: left && Object.keys(left).length ? left : null });
  return diff;
}
async function recordVideos({ playerId, matchId }) {
  if (!isPlayer() || playerId !== session.playerId) throw new Error('Les moments se filment depuis l\'espace du joueur (code joueur), avec le client League of Legends de cet ordinateur.');
  if (sendJob) throw new Error('Attends la fin de l\'envoi.');
  if (videoJob) throw new Error(videoJob.cancelled ? 'Annulation en cours : réessaie dans quelques secondes.' : 'Un enregistrement est déjà en cours (' + videoJob.status + ').');
  const { moments: m } = await getMoments({ playerId, matchId });
  const picked = replayMod.pickMoments(m);
  if (!picked.length) throw new Error('Rien à filmer dans cette partie.');
  const ins = lolInstall();
  if (!ins) throw new Error('League of Legends est introuvable sur cet ordinateur : indique son emplacement ci-dessous.');
  await checkScreenPermission();
  // Mac : le choix du joueur dans le replay passe par le clavier (autorisation « Accessibilité »)
  if (process.platform === 'darwin' && !process.env.COACHING_LOL_TEST && !systemPreferences.isTrustedAccessibilityClient(true)) {
    throw new Error('ACCES: macOS n\'autorise pas encore Coaching LoL à utiliser le clavier dans le replay.');
  }
  // Replay API : EnableReplayApi=1 dans game.cfg (lu au lancement du jeu)
  const cfgFile = path.join(path.dirname(ins.config), 'game.cfg');
  let cfg = '';
  try { cfg = fs.readFileSync(cfgFile, 'utf8'); } catch (e) { /* fichier créé ci-dessous */ }
  const en = replayMod.enableReplayApi(cfg);
  if (en.changed) { fs.mkdirSync(path.dirname(cfgFile), { recursive: true }); fs.writeFileSync(cfgFile, en.text); }
  const creds = await lcuCreds();
  if (!creds) throw new Error('Le client League of Legends ne répond pas : ouvre-le (connecté à ton compte) puis réessaie.');
  await closeLeftoverReplay(creds);
  // les nouvelles vidéos sont filmées à côté des anciennes, qui ne sont remplacées qu'à la fin (annulation ou erreur :
  // on garde les anciennes)
  const dir = path.join(videosDir(), videoKey(playerId, matchId));
  const tmp = dir + '.nouveau';
  fs.rmSync(tmp, { recursive: true, force: true });
  const me = m.participants.find(p => p.id === m.me);
  const job = { playerId, matchId, status: 'Préparation…', progress: 0, cancelled: false, wake: new Set() };
  videoJob = job;
  // journal du dernier tournage (diagnostic à envoyer au coach si ça bloque) : étapes, états du client, caméra, image
  const journal = path.join(videosDir(), 'journal.txt');
  const write = line => { try { fs.appendFileSync(journal, new Date().toISOString().slice(11, 19) + ' ' + line + '\n'); } catch (e) { /* facultatif */ } };
  const note = (what, data) => write(what + (data === undefined ? '' : ' ' + JSON.stringify(data)));
  try { fs.mkdirSync(videosDir(), { recursive: true }); fs.writeFileSync(journal, 'Coaching LoL ' + app.getVersion() + ' · ' + process.platform + ' ' + require('os').release() + ' · partie ' + matchId + ' · ' + new Date().toISOString() + '\n'); } catch (e) { /* facultatif */ }
  note('vidéo', REC);
  let lastText = '';
  const status = (text, progress) => {
    if (job.cancelled) return;
    job.status = text;
    if (typeof progress === 'number') job.progress = progress;
    if (text !== lastText) { write('» ' + text); lastText = text; }
    sendVideo({ playerId, matchId, text, progress: job.progress });
  };
  status('Préparation…', 0.01);
  // annulation : chaque appel vérifie le drapeau ; les attentes se réveillent tout de suite
  const cancelled = () => Object.assign(new Error('Enregistrement annulé.'), { cancelled: true });
  const guard = fn => async (...a) => { if (job.cancelled) throw cancelled(); const r = await fn(...a); if (job.cancelled) throw cancelled(); return r; };
  const sleep = ms => new Promise(res => { const t = setTimeout(() => { job.wake.delete(w); res(); }, ms); const w = () => { clearTimeout(t); res(); }; job.wake.add(w); });
  const gm = ((session && session.source === 'cloud' && remoteData ? remoteData.games : store.data.games) || []).find(x => x.matchId === matchId && x.playerId === playerId);
  (async () => {
    let settingsBefore = null;
    try { settingsBefore = await readGameSettings(creds); note('réglages du joueur notés', Object.keys(settingsBefore || {})); } catch (e) { note('réglages du joueur', 'illisibles : ' + e.message); }
    const giveBack = async () => {
      if (!job.launched || !settingsBefore) return;
      try {
        await gameGone(10000);
        if (!FAST) await new Promise(r => setTimeout(r, 2500)); // le client relit les réglages laissés par le jeu
        await restoreGameSettings(creds, settingsBefore, note);
      } catch (e) { note('réglages du joueur', 'non remis : ' + e.message); }
    };
    try {
      const r = await replayMod.recordGame({
        lcu: guard((method, p, body) => { if (p.endsWith('/watch')) job.launched = true; return localJson(creds.base, method, p, body, creds.password); }),
        replay: guard((method, p, body) => localJson(REPLAY_BASE, method, p, body)),
        startRecording: async (file, o) => {
          if (job.cancelled) throw cancelled();
          const rec = await startRecording(file, Object.assign({ log: note }, o));
          note('capture', rec.info());
          if (job.cancelled) { await rec.cancel(); throw cancelled(); } // annulé pendant le démarrage de la capture
          job.rec = rec;
          return rec;
        },
        selectPlayer: guard(key => selectPlayerInReplay(key)),
        killGame, sleep: guard(sleep), now: Date.now, status, log: note,
        raw: { replay: (method, p, body) => localJson(REPLAY_BASE, method, p, body), sleep: ms => new Promise(res => setTimeout(res, ms)) }
      }, {
        gameId: m.gameId, duration: m.duration, gameVersion: m.version || '', queueId: m.custom ? 0 : 420, gameType: m.custom ? 'CUSTOM_GAME' : 'MATCHED_GAME', gameEnd: gm && gm.date ? gm.date + m.duration * 1000 : 0, champion: me.champion,
        playerKey: (me.teamId === 200 || (!me.teamId && me.id > 5) ? 'qwert' : '12345')[m.participants.filter(p => p.teamId === me.teamId).sort((a, b) => a.id - b.id).findIndex(p => p.id === me.id)] || null,
        label: champName(me.champion) + (m.opp ? ' contre ' + champName((m.participants.find(p => p.id === m.opp) || {}).champion) : '') + (gm && gm.date ? ' du ' + new Date(gm.date).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(' ', ' à ') : ''), championName: champName(me.champion), gameName: String(me.name || '').split('#')[0], moments: picked,
        file: (i, w) => path.join(tmp, String(i + 1).padStart(2, '0') + '_' + Math.floor(w.start / 60) + 'm' + String(w.start % 60).padStart(2, '0') + '.webm')
      }, Object.assign({ screenFallback: process.platform === 'win32' }, FAST ? { poll: 250, tick: 250, clipWall: 1500 } : {}));
      if (job.cancelled) throw cancelled();
      status('Remise de tes réglages League of Legends…', 0.995);
      await giveBack();
      const clips = r.clips.map(c => ({ start: c.start, end: c.end, times: c.times, file: path.basename(c.file), bytes: fs.statSync(c.file).size, lead: c.lead, sync: c.sync }));
      fs.rmSync(dir, { recursive: true, force: true });
      fs.renameSync(tmp, dir);
      m.clips = clips;
      m.camera = r.camera;
      delete m.pending;
      writeMoments(playerId, m);
      note('terminé', { extraits: clips.length, octets: clips.reduce((n, c) => n + c.bytes, 0) });
      sendVideo({ playerId, matchId, done: true, text: clips.length + ' extrait' + (clips.length > 1 ? 's' : '') + ' filmé' + (clips.length > 1 ? 's' : '') + '.' });
    } catch (e) {
      fs.rmSync(tmp, { recursive: true, force: true });
      if (job.cancelled || e.cancelled) {
        write('ANNULÉ par le joueur');
        if (job.launched) { await killGame().catch(() => {}); await gameGone(10000); } // seulement le replay ouvert par l'app
        await giveBack();
        if (videoJob === job) sendVideo({ playerId, matchId, cancelled: true, text: 'Enregistrement annulé.' });
      } else {
        write('ERREUR ' + e.message);
        await giveBack();
        let reported = false;
        if (isPlayerOnline()) { // le coach reçoit le journal : il voit ce qui a bloqué sans rien demander au joueur
          try {
            let j = fs.readFileSync(journal, 'utf8');
            if (j.length > 59000) j = j.slice(0, 3000) + '\n[…]\n' + j.slice(-55000);
            await cloud.filmReport(playerToken(), { matchId, error: String(e.message).slice(0, 1000), journal: j, version: app.getVersion() });
            reported = true;
            write('journal envoyé au coach');
          } catch (err) { write('journal non envoyé au coach : ' + err.message); }
        }
        sendVideo({ playerId, matchId, error: e.message, journal: true, reported });
      }
    } finally {
      if (videoJob === job) videoJob = null;
    }
  })();
  return { ok: true };
}
// Bouton « Annuler l'enregistrement » : arrête tout (capture, replay) ; les anciennes vidéos restent.
function cancelVideos({ playerId, matchId } = {}) {
  const job = videoJob;
  if (!job || (playerId && job.playerId !== playerId) || (matchId && job.matchId !== matchId)) return { none: true };
  if (job.cancelled) return { already: true };
  job.cancelled = true;
  for (const w of job.wake) w();
  job.wake.clear();
  sendVideo({ playerId: job.playerId, matchId: job.matchId, text: 'Annulation…', progress: job.progress, cancelling: true });
  // filet de sécurité : si un appel ne rend pas la main (client LoL figé), on libère quand même l'app après 15 s
  setTimeout(() => {
    if (videoJob !== job) return;
    videoJob = null;
    if (job.rec) job.rec.cancel();
    if (job.launched) killGame().catch(() => {});
    fs.rmSync(path.join(videosDir(), videoKey(job.playerId, job.matchId)) + '.nouveau', { recursive: true, force: true });
    sendVideo({ playerId: job.playerId, matchId: job.matchId, cancelled: true, text: 'Enregistrement annulé.' });
  }, FAST ? 4000 : 15000);
  return { ok: true };
}
function deleteVideos({ playerId, matchId }) {
  if (!isPlayer() || playerId !== session.playerId) throw new Error('Action réservée au joueur.');
  if (videoJob || sendJob) throw new Error('Attends la fin de l\'enregistrement ou de l\'envoi.');
  fs.rmSync(path.join(videosDir(), videoKey(playerId, matchId)), { recursive: true, force: true });
  try {
    const f = momentsFile(playerId, matchId);
    const m = JSON.parse(fs.readFileSync(f, 'utf8'));
    delete m.clips; delete m.camera; delete m.pending;
    fs.writeFileSync(f, JSON.stringify(m));
  } catch (e) { /* pas de moments */ }
  return { ok: true };
}

// Postes des champions (pour mettre les lanes face à face) : table Meraki relue une fois par jour,
// sinon celle livrée avec l'app (src/role-rates.json)
async function refreshRoleRates() {
  const s = store.data.settings;
  if (s.roleRates && Date.now() - (s.roleRates.at || 0) < 24 * 3600 * 1000) return;
  try {
    const r = await fetch('https://cdn.merakianalytics.com/riot/lol/resources/latest/en-US/championrates.json');
    const c = r.ok ? liveMod.compactRates(await r.json()) : null;
    if (c) { s.roleRates = Object.assign(c, { at: Date.now() }); store.save(); }
  } catch (e) { /* on garde la table livrée avec l'app */ }
}

// Emplacement de League of Legends (relu au plus toutes les 20 s)
const LOL_OS = process.platform;
const fsIo = { exists: f => { try { return fs.existsSync(f); } catch (e) { return false; } }, read: f => fs.readFileSync(f, 'utf8') };
let lolCache = null;
function lolInstall() {
  if (lolCache && Date.now() - lolCache.at < 20000 && lolCache.custom === (store.data.settings.lolPath || '')) return lolCache.value;
  const value = liveMod.findInstall(LOL_OS, fsIo, store.data.settings.lolPath || '', { HOME: process.env.HOME });
  lolCache = { at: Date.now(), custom: store.data.settings.lolPath || '', value };
  return value;
}
const lolInstallView = () => { const i = lolInstall(); return { found: !!i, path: i ? i.base : '', custom: store.data.settings.lolPath || '' }; };

// Une fenêtre de jeu League of Legends est-elle déjà ouverte ?
function gameRunning() {
  return new Promise(resolve => {
    const { execFile } = require('child_process');
    if (process.platform === 'win32') execFile('tasklist', ['/FI', 'IMAGENAME eq League of Legends.exe', '/NH'], (e, out) => resolve(!e && /League of Legends\.exe/i.test(String(out))));
    else execFile('pgrep', ['-x', 'LeagueofLegends'], e => resolve(!e));
  });
}

function scheduleAutoSync() {
  if (syncTimer) clearInterval(syncTimer);
  const min = Number(store.data.settings.autoSyncMinutes) || 30;
  syncTimer = setInterval(() => runSync(), min * 60 * 1000);
}

async function refreshDDragon() {
  try {
    const res = await fetch('https://ddragon.leagueoflegends.com/api/versions.json');
    const v = (await res.json())[0];
    const s = store.data.settings;
    if (v && (v !== s.ddVersion || !s.champs || !s.champKeys || !s.spellKeys || !s.perkIcons || !s.items || !s.ranges || !s.itemCats || !s.runeTrees || !s.champTags || !s.champSpells)) {
      // noms français des champions (l'API Riot donne « MonkeyKing », « JarvanIV »… : on affiche « Wukong », « Jarvan IV »)
      // et range d'auto de chaque champion (Counterpicks ADC)
      try {
        const cj = await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/fr_FR/champion.json`)).json();
        const champs = {};
        const keys = {};
        const ranges = {};
        const tags = {};
        for (const c of Object.values(cj.data || {})) {
          champs[c.id.toLowerCase()] = [c.id, c.name]; keys[c.key] = c.id;
          tags[c.id] = (c.tags || []).join(',') + '|' + ((c.info && c.info.magic) > (c.info && c.info.attack) ? 'M' : 'P'); // profil estimé d'un champion absent de Draft Lab
          const r = c.stats && Number(c.stats.attackrange);
          if (r > 0) ranges[c.id.toLowerCase()] = r;
        }
        if (Object.keys(champs).length) { s.champs = champs; s.champKeys = keys; s.champTags = tags; }
        if (Object.keys(ranges).length) s.ranges = ranges;
      } catch (e) { /* on garde les noms bruts */ }
      // moments clés : nom et prix des objets (retours à la base)
      try {
        const ij = await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/fr_FR/item.json`)).json();
        const it = {};
        const cats = {};
        for (const [id, x] of Object.entries(ij.data || {})) {
          if (x.gold && x.gold.purchasable) it[id] = [x.name, x.gold.total];
          const c = (x.maps || {})['11'] === false ? null : buildsMod.itemCategory(x); // builds (1.6.65) : objet fini ou bottes, et son style
          if (c) cats[id] = c;
        }
        if (Object.keys(it).length) s.items = it;
        if (Object.keys(cats).length) s.itemCats = cats;
      } catch (e) { /* retours sans le détail des achats */ }
      // parties en direct : sorts d'invocateur (numéro → image) et runes (numéro → image)
      try {
        const sj = await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/fr_FR/summoner.json`)).json();
        const sp = {};
        for (const x of Object.values(sj.data || {})) sp[x.key] = [x.id, x.name];
        if (Object.keys(sp).length) s.spellKeys = sp;
      } catch (e) { /* sans images de sorts */ }
      try {
        const rj = await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/fr_FR/runesReforged.json`)).json();
        const pk = {};
        const trees = {};
        for (const st of rj || []) { pk[st.id] = [st.icon, st.name]; trees[st.id] = (st.slots || []).map(sl => (sl.runes || []).map(ru => ru.id)); for (const sl of st.slots || []) for (const ru of sl.runes || []) pk[ru.id] = [ru.icon, ru.name]; }
        if (Object.keys(pk).length) s.perkIcons = pk;
        if (Object.keys(trees).length) s.runeTrees = trees; // rangées de chaque arbre (page de runes la plus jouée)
      } catch (e) { /* sans images de runes */ }
      // ordre des compétences (1.6.71) : image et nom des 4 sorts de chaque champion (Q, W, E, R)
      try {
        const fj = await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/fr_FR/championFull.json`)).json();
        const cs = {};
        for (const c of Object.values(fj.data || {})) {
          const l = (c.spells || []).slice(0, 4).map(x => [String((x.image && x.image.full) || ''), String(x.name || '')]);
          if (l.length === 4 && l.every(x => /^[\w.-]+\.png$/.test(x[0]))) cs[c.id] = l;
        }
        if (Object.keys(cs).length) s.champSpells = cs;
      } catch (e) { /* ordre des compétences en lettres */ }
      s.ddVersion = v; store.save(); if (session) refreshView();
    }
  } catch (e) { /* hors ligne : on garde la version connue */ }
}

// ---------------------------------------------------------------- matchups ADC (API Riot, ordinateur du coach)
// Les Counterpicks (ex-fiche mémoire) : l'app du coach lit en fond des parties classées de joueurs Diamant+ (EUW, Corée,
// Amérique du Nord, 30 derniers jours) et compte victoire ou défaite de chaque duel d'ADC bot (src/matchups.js).
// Le résumé va dans settings.matchups, envoyé aux joueurs avec le reste (au plus une fois par heure).
let matchups = null;
let matchupsPushAt = 0;
const matchupsDir = () => path.join(process.env.COACHING_LOL_DATA || app.getPath('userData'), 'matchups');
function matchupsView() {
  if (!isCoachMachine()) return null;
  return { off: !!store.data.settings.matchupsOff, key: !!getSecret('apiKey'), status: matchups ? matchups.status() : null };
}
// Avancement des Counterpicks, écrit toutes les 10 min dans « Analyses pour Claude » (lu par la notification
// quotidienne sur le téléphone du coach). Pas de clé ni de donnée de joueur : seulement des totaux.
// ---------------------------------------------------------------- maintenance (1.6.39)
// Tant que les fiches ADC des Counterpicks (une par ADC de la liste) ne sont pas définitives, l'ordinateur du coach n'utilise l'API Riot que pour
// les matchups : pas de synchro des joueurs, ni de rangs, ni d'« En direct ». L'EUW passe à pleine vitesse et la
// limite par jour est levée. Les joueurs n'ont plus que Entraînement et Cours. Fin automatique quand toutes les fiches
// sont définitives, au bout de MAINT_DAYS jours au plus, ou quand le coach l'arrête (Paramètres).
const MAINT_DAYS = 14;
const maintenanceOn = () => !!(store.data.settings.maintenance && store.data.settings.maintenance.on);
function adcAllFinal(sm) {
  const L = AdcMemo.lane(sm, 'BOTTOM');
  return !!(sm && sm.pairs) && L.ids.every(id => { const pk = AdcMemo.picks(id, L.pairs, L.ids); return pk && pk.final; });
}
function applyMaintenanceSpeed() {
  if (!matchups) return;
  const on = maintenanceOn();
  matchups.delays.euw = on ? matchupsMod.DELAYS.kr : matchupsMod.DELAYS.euw;
  matchups.quota = on ? Infinity : matchupsMod.QUOTA;
}
function setMaintenance(on, why) {
  const s = store.data.settings;
  const was = maintenanceOn();
  s.maintenance = on ? { on: true, since: Date.now() } : Object.assign({}, s.maintenance || {}, { on: false, end: Date.now(), why });
  s.maintenanceStarted = true;
  store.save();
  applyMaintenanceSpeed();
  schedulePush(FAST ? 300 : 3000);
  if (was && !on) {
    if (why !== 'coach') try { new Notification({ title: 'Maintenance terminée', body: why === 'fini' ? 'Les ' + AdcMemo.LIST.length + ' fiches ADC des Counterpicks sont définitives. Les synchros des joueurs reprennent.' : 'Maintenance arrêtée après ' + MAINT_DAYS + ' jours. Les synchros des joueurs reprennent.' }).show(); } catch (e) { /* pas de notification */ }
    if (getSecret('apiKey') && store.data.players.length) setTimeout(() => runSync(), FAST ? 500 : 5000);
  }
}
// au démarrage et à chaque résumé des matchups
function checkMaintenance(sm) {
  if (!isCoachMachine()) return;
  const s = store.data.settings;
  if (!s.maintenanceStarted && !s.matchupsOff && getSecret('apiKey') && !adcAllFinal(sm || s.matchups)) setMaintenance(true);
  if (!maintenanceOn()) return;
  if (adcAllFinal(sm || s.matchups)) setMaintenance(false, 'fini');
  else if (Date.now() - (s.maintenance.since || 0) > MAINT_DAYS * 86400e3) setMaintenance(false, 'delai');
}

// ADC rares (moins de RARE_SHARE des duels bot) : ciblés seulement quand tous les autres ADC sont définitifs.
const RARE_SHARE = 0.03;
function rareTargets(sm) {
  if (!sm || !sm.pairs || !sm.games) return [];
  const L = AdcMemo.lane(sm, 'BOTTOM');
  const rows = L.ids.map(id => ({ id, pk: AdcMemo.picks(id, L.pairs, L.ids) }));
  const rare = x => !x.pk || x.pk.duels / sm.games < RARE_SHARE;
  if (rows.some(x => !rare(x) && !x.pk.final)) return []; // les ADC joués d'abord
  return rows.filter(x => rare(x) && !(x.pk && x.pk.final)).map(x => x.id);
}

function memoProgress(sm) {
  const roles = AdcMemo.ROLES.map(([label, pos]) => {
    const L = AdcMemo.lane(sm, pos);
    const rows = L.ids.map(id => ({ id, pk: AdcMemo.picks(id, L.pairs, L.ids) })).filter(x => x.pk);
    const done = rows.filter(x => x.pk.final);
    const best = rows.filter(x => !x.pk.final).sort((a, b) => b.pk.load - a.pk.load)[0];
    const load = rows.length ? Math.round(rows.reduce((t, x) => t + (x.pk.final ? 100 : x.pk.load), 0) / rows.length) : 0;
    return { poste: label, duels: L.duels || 0, champions: L.ids.length, completes: done.length, chargementMoyen: load, plusAvancee: best ? { id: best.id, pct: best.pk.load } : null };
  });
  return { version: 1, ecritLe: new Date().toISOString(), majDonnees: sm.at ? new Date(sm.at).toISOString() : null, parties30j: sm.matches || 0, limiteAtteinte: !!sm.full, roles };
}
function writeMemoProgress(sm) {
  try {
    fs.mkdirSync(claudeDir(), { recursive: true });
    const f = path.join(claudeDir(), 'fiche-memoire-avancement.json');
    fs.writeFileSync(f + '.tmp', JSON.stringify(memoProgress(sm), null, 1));
    fs.renameSync(f + '.tmp', f);
  } catch (e) { /* dossier indisponible : rien */ }
}

function startMatchups() {
  if (!isCoachMachine() || store.data.settings.matchupsOff || !getSecret('apiKey')) return;
  if (process.env.COACHING_LOL_TEST && !process.env.COACHING_LOL_MATCHUPS) return; // tests : seulement quand on le demande
  if (!matchups) {
    matchups = new matchupsMod.Collector({
      dir: matchupsDir(),
      client: (region, delayMs) => new RiotClient(getSecret('apiKey'), { delayMs: FAST ? 20 : delayMs, base: RIOT_BASE }),
      adcOf: matchupsMod.makeAdcOf(AdcMemo.LIST.map(a => a.id), () => store.data.settings.champKeys),
      champOf: matchupsMod.makeChampOf(() => store.data.settings.champKeys), // top, jungle, mid, support
      builds: new buildsMod.BuildStore({ dir: matchupsDir(), itemCat: id => (store.data.settings.itemCats || {})[id] || null, runeTrees: () => store.data.settings.runeTrees || {} }),
      // parties des pros (1.6.66) : qui est pro d'après Leaguepedia, leurs parties par l'API Riot
      pros: process.env.COACHING_LOL_TEST && !process.env.COACHING_LOL_PROS ? null : new prosMod.ProTracker({ // tests : seulement quand on le demande
        dir: matchupsDir(), every: FAST ? 100 : 4000, log: (...a) => console.warn(...a),
        itemCat: id => (store.data.settings.itemCats || {})[id] || null,
        champOf: matchupsMod.makeChampOf(() => store.data.settings.champKeys),
        fetchDict: () => process.env.COACHING_LOL_TEST
          ? Promise.resolve(process.env.COACHING_LOL_PROS ? JSON.parse(fs.readFileSync(process.env.COACHING_LOL_PROS, 'utf8')) : [])
          : prosMod.fetchDict((u, o) => net.fetch(u, o))
      }),
      summaryEvery: FAST ? 1500 : 10 * 60e3,
      busy: region => region === 'euw' && (syncing || polling), // l'EUW laisse la place aux synchros des joueurs
      progressEvery: FAST ? 400 : 30000,
      onProgress: () => { if (session && canEdit()) refreshView(); }, // Counterpicks et Paramètres suivent le chargement
      onSummary: sm => {
        if (sm.builds) { store.data.settings.builds = sm.builds; delete sm.builds; } // builds et runes : à part (Sélection)
        if (sm.pros) { store.data.settings.pros = sm.pros; delete sm.pros; } // parties des pros (Sélection)
        store.data.settings.matchups = sm;
        store.data.settings.muHist = AdcMemo.recordHist(store.data.settings.muHist, sm, Date.now()); // avancement (coach) : fin estimée
        writeMemoProgress(sm);
        checkMaintenance(sm);
        if (matchups) matchups.setTargets(rareTargets(sm));
        store.save();
        if (Date.now() - matchupsPushAt > (FAST ? 2000 : 3600e3)) { matchupsPushAt = Date.now(); schedulePush(FAST ? 300 : 30000); }
        if (session && canEdit()) refreshView();
      }
    });
  }
  applyMaintenanceSpeed();
  matchups.start();
  startProLive(); // pros en direct (1.6.72)
}
function stopMatchups() { if (matchups) matchups.stop(); }

// ---------------------------------------------------------------- mises à jour (silencieuses)
// Windows : electron-updater télécharge en arrière-plan et installe à la fermeture.
// Mac : module maison (src/macupdate.js), car electron-updater exige un certificat Apple payant.
// Rien n'est affiché : l'état est seulement visible dans Paramètres › À propos (coach).
const updateInfo = { checkedAt: null, state: 'idle', version: null, error: '', progress: -1 };
const updateView = () => ({ state: updateInfo.state, version: updateInfo.version, error: updateInfo.error, checkedAt: updateInfo.checkedAt, progress: updateInfo.progress, installed: updateInfo.installed || null, packaged: app.isPackaged });
const macUpdate = { state: 'idle', version: null, newApp: null, blocked: null };
const macWorkDir = () => path.join(app.getPath('temp'), 'coaching-lol-maj');
const pendingFile = () => path.join(app.getPath('userData'), 'maj-en-cours.json');

const UPDATE_EVERY_MS = 30 * 1000; // vérification toutes les 30 secondes (petit fichier de version)
let checkingUpdates = false;

async function checkUpdates() {
  if (!app.isPackaged || checkingUpdates) return;
  // déjà en téléchargement ou prête : rien à faire jusqu'à la fermeture de l'app
  if (updateInfo.state === 'downloading' || updateInfo.state === 'ready') return;
  checkingUpdates = true;
  try { await checkUpdatesNow(); } finally { checkingUpdates = false; }
}

async function checkUpdatesNow() {
  updateInfo.checkedAt = Date.now();
  if (process.platform === 'darwin') return checkMacUpdate();
  try {
    const { autoUpdater } = require('electron-updater');
    if (!checkUpdates.ready) {
      checkUpdates.ready = true;
      autoUpdater.autoDownload = true;
      autoUpdater.autoInstallOnAppQuit = true;
      autoUpdater.on('update-downloaded', info => { Object.assign(updateInfo, { state: 'ready', version: info.version, progress: 100 }); refreshView(); });
      autoUpdater.on('download-progress', p => { updateInfo.progress = Math.floor((p && p.percent) || 0); });
      autoUpdater.on('error', e => Object.assign(updateInfo, { state: 'error', error: e.message }));
      autoUpdater.logger = null;
    }
    const r = await autoUpdater.checkForUpdates();
    if (r && r.updateInfo && mu.compareVersions(r.updateInfo.version, app.getVersion()) > 0) Object.assign(updateInfo, { state: 'downloading', version: r.updateInfo.version });
    else updateInfo.state = 'uptodate';
  } catch (e) {
    Object.assign(updateInfo, { state: 'error', error: e.message });
  }
}

// Réseau des mises à jour : d'abord la pile de Chromium (proxy, certificats et DNS du système, comme le navigateur),
// sinon celle de Node. La cause précise d'un échec est gardée : « fetch failed » seul n'aide personne.
const netReason = e => { const c = e && e.cause; return String((e && e.message) || 'erreur réseau') + (c && (c.code || c.message) ? ' (' + (c.code || c.message) + ')' : ''); };
async function webFetch(url, opts = {}) {
  try {
    return await net.fetch(url, opts);
  } catch (e1) {
    try { return await fetch(url, opts); } catch (e2) { throw new Error('GitHub injoignable : ' + netReason(e1) + ' / ' + netReason(e2)); }
  }
}
async function checkMacUpdate() {
  if (macUpdate.state === 'ready' || macUpdate.state === 'downloading') return;
  let info;
  try {
    const res = await webFetch(`https://github.com/${REPO}/releases/latest/download/latest-mac.yml`, { headers: { 'User-Agent': 'coaching-lol' } });
    if (!res.ok) throw new Error('réponse ' + res.status);
    info = mu.parseLatestMacYml(await res.text());
  } catch (e) { return Object.assign(updateInfo, { state: 'error', error: e.message }); }
  if (!info.version || mu.compareVersions(info.version, app.getVersion()) <= 0) return Object.assign(updateInfo, { state: 'uptodate' });
  if (macUpdate.blocked && macUpdate.blocked.version === info.version) return Object.assign(updateInfo, { state: 'error', error: macUpdate.blocked.reason });
  const can = mu.canSelfUpdate(mu.appBundlePath(process.execPath));
  if (!can.ok) return Object.assign(updateInfo, { state: 'error', version: info.version, error: can.reason });
  macUpdate.state = 'downloading'; macUpdate.version = info.version;
  Object.assign(updateInfo, { state: 'downloading', version: info.version, error: '' });
  try {
    updateInfo.progress = 0;
    macUpdate.newApp = await mu.prepareUpdate({ repo: REPO, info, workDir: macWorkDir(), fetchImpl: webFetch, onProgress: pct => { updateInfo.progress = pct; } });
    macUpdate.state = 'ready';
    updateInfo.state = 'ready';
    refreshView();
  } catch (e) {
    macUpdate.state = 'idle';
    Object.assign(updateInfo, { state: 'error', error: 'téléchargement impossible (' + e.message + ')' });
  }
}

// Recherche demandée depuis l'interface (bouton « Rechercher une mise à jour ») : on attend la réponse de GitHub,
// pas le téléchargement, qui continue en arrière-plan.
const waitUntil = (test, ms) => new Promise(resolve => { const t0 = Date.now(); const tick = () => (test() || Date.now() - t0 > ms ? resolve() : setTimeout(tick, 200)); tick(); });
// tests de l'interface : fausse mise à jour (recherche, téléchargement, prête), sans réseau
const FAKE_UPDATE = process.env.COACHING_LOL_TEST && process.env.COACHING_LOL_FAKE_UPDATE;
async function fakeUpdateCheck() {
  Object.assign(updateInfo, { state: 'checking', error: '', checkedAt: Date.now() });
  await new Promise(r => setTimeout(r, 500));
  Object.assign(updateInfo, { state: 'downloading', version: FAKE_UPDATE, progress: 0 });
  const t = setInterval(() => {
    updateInfo.progress = Math.min(100, updateInfo.progress + 25);
    if (updateInfo.progress >= 100) { clearInterval(t); updateInfo.state = 'ready'; refreshView(); }
  }, 400);
  return { ok: true, data: viewData() };
}
async function checkUpdatesManual() {
  if (FAKE_UPDATE) return updateInfo.state === 'ready' || updateInfo.state === 'downloading' ? { ok: true, data: viewData() } : fakeUpdateCheck();
  if (!app.isPackaged) return { ok: false, message: "Recherche impossible ici : cette copie de l'app n'est pas une version installée.", data: viewData() };
  if (updateInfo.state === 'downloading' || updateInfo.state === 'ready') return { ok: true, data: viewData() };
  if (checkingUpdates) { await waitUntil(() => !checkingUpdates || updateInfo.state === 'downloading', 20000); return { ok: true, data: viewData() }; }
  checkingUpdates = true;
  Object.assign(updateInfo, { state: 'checking', error: '' });
  const run = checkUpdatesNow().catch(e => Object.assign(updateInfo, { state: 'error', error: e.message })).finally(() => { checkingUpdates = false; if (updateInfo.state === 'checking') updateInfo.state = 'idle'; refreshView(); });
  await Promise.race([run, waitUntil(() => updateInfo.state !== 'checking', 20000)]);
  return { ok: true, data: viewData() };
}

// Remplace l'app par la nouvelle version une fois fermée
function installMacUpdate(relaunch) {
  if (macUpdate.state !== 'ready' || !macUpdate.newApp) return false;
  macUpdate.state = 'installing';
  try {
    fs.writeFileSync(pendingFile(), JSON.stringify({ from: app.getVersion(), to: macUpdate.version, at: Date.now() }));
    mu.launchSwap({ pid: process.pid, oldApp: mu.appBundlePath(process.execPath), newApp: macUpdate.newApp, workDir: macWorkDir(), relaunch, logPath: path.join(app.getPath('userData'), 'maj.log') });
    return true;
  } catch (e) {
    macUpdate.state = 'ready';
    return false;
  }
}

// Au démarrage : la mise à jour précédente a-t-elle réussi ? (noté pour Paramètres › À propos)
function checkPreviousUpdate() {
  let p;
  try { p = JSON.parse(fs.readFileSync(pendingFile(), 'utf8')); } catch (e) { return; }
  try { fs.rmSync(pendingFile(), { force: true }); } catch (e) { /* rien */ }
  if (app.getVersion() === p.to) { updateInfo.installed = p.to; return; }
  let log = '';
  try { log = fs.readFileSync(path.join(app.getPath('userData'), 'maj.log'), 'utf8'); } catch (e) { /* rien */ }
  const reason = /not permitted|non autoris/i.test(log)
    ? "macOS a bloqué le remplacement de l'app : active Coaching LoL dans Réglages Système › Confidentialité et sécurité › Gestion des apps"
    : "l'installation n'a pas abouti";
  macUpdate.blocked = { version: p.to, reason };
}

// ---------------------------------------------------------------- IPC
function registerIpc() {
  const handle = (channel, fn) => ipcMain.handle(channel, async (e, arg) => {
    try { return await fn(arg); } catch (err) { return { ok: false, message: err.message }; }
  });

  handle('data:get', () => {
    const v = viewData();
    if (resumeUi && !v.locked) { v.resumeUi = resumeUi; resumeUi = null; }
    return v;
  });
  ipcMain.on('ui:state', (e, ui) => { if (ui && typeof ui === 'object') lastUi = { page: String(ui.page || ''), playerId: ui.playerId || null, settingsTab: ui.settingsTab || 'joueur', period: ui.period || '20' }; });
  handle('auth:login', code => login(code));
  handle('auth:logout', () => logout());
  // Première ouverture sur l'ordinateur du coach : création du code coach
  handle('auth:setup', ({ code }) => {
    if (isCoachMachine()) throw new Error('Le code coach existe déjà.');
    const conflict = access.codeConflict(store.data, code, null);
    if (conflict) throw new Error(conflict);
    setSecret('coachCode', code);
    ensurePlayerCodes();
    session = { role: 'coach', playerId: null, source: 'local' };
    if (getSecret('apiKey') && store.data.players.length) setTimeout(() => runSync(), 2000);
    return { ok: true, data: viewData() };
  });

  handle('player:save', async p => {
    requireEdit();
    const list = store.data.players;
    if ('smurfs' in p) p.smurfs = await resolveSmurfs(p.smurfs, p.region || 'euw', (list.find(x => x.id === p.id) || {}).smurfs || [], p.riotId);
    if (p.code) {
      const conflict = access.codeConflict(store.data, p.code, getSecret('coachCode'), p.id);
      if (conflict) throw new Error(conflict);
    }
    let target;
    let resync = false;
    if (!p.id) {
      target = Object.assign({ objectives: {} }, p, { id: crypto.randomUUID(), createdAt: Date.now() });
      if (!target.code) target.code = access.randomCode(store.data, getSecret('coachCode'));
      list.push(target);
      resync = true;
    } else {
      target = list.find(x => x.id === p.id);
      if (!target) throw new Error('Joueur introuvable.');
      resync = playersMod.updatePlayer(store.data, target, p).resync;
    }
    if (resync) setTimeout(() => runSync([target.id]), 500);
    return { ok: true, id: target.id, data: changed() };
  });
  handle('player:newCode', () => { requireEdit(); return { ok: true, code: access.randomCode(store.data, getSecret('coachCode')) }; });
  handle('player:delete', id => {
    requireEdit();
    playersMod.deletePlayer(store.data, id);
    try { for (const f of fs.readdirSync(momentsDir())) if (f.startsWith(String(id).replace(/[^\w-]/g, '') + '_')) fs.unlinkSync(path.join(momentsDir(), f)); } catch (e) { /* pas de moments */ }
    try { for (const f of fs.readdirSync(videosDir())) if (f.startsWith(String(id).replace(/[^\w-]/g, '') + '_')) fs.rmSync(path.join(videosDir(), f), { recursive: true, force: true }); } catch (e) { /* pas de vidéos */ }
    return { ok: true, data: changed(1000) };
  });

  handle('game:update', ({ matchId, playerId, fields }) => {
    requireEdit();
    const g = store.data.games.find(x => x.matchId === matchId && x.playerId === playerId);
    if (g) {
      for (const k of ['mental', 'objectiveMet', 'comment', 'lpDelta']) if (k in fields) g[k] = fields[k];
      // LP corrigés à la main : on ne les recalcule plus ; champ vidé : le calcul automatique reprend
      if ('lpDelta' in fields) {
        g.lpManual = fields.lpDelta !== null && fields.lpDelta !== undefined;
        g.lpEstimated = false;
        if (!g.lpManual) lpMod.attributeLp(store.data, playerId);
      }
    }
    return { ok: true, data: changed() };
  });
  handle('game:delete', ({ matchId, playerId }) => {
    requireEdit();
    store.data.games = store.data.games.filter(x => !(x.matchId === matchId && x.playerId === playerId));
    store.data.ignored.push({ matchId, playerId, role: 'supprimée', date: Date.now() });
    return { ok: true, data: changed() };
  });

  handle('session:save', s => {
    requireEdit();
    if (!s.id) { s.id = crypto.randomUUID(); store.data.sessions.push(s); }
    else { const cur = store.data.sessions.find(x => x.id === s.id); if (cur) Object.assign(cur, s); }
    return { ok: true, data: changed() };
  });
  handle('session:delete', id => {
    requireEdit();
    store.data.sessions = store.data.sessions.filter(s => s.id !== id);
    return { ok: true, data: changed() };
  });

  // Réglages communs (modèles utilisés pour les nouveaux joueurs) et réglages de synchro
  handle('settings:save', patch => {
    requireEdit();
    const s = store.data.settings;
    for (const k of ['autoSyncMinutes', 'maxGamesPerSync', 'cards', 'objectives', 'axes', 'lolPath']) if (k in patch) s[k] = k === 'lolPath' ? String(patch[k] || '').trim().slice(0, 400) : patch[k];
    scheduleAutoSync();
    return { ok: true, data: changed() };
  });

  handle('coach:code', code => {
    requireEdit();
    const conflict = access.codeConflict(store.data, code, null);
    if (conflict) throw new Error(conflict);
    setSecret('coachCode', code);
    return { ok: true, data: changed(1000) };
  });

  handle('key:save', async key => {
    requireEdit();
    key = String(key || '').trim();
    if (!/^RGAPI-[0-9a-f-]{20,}$/i.test(key)) throw new Error('La clé doit commencer par RGAPI-.');
    await new RiotClient(key, { delayMs: 0 }).status('euw');
    setSecret('apiKey', key);
    setTimeout(() => runSync(), 500);
    setTimeout(startMatchups, 2000);
    return { ok: true, message: 'Clé valide et enregistrée.', data: viewData() };
  });

  handle('cloud:check', async () => {
    requireEdit();
    const r = await pushNow();
    return { ok: r.ok, message: r.ok ? 'Serveur relié : les données des joueurs sont en ligne.' : r.message, data: viewData() };
  });

  handle('cloud:secret', async secret => {
    requireEdit();
    secret = String(secret || '').trim();
    if (!cloud) throw new Error('Le serveur n\'est pas encore configuré dans cette version de l\'app.');
    if (secret.length < 20) throw new Error('Clé trop courte : copie la clé « secret » (ou « service_role ») du projet Supabase.');
    await cloud.push(cloudMod.buildSnapshot(store.data, getSecret('coachCode')), secret); // test réel
    setSecret('cloudSecret', secret);
    store.data.settings.lastPush = Date.now();
    store.data.settings.pushError = '';
    store.save();
    return { ok: true, message: 'Serveur relié : les données des joueurs sont en ligne.', data: viewData() };
  });

  handle('backup:export', async () => {
    requireEdit();
    const r = await dialog.showSaveDialog(win, { defaultPath: 'coaching-lol-sauvegarde.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled) return { ok: false };
    const d = JSON.parse(JSON.stringify(store.data));
    for (const k of SECRET_FIELDS) delete d.settings[k];
    fs.writeFileSync(r.filePath, JSON.stringify(d, null, 1));
    return { ok: true, message: 'Sauvegarde enregistrée.' };
  });
  handle('backup:import', async () => {
    requireEdit();
    const r = await dialog.showOpenDialog(win, { filters: [{ name: 'JSON', extensions: ['json'] }], properties: ['openFile'] });
    if (r.canceled) return { ok: false };
    const d = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
    const keep = {};
    for (const k of SECRET_FIELDS) keep[k] = store.data.settings[k];
    store.replaceAll(d);
    Object.assign(store.data.settings, keep);
    return { ok: true, message: 'Sauvegarde restaurée.', data: changed(1000) };
  });

  handle('booking:action', arg => bookingAction(arg || {}));
  handle('report:save', async r => ({ ok: true, data: await saveReport(r || {}) }));
  handle('booking:refresh', async () => { await refreshBookings(); return { ok: true, data: viewData() }; });

  handle('live:refresh', async () => { requireEdit(); await pollLive(); return { ok: true, data: viewData() }; });
  handle('moments:get', q => getMoments(q || {}));
  handle('videos:record', q => recordVideos(q || {}));
  handle('videos:delete', q => deleteVideos(q || {}));
  handle('videos:cancel', q => cancelVideos(q || {}));
  handle('analyses:refresh', async () => { await refreshAnalyses(); return { ok: true, data: viewData() }; });
  handle('analysis:get', q => getAnalysis(q || {}));
  handle('analysis:send', q => sendAnalysis(q || {}));
  handle('analysis:comment', q => commentAnalysis(q || {}));
  handle('analysis:close', q => closeAnalysis(q || {}));
  handle('analysis:delete', q => deleteAnalysis(q || {}));
  handle('drill:start', q => drillStart(q || {}));
  handle('drill:stop', () => drillStop());
  handle('drill:undo', () => drillUndo());
  handle('overlay:calibrate', () => overlayCalibrate());
  // écran du joueur en direct (1.6.77)
  handle('pov:share', async on => {
    store.data.settings.povShare = !!on;
    store.save();
    if (on && process.platform === 'darwin' && povPerm() !== 'granted') { try { await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }); } catch (e) { /* demande de macOS */ } }
    if (!on) await povEnd('stopped');
    refreshView();
    return { ok: true, message: on ? 'Ton coach pourra voir ton écran pendant tes parties personnalisées.' : 'Partage coupé.' };
  });
  // tout d'un coup (1.6.84) : persos, SoloQ, Flex, 5v5 classée et son du jeu ; ou tout couper
  handle('pov:all', async on => {
    Object.assign(store.data.settings, { povShare: !!on, povRanked: !!on, povFlex: !!on, pov5v5: !!on, povAudio: !!on, povMic: !!on });
    store.save();
    if (on && process.platform === 'darwin') { try { await systemPreferences.askForMediaAccess('microphone'); } catch (e) { /* refusé */ } }
    if (on && process.platform === 'darwin' && povPerm() !== 'granted') { try { await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }); } catch (e) { /* demande de macOS */ } }
    if (!on) await povEnd('stopped');
    pov.gameAt = 0;
    refreshView();
    return { ok: true, message: on ? 'Tout est activé : ton coach peut voir ton écran en perso, SoloQ, Flex et 5v5 classée, et entendre ta voix' + (povAudioOk() ? ' et le son de ton ordinateur.' : ' (le son de l\'ordinateur : pas possible sur cet ordinateur).') : 'Tout est coupé : ton coach ne voit plus ton écran.' };
  });
  handle('pov:stop', async () => {
    pov.stopped = true; pov.watched = false;
    try { await povSay('state', { s: 'stopped' }); await cloud.povSet(session.token, { sid: pov.sid, live: false, info: pov.info }); } catch (e) { /* hors ligne */ }
    povCloseSender();
    refreshView();
    return { ok: true, message: 'Partage coupé pour cette partie.' };
  });
  handle('pov:resume', async () => {
    if (!pov.live) return { ok: true };
    pov.stopped = false;
    await cloud.povSet(session.token, { sid: pov.sid, live: true, info: pov.info });
    pov.hbAt = Date.now();
    refreshView();
    return { ok: true, message: 'Ton coach peut de nouveau voir ton écran.' };
  });
  handle('pov:perm', () => { shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'); return { ok: true }; });
  handle('pov:open', id => povOpen(String(id || '')));
  handle('pov:open-game', id => povOpen(String(id || ''), { all: true }));
  // passer le jeu en « Sans bordure » (game.cfg, copie de sauvegarde à côté) : seulement hors partie, sinon le jeu
  // réécrit son fichier en quittant ; pendant une partie, c'est Échap › Vidéo › Mode fenêtre (immédiat)
  // app mobile du coach (1.6.86) : relier un téléphone (code + QR), la liste, délier
  handle('phone:code', () => phoneCode());
  handle('phone:list', () => phoneList());
  handle('phone:revoke', async id => {
    if (!cloud || !isCoachMachine() || !getPushToken()) return { ok: false, message: 'Réservé au coach.' };
    const r = await cloud.coachPhoneRevoke(getPushToken(), String(id || ''));
    if (r && r.error) return { ok: false, message: r.error };
    return Object.assign(await phoneList(), { message: 'Téléphone délié : il ne voit plus rien.' });
  });
  handle('pov:borderless', async () => {
    const f = lolGameCfg();
    if (!f || !fs.existsSync(f)) throw new Error('Réglages du jeu introuvables : dans LoL, Échap › Vidéo › Mode fenêtre › Sans bordure.');
    let phase = null;
    const c = lcuLockfile();
    if (c) phase = await localJson(c.base, 'GET', '/lol-gameflow/v1/gameflow-phase', null, c.password).catch(() => null);
    if (['GameStart', 'InProgress', 'Reconnect'].includes(phase)) throw new Error('Tu es en partie : Échap › Vidéo › Mode fenêtre › Sans bordure (ça marche tout de suite).');
    const txt = fs.readFileSync(f, 'utf8');
    if (replayMod.windowMode(txt) === 2) return { ok: true, message: 'Ton jeu est déjà en « Sans bordure ».' };
    try { fs.copyFileSync(f, f + '.avant-coaching-lol'); } catch (e) { /* sauvegarde facultative */ }
    fs.writeFileSync(f, replayMod.setWindowMode(txt, 2));
    wmCache = null;
    refreshView();
    return { ok: true, message: 'Jeu passé en « Sans bordure » : ce sera actif à ta prochaine partie.' };
  });
  // accord par file classée (1.6.83 : Flex et 5v5 classée, en plus de la SoloQ)
  handle('pov:ranked', a => {
    const on = a && typeof a === 'object' ? !!a.on : !!a, q = (a && a.q) || 'soloq';
    const k = { soloq: 'povRanked', flex: 'povFlex', '5v5': 'pov5v5' }[q];
    if (!k) return { ok: false, message: 'File inconnue.' };
    store.data.settings[k] = !!on; store.save(); pov.gameAt = 0; refreshView();
    const n = q === 'soloq' ? 'en SoloQ' : q === 'flex' ? 'en Flex' : 'en 5v5 classée';
    return { ok: true, message: on ? 'Ton coach pourra aussi voir ton écran ' + n + '.' : 'Plus de partage ' + n + '.' };
  });
  // son de l'ordinateur et voix du joueur : appliqués tout de suite si le coach regarde (1.6.85 : l'envoi repart, 1 à 2 s)
  const povAudioNow = () => { if (pov.win && !pov.win.isDestroyed() && pov.watched) { pov.display = Object.assign({}, pov.display, { audio: !!store.data.settings.povAudio && povAudioOk() }); pov.win.webContents.send('pov:signal', { kind: 'sound', audio: pov.display.audio, mic: !!store.data.settings.povMic }); } };
  handle('pov:audio', on => { store.data.settings.povAudio = !!on; store.save(); povAudioNow(); refreshView(); return { ok: true, message: on ? 'Le son de ton ordinateur part avec l\'image.' : 'Son de l\'ordinateur coupé.' }; });
  // ta voix (micro), mélangée au son de l'ordinateur (1.6.85) : le son de l'ordinateur ne contient pas la voix du joueur
  handle('pov:mic', async on => {
    let ok = true;
    if (on && process.platform === 'darwin') { try { ok = await systemPreferences.askForMediaAccess('microphone'); } catch (e) { ok = false; } }
    store.data.settings.povMic = !!on; store.save(); povAudioNow(); refreshView();
    if (!ok) return { ok: false, message: 'macOS refuse le micro à Coaching LoL : Réglages Système › Confidentialité et sécurité › Micro.' };
    return { ok: true, message: on ? 'Ton coach entend ta voix (ton micro).' : 'Micro coupé : ton coach n\'entend plus ta voix.' };
  });
  handle('vod:open', id => vodOpen(String(id || '')));
  handle('vod:offer', o => vodOffer(o || {}));
  handle('vod:accept', id => vodAccept(id));
  handle('vod:refuse', id => vodRefuse(id));
  handle('vod:cancel', async id => { await cloud.coachVodCancel(getPushToken(), Number(id)); xferClose(Number(id)); await pollVodXfers(); return { ok: true, message: 'Envoi annulé.' }; });
  handle('vod:folder', id => { const x = vodFind(String(id || '')); if (!x) throw new Error('Dossier introuvable.'); shell.openPath(path.join(vodRoot(), x.dir)); return { ok: true }; });
  handle('vod:delete', async id => {
    const x = vodFind(String(id || ''));
    if (!x) throw new Error('Dossier introuvable.');
    const r = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Supprimer', 'Annuler'], defaultId: 1, cancelId: 1, message: 'Supprimer cette partie enregistrée ?', detail: 'Les vidéos sont effacées de cet ordinateur (' + humanBytes(x.meta.parts.reduce((a, p) => a + (p.bytes || 0), 0)) + '). Les notes restent dans les moments clés de la partie.' });
    if (r.response !== 0) return { ok: true };
    fs.rmSync(path.join(vodRoot(), x.dir), { recursive: true, force: true });
    vodCache = null;
    refreshView();
    return { ok: true, message: 'Partie enregistrée supprimée.' };
  });
  ipcMain.on('overlay:calib', (e, a) => { if (overlayWin && !overlayWin.isDestroyed() && e.sender === overlayWin.webContents && ['smaller', 'bigger', 'save', 'reset', 'cancel'].includes(a)) overlayCalibAction(a); });
  handle('champ:skins', id => champSkins(id));
  handle('maintenance:set', on => {
    requireEdit();
    if (!isCoachMachine()) throw new Error('La maintenance se règle sur l\'ordinateur du coach.');
    setMaintenance(!!on, 'coach');
    if (!on && getSecret('apiKey') && store.data.players.length) setTimeout(() => runSync(), FAST ? 500 : 3000);
    return { ok: true, message: on ? 'Maintenance relancée : synchros des joueurs arrêtées jusqu\'aux ' + AdcMemo.LIST.length + ' fiches ADC définitives.' : 'Maintenance terminée : les synchros des joueurs reprennent.', data: viewData() };
  });
  handle('matchups:toggle', on => {
    requireEdit();
    store.data.settings.matchupsOff = !on;
    store.save();
    if (on) startMatchups(); else stopMatchups();
    return { ok: true, message: on ? 'Collecte des matchups relancée.' : 'Collecte des matchups en pause.', data: viewData() };
  });
  handle('custom:list', () => listCustomGames());
  handle('custom:add', q => addCustomGame(q || {}));
  handle('analysis:export', q => exportAnalysis(q || {}));
  handle('goals:add', q => addGoals(q || {}));
  handle('goal:update', q => updateGoal(q || {}));
  handle('goal:delete', q => deleteGoal(q || {}));
  handle('bilan:prepare', q => prepareBilan(q || {}));
  handle('bilan:send', q => sendBilan(q || {}));
  handle('bilan:dismiss', q => dismissBilan(q || {}));
  handle('bilan:delete', q => deleteBilan(q || {}));
  handle('bilan:open', async q => { requireEdit(); const b = readBilans()[(q || {}).playerId]; const d = b ? path.join(claudeDir(), b.folder) : path.join(claudeDir(), claudeMod.BILAN_DIR); fs.mkdirSync(d, { recursive: true }); const e = await shell.openPath(d); if (e) throw new Error(e); return { ok: true }; });
  handle('filmreport:done', q => filmReportsDone(q || {}));
  handle('course:progress', q => courseProgress(q || {}));
  handle('claude:open', async () => { requireEdit(); fs.mkdirSync(claudeDir(), { recursive: true }); const e = await shell.openPath(claudeDir()); if (e) throw new Error(e); return { ok: true }; });
  handle('claude:dismiss', async q => { requireEdit(); claudeDraftUsed(String((q || {}).id || ''), (q || {}).t === null || (q || {}).t === undefined ? null : Number(q.t)); await syncClaudeFolder(); return { ok: true }; });
  // autorisation « Enregistrement de l'écran » (Mac) : ouvrir le bon panneau des réglages, relancer l'app
  handle('videos:journal', async () => {
    const f = path.join(videosDir(), 'journal.txt');
    if (!fs.existsSync(f)) throw new Error('Pas encore de journal.');
    shell.showItemInFolder(f);
    return { ok: true };
  });
  handle('mac:screen-settings', async q => {
    await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?' + (q && q.panel === 'acces' ? 'Privacy_Accessibility' : 'Privacy_ScreenCapture'));
    return { ok: true };
  });
  handle('update:check', () => checkUpdatesManual());
  handle('update:install', () => {
    if (FAKE_UPDATE && updateInfo.state === 'ready') { fs.writeFileSync(path.join(process.env.COACHING_LOL_DATA, 'installation-demandee'), FAKE_UPDATE); return { ok: true }; }
    if (!app.isPackaged || !updateReady()) throw new Error("Aucune mise à jour prête à installer pour l'instant.");
    setTimeout(restartForUpdate, 150);
    return { ok: true };
  });
  handle('app:relaunch', () => {
    try { writeResume(); } catch (e) { /* le code sera redemandé */ }
    setTimeout(() => { app.relaunch(); app.exit(0); }, 200);
    return { ok: true };
  });
  handle('lol:path', q => {
    if (!canEdit() && !isPlayer()) throw new Error('Action impossible ici.');
    store.data.settings.lolPath = String((q && q.path) || '').trim().slice(0, 400);
    store.save();
    lolCache = null;
    return { ok: true, lol: lolInstallView() };
  });

  handle('open:external', url => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { ok: true }; });
}

// ---------------------------------------------------------------- redémarrage automatique pour les mises à jour
// Quand une mise à jour est prête, l'app redémarre toute seule à un moment qui ne gêne pas :
// tout de suite sur l'écran de code, sinon après 1 minute sans activité sur l'ordinateur ou 2 minutes
// en arrière-plan, jamais pendant une récupération de parties. La session et la page en cours sont
// reprises au redémarrage (fichier chiffré, valable 5 minutes, effacé dès sa lecture).
let lastUi = null;      // page affichée, envoyée par l'interface
let resumeUi = null;    // page à rouvrir après un redémarrage
let blurredAt = null;
let restarting = false;
const resumeFile = () => path.join(app.getPath('userData'), 'reprise.json');

function writeResume() {
  if (!session) return;
  const payload = JSON.stringify({ session, ui: lastUi, at: Date.now() });
  const enc = safeStorage.isEncryptionAvailable();
  fs.writeFileSync(resumeFile(), JSON.stringify({ enc, data: enc ? safeStorage.encryptString(payload).toString('base64') : payload }));
}

async function restoreSession() {
  let r;
  try {
    const raw = JSON.parse(fs.readFileSync(resumeFile(), 'utf8'));
    r = JSON.parse(raw.enc ? safeStorage.decryptString(Buffer.from(raw.data, 'base64')) : raw.data);
  } catch (e) { r = null; }
  try { fs.rmSync(resumeFile(), { force: true }); } catch (e) { /* rien */ }
  if (!r || !r.session || Date.now() - r.at > 5 * 60 * 1000) return;
  const s = r.session;
  if (s.source === 'local') {
    const ok = s.role === 'coach' ? isCoachMachine() : store.data.players.some(p => p.id === s.playerId);
    if (ok) session = { role: s.role, playerId: s.playerId, source: 'local', cloudToken: s.cloudToken || undefined };
  } else if (s.source === 'cloud' && cloud && s.token) {
    try {
      remoteData = cloudMod.dataFromCloud(await cloud.getData(s.token), store.data);
      session = { role: s.role, playerId: s.playerId, source: 'cloud', token: s.token };
      startRemoteRefresh();
    } catch (e) { /* session expirée : écran de code */ }
  }
  if (session) resumeUi = r.ui || null;
}

const updateReady = () => (process.platform === 'darwin' ? macUpdate.state === 'ready' : updateInfo.state === 'ready');
function restartForUpdate() {
  if (restarting) return;
  restarting = true;
  try { writeResume(); } catch (e) { /* tant pis : le code sera redemandé */ }
  if (process.platform === 'darwin') {
    if (installMacUpdate(true)) app.quit(); else restarting = false;
  } else {
    try { require('electron-updater').autoUpdater.quitAndInstall(true, true); } catch (e) { restarting = false; }
  }
}
function maybeRestartForUpdate() {
  if (!app.isPackaged || restarting || syncing || polling || !updateReady()) return;
  const idle = powerMonitor.getSystemIdleTime();
  const away = blurredAt && Date.now() - blurredAt > 2 * 60 * 1000;
  if (!session || idle >= 60 || away) restartForUpdate();
}

// ---------------------------------------------------------------- fenêtre
function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 1100, minHeight: 700,
    backgroundColor: '#101316',
    title: 'Coaching LoL',
    autoHideMenuBar: true,
    // webviewTag (1.6.70) : le stream d'un pro en direct sur l'accueil (lecteur Twitch, seulement player.twitch.tv)
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: true }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.on('blur', () => { blurredAt = Date.now(); });
  win.on('closed', () => { if (videoJob) cancelVideos({}); dropRecorder(); }); // sinon la fenêtre cachée garde l'app ouverte sans fenêtre
  win.on('focus', () => { blurredAt = null; });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
}

// lecteur Twitch de l'accueil (1.6.70) : seul player.twitch.tv peut s'ouvrir dans une <webview>, sans accès à l'app ;
// tout lien qui en sort part dans le navigateur
const TWITCH_PLAYER = /^https:\/\/player\.twitch\.tv\//;
app.on('web-contents-created', (e, contents) => {
  contents.on('will-attach-webview', (ev, prefs, params) => {
    if (!TWITCH_PLAYER.test(String(params.src || ''))) { ev.preventDefault(); return; }
    delete prefs.preload;
    prefs.nodeIntegration = false; prefs.contextIsolation = true; prefs.sandbox = true; prefs.webSecurity = true;
    params.partition = 'twitch';
  });
  if (contents.getType() === 'webview') {
    contents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    contents.on('will-navigate', (ev, url) => { if (!TWITCH_PLAYER.test(url)) { ev.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
  }
});

// tests : chaque instance a son propre dossier Chromium (plusieurs apps lancées en même temps)
if (process.env.COACHING_LOL_TEST && process.env.COACHING_LOL_DATA) app.setPath('userData', path.join(process.env.COACHING_LOL_DATA, 'chromium'));

app.whenReady().then(async () => {
  // écran du jeu qui change de taille (passage en plein écran, autre résolution, écran branché) : la note se recale (1.6.71)
  try { const { screen } = require('electron'); for (const ev of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(ev, () => { if (!overlayCalib) overlayPlace(); }); } catch (e) { /* sans écran */ }
  store = new Store(process.env.COACHING_LOL_DATA || app.getPath('userData'));
  await restoreSession();
  if (isCoachMachine()) ensurePlayerCodes();
  // LP des parties déjà connues, à partir des relevés de rang existants
  if (store.data.players.reduce((n, p) => n + lpMod.attributeLp(store.data, p.id), 0)) store.save();
  registerIpc();
  protocol.handle('clip', req => {
    const u = new URL(req.url);
    const parts = decodeURIComponent(u.pathname).split('/').filter(Boolean);
    if (parts.length !== 2 || !/^[\w-]+$/.test(parts[0]) || !/^[\w-]+\.webm$/.test(parts[1])) return new Response('', { status: 404 });
    const range = req.headers.get('range');
    if (u.host === 'r') { // vidéo envoyée par un joueur (serveur), avec les demandes de plage pour avancer dans la vidéo
      if (!cloud || !/^[0-9a-f-]{36}$/.test(parts[0])) return new Response('', { status: 404 });
      return serverClip(parts[0], parts[1], range).catch(() => new Response('', { status: 502 }));
    }
    const f = path.join(videosDir(), parts[0], parts[1]);
    if (!fs.existsSync(f)) return new Response('', { status: 404 });
    ensureSeekableFile(f);
    return fileResponse(f, range);
  });
  // directs enregistrés : vod://f/<dossier>/<fichier>.webm, dans le dossier des directs seulement
  protocol.handle('vod', req => {
    const u = new URL(req.url);
    const parts = u.pathname.split('/').filter(Boolean).map(x => decodeURIComponent(x));
    if (u.host !== 'f' || parts.length !== 2 || parts.some(x => !x || x.includes('/') || x.includes('\\') || x === '..' || x === '.') || !/\.webm$/i.test(parts[1])) return new Response('', { status: 404 });
    const f = path.join(vodRoot(), parts[0], parts[1]);
    if (!f.startsWith(path.resolve(vodRoot()) + path.sep) || !fs.existsSync(f)) return new Response('', { status: 404 });
    if (!recs.size || ![...recs.values()].some(R => R.dir === path.dirname(f))) ensureSeekableFile(f);
    return fileResponse(f, req.headers.get('range'));
  });
  createWindow();
  refreshDDragon();
  setTimeout(startMatchups, FAST ? 1500 : 60e3);
  scheduleAutoSync();
  win.webContents.once('did-finish-load', () => {
    if (process.env.COACHING_LOL_TEST) {
      if (FAST) {
        setInterval(pollLive, 2000);
        schedulePush(1000);
        setInterval(refreshBookings, 1500);
        setInterval(refreshReports, 1500);
        setInterval(refreshCourses, 1500);
        setInterval(watchCoaching, 1000);
        setInterval(refreshAnalyses, 1500);
        setTimeout(pushMoments, 1500);
        setInterval(pushMoments, 4000);
        setInterval(pullCustomGames, 2000);
        setInterval(watchSkins, 1000);
        setInterval(watchPov, 300);
        setInterval(pollPovList, 1500);
        setInterval(pollVodXfers, 1500);
        setInterval(pollVodMine, 1500);
        setInterval(pullPhoneNotes, 1500);
        setInterval(watchChampSelect, 700);
        setInterval(scanGameLogs, 3000);
        setInterval(purgeClips, 3000);
        setTimeout(refreshTrends, 1200);
      }
      return require(process.env.COACHING_LOL_TEST)({ app, win, store, fs, path });
    }
    checkMaintenance(); // maintenance des Counterpicks ADC (avant la première synchro)
    if (getSecret('apiKey') && store.data.players.length) setTimeout(() => runSync(), 3000);
    setTimeout(pollRanks, 20000);
    setInterval(pollRanks, 5 * 60 * 1000);
    schedulePush(FAST ? 1000 : 15000); // garde aussi le serveur éveillé (le plan gratuit se met en pause après 7 jours sans activité)
    setInterval(() => schedulePush(1000), 6 * 3600 * 1000);
    checkPreviousUpdate();
    setTimeout(checkUpdates, 5000);
    setInterval(checkUpdates, UPDATE_EVERY_MS);
    setInterval(maybeRestartForUpdate, 15 * 1000);
    setTimeout(refreshBookings, FAST ? 500 : 4000);
    setInterval(refreshBookings, FAST ? 2000 : 20 * 1000);
    setTimeout(refreshReports, FAST ? 700 : 6000);
    setInterval(refreshReports, FAST ? 2000 : 30 * 1000);
    setTimeout(refreshCourses, FAST ? 900 : 8000);
    setInterval(refreshCourses, FAST ? 2000 : 60 * 1000);
    setInterval(watchCoaching, FAST ? 1000 : 5 * 1000);
    setInterval(pollLive, FAST ? 2000 : 60 * 1000);
    setTimeout(refreshAnalyses, FAST ? 800 : 7000);
    setInterval(refreshAnalyses, FAST ? 2000 : 45 * 1000);
    setTimeout(pushMoments, FAST ? 1500 : 60 * 1000);
    setInterval(pushMoments, 30 * 60 * 1000);
    setTimeout(pullCustomGames, FAST ? 1000 : 20 * 1000);
    setInterval(pullCustomGames, FAST ? 2000 : 2 * 60 * 1000);
    setInterval(watchSkins, FAST ? 1000 : 15 * 1000); // skins joués : seulement chez un joueur, client LoL ouvert
    setInterval(watchPov, FAST ? 300 : 1000); // écran du joueur en direct (1.6.77), parties personnalisées
    setInterval(pollPovList, FAST ? 1500 : 15 * 1000); setTimeout(pollPovList, 3000);
    setInterval(pollVodXfers, 15 * 1000); setTimeout(pollVodXfers, 5000); // envois des parties enregistrées (coach)
    setInterval(pullPhoneNotes, 30 * 1000); setTimeout(pullPhoneNotes, 8000); // notes prises sur le téléphone (1.6.86)
    setInterval(pollVodMine, 30 * 1000); setTimeout(pollVodMine, 6000); // vidéos proposées par le coach (joueur)
    setInterval(watchChampSelect, FAST ? 700 : 2000); // sélection des champions : picks, builds et runes en direct
    startStreams(); // streams des pros en live
    setInterval(pullProsLive, 2 * 60e3); setTimeout(pullProsLive, 6000); // pros en direct (joueur relié)
    setTimeout(scanGameLogs, FAST ? 1500 : 20 * 1000); // skins joués : journaux de partie de LoL
    setInterval(scanGameLogs, FAST ? 3000 : 10 * 60 * 1000);
    setTimeout(purgeClips, 2 * 60 * 1000);
    setInterval(purgeClips, 3600 * 1000);
    setTimeout(refreshRoleRates, 30 * 1000);
    setTimeout(() => { try { refreshTrends(); } catch (e) { /* au prochain passage */ } }, 25 * 1000);
    setInterval(refreshRoleRates, 6 * 3600 * 1000);
  });
  if (process.env.COACHING_LOL_TEST) app.on('coaching-lol:test-resume', writeResume); // tests uniquement
  app.on('activate', () => { if (!win || win.isDestroyed()) createWindow(); else { if (win.isMinimized()) win.restore(); win.show(); } }); // la fenêtre cachée de l'enregistreur ne compte pas
});

// Mac : une mise à jour prête s'installe quand on quitte l'app (comme sur Windows)
app.on('will-quit', () => { if (process.platform === 'darwin' && macUpdate.state === 'ready') installMacUpdate(false); });
// Fermer la fenêtre quitte l'app, sur Mac aussi : c'est ce qui déclenche l'installation des mises à jour
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { if (videoJob && videoJob.launched) { videoJob.cancelled = true; killGame().catch(() => {}); } });
app.on('before-quit', () => { try { stopMatchups(); } catch (e) { /* rien */ } });
app.on('will-quit', () => { try { require('electron').globalShortcut.unregisterAll(); } catch (e) { /* rien */ } });
