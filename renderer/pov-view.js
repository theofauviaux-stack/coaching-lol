// Fenêtre « Écrans en direct », chez le coach (1.6.77, refaite en 1.6.78).
// En direct : un écran par joueur en partie perso (ou en classée s'il l'a accepté : SoloQ 1.6.79, Flex et 5v5 classée 1.6.83), regroupés par partie (même identifiant de partie côté
// client LoL) ; un joueur agrandi (les autres à côté) ou mosaïque ; « Moment » (touche M) note l'instant de la partie ;
// « Revoir 30 s » rejoue la fin du joueur agrandi (mémoire de l'ordinateur) ; « Enregistrer la partie » écrit l'écran
// de chaque joueur sur le disque du coach (Films ou Vidéos › Coaching LoL › Directs), jamais sur le serveur.
// Directs enregistrés (multi-VOD) : la même fenêtre rejoue tous les écrans synchronisés sur le chrono du jeu.
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = s => { const n = Math.max(0, Math.floor(s || 0)); return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const QL = { soloq: 'SoloQ', flex: 'Flex', '5v5': '5v5 classée' }; // files classées partagées (1.6.83)
const svg = (d, s = 15) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  one: svg('<rect x="3" y="4" width="18" height="16" rx="2"/>', 14),
  grid: svg('<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>', 14),
  full: svg('<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>', 14),
  undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>', 14),
  diam: svg('<path d="M12 2 22 12 12 22 2 12z"/>', 13),
  vol: svg('<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>', 15),
  mute: svg('<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="m22 9-6 6M16 9l6 6"/>', 13),
  play: svg('<path d="M7 4v16l13-8z"/>', 14),
  pause: svg('<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>', 14),
  radio: svg('<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19.1 4.9a10 10 0 0 1 0 14.2M4.9 19.1a10 10 0 0 1 0-14.2"/>', 14),
  folder: svg('<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z"/>', 14),
  notes: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8"/>', 14)
};
const S = { mode: 'live', me: 'coach', layout: 'focus', focus: null, game: null, tiles: new Map(), notes: {}, rec: null, rp: null, vol: 0.8, hover: null, vod: null, pop: null, idleT: null };
const tilesOf = g => [...S.tiles.values()].filter(t => String(t.p.gameId) === String(g));
const sendDc = (t, o) => { try { if (t.dc && t.dc.readyState === 'open') { t.dc.send(JSON.stringify(o)); return true; } } catch (e) { /* canal fermé */ } return false; };

// ---------------------------------------------------------------- tuiles
function tileMsg(t, title, sub) { t.el.querySelector('.msg').innerHTML = title ? `<div><b>${esc(title)}</b>${esc(sub || '')}</div>` : ''; }
function tileLive(t, on) { const l = t.el.querySelector('.live'); l.classList.toggle('off', !on); }
function makeTile(p) {
  const el = document.createElement('div');
  el.className = 'tile';
  el.dataset.id = p.playerId;
  el.innerHTML = `<video playsinline></video><div class="ov"><img alt="" hidden><div><b></b><small></small></div><span class="live ${S.mode === 'vod' ? 'vod' : 'off'}"><i></i>${S.mode === 'vod' ? 'ENREGISTRÉ' : 'EN DIRECT'}</span><span class="clock" hidden></span><span class="sp"></span><span class="q" hidden></span><button class="x" title="${S.mode === 'vod' ? 'Masquer cet écran' : 'Fermer cet écran'}">×</button></div><div class="msg"></div><span class="recdot" hidden>● REC</span><span class="mute" title="Son coupé : agrandis ce joueur pour l'entendre">${I.mute}</span>`;
  const t = { id: p.playerId, p, el, v: el.querySelector('video'), pc: null, pending: [], dc: null, stream: null, enc: null, clock: null, audio: null, level: '', buf: null, rec: null, cut: false };
  el.addEventListener('click', e => {
    if (e.target.closest('.x')) { closeTile(t); return; }
    if (!el.classList.contains('big')) { S.focus = t.id; S.layout = 'focus'; applyLayout(); }
  });
  el.addEventListener('mouseenter', () => { S.hover = t.id; });
  el.addEventListener('mouseleave', () => { if (S.hover === t.id) S.hover = null; });
  $('stage').appendChild(el);
  S.tiles.set(t.id, t);
  fillTile(t);
  if (S.mode === 'live') tileMsg(t, 'Connexion à son écran…', 'Son app filme la fenêtre du jeu et te l\'envoie en direct.');
  return t;
}
function fillTile(t) {
  const p = t.p;
  t.el.querySelector('.ov b').textContent = p.name || 'Joueur';
  t.el.querySelector('.ov small').textContent = [p.champName, p.role, QL[p.queue] || 'Perso', p.wm === 0 ? '⚠ jeu en plein écran' : ''].filter(Boolean).join(' · ');
  const img = t.el.querySelector('.ov img');
  if (p.icon) { img.src = p.icon; img.hidden = false; } else img.hidden = true;
}
function closeTile(t) {
  if (S.mode === 'vod') { t.hidden = true; applyLayout(); return; }
  dropTile(t);
  window.pov.close(t.id);
}
function dropTile(t) {
  stopRecTile(t);
  if (t.buf) { t.buf.stop(); t.buf = null; }
  if (S.rp && S.rp.t === t) replayStop();
  if (t.pc) { try { t.pc.close(); } catch (e) { /* déjà fermée */ } }
  t.el.remove();
  S.tiles.delete(t.id);
  if (S.focus === t.id) S.focus = null;
  applyLayout();
}

