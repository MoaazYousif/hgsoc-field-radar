'use strict';
/* Hybrid GUI + notification wiring tests (static + simulated palette filter).
   Run: node --test test/gui.test.js */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const ui = fs.readFileSync(path.join(root, 'src/ui.html'), 'utf8');
const main = fs.readFileSync(path.join(root, 'electron/main.js'), 'utf8');
const preload = fs.readFileSync(path.join(root, 'electron/preload.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('version is 2.2.0 everywhere', () => {
  assert.strictEqual(pkg.version, '2.2.0');
  assert.ok(ui.includes('v2.2.0'));
  assert.ok(fs.readFileSync(path.join(root, 'src/server.js'), 'utf8').includes("VERSION = '2.2.0'"));
});

test('hybrid GUI: tokens, light theme, table, detail panel, palette', () => {
  for (const needle of ['html[data-theme="light"]', 'paper-table', 'detail-panel',
    'palette-backdrop', 'nav-badge', 'status-dot', 'score-badge', 'break-track',
    "k==='k'", 'prefers-color-scheme', 'radarTheme', 'radarViewMode',
    'Citations/yr', 'setTableSort', 'closeDetail'])
    assert.ok(ui.includes(needle), 'missing ' + needle);
  assert.ok(!/[\u0600-\u06FF]/.test(ui), 'UI must stay fully English');
});

test('palette filter logic narrows entries', () => {
  const entries = [
    { kind: 'View', label: 'Top Signals' },
    { kind: 'gene', label: 'BRCA1 (10 items)' },
    { kind: 'Action', label: 'Toggle light / dark theme' },
  ];
  const filter = q => entries.filter(e => (e.kind + ' ' + e.label).toLowerCase().includes(q));
  assert.strictEqual(filter('brca').length, 1);
  assert.strictEqual(filter('theme')[0].kind, 'Action');
  assert.ok(ui.includes('function filterPalette'));
});

test('table sorting modes include citations', () => {
  assert.ok(ui.includes('value="citations"'));
  assert.ok(ui.includes("sortMode==='citations'"));
});

test('windows notification identity matches appId and icon is packaged', () => {
  assert.ok(main.includes("app.setAppUserModelId(APP_USER_MODEL_ID)"));
  assert.ok(main.includes(`const APP_USER_MODEL_ID = '${pkg.build.appId}'`));
  assert.ok(main.includes("notifyUpdateOnce(info.version, 'available')"));
  assert.ok(main.includes("notifyUpdateOnce(info.version, 'ready')"));
  assert.ok(main.includes('Notification.isSupported()'));
  assert.ok(main.includes("'test-notification'"));
  assert.ok(main.includes('update.log'));
  assert.deepStrictEqual(pkg.build.extraResources, [{ from: 'build/icon.png', to: 'icon.png' }]);
  assert.ok(preload.includes('testNotification'));
  assert.ok(ui.includes('Send test notification'));
  assert.ok(ui.includes('Windows Settings'));
});
