// Pont de la note affichée à côté du jeu pendant un exercice (fenêtre sans clic, toujours devant).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('overlay', {
  onState: cb => ipcRenderer.on('overlay:state', (e, v) => cb(v))
});