// ---------------------------------------------------------------- disposition (un joueur agrandi / mosaïque)
function visible() { return [...S.tiles.values()].filter(t => String(t.p.gameId) === String(S.game) && !t.hidden); }
function applyLayout() {
  const games = [...new Set([...S.tiles.values()].map(t => String(t.p.gameId)))];
  if (!games.includes(String(S.game))) S.game = games[0] || null;
  const vis = visible();
  const st = $('stage');
  document.body.classList.toggle('focus', S.layout === 'focus');
  document.body.classList.toggle('mosaic', S.layout === 'mosaic');
  $('l-focus').classList.toggle('on', S.layout === 'focus');
  $('l-mosaic').classList.toggle('on', S.layout === 'mosaic');
  $('empty').classList.toggle('on', !vis.length);
  // onglets quand plusieurs parties tournent en même temps
  $('games').innerHTML = games.length > 1 ? games.map((g, i) => {
    const ts = tilesOf(g);
    return `<button data-g="${esc(g)}" class="${g === String(S.game) ? 'on' : ''}">${ts[0] && ts[0].QL[p.queue] || 'Perso'} ${i + 1} · ${ts.length} joueur${ts.length > 1 ? 's' : ''}</button>`;
  }).join('') : '';
  let big = null;
  if (vis.length) big = vis.find(t => t.id === S.focus) || vis[0];
  if (big) S.focus = big.id;
  const notes = $('notes');
  if (S.layout === 'focus' && big) {
    const others = vis.filter(t => t !== big);
    st.style.gridTemplateColumns = 'minmax(0, 1fr) 260px';
    st.style.gridTemplateRows = others.map(() => 'minmax(80px, 146px)').concat('minmax(110px, 1fr)').join(' ');
    big.el.style.gridColumn = '1'; big.el.style.gridRow = `1 / ${others.length + 2}`;
    others.forEach((t, i) => { t.el.style.gridColumn = '2'; t.el.style.gridRow = String(i + 1); });
    notes.style.gridColumn = '2'; notes.style.gridRow = String(others.length + 1);
  } else {
    const n = Math.max(1, vis.length), cols = n <= 1 ? 1 : n <= 4 ? 2 : 3, rows = Math.ceil(n / cols);
    st.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    st.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
    vis.forEach(t => { t.el.style.gridColumn = ''; t.el.style.gridRow = ''; });
    notes.style.gridColumn = ''; notes.style.gridRow = '';
  }
  for (const t of S.tiles.values()) {
    const shown = vis.includes(t);
    t.el.style.display = shown ? '' : 'none';
    const isBig = shown && ((S.layout === 'focus' && t === big) || vis.length === 1);
    t.el.classList.toggle('big', isBig);
    if (!isBig) t.v.muted = true; else { t.v.muted = false; t.v.volume = S.vol; }
    const hasAudio = S.mode === 'live' ? !!(t.audio && t.audio.on) : !!t.p.audio;
    t.el.querySelector('.mute').style.display = hasAudio && !isBig && shown ? 'block' : 'none';
    if (S.mode === 'live') {
      const lvl = isBig ? 'high' : 'low';
      if (t.level !== lvl && sendDc(t, { type: 'quality', level: lvl })) t.level = lvl; // réessayé à la prochaine disposition si le canal n'est pas encore ouvert
    }
  }
  // son : le joueur agrandi seulement
  const bigT = big && (S.layout === 'focus' || vis.length === 1) ? big : null;
  $('vol').hidden = !(bigT && (S.mode === 'live' ? bigT.audio && bigT.audio.on : bigT.p.audio));
  $('notesbtn').hidden = S.layout !== 'mosaic';
  $('moment').hidden = S.mode === 'vod' && !(S.vod && S.vod.canNote);
  // replay : le joueur agrandi seulement, en direct
  if (S.mode === 'live') {
    for (const t of S.tiles.values()) if (t.buf && t !== bigT) { t.buf.stop(); t.buf = null; }
    if (bigT && bigT.stream && !bigT.buf && bigT.connected) bigT.buf = new RBuf(bigT.stream);
    if (S.rp && S.rp.t !== bigT) replayStop();
  }
  renderNotes();
  renderClock();
  $('replay').disabled = !(bigT && bigT.buf);
}
$('l-focus').innerHTML = `${I.one} Un joueur agrandi`;
$('l-mosaic').innerHTML = `${I.grid} Mosaïque`;
$('l-focus').onclick = () => { S.layout = 'focus'; applyLayout(); };
$('l-mosaic').onclick = () => { S.layout = 'mosaic'; applyLayout(); };
$('games').onclick = e => { const b = e.target.closest('button'); if (b) { S.game = b.dataset.g; S.focus = null; applyLayout(); } };
$('fs').innerHTML = `${I.full} Plein écran`;
$('fs').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());

// ---------------------------------------------------------------- chrono de la partie (envoyé par l'app du joueur)
function gameNow(g) {
  const ts = tilesOf(g).filter(t => t.clock);
  const t = ts.find(x => x.id === S.focus) || ts[0];
  if (t) return { t: t.clock.t + (Date.now() - t.clock.at) / 1000, approx: false };
  const any = tilesOf(g).find(x => x.p.since);
  return any ? { t: (Date.now() - any.p.since) / 1000, approx: true } : { t: 0, approx: true };
}
function renderClock() {
  if (S.mode === 'vod') { $('clock').hidden = true; return; }
  const vis = visible();
  if (!vis.length) { $('clock').hidden = true; return; }
  let c = gameNow(S.game);
  if (S.rp) c = { t: S.rp.clock0.t - (S.rp.total - S.rp.vt), approx: S.rp.clock0.approx };
  $('clock').hidden = false;
  $('clock').textContent = (c.approx ? '≈ ' : '') + fmt(c.t);
  $('clock').title = c.approx ? 'Chrono estimé (le jeu ne l\'a pas encore donné)' : 'Chrono de la partie';
}
setInterval(() => { renderClock(); if (S.rec) recLabel(); }, 500);

