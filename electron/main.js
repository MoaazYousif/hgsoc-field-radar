'use strict';
/*
 * High-Grade Serous Ovarian Cancer (HGSOC) Field Radar v2 — native Windows window (Electron shell).
 * The existing local server runs in-process on 127.0.0.1 only (ephemeral
 * port); the window loads that local UI. No Console, no external browser
 * for the UI. App data traffic stays restricted to Europe PMC +
 * ClinicalTrials.gov + OpenAlex (enforced in src/server.js); the one added outbound
 * exception is electron-updater checking GitHub Releases for updates.
 */
const { app, BrowserWindow, shell, ipcMain, Notification } = require('electron');
const path = require('path');
const { startServer } = require('../src/server.js');

let win = null;
let local = null;

function sendUpdateStatus(payload) {
  if (win && !win.isDestroyed()) win.webContents.send('update-status', payload);
}

function setupAutoUpdate() {
  let autoUpdater;
  try { ({ autoUpdater } = require('electron-updater')); }
  catch { return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => sendUpdateStatus({ state: 'checking' }));
  autoUpdater.on('update-available', info => sendUpdateStatus({ state: 'available', version: info.version }));
  autoUpdater.on('update-not-available', () => sendUpdateStatus({ state: 'none' }));
  autoUpdater.on('download-progress', p => sendUpdateStatus({ state: 'downloading', percent: p.percent }));
  autoUpdater.on('update-downloaded', info => {
    sendUpdateStatus({ state: 'ready', version: info.version });
    // Native OS notification (respects Windows notification settings).
    try {
      if (Notification.isSupported()) {
        const note = new Notification({
          title: 'HGSOC Field Radar update ready',
          body: `Version ${info.version} has been downloaded (you are on ${app.getVersion()}). Open the app and choose "Restart and install" to update.`,
        });
        note.on('click', () => {
          if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
        });
        note.show();
      }
    } catch { /* notification is best-effort; in-app banner still shows */ }
  });
  autoUpdater.on('error', () => sendUpdateStatus({ state: 'error' }));
  ipcMain.on('update-check', () => { autoUpdater.checkForUpdates().catch(() => sendUpdateStatus({ state: 'error' })); });
  ipcMain.on('update-install', () => { autoUpdater.quitAndInstall(); });
  // Check shortly after launch; failures are silent apart from status text.
  setTimeout(() => { autoUpdater.checkForUpdates().catch(() => {}); }, 4000);
}

async function createWindow() {
  local = await startServer({ port: 0 }); // ephemeral loopback port
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 900, minHeight: 600,
    title: 'High-Grade Serous Ovarian Cancer (HGSOC) Field Radar',
    autoHideMenuBar: true,
    backgroundColor: '#0f1420',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  const localOrigin = new URL(local.url).origin;
  // External source links open in the system browser; window stays local.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url) && new URL(url).origin !== localOrigin) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (new URL(url).origin !== localOrigin) { e.preventDefault(); shell.openExternal(url); }
  });
  win.on('closed', () => { win = null; });
  await win.loadURL(local.url);
  setupAutoUpdate();
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.whenReady().then(createWindow).catch(err => {
    console.error(err);
    app.quit();
  });
  app.on('window-all-closed', async () => {
    if (local) { try { await local.close(); } catch { /* already closed */ } }
    app.quit();
  });
}
