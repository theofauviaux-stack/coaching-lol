// Fenêtre cachée du transfert direct d'une partie enregistrée (1.6.78), d'un ordinateur à l'autre (canal de données
// WebRTC). Chez le coach, elle lit les vidéos par morceaux et les envoie ; chez le joueur, elle les reçoit et les
// passe à l'app, qui les écrit sur le disque et vérifie leur empreinte à la fin. Le serveur ne voit jamais les vidéos.
const P = window.pov;
const PIECE = 64 * 1024, READ = 1024 * 1024, HIGH = 8 * 1024 * 1024;
let cfg = null, pc = null, dc = null, pending = [];
const out = (kind, data) => P.xferOut({ kind, data });
function newPc() {
  pc = new RTCPeerConnection(window.POV_RTC);
  pc.onicecandidate = e => { if (e.candidate) out('ice', e.candidate.toJSON()); };
  pc.onconnectionstatechange = () => { out('state', { s: pc.connectionState }); };
}
async function addIce(c) { if (pc && pc.remoteDescription) await pc.addIceCandidate(c).catch(() => {}); else pending.push(c); }
async function flush() { for (const c of pending) await pc.addIceCandidate(c).catch(() => {}); pending = []; }
const drained = () => new Promise(r => { if (dc.bufferedAmount < HIGH) return r(); dc.onbufferedamountlow = () => { dc.onbufferedamountlow = null; r(); }; });

// ---- coach : envoi
async function pump() {
  try {
    let sent = 0, lastT = 0;
    for (const f of cfg.files) {
      let pos = Math.min(f.from || 0, f.size);
      if (pos >= f.size) continue;
      dc.send(JSON.stringify({ type: 'file', name: f.name, size: f.size, from: pos }));
      while (pos < f.size) {
        const buf = await P.xferRead(f.name, pos, Math.min(READ, f.size - pos));
        if (!buf || !buf.byteLength) throw new Error('lecture impossible : ' + f.name);
        const u = new Uint8Array(buf);
        for (let o = 0; o < u.length; o += PIECE) {
          await drained();
          if (dc.readyState !== 'open') throw new Error('liaison coupée');
          dc.send(u.subarray(o, o + PIECE));
        }
        pos += u.length; sent += u.length;
        if (performance.now() - lastT > 1000) { lastT = performance.now(); out('progress', { name: f.name, pos, sent }); }
      }
      dc.send(JSON.stringify({ type: 'end', name: f.name }));
    }
    dc.send(JSON.stringify({ type: 'done' }));
    out('progress', { sent, done: true });
  } catch (e) { out('error', { message: e.message }); }
}
async function startSend() {
  newPc();
  dc = pc.createDataChannel('vod', { ordered: true });
  dc.binaryType = 'arraybuffer';
  dc.bufferedAmountLowThreshold = 1024 * 1024;
  dc.onopen = pump;
  dc.onmessage = e => { try { const m = JSON.parse(e.data); out('reply', m); } catch (x) { /* ignoré */ } };
  await pc.setLocalDescription(await pc.createOffer());
  out('offer', { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
}

// ---- joueur : réception
async function onOffer(desc) {
  newPc();
  pc.ondatachannel = e => {
    dc = e.channel;
    dc.binaryType = 'arraybuffer';
    dc.onmessage = ev => {
      if (typeof ev.data === 'string') P.xferChunk('#ctl', ev.data);
      else P.xferChunk('', ev.data);
    };
  };
  await pc.setRemoteDescription(desc);
  await pc.setLocalDescription(await pc.createAnswer());
  out('answer', { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
  await flush();
}

P.onXfer(async m => {
  try {
    if (m.type === 'init') { cfg = m; if (cfg.role === 'send') await startSend(); }
    else if (m.type === 'answer' && pc) { await pc.setRemoteDescription(m.data); await flush(); }
    else if (m.type === 'offer') await onOffer(m.data);
    else if (m.type === 'ice' && m.data) await addIce(m.data);
    else if (m.type === 'tell' && dc && dc.readyState === 'open') dc.send(JSON.stringify(m.data));
    else if (m.type === 'close') { try { if (pc) pc.close(); } catch (e) { /* déjà fermée */ } }
  } catch (e) { out('error', { message: e.message }); }
});