// ---------------------------------------------------------------- liaison avec chaque joueur (en direct)
function newPc(t) {
  if (t.pc) { try { t.pc.close(); } catch (e) { /* déjà fermée */ } }
  stopRecTile(t);
  if (t.buf) { t.buf.stop(); t.buf = null; }
  t.connected = false; t.stream = null; t.dc = null; t.level = ''; t.enc = null; t.diag = null; t.blackMsg = false;
  const pc = new RTCPeerConnection(window.POV_RTC);
  t.pc = pc;
  pc.onicecandidate = e => { if (e.candidate) window.pov.signal('ice', e.candidate.toJSON(), t.id); };
  t.taken = false;
  pc.ontrack = e => {
    if (!t.stream) { t.stream = e.streams[0] || new MediaStream(); t.v.srcObject = t.stream; }
    if (!t.stream.getTracks().includes(e.track)) t.stream.addTrack(e.track);
    t.v.play().catch(() => {});
  };
  pc.ondatachannel = e => {
    t.dc = e.channel;
    t.dc.onopen = () => applyLayout();
    t.dc.onmessage = ev => {
      let m; try { m = JSON.parse(ev.data); } catch (x) { return; }
      if (m.type === 'clock') {
        t.clock = { t: m.t, at: Date.now() };
        if (S.rec && String(t.p.gameId) === String(S.rec.gameId) && Date.now() - (S.rec.clockAt || 0) > 5000) { S.rec.clockAt = Date.now(); window.pov.recClock({ id: S.rec.id, t: m.t, at: Date.now() }); }
      } else if (m.type === 'enc') { t.enc = m; renderQ(t); } else if (m.type === 'audio') { t.audio = m; applyLayout(); renderQ(t); }
      else if (m.type === 'diag') { t.diag = m; diagUi(t); }
      else if (m.type === 'source') { t.src = m.kind; if (m.ok && m.kind === 'screen') toast(`${esc(t.p.name)} : la fenêtre du jeu restait noire, son app filme maintenant tout son écran.`); diagUi(t); }
      else if (m.type === 'black') { t.still = true; diagUi(t); }
    };
  };
  pc.onconnectionstatechange = () => {
    if (t.pc !== pc) return;
    const s = pc.connectionState;
    window.pov.state(s, '', t.id);
    if (s === 'connected') {
      t.fails = 0; clearTimeout(t.retryT);
      tileLive(t, true); tileMsg(t, '');
      setTimeout(() => { if (t.pc !== pc || !t.stream) return; t.connected = true; if (S.rec && String(t.p.gameId) === String(S.rec.gameId)) recTile(t); applyLayout(); }, 900);
    }
    // liaison perdue : nouvelle demande à son app (elle relance l'envoi) ; après 3 échecs, on explique
    if (s === 'failed' || s === 'disconnected') {
      tileLive(t, false); t.connected = false;
      t.fails = (t.fails || 0) + (s === 'failed' ? 1 : 0);
      if (t.fails >= 3) tileMsg(t, 'L\'image ne passe pas.', 'Vos deux réseaux ne se laissent pas joindre directement (box très fermée, partage 4G…). Nouvel essai toutes les 20 s.');
      else tileMsg(t, 'Connexion perdue…', 'Nouvelle tentative dans quelques secondes.');
      clearTimeout(t.retryT);
      t.retryT = setTimeout(() => { if (t.pc === pc && ['failed', 'disconnected', 'closed'].includes(pc.connectionState)) window.pov.state('retry', '', t.id); }, s === 'failed' ? 2000 : 8000);
    }
  };
  return pc;
}
// image noire chez le joueur (diagnostic envoyé par son app) : on dit pourquoi et quoi faire
function diagUi(t) {
  const d = t.diag;
  if (!d || !t.connected || S.mode !== 'live') return;
  const black = !d.has || d.lum < 4;
  if (black) {
    t.blackMsg = true;
    if (d.src === 'window') tileMsg(t, 'Image noire', 'Son jeu ne se laisse pas filmer par sa fenêtre : son app passe à l\'écran entier…');
    else tileMsg(t, 'Image noire', `${t.p.wm === 0 ? 'Son jeu est en mode « Plein écran »' : 'Son jeu est sans doute en mode « Plein écran »'}. Demande-lui de passer en « Sans bordure » : Échap › Vidéo › Mode fenêtre (ça marche tout de suite).`);
  } else if (t.blackMsg) { t.blackMsg = false; tileMsg(t, ''); }
}
function renderQ(t) {
  const q = t.el.querySelector('.q');
  const e = t.enc;
  if (!e || !e.w) { q.hidden = true; return; }
  const codec = (e.codec || '').toUpperCase().replace('H264', 'H.264');
  const where = e.hw ? 'carte graphique' : 'processeur';
  q.hidden = false;
  q.classList.toggle('warn', e.h && e.h < 700 && e.level === 'high');
  // son reçu (1.6.85) : celui de son ordinateur, sa voix (micro), ou rien ; et pourquoi le micro manque
  const a = t.audio || {};
  const snd = a.on ? (a.mic && a.sys !== false ? 'son + voix' : a.mic ? 'voix seule' : 'son sans sa voix') : 'sans son';
  q.innerHTML = `<b>${e.h}p</b> · ${e.fps} i/s · ${(e.kbps / 1000).toFixed(1).replace('.', ',')} Mb/s · ${esc(codec)} (${where})${e.src === 'screen' && t.src === 'screen' ? ' · écran entier' : ''} · ${snd}${a.micWhy ? ' (' + esc(a.micWhy) + ')' : ''}`;
  q.title = e.impl ? 'Encodeur : ' + e.impl : '';
}
window.pov.onSignal(async m => {
  const t = S.tiles.get(m.playerId);
  if (!t) return;
  try {
    // pour le téléphone du coach (1.6.86) : pas pour cette fenêtre
    if (['offer', 'ice'].includes(m.kind) && m.data && m.data.v && m.data.v !== 'mac') return;
    if (m.kind === 'offer') {
      t.cut = false;
      const pc = newPc(t);
      await pc.setRemoteDescription(m.data);
      await pc.setLocalDescription(await pc.createAnswer());
      window.pov.signal('answer', { type: pc.localDescription.type, sdp: pc.localDescription.sdp }, t.id);
      for (const c of t.pending) await pc.addIceCandidate(c).catch(() => {});
      t.pending = [];
      tileMsg(t, 'Connexion à son écran…', 'Image reçue dans quelques secondes.');
    } else if (m.kind === 'ice' && m.data) {
      if (t.pc && t.pc.remoteDescription) await t.pc.addIceCandidate(m.data).catch(() => {});
      else t.pending.push(m.data);
    } else if (m.kind === 'state' && m.data) {
      const s = m.data.s;
      if (s === 'ended' && t.cut) return;
      if (s === 'taken' && m.data.v === 'mac') { // le coach le regarde maintenant sur son téléphone
        t.cut = true; t.taken = true; clearTimeout(t.retryT); stopRecTile(t); if (t.pc) t.pc.close(); t.connected = false; tileLive(t, false);
        window.pov.state('taken', '', t.id);
        tileMsg(t, 'Tu le regardes sur ton téléphone.', 'Ferme son écran ici puis rouvre-le pour reprendre la main sur ton Mac.');
        applyLayout(); return;
      }
      if (s === 'taken') return;
      if (['stopped', 'ended'].includes(s)) { stopRecTile(t); if (t.buf) { t.buf.stop(); t.buf = null; } if (t.pc) t.pc.close(); t.connected = false; }
      if (s === 'stopped') { t.cut = true; tileLive(t, false); tileMsg(t, 'Le joueur a coupé le partage.', 'Il peut le remettre depuis sa page Séances.'); }
      if (s === 'ended') { tileLive(t, false); tileMsg(t, 'Partie terminée.', 'Son écran reviendra ici à sa prochaine partie partagée.'); }
      if (s === 'noperm') { tileLive(t, false); tileMsg(t, 'Son Mac ne laisse pas encore filmer l\'écran.', 'Réglages Système › Confidentialité et sécurité › Enregistrement de l\'écran, puis relancer l\'app.'); }
      if (s === 'noreply') { tileMsg(t, 'Son app ne répond pas pour l\'instant.', 'Elle doit être ouverte et à jour. L\'image arrivera dès qu\'elle répond.'); }
      applyLayout();
    }
  } catch (e) { window.pov.state('error', e.message, t.id); }
});
window.pov.onPlayers(list => {
  const ids = new Set(list.map(p => p.playerId));
  for (const t of [...S.tiles.values()]) if (!ids.has(t.id)) dropTile(t);
  for (const p of list) {
    const t = S.tiles.get(p.playerId);
    if (!t) makeTile(p);
    else {
      if (String(t.p.gameId) !== String(p.gameId) || t.p.sid !== p.sid) { t.clock = null; t.cut = false; tileLive(t, false); tileMsg(t, 'Connexion à son écran…', 'Nouvelle partie : son app se reconnecte.'); }
      t.p = p; fillTile(t);
    }
  }
  if (!S.game && list.length) S.game = String(list[0].gameId);
  applyLayout();
});
window.pov.onFocus(f => {
  if (f.gameId != null) S.game = String(f.gameId);
  if (f.playerId) S.focus = f.playerId;
  if (f.layout) S.layout = f.layout;
  applyLayout();
});
window.pov.onNotes(n => { S.notes = n || {}; renderNotes(); renderMarks(); });

