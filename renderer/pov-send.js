// Émetteur caché, chez le joueur (1.6.77, 1.6.78) : filme la fenêtre du jeu (sinon l'écran) quand son coach demande à
// voir, et l'envoie en direct à l'app du coach.
// 1.6.78 : 1080p, priorité à la netteté (minimap, chiffres), débit de départ élevé (pas de flou au début), jusqu'à
// 6 Mbit/s, H.264 en premier (encodeur de la carte graphique quand il existe : le jeu garde ses FPS), qualité réduite
// quand le coach le regarde en petit (mosaïque), son du jeu en option, et un canal d'infos avec l'app du coach
// (chrono de la partie, qualité, encodeur utilisé).
let cfg = {}, pc = null, stream = null, pending = [], sender = null, dc = null, level = 'high', statT = null, last = null;
// 1.6.80 : contrôle de l'image. Un jeu en « Plein écran » ne donne souvent rien à la capture de sa fenêtre (écran noir chez
// le coach) : l'app le voit (image absente ou noire plusieurs secondes) et filme alors l'écran entier ; si l'image existe
// mais que l'encodeur H.264 n'en sort rien, elle repart en VP8. Le coach reçoit le diagnostic par le canal d'infos.
let probe = null, probeV = null, triedScreen = false, noH264 = false, triedVp8 = false, warned = false;
const log = (s, d) => window.pov.state(s, d);
const send = o => { try { if (dc && dc.readyState === 'open') dc.send(JSON.stringify(o)); } catch (e) { /* canal fermé */ } };

function stop(reason) {
  clearInterval(statT);
  clearInterval(probe); probe = null;
  if (probeV) { try { probeV.srcObject = null; } catch (e) { /* ignoré */ } probeV = null; }
  if (pc) { try { pc.close(); } catch (e) { /* déjà fermée */ } }
  pc = null; sender = null; dc = null; last = null;
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = null;
  if (mix) { mix.tracks.forEach(t => { try { t.stop(); } catch (e) { /* déjà arrêtée */ } }); try { mix.ctx.close(); } catch (e) { /* déjà fermé */ } mix = null; }
  pending = [];
  log('idle', reason || '');
}

// H.264 d'abord (profil de base, le plus souvent accéléré par la carte graphique), puis VP8, VP9, AV1
function preferH264(tr) {
  if (noH264) { // l'encodeur H.264 de cet ordinateur ne sort rien : VP8 en premier
    try { const caps = RTCRtpSender.getCapabilities('video'); tr.setCodecPreferences(caps.codecs.slice().sort((a, b) => (/vp8/i.test(b.mimeType) ? 1 : 0) - (/vp8/i.test(a.mimeType) ? 1 : 0))); } catch (e) { /* préférences par défaut */ }
    return;
  }
  const rank = c => {
    const m = c.mimeType.toLowerCase(), f = c.sdpFmtpLine || '';
    if (m === 'video/h264') return /packetization-mode=1/.test(f) ? (/profile-level-id=42e0/.test(f) ? 0 : 1) : 2;
    return { 'video/vp8': 3, 'video/vp9': 4, 'video/av1': 5 }[m] || 6;
  };
  for (const caps of [RTCRtpSender.getCapabilities && RTCRtpSender.getCapabilities('video'), RTCRtpReceiver.getCapabilities('video')]) {
    try { if (caps) { tr.setCodecPreferences(caps.codecs.slice().sort((a, b) => rank(a) - rank(b))); return; } } catch (e) { /* liste refusée : la suivante */ }
  }
}

