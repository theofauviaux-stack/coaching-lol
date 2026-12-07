// Pont de la note affichée à côté du jeu pendant un exercice (fenêtre sans clic, toujours devant).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('overlay', {
  onState: cb => ipcRenderer.on('overlay:state', (e, v) => cb(v)),
  onZoom: cb => ipcRenderer.on('overlay:zoom', (e, v) => cb(Number(v) || 1)),
  onCalib: cb => ipcRenderer.on('overlay:calib', (e, v) => cb(!!v)),
  calib: a => ipcRenderer.send('overlay:calib', String(a || ''))
});