// ---------------------------------------------------------------- « Revoir 30 s » : mémoire de l'ordinateur du coach
const SEG = 40; // deux morceaux de 40 s en mémoire au plus : toujours au moins les 30 dernières secondes
function pickMime(audio) {
  const list = audio ? ['video/webm;codecs=h264,opus', 'video/webm;codecs=vp8,opus', 'video/webm'] : ['video/webm;codecs=h264', 'video/webm;codecs=vp8', 'video/webm'];
  return list.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || 'video/webm';
}
class RBuf {
  constructor(stream) { this.stream = stream; this.mime = pickMime(stream.getAudioTracks().length > 0); this.segs = []; this.roll(); this.timer = setInterval(() => this.roll(), SEG * 1000); }
  roll() {
    const prev = this.segs[this.segs.length - 1];
    const seg = { chunks: [], start: performance.now(), end: 0 };
    try { seg.rec = new MediaRecorder(this.stream, { mimeType: this.mime, videoBitsPerSecond: 4e6 }); } catch (e) { return; }
    seg.rec.ondataavailable = e => { if (e.data.size) seg.chunks.push(e.data); };
    seg.rec.start(1000);
    if (prev) { prev.end = performance.now(); try { prev.rec.stop(); } catch (e) { /* déjà arrêté */ } }
    this.segs.push(seg);
    while (this.segs.length > 2) this.segs.shift();
  }
  age() { const f = this.segs[0]; return f ? (performance.now() - f.start) / 1000 : 0; }
  async snap(back) {
    const cur = this.segs[this.segs.length - 1];
    if (!cur) return null;
    try { cur.rec.requestData(); } catch (e) { /* arrêté */ }
    await wait(350);
    const now = performance.now(), curLen = (now - cur.start) / 1000, parts = [];
    if (curLen < back && this.segs.length > 1) {
      const pv = this.segs[0], pl = ((pv.end || now) - pv.start) / 1000, need = back - curLen;
      parts.push({ blob: new Blob(pv.chunks, { type: this.mime }), from: Math.max(0, pl - need), len: Math.min(need, pl) });
    }
    parts.push({ blob: new Blob(cur.chunks, { type: this.mime }), from: Math.max(0, curLen - back), len: Math.min(curLen, back) });
    return parts.filter(p => p.len > 0.2 && p.blob.size);
  }
  stop() { clearInterval(this.timer); for (const s of this.segs) { try { s.rec.stop(); } catch (e) { /* déjà arrêté */ } } this.segs = []; }
}
async function replayStart() {
  const t = S.tiles.get(S.focus);
  if (!t || !t.buf) return;
  if (t.buf.age() < 3) { toast('Le replay se remplit : réessaie dans quelques secondes.'); return; }
  const clock0 = gameNow(t.p.gameId);
  const parts = await t.buf.snap(30);
  if (!parts || !parts.length) return;
  const total = parts.reduce((a, p) => a + p.len, 0);
  const box = document.createElement('div');
  box.id = 'rp'; box.className = 'on';
  box.innerHTML = `<video playsinline></video><span class="badge">${I.undo} REVOIR</span>`;
  t.el.appendChild(box);
  const v = box.querySelector('video');
  v.muted = false; v.volume = S.vol; t.v.muted = true;
  S.rp = { t, box, v, parts: parts.map(p => Object.assign(p, { url: URL.createObjectURL(p.blob) })), total, vt: 0, idx: -1, base: 0, rate: 1, paused: false, clock0 };
  v.addEventListener('ended', () => rpNext());
  document.body.classList.add('replaying');
  rpSeek(0);
  rpLoop();
}
function rpSeek(vt) {
  const R = S.rp;
  if (!R) return;
  vt = Math.max(0, Math.min(R.total - 0.05, vt));
  let acc = 0, idx = 0;
  for (; idx < R.parts.length - 1; idx++) { if (vt < acc + R.parts[idx].len) break; acc += R.parts[idx].len; }
  const p = R.parts[idx], local = p.from + (vt - acc);
  R.base = acc; R.vt = vt;
  if (R.idx !== idx) {
    R.idx = idx;
    R.v.src = p.url;
    R.v.onloadedmetadata = () => { R.v.currentTime = local; R.v.playbackRate = R.rate; if (!R.paused) R.v.play().catch(() => {}); };
  } else { R.v.currentTime = local; if (!R.paused) R.v.play().catch(() => {}); }
}
function rpNext() {
  const R = S.rp;
  if (!R) return;
  if (R.idx < R.parts.length - 1) { const acc = R.parts.slice(0, R.idx + 1).reduce((a, p) => a + p.len, 0); rpSeek(acc + 0.01); } else { R.paused = true; R.v.pause(); rpUi(); }
}
function rpLoop() {
  const R = S.rp;
  if (!R) return;
  const p = R.parts[R.idx];
  if (p && R.v.readyState >= 1 && !R.v.seeking) {
    R.vt = Math.min(R.total, R.base + (R.v.currentTime - p.from));
    if (R.v.currentTime >= p.from + p.len - 0.02 && R.idx < R.parts.length - 1) rpNext();
  }
  rpUi();
  requestAnimationFrame(rpLoop);
}
function rpUi() {
  const R = S.rp;
  if (!R) return;
  $('rptime').textContent = '−' + fmt(R.total - R.vt).replace(/^0/, '');
  $('rpbar').querySelector('i').style.width = (100 * R.vt / R.total).toFixed(1) + '%';
  $('rppause').innerHTML = R.paused ? I.play : I.pause;
  $('rpslow').classList.toggle('p', R.rate !== 1);
}
function replayStop() {
  const R = S.rp;
  if (!R) return;
  S.rp = null;
  try { R.v.pause(); } catch (e) { /* ignoré */ }
  R.box.remove();
  R.parts.forEach(p => URL.revokeObjectURL(p.url));
  document.body.classList.remove('replaying');
  applyLayout();
}
$('replay').innerHTML = `${I.undo} Revoir 30 s`;
$('replay').onclick = replayStart;
$('rplive').innerHTML = `${I.radio} Revenir au direct`;
$('rplive').onclick = replayStop;
$('rppause').onclick = () => { const R = S.rp; if (!R) return; R.paused = !R.paused; if (R.paused) R.v.pause(); else { if (R.vt >= R.total - 0.1) rpSeek(0); R.v.play().catch(() => {}); } rpUi(); };
$('rpb5').onclick = () => S.rp && rpSeek(S.rp.vt - 5);
$('rpf5').onclick = () => S.rp && rpSeek(S.rp.vt + 5);
$('rpslow').onclick = () => { const R = S.rp; if (!R) return; R.rate = R.rate === 1 ? 0.5 : 1; R.v.playbackRate = R.rate; rpUi(); };
$('rpbar').onclick = e => { const R = S.rp; if (!R) return; const r = e.currentTarget.getBoundingClientRect(); rpSeek(R.total * (e.clientX - r.left) / r.width); };

