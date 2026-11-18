'use strict';
// REACH1 glue tests (lane REACHB): tries labels, surface tags, row closed for the session, no row without Pro tools,
// and the Explorer entries in package.json. No network, no browser.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const vm = require('vm');
const glue = require('../src/reach');
const cfg = require('../src/reach-config');
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));

function fakeVscode() {
  const cmds = new Map(); const ran = [];
  const Uri = { joinPath: (u, ...p) => ({ scheme: u.scheme, path: path.posix.join(u.path, ...p), fsPath: path.posix.join(u.path, ...p) }) };
  return {
    cmds, ran, Uri,
    commands: {
      registerCommand: (id, fn) => { cmds.set(id, fn); return { dispose() { cmds.delete(id); } }; },
      executeCommand: async (id, ...args) => { ran.push({ id, args, surface: glue.currentSurface() }); return cmds.has(id) ? cmds.get(id)(...args) : undefined; },
    },
  };
}
function make(over = {}) {
  const store = new Map(Object.entries(over.store || {}));
  const context = { subscriptions: [], globalState: { get: (k) => store.get(k), update: async (k, v) => store.set(k, v) } };
  const vscode = fakeVscode();
  const r = glue.createReach(Object.assign({ vscode, context, prefix: cfg.prefix, triesKey: cfg.triesKey, slot: cfg.slot, tools: cfg.tools, licensed: () => false, shown: () => true }, over.opts || {}));
  return { r, vscode, context, store };
}
const ids = cfg.tools.map((t) => t.id);

test('row: one link per Pro tool with "1 free try" or "0 tries left" from the tries store, then Get Zovo Pro', () => {
  assert.ok(cfg.tools.length > 0);
  const used = { [ids[0]]: 1 };
  if (ids[1]) used[ids[1]] = 3; // a count from the old 3-try limit reads as used up
  const { r } = make({ store: { [cfg.triesKey]: used } });
  const html = r.rowHtml();
  assert.equal((html.match(/class="zovo-reach1-tool"/g) || []).length, cfg.tools.length);
  assert.ok(!/[23] (free )?tries/.test(html), 'no old 3-try numbers');
  assert.equal((html.match(/<small>0 tries left<\/small>/g) || []).length, ids[1] ? 2 : 1);
  if (ids[2]) assert.match(html, /1 free try</);
  assert.match(html, new RegExp(`command:${cfg.prefix.replace('.', '\\.')}\\.getPro\\?`));
  assert.match(html, />Get Zovo Pro</);
  for (const t of cfg.tools) assert.ok(html.includes(`command:${t.command}?${encodeURIComponent(JSON.stringify([{ surface: 'toolbar' }]))}`), t.command);
  assert.ok(r.commandIds().includes(`${cfg.prefix}.getPro`));
});

test('row: none when Pro is owned, when the Pro tools setting is off, or with no Pro tools', () => {
  assert.equal(make({ opts: { licensed: () => true } }).r.rowHtml(), '');
  assert.equal(make({ opts: { shown: () => false } }).r.rowHtml(), '');
  assert.equal(make({ opts: { tools: [] } }).r.rowHtml(), '');
});

test('row: hidden for the rest of the session after the close button, in every viewer', async () => {
  const { r } = make();
  const posted = [];
  const w1 = { postMessage: (m) => { posted.push(['w1', m]); return Promise.resolve(true); } };
  const w2 = { postMessage: (m) => { posted.push(['w2', m]); return Promise.resolve(true); } };
  r.attach(w1); r.attach(w2);
  assert.notEqual(r.rowHtml(), '');
  assert.equal(r.onMessage({ type: 'other' }), false);
  assert.equal(r.onMessage({ type: 'zovoReach1Closed' }), true);
  assert.equal(r.rowHtml(), '');
  assert.deepEqual(posted.map(([w, m]) => [w, m.type, m.html]), [['w1', 'zovoReach1', ''], ['w2', 'zovoReach1', '']]);
  // the browser side keeps it closed too (module isClosed / bindToolbarRow with session storage)
  const head = r.headHtml('N0nce');
  assert.ok(head.includes('bindToolbarRow(document, { session: ss, key: CLOSED_KEY })'));
});

test('surface tags: toolbar link and Explorer entry reach requirePro as toolbar and ctx', async () => {
  const { r, vscode } = make();
  let seen = null;
  const tool = r.wrap(async (...a) => { seen = { args: a, surface: glue.currentSurface(), detail: glue.withSurface('d') }; });
  await tool({ surface: 'toolbar' });
  assert.deepEqual(seen, { args: [], surface: 'toolbar', detail: { detail: 'd', surface: 'toolbar' } });
  const uri = { scheme: 'file', path: '/w/a.bin', fsPath: '/w/a.bin' };
  await tool(uri);
  assert.deepEqual(seen, { args: [uri], surface: '', detail: 'd' });
  assert.equal(glue.withSurface({ detail: 'x' }).surface, undefined);
  r.registerCtx();
  for (const t of cfg.tools) {
    vscode.cmds.set(t.command, r.wrap(async () => { seen = glue.withSurface({ detail: 'x' }); }));
    await vscode.cmds.get(`${cfg.prefix}.zovoPro.${t.id}`)(uri, [uri]);
    assert.equal(seen.surface, 'ctx', t.id);
    const call = vscode.ran.filter((c) => c.id === t.command).pop();
    assert.equal(call.args[0].path, t.folder ? '/w' : '/w/a.bin');
  }
  assert.equal(glue.currentSurface(), '');
});

