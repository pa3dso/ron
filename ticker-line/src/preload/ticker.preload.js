'use strict';

// Sandboxed preload -> geen lokale requires; kanaalnamen inline (spiegel van src/main/ipc.js).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ticker', {
  onItems: (cb) => ipcRenderer.on('ticker:setItems', (_e, items) => cb(items)),
  onStyle: (cb) => ipcRenderer.on('ticker:setStyle', (_e, style) => cb(style)),
  onEnabled: (cb) => ipcRenderer.on('ticker:setEnabled', (_e, on) => cb(on)),
});