// ---------------------------------------------------------------- « Moment » : note horodatée sur le chrono du jeu
function momentCtx() {
  if (S.mode === 'vod') {
    const pid = S.layout === 'focus' ? S.focus : S.hover;
    return { t: S.vod.g, approx: !(S.vod.meta.clock || []).length, playerId: pid || null };
  }
  if (S.rp) return { t: S.rp.clock0.t - (S.rp.total - S.rp.vt), approx: S.rp.clock0.approx, playerId: S.rp.t.id };
  const pid = S.layout === 'focus' ? S.focus : S.hover;
  return Object.assign(gameNow(S.game), { playerId: pid || null });
}
function momentOpen() {
  if (S.mode === 'live' && !visible().length) return;
  if (S.mode === 'vod' && !S.vod.canNote) return;
  const c = momentCtx();
  S.pop = c;
  if (S.mode === 'vod' && S.vod.playing) { S.vod.resume = true; vodPlay(false); }
  const t = c.playerId && S.tiles.get(c.playerId);
  $('popico').innerHTML = I.diam;
  $('poptime').textContent = 'Moment · ' + (c.approx ? '≈ ' : '') + fmt(c.t);
  $('popwho').textContent = t ? 'note sur ' + t.p.name : 'note pour toute la partie';
  $('pophint').textContent = S.mode === 'vod' ? 'ajoutée à la partie et à ses moments clés' : 'rangée dans les moments clés de la partie';
  $('pop').classList.add('on');
  $('popin').value = '';
  $('popin').focus();
}
function momentClose() {
  $('pop').classList.remove('on');
  S.pop = null;
  if (S.mode === 'vod' && S.vod.resume) { S.vod.resume = false; vodPlay(true); }
}
async function momentSave() {
  const c = S.pop, text = $('popin').value.trim();
  if (!c || !text) { momentClose(); return; }
  const r = await window.pov.note({ gameId: String(S.game), playerId: c.playerId, t: Math.round(c.t * 10) / 10, approx: !!c.approx, text, vodId: S.vod ? S.vod.id : undefined }).catch(e => ({ ok: false, message: e.message }));
  momentClose();
  if (r && r.notes) { S.notes = r.notes; renderNotes(); renderMarks(); toast(`${I.diam} Moment noté à ${fmt(c.t)}`); } else toast(esc((r && r.message) || 'Note non enregistrée.'));
}
$('moment').innerHTML = `${I.diam} Moment <span class="kbd">M</span>`;
$('moment').onclick = momentOpen;
$('popin').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); momentSave(); } if (e.key === 'Escape') { e.preventDefault(); momentClose(); } e.stopPropagation(); });
function renderNotes() {
  let box = $('notes');
  if (!box) { box = document.createElement('div'); box.id = 'notes'; $('stage').appendChild(box); }
  const list = (S.notes[String(S.game)] || []).slice().sort((a, b) => (S.mode === 'vod' ? a.t - b.t : b.t - a.t));
  const name = id => { const t = id && S.tiles.get(id); return t ? t.p.name : ''; };
  box.innerHTML = `<h4>${I.diam} Notes ${S.mode === 'vod' ? 'de la partie' : 'du direct'} <span>${list.length || ''}</span></h4>` + (list.length
    ? list.map(n => `<div class="n" data-t="${n.t}"><span class="t">${n.approx ? '≈' : ''}${fmt(n.t)}</span><div>${n.playerId && name(n.playerId) ? `<span class="w">${esc(name(n.playerId))} · </span>` : ''}${esc(n.text)}</div></div>`).join('')
    : `<div class="empty">${S.mode === 'vod' ? 'Aucune note sur cette partie.' : 'Touche M (ou « Moment ») pour noter ce que tu vois, au chrono près.'}</div>`);
  $('notesbtn').innerHTML = `${I.notes} Notes${list.length ? ' (' + list.length + ')' : ''}`;
}
$('notesbtn').onclick = () => document.body.classList.toggle('notes-open');
$('stage').addEventListener('click', e => { const n = e.target.closest('#notes .n'); if (n && S.mode === 'vod') vodSeek(Number(n.dataset.t) - 2); });