test('webview head: nonce on style and script, the boot script parses, no early </script>', () => {
  const head = make().r.headHtml('N0nce');
  assert.match(head, /^<style nonce="N0nce">/);
  assert.match(head, /<script nonce="N0nce">/);
  const body = head.split('<script nonce="N0nce">')[1].replace(/<\/script>$/, '');
  assert.ok(!/<\/script/i.test(body));
  assert.doesNotThrow(() => new vm.Script(body));
  assert.ok(head.includes(JSON.stringify(cfg.slot)));
});

test('package.json: "Zovo Pro: <tool>" commands, hidden in the palette, in the Explorer menu for the file types', () => {
  const cmds = new Map((pkg.contributes.commands || []).map((c) => [c.command, c]));
  const ex = pkg.contributes.menus['explorer/context'] || [];
  const pal = pkg.contributes.menus.commandPalette || [];
  for (const t of cfg.tools) {
    const id = `${cfg.prefix}.zovoPro.${t.id}`;
    assert.ok(cmds.has(t.command), t.command);
    assert.equal(cmds.get(id) && cmds.get(id).title, `Zovo Pro: ${t.title}`);
    assert.ok(pal.some((m) => m.command === id && m.when === 'false'), `${id} hidden in palette`);
    const rows = ex.filter((m) => m.command === id);
    assert.ok(rows.length > 0, `${id} in explorer/context`);
    for (const m of rows) assert.match(m.when, /^resourceExtname == \.[a-z0-9]+/);
  }
});

// CYCLE2B: editor title bar entries and the status bar item (quiet: nothing on open, only while our viewer is active).
const license = require('../src/license');
function fakeWindow(activeInput) {
  const items = []; const listeners = []; const picks = [];
  const w = {
    items, listeners, picks, active: activeInput, answer: null,
    createStatusBarItem: (id, align, prio) => { const it = { id, align, prio, shown: false, show() { this.shown = true; }, hide() { this.shown = false; }, dispose() {} }; items.push(it); return it; },
    showQuickPick: async (list, opts) => { picks.push({ list, opts }); return typeof w.answer === 'function' ? w.answer(list) : w.answer; },
    onDidChangeActiveTextEditor: (f) => { listeners.push(f); return { dispose() {} }; },
    tabGroups: {
      get activeTabGroup() { return { activeTab: w.active ? { input: w.active } : undefined }; },
      onDidChangeTabs: (f) => { listeners.push(f); return { dispose() {} }; },
      onDidChangeTabGroups: (f) => { listeners.push(f); return { dispose() {} }; },
    },
  };
  return w;
}
const st = cfg.cycle2b || {};

test('cycle2b license: title and status are their own card tags (not footer)', () => {
  assert.ok(license.SURFACES.includes('title') && license.SURFACES.includes('status'));
  assert.equal(license.surfaceOf('title'), 'title');
  assert.equal(license.surfaceOf({ surface: 'status' }), 'status');
  assert.equal(license.surfaceOf(['status']), 'status');
  assert.equal(license.surfaceOf('statusbar'), 'footer');
  assert.equal(license.surfaceOf({ surface: 'toolbar' }), 'toolbar');
});

test('cycle2b title: "Zovo Pro: <tool>" in the editor title runs the tool on the tab file, tagged title', async () => {
  const { r, vscode } = make();
  let seen = null;
  r.registerTitle();
  const uri = { scheme: 'file', path: '/w/a.bin', fsPath: '/w/a.bin' };
  for (const t of cfg.tools) {
    vscode.cmds.set(t.command, r.wrap(async () => { seen = glue.withSurface({ detail: 'x' }); }));
    await vscode.cmds.get(`${cfg.prefix}.zovoTitle.${t.id}`)(uri, { groupId: 1 });
    assert.equal(seen.surface, 'title', t.id);
    const call = vscode.ran.filter((c) => c.id === t.command).pop();
    assert.equal(call.args[0].path, t.folder ? '/w' : '/w/a.bin');
    await vscode.cmds.get(`${cfg.prefix}.zovoTitle.${t.id}`)();
    assert.equal(vscode.ran.filter((c) => c.id === t.command).pop().args.length, 0);
  }
  assert.equal(glue.currentSurface(), '');
});