// Réglages de la réponse du coach : débit de départ (sinon le navigateur part de 0,3 Mbit/s et l'image reste floue
// plusieurs secondes) et son en stéréo, en bonne qualité.
function tuneSdp(sdp) {
  const lines = sdp.split('\r\n');
  let kind = '';
  const vpts = new Set(), apts = new Set(), fmtp = new Set();
  for (const l of lines) {
    if (l.startsWith('m=')) kind = l.slice(2, 7);
    let m = /^a=rtpmap:(\d+) (H264|VP8|VP9|AV1)\/90000/i.exec(l);
    if (m && kind === 'video') vpts.add(m[1]);
    m = /^a=rtpmap:(\d+) opus\//i.exec(l);
    if (m && kind === 'audio') apts.add(m[1]);
    m = /^a=fmtp:(\d+) /.exec(l);
    if (m) fmtp.add(m[1]);
  }
  const vx = `x-google-start-bitrate=${cfg.startKbps || 3500};x-google-min-bitrate=600;x-google-max-bitrate=${Math.round((cfg.bps || 6e6) / 1000)}`;
  const ax = 'stereo=1;sprop-stereo=1;maxaveragebitrate=128000';
  const out = [];
  for (const l of lines) {
    let m = /^a=fmtp:(\d+) (.*)$/.exec(l);
    if (m && vpts.has(m[1])) { out.push(`${l};${vx}`); continue; }
    if (m && apts.has(m[1])) { out.push(`${l};${ax}`); continue; }
    out.push(l);
    m = /^a=rtpmap:(\d+) /.exec(l);
    if (m && !fmtp.has(m[1])) {
      if (vpts.has(m[1])) out.push(`a=fmtp:${m[1]} ${vx}`);
      if (apts.has(m[1])) out.push(`a=fmtp:${m[1]} ${ax}`);
    }
  }
  return out.join('\r\n');
}

async function setQuality(l) {
  level = l === 'low' ? 'low' : 'high';
  if (!sender) return;
  try {
    const p = sender.getParameters();
    if (!p.encodings || !p.encodings.length) p.encodings = [{}];
    const hi = level === 'high';
    Object.assign(p.encodings[0], { maxBitrate: hi ? cfg.bps || 6e6 : cfg.lowBps || 1.8e6, maxFramerate: cfg.fps || 30, scaleResolutionDownBy: hi ? 1 : cfg.lowScale || 1.5 });
    p.degradationPreference = 'maintain-resolution';
    await sender.setParameters(p);
  } catch (e) { /* réglages par défaut */ }
}

// la voix du joueur (1.6.85) : son micro, mélangé au son de l'ordinateur. Le son de l'ordinateur ne contient pas sa voix
// (seulement ce qu'il entend : le jeu, les autres sur Discord) ; sans le son de l'ordinateur, le micro seul.
let mix = null;
async function withMic(cap) {
  let mic;
  try {
    mic = await navigator.mediaDevices.getUserMedia({ video: false, audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  } catch (e) { return Object.assign({}, cap, { mic: false, micWhy: e.name === 'NotAllowedError' ? 'micro refusé' : e.name === 'NotFoundError' ? 'aucun micro' : (e.message || 'micro indisponible') }); }
  const sys = cap.s.getAudioTracks()[0];
  const ctx = new AudioContext({ sampleRate: 48000 });
  const dst = ctx.createMediaStreamDestination();
  dst.channelCount = 2;
  if (sys) ctx.createMediaStreamSource(new MediaStream([sys])).connect(dst);
  const g = ctx.createGain(); g.gain.value = 1.2;
  ctx.createMediaStreamSource(mic).connect(g).connect(dst);
  try { await ctx.resume(); } catch (e) { /* déjà actif */ }
  mix = { ctx, tracks: [...mic.getTracks(), ...(sys ? [sys] : [])] };
  return Object.assign({}, cap, { s: new MediaStream([...cap.s.getVideoTracks(), dst.stream.getAudioTracks()[0]]), mic: true, micWhy: '' });
}

// image (et son si demandé) : la fenêtre du jeu, sinon l'écran ; puis la voix du joueur s'il l'a accepté
async function capture(audio, mic) {
  const c = await captureScreen(audio);
  c.sys = !!c.s.getAudioTracks().length;
  return mic ? withMic(c) : Object.assign(c, { mic: false, micWhy: '' });
}
async function captureScreen(audio) {
  const max = { width: { max: cfg.w || 1920 }, height: { max: cfg.h || 1080 }, frameRate: { max: cfg.fps || 30 } };
  let why = '';
  if (audio) {
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: max, audio: true });
      const vt = s.getVideoTracks()[0];
      if (vt) await vt.applyConstraints(max).catch(() => {});
      if (s.getAudioTracks().length) return { s, why: '' };
      why = 'aucun son reçu';
      s.getTracks().forEach(t => t.stop());
    } catch (e) { why = e.message || 'son indisponible'; }
  }
  const s = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: cfg.sourceId, maxWidth: cfg.w || 1920, maxHeight: cfg.h || 1080, maxFrameRate: cfg.fps || 30 } }
  });
  return { s, why: audio ? why || 'son indisponible' : '' };
}

