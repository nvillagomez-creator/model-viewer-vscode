'use strict';
// EXP3 (wave18, 18 Nov 2026): the CONV6 pattern and the SPON1 panel order in this listing. No network, no browser.
// - the Pro panel (module 2026-11-20.conv8b): GitHub Sponsors first (/gh/ link, panel tag), the card button second,
//   See details third; the maker note with the local count of opened files;
// - the wiring: noteOpen when the viewer opens a file, the pick marks, the row CSS with the marks, the product name.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const IDX = require('../src/license/index.js');
const R = require('../src/license/reach1.js');
const LISTING = '3d';
const PRODUCT = 'STL Viewer';
const src = (f) => fs.readFileSync(path.join(root, f), 'utf8');

function fake(answer) {
  const log = { modal: [], opened: [] };
  const g = new Map();
  const vscode = {
    Uri: { parse: (s) => ({ toString: () => s }) },
    env: { openExternal: async (u) => { log.opened.push(String(u)); return true; }, language: 'en', uriScheme: 'vscode', appName: 'Visual Studio Code' },
    window: {
      showInformationMessage: async (msg, ...rest) => { if (rest[0] && rest[0].modal) { log.modal.push({ msg, detail: rest[0].detail, buttons: rest.slice(1) }); return answer; } return undefined; },
      showWarningMessage: async () => undefined, showErrorMessage: async () => undefined, showQuickPick: async () => undefined, showInputBox: async () => undefined,
      onDidChangeWindowState: () => ({ dispose() {} }),
    },
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => undefined },
    extensions: { all: [] },
    workspace: { getConfiguration: () => ({ get: () => undefined }) },
    authentication: { getSession: async () => undefined },
  };
  const context = { subscriptions: [], extension: { id: 'zovo.test', packageJSON: { version: '9.9.9' } },
    globalState: { get: (k) => g.get(k), update: async (k, v) => { g.set(k, v); } },
    secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} } };
  return { vscode, context, log };
}
const stub = () => ({ id: 'github-sponsors', ready: Promise.resolve(), isPro: () => false, unlock: async () => ({ pro: false }), refresh: async () => false, remove: async () => {}, state: () => null, onDidChange: () => ({ dispose() {} }) });
const mk = (f) => IDX.createLicense({ vscode: f.vscode, context: f.context, sku: LISTING + '-pro', name: 'Zovo', product: PRODUCT, commandPrefix: 'x', rails: [stub()], sharedFile: '', returnDelayMs: 0 });
const uri = (p) => ({ scheme: 'file', path: p, fsPath: p, toString: () => 'file://' + p });

test('exp3: module 2026-11-20.conv8b, listing tag from config.js, same price', () => {
  assert.equal(IDX.MODULE_VERSION, '2026-11-21.reach2');
  assert.equal(require('../src/license/config.js').listing, LISTING);
  assert.equal(require('../src/license/config.js').card_buy_url, 'https://license.zovo.one/buy/zovo-pro');
  assert.deepEqual(IDX.PRICE, { one: 19, team: 59, seats: 5 });
});

test('exp3: Pro panel order, card first (CONV8); each button opens 1 tagged URL; maker note with the local count', async () => {
  const want = ['Pay USD 19 by card', 'Pay with GitHub Sponsors (USD 19 once)', 'See details', 'Pay with PayPal', 'Enter a key', 'Not now (tell us why)'];
  const urls = {};
  for (const b of want.slice(0, 3)) {
    const f = fake(b);
    const p = mk(f);
    await p.ready;
    p.noteOpen(uri('/w/a.' + LISTING)); p.noteOpen(uri('/w/b.' + LISTING)); p.noteOpen(uri('/w/a.' + LISTING));
    assert.deepEqual(p.buttons(), want);
    assert.equal(f.log.modal.length, 0, 'nothing before the click');
    await p.requirePro('Tool', { detail: 'x', triesUsed: 1, toolId: 'tool', surface: 'toolbar' });
    assert.equal(f.log.modal.length, 1);
    assert.deepEqual(f.log.modal[0].buttons.slice(0, 3), want.slice(0, 3));
    assert.match(f.log.modal[0].detail, /Free features stay free\. USD 19 once funds the Pro tools\./);
    assert.ok(f.log.modal[0].detail.includes(`You opened 2 files with ${PRODUCT}. Only this computer keeps that count.`), f.log.modal[0].detail);
    assert.equal(f.log.opened.length, 1, b + ': ' + f.log.opened.join(' '));
    urls[b] = decodeURIComponent(f.log.opened[0]);
  }
  assert.match(urls[want[0]], new RegExp(`^https://license\\.zovo\\.one/pay/zovo-pro\\?client_reference_id=[^&]+_panel_${LISTING}_[a-z][a-z0-9-]{1,23}(&|$)`));
  assert.match(urls[want[1]], new RegExp(`^https://license\\.zovo\\.one/gh/zovo-pro\\?client_reference_id=[^&]+_panel_${LISTING}_[a-z][a-z0-9-]{1,23}(&|$)`));
  assert.match(urls[want[2]], /^https:\/\/license\.zovo\.one\/buy\/zovo-pro/);
  for (const u of Object.values(urls)) assert.ok(!/stripe\.com|github\.com/.test(u), u);
});

test('exp3: the open count keeps no path or file name', async () => {
  const f = fake();
  const p = mk(f);
  p.noteOpen(uri('/Users/someone/secret-folder/data.' + LISTING));
  const stored = JSON.stringify([...Object.values(f.context.globalState)].length ? f.context.globalState.get('zovo.opens') : null);
  assert.ok(!/secret|someone|data\./.test(stored), stored);
  assert.equal(p.opensCount(), 1);
});

test('exp3: wiring in this listing (noteOpen on open, pick marks, row CSS, product name)', () => {
  assert.match(src('src/extension.js'), /\.noteOpen\((document\.)?uri\)/, 'noteOpen when the viewer opens a file');
  assert.match(src('src/reach.js'), /reach1\.pickItem\(/, 'pick marks');
  assert.match(src('src/reach.js'), /reach1\.USED_CSS/, 'row CSS carries MARK_CSS');
  assert.ok(R.USED_CSS.includes(R.MARK_CSS));
  assert.ok(src('src/' + ('STL Viewer' === 'STL Viewer' ? 'pro.js' : 'pro/index.js')).includes(`'${PRODUCT}'`), 'product name');
  const item = R.pickItem({ label: 'T', description: '0 tries left' }, 0);
  assert.equal(item.label, '$(lock) T');
  assert.equal(item.description, 'PRO \u00b7 0 tries left');
  assert.equal(R.pickItem({ label: 'T', description: '' }, undefined).label, 'T');
});
