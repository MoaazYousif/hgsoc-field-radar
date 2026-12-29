'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('radarUpdate', {
  check: () => ipcRenderer.send('update-check'),
  install: () => ipcRenderer.send('update-install'),
  onStatus: cb => ipcRenderer.on('update-status', (_e, payload) => cb(payload)),
});