// l'encodeur réellement utilisé, la taille et le débit envoyés (affichés chez le coach)
async function stats() {
  if (!pc) return;
  try {
    const r = await pc.getStats();
    let o = null, codec = '';
    r.forEach(x => { if (x.type === 'outbound-rtp' && x.kind === 'video') o = x; });
    if (!o) return;
    r.forEach(x => { if (x.id === o.codecId) codec = (x.mimeType || '').split('/')[1] || ''; });
    const now = performance.now();
    const kbps = last ? Math.round(((o.bytesSent - last.b) * 8) / (now - last.t)) : 0;
    last = { b: o.bytesSent, t: now };
    send({ type: 'enc', codec, impl: o.encoderImplementation || '', hw: !!o.powerEfficientEncoder, w: o.frameWidth || 0, h: o.frameHeight || 0, fps: Math.round(o.framesPerSecond || 0), kbps, level, src: cfg.srcKind, fe: o.framesEncoded || 0 });
  } catch (e) { /* stats indisponibles */ }
}

// l'image filmée : présente ? noire ? encodée ? (une mesure par seconde, sur une vignette de 32 × 18)
function watchImage() {
  clearInterval(probe);
  const vt = stream && stream.getVideoTracks()[0];
  if (!vt) return;
  probeV = document.createElement('video');
  probeV.muted = true;
  probeV.srcObject = new MediaStream([vt]);
  probeV.play().catch(() => {});
  const cv = document.createElement('canvas');
  cv.width = 32; cv.height = 18;
  const g = cv.getContext('2d', { willReadFrequently: true });
  let dark = 0, noenc = 0, n = 0;
  probe = setInterval(async () => {
    if (!pc) return;
    n++;
    const has = probeV.readyState >= 2 && probeV.videoWidth > 0;
    let lum = 0;
    if (has) {
      try {
        g.drawImage(probeV, 0, 0, 32, 18);
        const d = g.getImageData(0, 0, 32, 18).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) sum += (d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10;
        lum = sum / (d.length / 4);
      } catch (e) { lum = 255; }
    }
    if (cfg.forceBlack && cfg.srcKind === 'window') lum = 0; // tests
    const black = !has || lum < 4;
    dark = black ? dark + 1 : 0;
    let fe = -1;
    try { const r = await pc.getStats(); r.forEach(x => { if (x.type === 'outbound-rtp' && x.kind === 'video') fe = x.framesEncoded || 0; }); } catch (e) { /* stats indisponibles */ }
    noenc = !black && fe === 0 && pc.connectionState === 'connected' ? noenc + 1 : 0;
    if (n % 2 === 0 || black) send({ type: 'diag', has, w: probeV.videoWidth || 0, h: probeV.videoHeight || 0, lum: Math.round(lum), src: cfg.srcKind, fe });
    // fenêtre du jeu muette ou noire : l'écran entier (l'app principale choisit l'écran)
    if (dark >= 5 && cfg.srcKind === 'window' && !triedScreen) { triedScreen = true; log('noimage', has ? 'noire' : 'absente'); }
    // toujours noir en filmant l'écran : jeu en « Plein écran » (le joueur est prévenu une fois)
    if (dark >= 8 && cfg.srcKind === 'screen' && !warned) { warned = true; log('stillblack', ''); send({ type: 'black', still: true }); }
    // image présente mais rien d'encodé : on repart sans H.264
    if (noenc >= 6 && !triedVp8) { triedVp8 = true; noH264 = true; send({ type: 'codec', h264: false }); start(cfg.audio, cfg.mic); }
  }, 1000);
}
// change la source filmée sans couper la liaison (même émetteur, nouvelle piste)
async function switchSource(id) {
  if (!pc || !sender) return;
  cfg.sourceId = id;
  cfg.srcKind = String(id).startsWith('window') ? 'window' : 'screen';
  let s;
  try {
    s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: id, maxWidth: cfg.w || 1920, maxHeight: cfg.h || 1080, maxFrameRate: cfg.fps || 30 } } });
  } catch (e) { send({ type: 'source', kind: cfg.srcKind, ok: false, why: e.message }); return; }
  const nt = s.getVideoTracks()[0];
  try { nt.contentHint = 'detail'; } catch (e) { /* ancien Chromium */ }
  const old = stream.getVideoTracks()[0];
  await sender.replaceTrack(nt);
  if (old) { stream.removeTrack(old); old.stop(); }
  stream.addTrack(nt);
  send({ type: 'source', kind: cfg.srcKind, ok: true });
  watchImage();
}

