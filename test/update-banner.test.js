'use strict';
/* Simulated updater-event tests for the in-app update banner.
   Run: node --test test/update-banner.test.js */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

function harness(initialState) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui.html'), 'utf8');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const bannerScript = scripts[scripts.length - 1];
  const els = {};
  const el = id => els[id] || (els[id] = {
    id, innerHTML: '', textContent: '', disabled: false,
    style: {}, onclick: null,
  });
  let statusCb = null;
  const posts = [];
  const window = {
    radarUpdate: {
      check() {}, install() { window.__installed = true; },
      onStatus(cb) { statusCb = cb; },
    },
  };
  const document = { getElementById: el };
  const fetch = async (url, opts) => {
    if (opts && opts.method === 'POST') { posts.push(JSON.parse(opts.body)); return { json: async () => ({}) }; }
    return { json: async () => initialState || {} };
  };
  new Function('window', 'document', 'fetch', bannerScript)(window, document, fetch);
  return { els, el, window, posts, emit: m => statusCb(m) };
}
const tick = () => new Promise(r => setTimeout(r, 20));

test('banner shows on update available, with current vs new version', async () => {
  const h = harness({});
  await tick();
  h.emit({ state: 'available', version: '2.2.0' });
  assert.strictEqual(h.el('updateBanner').style.display, 'flex');
  assert.ok(h.el('updateBannerText').innerHTML.includes('v2.2.0'));
  assert.ok(h.el('updateBannerText').innerHTML.includes('v2.1.3'));
  assert.strictEqual(h.el('updateBannerInstallBtn').style.display, 'none');
});

test('banner shows again when ready, with install button', async () => {
  const h = harness({});
  await tick();
  h.emit({ state: 'available', version: '2.2.0' });
  h.el('updateBannerDismissBtn').onclick();
  assert.strictEqual(h.el('updateBanner').style.display, 'none');
  assert.deepStrictEqual(h.posts[0].dismissedUpdate, { version: '2.2.0', state: 'available' });
  h.emit({ state: 'ready', version: '2.2.0' });
  assert.strictEqual(h.el('updateBanner').style.display, 'flex');
  assert.ok(h.el('updateBannerText').innerHTML.includes('is ready'));
  assert.strictEqual(h.el('updateBannerInstallBtn').style.display, '');
  h.el('updateBannerInstallBtn').onclick();
  assert.strictEqual(h.window.__installed, true);
});

test('dismissed version/state does not nag on later launches', async () => {
  const h = harness({ dismissedUpdate: { version: '2.2.0', state: 'ready' } });
  await tick();
  h.emit({ state: 'ready', version: '2.2.0' });
  assert.strictEqual(h.el('updateBanner').style.display, 'none');
  // A newer version still notifies.
  h.emit({ state: 'available', version: '2.3.0' });
  assert.strictEqual(h.el('updateBanner').style.display, 'flex');
  assert.ok(h.el('updateBannerText').innerHTML.includes('v2.3.0'));
});
