// Émetteur caché, chez le joueur (1.6.77) : filme la fenêtre du jeu (sinon l'écran) quand son coach demande à voir,
// et l'envoie en direct à l'app du coach. 1280 × 720 au plus, 30 images/s, 2,5 Mbit/s : léger pour le jeu.
let cfg = null, pc = null, stream = null, pending = [];
const log = (s, d) => window.pov.state(s, d);

function stop(reason) {
  if (pc) { try { pc.close(); } catch (e) { /* déjà fermée */ } }
  pc = null;
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = null;
  pending = [];
  log('idle', reason || '');
}

async function start() {
  stop('restart');
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: cfg.sourceId, maxWidth: cfg.w || 1280, maxHeight: cfg.h || 720, maxFrameRate: cfg.fps || 30 } }
    });
  } catch (e) { log('error', 'capture : ' + e.message); return; }
  pc = new RTCPeerConnection(window.POV_RTC);
  const track = stream.getVideoTracks()[0];
  try { track.contentHint = 'motion'; } catch (e) { /* ancien Chromium */ }
  const sender = pc.addTrack(track, stream);
  pc.onicecandidate = e => { if (e.candidate) window.pov.signal('ice', e.candidate.toJSON()); };
  pc.onconnectionstatechange = () => log(pc ? pc.connectionState : 'closed');
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  // débit plafonné : le jeu garde la main sur la connexion du joueur
  try { const p = sender.getParameters(); p.encodings = [Object.assign({}, (p.encodings || [])[0], { maxBitrate: cfg.bps || 2500000, maxFramerate: cfg.fps || 30 })]; await sender.setParameters(p); } catch (e) { /* débit par défaut */ }
  window.pov.signal('offer', { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
  log('offering');
}

window.pov.onInit(c => { cfg = c; });
window.pov.onSignal(async m => {
  try {
    if (m.kind === 'watch') { if (m.sourceId) cfg = Object.assign({}, cfg, { sourceId: m.sourceId }); await start(); }
    else if (m.kind === 'answer' && pc) {
      await pc.setRemoteDescription(m.data);
      for (const c of pending) await pc.addIceCandidate(c).catch(() => {});
      pending = [];
    } else if (m.kind === 'ice' && m.data) {
      if (pc && pc.remoteDescription) await pc.addIceCandidate(m.data).catch(() => {});
      else pending.push(m.data);
    } else if (m.kind === 'bye' || m.kind === 'stop') stop(m.kind);
  } catch (e) { log('error', e.message); }
});