// ---------------------------------------------------------------- enregistrement de la partie (disque du coach)
function recLabel() {
  const b = $('rec');
  b.classList.toggle('on', !!S.rec);
  b.querySelector('span').textContent = S.rec ? `REC ${fmt((Date.now() - S.rec.start) / 1000)} · Arrêter` : 'Enregistrer la partie';
  for (const t of S.tiles.values()) t.el.querySelector('.recdot').hidden = !t.rec;
}
async function recTile(t) {
  if (!S.rec || t.rec || !t.stream || String(t.p.gameId) !== String(S.rec.gameId)) return;
  const mime = pickMime(t.stream.getAudioTracks().length > 0);
  let mr;
  try { mr = new MediaRecorder(t.stream, { mimeType: mime, videoBitsPerSecond: 3e6, audioBitsPerSecond: 128000 }); } catch (e) { return; }
  t.rec = { mr, part: null };
  const r = await window.pov.recPart({ id: S.rec.id, playerId: t.id, wallStart: Date.now(), mime, audio: t.stream.getAudioTracks().length > 0 });
  if (!r || !r.part || !t.rec || t.rec.mr !== mr) { try { mr.stop(); } catch (e) { /* ignoré */ } return; }
  t.rec.part = r.part;
  let chain = Promise.resolve();
  mr.ondataavailable = e => { if (e.data.size) chain = chain.then(async () => window.pov.recChunk(r.part, await e.data.arrayBuffer())); };
  t.rec.done = new Promise(res => { mr.onstop = () => chain.then(() => window.pov.recEnd(r.part)).then(res, res); });
  mr.start(2000);
  recLabel();
}
function stopRecTile(t) {
  if (!t.rec) return null;
  const r = t.rec;
  t.rec = null;
  try { r.mr.stop(); } catch (e) { /* déjà arrêté */ }
  if (S.rec) S.rec.pending.push(r.done || Promise.resolve());
  recLabel();
  return r.done;
}
async function recToggle() {
  if (S.rec) {
    const R = S.rec;
    for (const t of S.tiles.values()) stopRecTile(t);
    $('rec').disabled = true;
    await Promise.all(R.pending);
    S.rec = null;
    recLabel();
    const r = await window.pov.recStop({ id: R.id });
    $('rec').disabled = false;
    if (r && r.ok) toast(`Partie enregistrée sur ton ordinateur (${esc(r.size || '')}).`, [{ label: `${I.folder} Ouvrir le dossier`, fn: () => window.pov.openFolder(R.id) }]);
    else toast(esc((r && r.message) || 'Enregistrement interrompu.'));
    return;
  }
  if (!S.game) return;
  const r = await window.pov.recStart({ gameId: String(S.game) });
  if (!r || !r.ok) { toast(esc((r && r.message) || 'Impossible d\'enregistrer.')); return; }
  S.rec = { id: r.id, gameId: String(S.game), start: Date.now(), pending: [], clockAt: 0 };
  const c = gameNow(S.game);
  if (!c.approx) window.pov.recClock({ id: r.id, t: c.t, at: Date.now() });
  for (const t of tilesOf(S.game)) if (t.connected) recTile(t);
  recLabel();
}
$('rec').onclick = recToggle;

