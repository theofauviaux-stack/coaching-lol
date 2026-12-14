// Pont des fenêtres « écran du joueur en direct » avec le processus principal :
// côté joueur, l'émetteur caché (renderer/pov-send.html) ; côté coach, la fenêtre « Écrans en direct »
// (renderer/pov-view.html), qui sert aussi à revoir les directs enregistrés (multi-écrans) ; et la fenêtre cachée
// du transfert direct des enregistrements (renderer/vod-xfer.html, 1.6.78).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pov', {
  onInit: cb => ipcRenderer.on('pov:init', (e, v) => cb(v)),
  onSignal: cb => ipcRenderer.on('pov:signal', (e, m) => cb(m)),
  onGame: cb => ipcRenderer.on('pov:game', (e, g) => cb(g)),
  onPlayers: cb => ipcRenderer.on('pov:players', (e, v) => cb(v)),
  onFocus: cb => ipcRenderer.on('pov:focus', (e, v) => cb(v)),
  onNotes: cb => ipcRenderer.on('pov:notes', (e, v) => cb(v)),
  signal: (kind, data, playerId) => ipcRenderer.send('pov:out', { kind: String(kind), data, playerId: playerId == null ? undefined : String(playerId) }),
  state: (s, detail, playerId) => ipcRenderer.send('pov:state', { s: String(s), detail: detail || '', playerId: playerId == null ? undefined : String(playerId) }),
  close: playerId => ipcRenderer.send('pov:close-tile', String(playerId)),
  note: n => ipcRenderer.invoke('pov:note', n),
  recStart: o => ipcRenderer.invoke('pov:rec-start', o),
  recPart: o => ipcRenderer.invoke('pov:rec-part', o),
  recChunk: (part, buf) => ipcRenderer.send('pov:rec-chunk', { part, buf }),
  recEnd: part => ipcRenderer.invoke('pov:rec-end', part),
  recClock: o => ipcRenderer.send('pov:rec-clock', o),
  recStop: o => ipcRenderer.invoke('pov:rec-stop', o),
  openFolder: id => ipcRenderer.invoke('pov:folder', id),
  vodLoad: id => ipcRenderer.invoke('pov:vod-load', id),
  // transfert direct (fenêtre cachée)
  onXfer: cb => ipcRenderer.on('vod:xfer', (e, m) => cb(m)),
  xferOut: m => ipcRenderer.send('vod:out', m),
  xferChunk: (name, buf) => ipcRenderer.send('vod:chunk', { name, buf }),
  xferRead: (name, pos, len) => ipcRenderer.invoke('vod:read', { name, pos, len })
});