async function start(audio, mic) {
  stop('restart');
  let cap;
  try { cap = await capture(audio, mic); } catch (e) { log('error', 'capture : ' + e.message); return; }
  stream = cap.s;
  pc = new RTCPeerConnection(window.POV_RTC);
  dc = pc.createDataChannel('info', { ordered: true });
  dc.onopen = () => { send({ type: 'audio', on: !!stream.getAudioTracks().length, why: cap.why, sys: cap.sys, mic: cap.mic, micWhy: cap.micWhy }); stats(); };
  dc.onmessage = e => { try { const m = JSON.parse(e.data); if (m.type === 'quality') setQuality(m.level); } catch (x) { /* ignoré */ } };
  const vt = stream.getVideoTracks()[0];
  try { vt.contentHint = 'detail'; } catch (e) { /* ancien Chromium */ }
  const tr = pc.addTransceiver(vt, { direction: 'sendonly', streams: [stream] });
  sender = tr.sender;
  preferH264(tr);
  const at = stream.getAudioTracks()[0];
  if (at) { try { at.contentHint = 'music'; } catch (e) { /* ignoré */ } pc.addTransceiver(at, { direction: 'sendonly', streams: [stream] }); }
  pc.onicecandidate = e => { if (e.candidate) window.pov.signal('ice', Object.assign(e.candidate.toJSON(), { v: cfg.viewer || 'mac' })); };
  pc.onconnectionstatechange = () => log(pc ? pc.connectionState : 'closed');
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  await setQuality(level);
  window.pov.signal('offer', { type: pc.localDescription.type, sdp: pc.localDescription.sdp, v: cfg.viewer || 'mac' });
  statT = setInterval(stats, 3000);
  watchImage();
  log('offering', cap.why ? 'son : ' + cap.why : '');
}

window.pov.onInit(c => { cfg = Object.assign({}, c); });
window.pov.onGame && window.pov.onGame(g => send({ type: 'clock', t: g.t, at: Date.now() }));
const forOther = m => ['answer', 'ice'].includes(m.kind) && ((m.data && m.data.v) || 'mac') !== (cfg.viewer || 'mac');
window.pov.onSignal(async m => {
  try {
    if (forOther(m)) return; // réponse d'un spectateur qui n'a plus la main (1.6.86)
    if (m.kind === 'watch') {
      cfg.viewer = String((m.data && m.data.v) || 'mac');
      if (m.sourceId) { cfg.sourceId = m.sourceId; cfg.srcKind = m.srcKind || (String(m.sourceId).startsWith('window') ? 'window' : 'screen'); }
      cfg.audio = !!m.audio; cfg.mic = !!m.mic; cfg.forceBlack = !!m.forceBlack;
      triedScreen = false; triedVp8 = false; warned = false;
      level = m.data && m.data.q === 'low' ? 'low' : 'high';
      await start(cfg.audio, cfg.mic);
    } else if (m.kind === 'sound') { // le joueur change le son ou le micro pendant que son coach regarde : l'envoi repart
      cfg.audio = !!m.audio; cfg.mic = !!m.mic;
      if (pc) await start(cfg.audio, cfg.mic);
    } else if (m.kind === 'source' && m.sourceId) {
      await switchSource(m.sourceId);
    } else if (m.kind === 'answer' && pc) {
      await pc.setRemoteDescription({ type: m.data.type, sdp: tuneSdp(m.data.sdp) });
      for (const c of pending) await pc.addIceCandidate(c).catch(() => {});
      pending = [];
    } else if (m.kind === 'ice' && m.data) {
      if (pc && pc.remoteDescription) await pc.addIceCandidate(m.data).catch(() => {});
      else pending.push(m.data);
    } else if (m.kind === 'bye' || m.kind === 'stop') stop(m.kind);
  } catch (e) { log('error', e.message); }
});