test('package.json cycle2b: title entries for every Pro tool, hidden in the palette, only for our editor', () => {
  const cmds = new Map((pkg.contributes.commands || []).map((c) => [c.command, c]));
  const et = pkg.contributes.menus['editor/title'] || [];
  const pal = pkg.contributes.menus.commandPalette || [];
  assert.ok(st.titleWhen, 'reach-config cycle2b.titleWhen');
  for (const t of cfg.tools) {
    const id = `${cfg.prefix}.zovoTitle.${t.id}`;
    assert.equal(cmds.get(id) && cmds.get(id).title, `Zovo Pro: ${t.title}`);
    assert.ok(pal.some((m) => m.command === id && m.when === 'false'), `${id} hidden in palette`);
    const rows = et.filter((m) => m.command === id);
    assert.equal(rows.length, 1, `${id} once in editor/title`);
    assert.equal(rows[0].when, st.titleWhen);
    assert.ok(!et.some((m) => m.command === t.command), `${t.command} not also in editor/title (one entry per tool)`);
  }
  if (st.status) {
    const id = `${cfg.prefix}.zovoStatus`;
    assert.ok(cmds.has(id));
    assert.ok(pal.some((m) => m.command === id && m.when === 'false'), `${id} hidden in palette`);
    for (const vt of st.status.viewTypes) assert.ok(pkg.contributes.customEditors.some((c) => c.viewType === vt), vt);
  }
});

if (st.status) {
  const ours = () => ({ viewType: st.status.viewTypes[0], uri: { scheme: 'file', path: '/w/a.bin', fsPath: '/w/a.bin' } });
  const withWin = (win, opts) => {
    const m = make({ opts });
    m.vscode.window = win; m.vscode.StatusBarAlignment = { Left: 1, Right: 2 };
    return m;
  };
  test('cycle2b status: shown only while our viewer is the active tab, nothing else on open', () => {
    const win = fakeWindow(null);
    const { r } = withWin(win);
    const s = r.registerStatus(st.status);
    assert.equal(win.items.length, 1);
    assert.equal(s.item.shown, false);
    assert.equal(win.picks.length, 0);
    win.active = ours(); for (const f of win.listeners) f();
    assert.equal(s.item.shown, true);
    assert.equal(s.item.command, `${cfg.prefix}.zovoStatus`);
    assert.match(s.item.text, /Pro tools/);
    for (const t of cfg.tools) assert.ok(s.item.tooltip.includes(`${t.title}: 1 free try`), t.id);
    win.active = { viewType: 'other.viewer', uri: ours().uri }; for (const f of win.listeners) f();
    assert.equal(s.item.shown, false);
    win.active = { uri: ours().uri }; for (const f of win.listeners) f();
    assert.equal(s.item.shown, false);
    assert.equal(win.picks.length, 0, 'no pick without a click');
  });
  test('cycle2b status: hidden with Pro, with the setting off and after the row close button', () => {
    for (const opts of [{ licensed: () => true }, { shown: () => false }]) {
      const win = fakeWindow(ours());
      const s = withWin(win, opts).r.registerStatus(st.status);
      assert.equal(s.item.shown, false);
    }
    const win = fakeWindow(ours());
    const { r } = withWin(win);
    const s = r.registerStatus(st.status);
    assert.equal(s.item.shown, true);
    r.onMessage({ type: 'zovoReach1Closed' });
    assert.equal(s.item.shown, false);
  });
  test('cycle2b status: the pick runs a tool on the viewer file tagged status, or Get Zovo Pro tagged status', async () => {
    const win = fakeWindow(ours());
    const { r, vscode, store } = withWin(win);
    store.set(cfg.triesKey, { [ids[0]]: 1 });
    r.registerStatus(st.status);
    let seen = null;
    const t = cfg.tools[0];
    vscode.cmds.set(t.command, r.wrap(async () => { seen = glue.withSurface({ detail: 'x' }); }));
    win.answer = (list) => list[0];
    await vscode.cmds.get(`${cfg.prefix}.zovoStatus`)();
    const pick = win.picks.pop();
    // EXP3 (CONV6 pattern): "PRO" first in the description, $(lock) before the label after the free try
    assert.equal(pick.list[0].description, 'PRO \u00b7 0 tries left');
    assert.equal(pick.list[0].label, '$(lock) ' + t.title);
    assert.equal(pick.list[pick.list.length - 1].label, 'Get Zovo Pro');
    assert.equal(seen.surface, 'status');
    assert.equal(vscode.ran.filter((c) => c.id === t.command).pop().args[0].path, t.folder ? '/w' : '/w/a.bin');
    win.answer = (list) => list[list.length - 1];
    await vscode.cmds.get(`${cfg.prefix}.zovoStatus`)();
    const buy = vscode.ran.filter((c) => c.id === `${cfg.prefix}.getPro`).pop();
    assert.deepEqual(buy.args, [{ surface: 'status' }]);
    assert.equal(license.surfaceOf(buy.args[0]), 'status');
    win.answer = undefined;
    const n = vscode.ran.length;
    await vscode.cmds.get(`${cfg.prefix}.zovoStatus`)();
    assert.equal(vscode.ran.length, n, 'Escape runs nothing');
    assert.equal(glue.currentSurface(), '');
  });
}
