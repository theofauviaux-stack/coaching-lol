// Pont des fenêtres « écran du joueur en direct » (1.6.77) avec le processus principal :
// côté joueur, l'émetteur caché (renderer/pov-send.html) ; côté coach, la fenêtre de visionnage (renderer/pov-view.html).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pov', {
  onInit: cb => ipcRenderer.on('pov:init', (e, v) => cb(v)),
  onSignal: cb => ipcRenderer.on('pov:signal', (e, m) => cb(m)),
  signal: (kind, data) => ipcRenderer.send('pov:out', { kind: String(kind), data }),
  state: (s, detail) => ipcRenderer.send('pov:state', { s: String(s), detail: detail || '' })
});