// ---------------------------------------------------------------- multi-VOD : tous les écrans, synchronisés sur le chrono du jeu
function gameAt(wall) {
  const C = S.vod.meta.clock || [];
  if (!C.length) return (wall - (S.vod.meta.since || S.vod.meta.date || wall)) / 1000;
  let k = C[0];
  for (const c of C) { if (c.at <= wall) k = c; else break; }
  return k.t + (wall - k.at) / 1000;
}
async function vodInit(id) {
  const r = await window.pov.vodLoad(id).catch(e => ({ ok: false, message: e.message }));
  if (!r || !r.ok) { $('empty').innerHTML = `<div><b>Vidéo introuvable</b>${esc((r && r.message) || '')}</div>`; $('empty').classList.add('on'); return; }
  const M = r.meta;
  M.clock = (M.clock || []).slice().sort((a, b) => a.at - b.at);
  S.vod = { id, meta: M, base: r.base, g: 0, playing: false, rate: 1, start: 0, end: 0, canNote: !!r.canNote, last: performance.now() };
  S.game = String(M.gameId);
  S.notes = r.notes || { [S.game]: M.notes || [] };
  $('title').textContent = r.title || 'Partie enregistrée';
  document.title = r.title || 'Partie enregistrée';
  let lo = Infinity, hi = -Infinity;
  for (const [pid, p] of Object.entries(M.players || {})) {
    const parts = (M.parts || []).filter(x => x.playerId === pid && x.file).map(x => {
      const gs = gameAt(x.wallStart), len = Math.max(0, ((x.wallEnd || x.wallStart) - x.wallStart) / 1000);
      lo = Math.min(lo, gs); hi = Math.max(hi, gs + len);
      return Object.assign({}, x, { gameStart: gs, len });
    });
    if (!parts.length) continue;
    const t = makeTile({ playerId: pid, name: p.name, champName: p.champName, role: p.role, icon: p.icon, gameId: M.gameId, audio: parts.some(x => x.audio) });
    t.parts = parts;
    t.v.preload = 'auto';
    t.v.addEventListener('loadedmetadata', () => { if (t.part && isFinite(t.v.duration) && t.v.duration > 0) t.part.len = t.v.duration; });
  }
  if (!isFinite(lo)) { lo = 0; hi = 0; }
  S.vod.start = lo; S.vod.end = hi; S.vod.g = lo;
  $('folder').hidden = !r.canFolder;
  $('folder').innerHTML = `${I.folder} Dossier`;
  $('folder').onclick = () => window.pov.openFolder(id);
  applyLayout();
  renderMarks();
  requestAnimationFrame(vodTick);
}
function vodPlay(on) {
  const V = S.vod;
  V.playing = on == null ? !V.playing : !!on;
  if (V.playing && V.g >= V.end - 0.1) V.g = V.start;
  $('play').innerHTML = V.playing ? I.pause : I.play;
}
function vodSeek(g) { const V = S.vod; if (!V) return; V.g = Math.max(V.start, Math.min(V.end, g)); V.jump = true; }
function partAt(t, g) { return (t.parts || []).find(p => g >= p.gameStart - 0.05 && g < p.gameStart + p.len + 0.05) || null; }
function vodTick(now) {
  const V = S.vod;
  const dt = Math.min(0.25, (now - V.last) / 1000);
  V.last = now;
  // l'horloge suit la vidéo du joueur agrandi quand elle joue normalement ; les autres se calent dessus
  const big = S.tiles.get(S.focus);
  const bp = big && partAt(big, V.g);
  if (V.playing && !V.jump && bp && big.part === bp && !big.v.paused && !big.v.seeking && big.v.readyState >= 3) V.g = bp.gameStart + big.v.currentTime;
  else if (V.playing) V.g += dt * V.rate;
  if (V.g >= V.end) { V.g = V.end; if (V.playing) vodPlay(false); }
  for (const t of S.tiles.values()) {
    const p = partAt(t, V.g);
    if (!p) { if (!t.v.paused) t.v.pause(); if (t.part) { t.part = null; } tileMsg(t, 'Pas d\'image à ce moment', 'L\'écran de ce joueur n\'était pas enregistré ici.'); continue; }
    if (t.part !== p) { t.part = p; t.v.src = S.vod.base + encodeURIComponent(p.file); tileMsg(t, ''); }
    else if (t.el.querySelector('.msg').textContent) tileMsg(t, '');
    const want = Math.max(0, V.g - p.gameStart);
    if (t.v.readyState >= 1 && !t.v.seeking && Math.abs(t.v.currentTime - want) > (V.playing && !V.jump ? 0.4 : 0.04)) t.v.currentTime = want;
    if (t.v.playbackRate !== V.rate) t.v.playbackRate = V.rate;
    if (V.playing && t.v.paused && t.v.readyState >= 2) t.v.play().catch(() => {});
    if (!V.playing && !t.v.paused) t.v.pause();
  }
  V.jump = false;
  const span = Math.max(0.001, V.end - V.start), f = (V.g - V.start) / span;
  $('tl').querySelector('.fill').style.width = (100 * f).toFixed(2) + '%';
  $('tl').querySelector('.knob').style.left = (100 * f).toFixed(2) + '%';
  $('time').textContent = fmt(V.g) + ' / ' + fmt(V.end);
  requestAnimationFrame(vodTick);
}
function renderMarks() {
  if (!S.vod) return;
  const V = S.vod, span = Math.max(0.001, V.end - V.start), track = $('tl').querySelector('.track');
  track.querySelectorAll('.mk').forEach(x => x.remove());
  for (const n of S.notes[String(S.game)] || []) {
    if (n.t < V.start || n.t > V.end) continue;
    const m = document.createElement('span');
    m.className = 'mk';
    m.style.left = (100 * (n.t - V.start) / span).toFixed(2) + '%';
    m.dataset.tip = fmt(n.t) + ' · ' + n.text.slice(0, 80);
    m.dataset.t = n.t;
    track.appendChild(m);
  }
}
(() => {
  const tl = $('tl');
  let drag = false;
  const at = e => { const r = tl.getBoundingClientRect(); const V = S.vod; return V.start + (V.end - V.start) * Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
  tl.addEventListener('mousedown', e => { if (!S.vod) return; const mk = e.target.closest('.mk'); drag = !mk; vodSeek(mk ? Number(mk.dataset.t) - 2 : at(e)); });
  window.addEventListener('mousemove', e => { if (drag && S.vod) vodSeek(at(e)); });
  window.addEventListener('mouseup', () => { drag = false; });
})();
$('play').innerHTML = I.play;
$('play').onclick = () => vodPlay();
$('back10').onclick = () => vodSeek(S.vod.g - 10);
$('fwd10').onclick = () => vodSeek(S.vod.g + 10);
$('speed').onclick = () => { const V = S.vod; V.rate = V.rate === 1 ? 2 : V.rate === 2 ? 0.5 : 1; $('speed').textContent = '×' + String(V.rate).replace('.', ','); };

// ---------------------------------------------------------------- son, clavier, divers
$('volico').innerHTML = I.vol;
$('volr').oninput = e => { S.vol = Number(e.target.value); for (const t of S.tiles.values()) if (t.el.classList.contains('big')) t.v.volume = S.vol; if (S.rp) S.rp.v.volume = S.vol; };
function toast(html, actions) {
  const b = $('toast');
  b.innerHTML = `<span>${html}</span>` + (actions || []).map((a, i) => `<button data-i="${i}">${a.label}</button>`).join('');
  b.querySelectorAll('button').forEach(x => { x.onclick = () => { actions[Number(x.dataset.i)].fn(); b.classList.remove('on'); }; });
  b.classList.add('on');
  clearTimeout(b.t);
  b.t = setTimeout(() => b.classList.remove('on'), actions && actions.length ? 9000 : 3500);
}
document.addEventListener('keydown', e => {
  if (e.target === $('popin')) return;
  const k = e.key.toLowerCase();
  if (k === 'm') { e.preventDefault(); momentOpen(); }
  else if (k === 'escape') { if (S.rp) replayStop(); }
  else if (k === 'f') $('fs').click();
  else if (S.mode === 'vod' && k === ' ') { e.preventDefault(); vodPlay(); }
  else if (S.mode === 'vod' && k === 'arrowleft') vodSeek(S.vod.g - 10);
  else if (S.mode === 'vod' && k === 'arrowright') vodSeek(S.vod.g + 10);
  else if (S.rp && k === 'arrowleft') rpSeek(S.rp.vt - 5);
  else if (S.rp && k === 'arrowright') rpSeek(S.rp.vt + 5);
});
document.addEventListener('mousemove', () => { document.body.classList.remove('idle'); clearTimeout(S.idleT); S.idleT = setTimeout(() => document.body.classList.add('idle'), 2500); });
// images reçues (tests et état « en direct ») : une ligne par joueur toutes les 2 s
setInterval(() => {
  for (const t of S.tiles.values()) if (t.v.videoWidth) window.pov.state('frames', JSON.stringify({ w: t.v.videoWidth, h: t.v.videoHeight, t: t.v.currentTime, enc: t.enc, clock: t.clock ? t.clock.t : null }), t.id);
}, 2000);

window.pov.onInit(c => {
  S.mode = c.mode === 'vod' ? 'vod' : 'live';
  S.me = c.me || 'coach';
  document.body.classList.toggle('mode-vod', S.mode === 'vod');
  document.body.classList.toggle('mode-live', S.mode === 'live');
  if (c.layout) S.layout = c.layout;
  renderNotes();
  if (S.mode === 'vod') vodInit(c.id);
  else applyLayout();
});
