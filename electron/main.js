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
const fs = require('fs');
const path = require('path');
const { startServer } = require('../src/server.js');

/* Windows toast notifications are attributed to the app's AppUserModelID.
   It must match the identity electron-builder/NSIS installs (build.appId
   in package.json, also stamped on the Start-menu shortcut), otherwise
   Windows silently drops toasts from an unregistered identity — the
   in-app banner still shows, which is exactly the v2.1.2->v2.1.4 field
   report. Set it before anything else, on Windows only. */
const APP_USER_MODEL_ID = 'com.moaazyousif.hgsoc-field-radar';
if (process.platform === 'win32') app.setAppUserModelId(APP_USER_MODEL_ID);

let win = null;
let local = null;
const notifiedThisSession = new Set(); // "version:state" — once per version/state per launch

/* Local diagnostic log (updater + notification events only, no personal
   data) so a missing toast can be diagnosed after the fact. */
function logEvent(event, detail) {
  try {
    const dir = app.getPath('userData');
    fs.mkdirSync(dir, { recursive: true });
    const line = `${new Date().toISOString()} ${event}${detail ? ' ' + detail : ''}\n`;
    fs.appendFileSync(path.join(dir, 'update.log'), line);
  } catch { /* logging is best-effort */ }
}

function sendUpdateStatus(payload) {
  if (win && !win.isDestroyed()) win.webContents.send('update-status', payload);
}

function focusWindow() {
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
}

/* Icon shipped as an extraResource (resources/icon.png in the installed
   app); in dev it lives in build/. Omit the icon rather than pass a
   broken path, which can also suppress a toast. */
function notificationIcon() {
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, 'icon.png') : null,
    path.join(__dirname, '..', 'build', 'icon.png'),
  ].filter(Boolean);
  for (const candidate of candidates) {
    try { if (fs.existsSync(candidate)) return candidate; } catch { /* keep looking */ }
  }
  return undefined;
}

/* Show one native notification. Returns true if it was handed to the OS.
   Note: Windows Focus Assist / per-app notification settings can still
   suppress the toast — no app code can override those. */
function showNotification(title, body) {
  try {
    if (!Notification.isSupported()) {
      logEvent('notification-unsupported', title);
      return false;
    }
    const options = { title, body, silent: false, urgency: 'normal', timeoutType: 'default' };
    const icon = notificationIcon();
    if (icon) options.icon = icon;
    const note = new Notification(options);
    note.on('click', focusWindow);
    note.on('failed', (_e, error) => logEvent('notification-failed', String(error || '')));
    note.show();
    logEvent('notification-shown', title);
    return true;
  } catch (err) {
    logEvent('notification-error', String((err && err.message) || err));
    return false;
  }
}

function notifyUpdateOnce(version, state) {
  const key = `${version}:${state}`;
  if (notifiedThisSession.has(key)) return;
  notifiedThisSession.add(key);
  if (state === 'available') {
    showNotification(
      'HGSOC Field Radar update available',
      `Version ${version} is available (you are on ${app.getVersion()}). It is downloading in the background; open the app to follow progress.`
    );
  } else if (state === 'ready') {
    showNotification(
      'HGSOC Field Radar update ready',
      `Version ${version} has been downloaded (you are on ${app.getVersion()}). Open the app and choose "Restart and install" to update.`
    );
  }
}

function setupAutoUpdate() {
  let autoUpdater;
  try { ({ autoUpdater } = require('electron-updater')); }
  catch { logEvent('updater-unavailable'); return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => {
    logEvent('checking-for-update');
    sendUpdateStatus({ state: 'checking', checkedAt: Date.now() });
  });
  autoUpdater.on('update-available', info => {
    logEvent('update-available', info.version);
    sendUpdateStatus({ state: 'available', version: info.version, checkedAt: Date.now() });
    notifyUpdateOnce(info.version, 'available');
  });
  autoUpdater.on('update-not-available', () => {
    logEvent('update-not-available', app.getVersion());
    sendUpdateStatus({ state: 'none', checkedAt: Date.now() });
  });
  autoUpdater.on('download-progress', p => sendUpdateStatus({ state: 'downloading', percent: p.percent }));
  autoUpdater.on('update-downloaded', info => {
    logEvent('update-downloaded', info.version);
    sendUpdateStatus({ state: 'ready', version: info.version, checkedAt: Date.now() });
    notifyUpdateOnce(info.version, 'ready');
  });
  autoUpdater.on('error', err => {
    logEvent('updater-error', String((err && err.message) || err || ''));
    sendUpdateStatus({ state: 'error', checkedAt: Date.now() });
  });
  ipcMain.on('update-check', () => { autoUpdater.checkForUpdates().catch(() => sendUpdateStatus({ state: 'error', checkedAt: Date.now() })); });
  ipcMain.on('update-install', () => { logEvent('update-install-requested'); autoUpdater.quitAndInstall(); });
  // Check shortly after launch; failures are silent apart from status text.
  setTimeout(() => { autoUpdater.checkForUpdates().catch(() => {}); }, 4000);
}

/* Registered outside setupAutoUpdate so the test button works even if the
   updater module fails to load. */
ipcMain.on('test-notification', () => {
  const supported = (() => { try { return Notification.isSupported(); } catch { return false; } })();
  const shown = showNotification(
    'HGSOC Field Radar test notification',
    'If you can read this, Windows notifications are working for this app. Update alerts will appear the same way.'
  );
  logEvent('test-notification', `supported=${supported} shown=${shown}`);
  sendUpdateStatus({ state: 'test-notification', supported, shown });
});

async function createWindow() {
  local = await startServer({ port: 0 }); // ephemeral loopback port
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 900, minHeight: 600,
    title: 'High-Grade Serous Ovarian Cancer (HGSOC) Field Radar',
    autoHideMenuBar: true,
    backgroundColor: '#0f1420',
    icon: notificationIcon(),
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
  app.on('second-instance', focusWindow);
  app.whenReady().then(createWindow).catch(err => {
    console.error(err);
    app.quit();
  });
  app.on('window-all-closed', async () => {
    if (local) { try { await local.close(); } catch { /* already closed */ } }
    app.quit();
  });
}
