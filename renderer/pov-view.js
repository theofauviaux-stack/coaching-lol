// Fenêtre de visionnage, chez le coach (1.6.77) : reçoit l'écran du joueur en direct (WebRTC), sans le son.
let cut = false; // le joueur a coupé le partage
let pc = null, pending = [], idleT = null, frames = 0;
const $ = id => document.getElementById(id);
const say = (t, s) => { $('msg').innerHTML = t ? `<div><b>${t}</b>${s || ''}</div>` : ''; };
const live = on => $('live').classList.toggle('off', !on);

function newPc() {
  if (pc) { try { pc.close(); } catch (e) { /* déjà fermée */ } }
  pc = new RTCPeerConnection(window.POV_RTC);
  pc.onicecandidate = e => { if (e.candidate) window.pov.signal('ice', e.candidate.toJSON()); };
  pc.ontrack = e => { $('v').srcObject = e.streams[0] || new MediaStream([e.track]); };
  pc.onconnectionstatechange = () => {
    const s = pc.connectionState;
    window.pov.state(s);
    if (s === 'connected') { live(true); say(''); }
    if (s === 'failed') { live(false); say('L\'image ne passe pas.', 'Vos deux réseaux ne se laissent pas joindre directement (box très fermée, partage 4G…). Réessaie plus tard ou depuis une autre connexion.'); }
    if (s === 'disconnected') { live(false); say('Connexion perdue…', 'Elle reprend toute seule si le réseau revient.'); }
  };
}

window.pov.onInit(c => {
  $('who').textContent = c.name || 'Joueur';
  $('info').textContent = c.sub || '';
  if (c.icon) { $('ico').src = c.icon; $('ico').hidden = false; }
  document.title = 'Écran de ' + (c.name || 'ton joueur');
  // son app ne répond pas (hors ligne, ancienne version) : on le dit au lieu d'attendre sans fin
  setTimeout(() => { if (!pc && !cut) say('Son app ne répond pas pour l\'instant.', 'Elle doit être ouverte et à jour (1.6.77 ou plus). La demande reste valable : l\'image arrivera ici dès qu\'elle répond.'); }, 30000);
});
window.pov.onSignal(async m => {
  try {
    if (m.kind === 'offer') {
      newPc();
      await pc.setRemoteDescription(m.data);
      const a = await pc.createAnswer();
      await pc.setLocalDescription(a);
      window.pov.signal('answer', { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
      for (const c of pending) await pc.addIceCandidate(c).catch(() => {});
      pending = [];
      say('Connexion à son écran…', 'Image reçue dans quelques secondes.');
    } else if (m.kind === 'ice' && m.data) {
      if (pc && pc.remoteDescription) await pc.addIceCandidate(m.data).catch(() => {});
      else pending.push(m.data);
    } else if (m.kind === 'state' && m.data) {
      const s = m.data.s;
      if (s === 'ended' && cut) return; // il avait déjà coupé : on garde ce message
      if (s === 'stopped') { cut = true; live(false); say('Le joueur a coupé le partage.', 'Il peut le remettre depuis sa page Séances ; son écran reviendra alors dans « En direct ».'); if (pc) pc.close(); }
      if (s === 'ended') { live(false); say('Partie terminée.', 'Son écran reviendra dans « En direct » à sa prochaine partie personnalisée.'); if (pc) pc.close(); }
      if (s === 'noperm') { live(false); say('Son Mac ne laisse pas encore filmer l\'écran.', 'Il doit autoriser Coaching LoL dans Réglages Système › Confidentialité et sécurité › Enregistrement de l\'écran, puis relancer l\'app.'); }
    }
  } catch (e) { window.pov.state('error', e.message); }
});
// images reçues (pour les tests et l'état « en direct »)
setInterval(() => { const v = $('v'); if (v.videoWidth) window.pov.state('frames', JSON.stringify({ w: v.videoWidth, h: v.videoHeight, t: v.currentTime })); }, 2000);
$('fs').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
document.addEventListener('mousemove', () => { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.add('idle'), 2500); });
