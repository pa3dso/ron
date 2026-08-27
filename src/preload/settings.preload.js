'use strict';

// Sandboxed preload -> geen lokale requires; kanaalnamen inline (spiegel van src/main/ipc.js).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // ophalen
  getConfig: () => ipcRenderer.invoke('config:get'),
  listFonts: () => ipcRenderer.invoke('fonts:list'),
  listDisplays: () => ipcRenderer.invoke('displays:list'),

  // wijzigen
  setConfig: (scope, patch) => ipcRenderer.invoke('config:set', { scope, patch }),
  setSecret: (key, value) => ipcRenderer.invoke('secret:set', { key, value }),
  hasSecret: (key) => ipcRenderer.invoke('secret:has', key),
  exportConfig: () => ipcRenderer.invoke('config:export'),
  importConfig: () => ipcRenderer.invoke('config:import'),

  // acties
  toggleTicker: () => ipcRenderer.invoke('ticker:toggle'),
  getTickerState: () => ipcRenderer.invoke('ticker:state'),
  refreshSources: () => ipcRenderer.invoke('sources:refresh'),
  testSource: (source) => ipcRenderer.invoke('source:test', source),
  openPicker: (url, existing) => ipcRenderer.invoke('picker:open', { url, existing }),
  openExternal: (url) => ipcRenderer.invoke('util:openExternal', url),
  openLog: () => ipcRenderer.invoke('log:open'),
  logPath: () => ipcRenderer.invoke('log:path'),
  pickLogo: () => ipcRenderer.invoke('logo:pick'),

  // events
  onConfigChanged: (cb) => ipcRenderer.on('config:changed', (_e, cfg) => cb(cfg)),
  onStatus: (cb) => ipcRenderer.on('status:update', (_e, status) => cb(status)),
});
