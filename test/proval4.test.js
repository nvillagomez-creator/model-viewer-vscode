'use strict';
// PROVAL4 (15 Nov): two new Pro tools (glTF asset check, Overlay model) and the HEXFIX1 rule for every Pro tool: a
// free try never unlocks a tool for a file or a tab. Every new run checks the shared counter (modelViewer.proTrial),
// in any file, tab or session; after the 1 free try the next run anywhere opens the Pro panel (after the click).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-proval4-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const samples = path.join(tmp, 'samples');
execFileSync(process.execPath, [path.join(root, 'scripts', 'make-samples.mjs'), samples]);
const AC = require('../src/core/assetcheck.js');
const P = require('../src/core/protocol.js');

const fsResolve = (dir) => async (rel) => { try { return new Uint8Array(fs.readFileSync(path.join(dir, rel))); } catch (e) { return null; } };
const check = (file, o = {}) => AC.checkAsset(fs.readFileSync(file), { name: path.basename(file), resolve: fsResolve(path.dirname(file)), ...o });
const rule = (r, id) => r.issues.find((i) => i.id === id);

// ---------- a small GLB writer for broken test assets ----------
function glb(json, bin) {
  const pad = (b, v) => { const n = (4 - (b.length % 4)) % 4; return Buffer.concat([b, Buffer.alloc(n, v)]); };
  const j = pad(Buffer.from(JSON.stringify(json)), 0x20);
  const b = bin ? pad(Buffer.from(bin), 0) : null;
  const head = Buffer.alloc(12);
  head.write('glTF', 0); head.writeUInt32LE(2, 4);
  const chunk = (data, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, data]); };
  const out = Buffer.concat([head, chunk(j, 0x4e4f534a), ...(b ? [chunk(b, 0x004e4942)] : [])]);
  out.writeUInt32LE(out.length, 8);
  return out;
}
const f32 = (a) => Buffer.from(new Float32Array(a).buffer);
const u16 = (a) => Buffer.from(new Uint16Array(a).buffer);
function pngHeader(w, h) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
}
/** One triangle mesh with many defects, plus a degenerate triangle and an unused material, node and texture. */
function brokenGlb() {
  const pos = f32([0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0]); // 4 vertices
  const nrm = f32([0, 0, 1, 0, 0, 2, 0, 0, 1, 0, 0, 0]); // one too long, one zero
  const idx = u16([0, 1, 2, 0, 0, 3, 0, 1, 9]); // an index past the end (the triangles of this primitive are not read)
  const idx2 = u16([0, 1, 2, 0, 0, 3]); // a second primitive: a degenerate triangle
  const img = pngHeader(300, 200);
  const parts = [pos, nrm, idx, Buffer.alloc(2), idx2, img];
  const offs = []; let o = 0; for (const p of parts) { offs.push(o); o += p.length; }
  const bin = Buffer.concat(parts);
  const json = {
    asset: { version: '2.0', generator: 'proval4 test' },
    extensionsRequired: ['KHR_draco_mesh_compression'],
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, rotation: [0, 0, 0, 2] }, { name: 'Orphan' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 9 }, indices: 2, material: 0 }, { attributes: { POSITION: 0 }, indices: 4 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 3 } }, { name: 'Unused' }],
    textures: [{ source: 0 }, { source: 0 }],
    images: [{ bufferView: 3, mimeType: 'image/png' }, { uri: 'missing-wood.png' }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }, // data reaches x = 2
      { bufferView: 1, componentType: 5126, count: 4, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: 9, type: 'SCALAR' },
      { bufferView: 4, componentType: 5126, count: 100, type: 'VEC3' }, // reads past its view
      { bufferView: 6, componentType: 5123, count: 6, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: offs[0], byteLength: pos.length },
      { buffer: 0, byteOffset: offs[1], byteLength: nrm.length },
      { buffer: 0, byteOffset: offs[2], byteLength: idx.length },
      { buffer: 0, byteOffset: offs[5], byteLength: img.length },
      { buffer: 0, byteOffset: 0, byteLength: 24 },
      { buffer: 0, byteOffset: bin.length - 4, byteLength: 400 }, // past the end of the buffer
      { buffer: 0, byteOffset: offs[4], byteLength: idx2.length },
    ],
    buffers: [{ byteLength: bin.length }],
  };
  return glb(json, bin);
}

// ---------- core: real samples ----------
test('asset check: the robot-arm.glb sample passes, with the right scene stats', async () => {
  const r = await check(path.join(samples, 'robot-arm.glb'));
  assert.equal(r.status, 'pass', JSON.stringify(r.issues.filter((i) => i.severity !== 'note')));
  assert.equal(r.counts.error, 0);
  assert.equal(r.stats.container, 'glb');
  assert.equal(r.stats.meshes, 10);
  assert.equal(r.stats.drawCalls, 10);
  assert.equal(r.stats.animations, 3);
  assert.equal(r.stats.materials, 4);
  assert.ok(r.stats.trianglesDrawn > 1000 && r.stats.vertices > 1000);
  assert.ok(r.stats.bytesByPart.geometry > 0 && r.stats.bytesByPart.animation > 0 && r.stats.bytesByPart.json > 0);
});

test('asset check: lantern.gltf reads its .bin and texture next to it; a missing .bin is an error', async () => {
  const file = path.join(samples, 'lantern.gltf');
  const r = await check(file);
  assert.equal(r.counts.error, 0, JSON.stringify(r.issues));
  assert.equal(r.stats.images, 1);
  assert.ok(r.stats.texturePixels > 0 && r.stats.bytesByPart.textures > 0);
  const lost = await AC.checkAsset(fs.readFileSync(file), { name: 'lantern.gltf', resolve: async () => null });
  assert.equal(lost.status, 'fail');
  assert.equal(rule(lost, 'uri-missing').severity, 'error');
  assert.ok(rule(lost, 'uri-missing').examples.some((e) => e.detail === 'lantern.bin'));
});

test('asset check: a broken GLB gets each finding with its severity and where it is', async () => {
  const r = await AC.checkAsset(brokenGlb(), { name: 'broken.glb', resolve: async () => null });
  assert.equal(r.status, 'fail');
  const want = {
    'acc-bounds-out': 'error', 'idx-range': 'error', 'acc-range': 'error', 'view-range': 'error', 'bad-ref': 'error', 'mat-value': 'error',
    'uri-missing': 'error', 'ext-required-unused': 'error', 'ext-decoder': 'warning', 'tri-degenerate': 'warning', 'normal-length': 'warning',
    'normal-zero': 'warning', 'img-npot': 'warning', 'unused-node': 'warning', 'unused-materials': 'warning', 'unused-textures': 'warning',
    'node-quat': 'warning',
  };
  for (const [id, sev] of Object.entries(want)) {
    const x = rule(r, id);
    assert.ok(x, `missing finding ${id}: ${r.issues.map((i) => i.id).join(', ')}`);
    assert.equal(x.severity, sev, id);
    assert.ok(x.examples.length >= 1 && x.examples[0].where, id);
  }
  assert.match(rule(r, 'idx-range').examples[0].detail, /highest 9, the primitive has 4 vertices/);
  assert.match(rule(r, 'acc-bounds-out').examples[0].where, /accessors\[0\]/);
  assert.match(rule(r, 'img-npot').examples[0].detail, /300 × 200/);
  assert.equal(rule(r, 'unused-node').examples[0].detail, 'Orphan');
  // errors first, then warnings, then notes
  const sev = r.issues.map((i) => AC.SEVERITIES.indexOf(i.severity));
  assert.deepEqual(sev, sev.slice().sort((a, b) => a - b));
});

test('asset check: texture budget, triangle and draw call budgets; not glTF at all; broken GLB header', async () => {
  const r = await check(path.join(samples, 'lantern.gltf'), { maxTextureSize: 16, maxTriangles: 10, maxDrawCalls: 2 });
  assert.equal(rule(r, 'img-large').severity, 'warning');
  assert.match(rule(r, 'img-large').title, /16 px budget/);
  assert.ok(rule(r, 'budget-triangles') && rule(r, 'budget-draws'));
  const j = await AC.checkAsset(Buffer.from('{ not json'), { name: 'x.gltf' });
  assert.equal(j.status, 'fail');
  assert.equal(rule(j, 'json-parse').severity, 'error');
  const g = brokenGlb(); g.writeUInt32LE(g.length + 100, 8);
  const h = await AC.checkAsset(g, { name: 'cut.glb', resolve: async () => null });
  assert.equal(rule(h, 'glb-length').severity, 'error');
  const noAsset = await AC.checkAsset(Buffer.from('{"scenes":[]}'), { name: 'y.gltf' });
  assert.ok(rule(noAsset, 'asset-missing'));
});

test('asset check: image headers (PNG, JPEG, WebP, KTX2) give the size; Markdown and JSON reports', async () => {
  assert.deepEqual(AC.imageInfo(pngHeader(512, 256)), { mime: 'image/png', width: 512, height: 256 });
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 64, 0, 128, 3, 0, 0, 0, 0]);
  assert.deepEqual(AC.imageInfo(jpg), { mime: 'image/jpeg', width: 128, height: 64 });
  const webp = Buffer.alloc(30); webp.write('RIFF', 0); webp.write('WEBP', 8); webp.write('VP8X', 12); webp.writeUIntLE(1023, 24, 3); webp.writeUIntLE(511, 27, 3);
  assert.deepEqual(AC.imageInfo(webp), { mime: 'image/webp', width: 1024, height: 512 });
  const ktx = Buffer.alloc(32); Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb]).copy(ktx); ktx.writeUInt32LE(2048, 20); ktx.writeUInt32LE(2048, 24);
  assert.deepEqual(AC.imageInfo(ktx), { mime: 'image/ktx2', width: 2048, height: 2048 });
  const r = await AC.checkAsset(brokenGlb(), { name: 'broken.glb', resolve: async () => null });
  const md = AC.toMarkdown(r);
  assert.match(md, /^# glTF asset check: broken\.glb/);
  assert.match(md, /\*\*FAIL/);
  assert.match(md, /\| error \| Indices point past the last vertex \| 1 \|/);
  assert.match(md, /## Scene stats/);
  const back = JSON.parse(AC.toJson(r));
  assert.equal(back.status, 'fail');
  assert.equal(back.counts.error, r.counts.error);
});

// ---------- host flow on a mocked VS Code ----------
const state = { config: {}, openTarget: null, saveTarget: null, status: [], infos: [], pro: false, asks: [] };
function uriOf(p) { return { scheme: 'file', fsPath: p, path: p, with(o) { return uriOf(o.path || p); }, toString() { return 'file://' + p; } }; }
const vscodeMock = {
  Uri: { file: uriOf, joinPath: (u, ...s) => uriOf(path.posix.join(u.path, ...s)), parse: (s) => ({ toString: () => s }) },
  workspace: {
    workspaceFolders: [{ uri: uriOf(tmp) }],
    getConfiguration: () => ({ get: (k, d) => (k in state.config ? state.config[k] : d) }),
    fs: { stat: async (u) => ({ size: fs.statSync(u.fsPath).size }), readFile: async (u) => new Uint8Array(fs.readFileSync(u.fsPath)), writeFile: async (u, d) => fs.writeFileSync(u.fsPath, d) },
    onDidChangeConfiguration: () => ({ dispose() {} }),
  },
  window: {
    registerCustomEditorProvider: () => ({ dispose() {} }),
    showSaveDialog: async () => state.saveTarget,
    showOpenDialog: async (o) => { state.opens = (state.opens || 0) + 1; state.lastOpen = o; return state.openTarget ? [state.openTarget] : undefined; },
    showInformationMessage: async (...a) => { state.infos.push(a); },
    showWarningMessage: async (...a) => { state.infos.push(a); },
    showQuickPick: async () => undefined,
    setStatusBarMessage: (t) => { state.status.push(t); return { dispose() {} }; },
    registerUriHandler: () => ({ dispose() {} }),
    createStatusBarItem: () => ({ show() {}, hide() {}, dispose() {} }),
    onDidChangeActiveTextEditor: () => ({ dispose() {} }),
    tabGroups: { onDidChangeTabs: () => ({ dispose() {} }), activeTabGroup: {} },
  },
  StatusBarAlignment: { Right: 2, Left: 1 },
  commands: { fns: {}, registerCommand(id, fn) { this.fns[id] = fn; return { dispose() {} }; }, executeCommand: async (id, ...a) => (vscodeMock.commands.fns[id] ? vscodeMock.commands.fns[id](...a) : undefined) },
  env: { clipboard: { writeText: async () => {} }, openExternal: async () => true, sessionId: 's' },
};
const origLoad = Module._load;
Module._load = function (req, ...rest) { return req === 'vscode' ? vscodeMock : origLoad.call(this, req, ...rest); };
// The real gate (src/pro-gate.js) with a recording license: isPro() follows state.pro, requirePro() is the Pro panel.
const proMod = require('../src/pro.js');
const realCreatePro = proMod.createPro;
const fakeLicense = {
  isPro: () => state.pro, refresh() {}, ready: Promise.resolve(), onDidChange: () => ({ dispose() {} }), handleUri() {},
  requirePro: async (title, detail) => { state.asks.push({ title, detail }); return false; },
  getPro: async () => {}, unlock: async () => {},
};
proMod.createPro = (o) => realCreatePro({ ...o, license: fakeLicense });
const ext = require('../src/extension.js');

function fakePanel() {
  const sent = []; let handler = null;
  return { sent, panel: { webview: { options: null, html: '', cspSource: 'x', asWebviewUri: (u) => 'https://res' + u.path, postMessage: async (m) => { sent.push(m); return true; }, onDidReceiveMessage: (h) => { handler = h; } }, onDidDispose() {} }, send: (m) => handler(m) };
}
const ctxOf = () => ({ extensionUri: uriOf('/ext'), subscriptions: [], secrets: { get: async () => undefined, store: async () => {}, delete: async () => {}, onDidChange: () => ({ dispose() {} }) }, globalState: { data: new Map(), get(k) { return this.data.get(k); }, async update(k, v) { this.data.set(k, v); }, setKeysForSync() {} } });
async function tab(file, ctx) {
  const f = fakePanel();
  await new ext.ModelEditorProvider(ctx).resolveCustomEditor({ uri: uriOf(file) }, f.panel);
  await f.send({ type: 'ready' });
  return f;
}
const of = (f, type) => f.sent.filter((m) => m.type === type);
const tries = (ctx) => ctx.globalState.data.get('modelViewer.proTrial') || {};
function fresh() { state.asks = []; state.pro = false; state.openTarget = null; state.saveTarget = null; state.opens = 0; const ctx = ctxOf(); ext.activate(ctx); return ctx; }
const A = path.join(samples, 'robot-arm.glb'), B = path.join(samples, 'lantern.gltf'), STL = path.join(samples, 'gear.stl'), OBJ = path.join(samples, 'torus-knot.obj');

test('glTF asset check: 1 try on file A, then file B and file A again open the Pro panel; Save uses the shown report', async () => {
  const ctx = fresh();
  const a = await tab(A, ctx);
  await a.send({ type: 'proAsk', feature: 'asset' });
  const rep = of(a, 'assetReport')[0];
  assert.ok(rep, 'the report reached the viewer');
  assert.equal(rep.report.file, 'robot-arm.glb');
  assert.equal(rep.report.status, 'pass');
  assert.equal(tries(ctx).asset, undefined, 'counted only once the viewer shows it');
  await a.send({ type: 'proUsed', feature: 'asset' });
  assert.equal(tries(ctx).asset, 1);
  assert.match(state.status.at(-1), /you used the free try of gltf asset check on this computer/);
  // Save .md of the report on screen: no new try, the host's own copy (the text from the webview is ignored)
  state.saveTarget = uriOf(path.join(tmp, 'a-check.md'));
  await a.send({ type: 'saveText', kind: 'asset-md', text: 'not this' });
  assert.match(fs.readFileSync(path.join(tmp, 'a-check.md'), 'utf8'), /^# glTF asset check: robot-arm\.glb/);
  state.saveTarget = uriOf(path.join(tmp, 'a-check.json'));
  await a.send({ type: 'saveText', kind: 'asset-json', text: '' });
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'a-check.json'), 'utf8')).status, 'pass');
  assert.equal(tries(ctx).asset, 1);
  // file B: the Pro panel (after the click), no check runs
  const b = await tab(B, ctx);
  assert.equal(state.asks.length, 0, 'opening file B shows nothing');
  await b.send({ type: 'proAsk', feature: 'asset' });
  assert.equal(state.asks.length, 1);
  assert.equal(state.asks[0].title, 'glTF asset check');
  assert.equal(state.asks[0].detail.toolId, 'asset');
  assert.equal(state.asks[0].detail.triesUsed, 1);
  assert.equal(of(b, 'assetReport').length, 0);
  state.saveTarget = uriOf(path.join(tmp, 'b-check.md'));
  await b.send({ type: 'saveText', kind: 'asset-md', text: '' });
  assert.equal(fs.existsSync(path.join(tmp, 'b-check.md')), false, 'file B has no report to save');
  // file A again, same tab: the panel too
  await a.send({ type: 'proAsk', feature: 'asset' });
  assert.equal(state.asks.length, 2);
  assert.equal(of(a, 'assetReport').length, 1);
  // the palette command on the active tab: the panel too
  a.panel.active = true;
  await vscodeMock.commands.fns['modelViewer.assetCheck']();
  assert.equal(state.asks.length, 3);
  a.panel.active = false;
  assert.equal(tries(ctx).asset, 1);
});

test('glTF asset check: an STL tab, a failed read and a report the webview never showed use no try; Pro on never asks', async () => {
  const ctx = fresh();
  const s = await tab(STL, ctx);
  await s.send({ type: 'proAsk', feature: 'asset' });
  assert.match(of(s, 'hint').at(-1).text, /reads \.glb and \.gltf files.*No free try was used/);
  assert.equal(state.asks.length, 0);
  const a = await tab(A, ctx);
  await a.send({ type: 'proUsed', feature: 'asset' }); // no allowed run: nothing counts
  assert.equal(tries(ctx).asset, undefined);
  await a.send({ type: 'proAsk', feature: 'asset' });
  await a.send({ type: 'proAsk', feature: 'asset' }); // two reports, none shown yet: still the free try
  assert.equal(of(a, 'assetReport').length, 2);
  assert.equal(tries(ctx).asset, undefined);
  state.pro = true;
  const b = await tab(B, ctx);
  for (let i = 0; i < 3; i++) { await b.send({ type: 'proAsk', feature: 'asset' }); await b.send({ type: 'proUsed', feature: 'asset' }); }
  assert.equal(of(b, 'assetReport').length, 3);
  // Pro on: the viewer sends no proUsed, and Save of the shown report still works
  const c = await tab(A, ctx);
  await c.send({ type: 'proAsk', feature: 'asset' });
  state.saveTarget = uriOf(path.join(tmp, 'pro-check.json'));
  await c.send({ type: 'saveText', kind: 'asset-json', text: '' });
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'pro-check.json'), 'utf8')).file, 'robot-arm.glb', 'Pro on: Save works without proUsed');
  assert.equal(state.asks.length, 0, 'Pro on: never the panel');
  assert.equal(tries(ctx).asset, undefined, 'Pro on: no try is counted');
});

test('Overlay model: Escape in the file picker uses no try; 1 load; then file B and file A again open the Pro panel', async () => {
  const ctx = fresh();
  const a = await tab(STL, ctx);
  state.openTarget = null;
  await a.send({ type: 'proAsk', feature: 'overlay' });
  assert.equal(state.opens, 1);
  assert.match(state.lastOpen.title, /Model to overlay on gear\.stl/);
  assert.deepEqual(state.lastOpen.filters['3D models'], ['glb', 'gltf', 'stl', 'obj', 'ply', '3mf']);
  assert.equal(of(a, 'overlayLoad').length, 0);
  assert.equal(tries(ctx).overlay, undefined, 'cancel uses no try');
  // a file that is not a model: no try
  state.openTarget = uriOf(path.join(samples, 'lantern-wood.png'));
  await a.send({ type: 'proAsk', feature: 'overlay' });
  assert.match(of(a, 'hint').at(-1).text, /Pick a \.glb.*No free try was used/);
  // model B: the glTF with its .bin and texture
  state.openTarget = uriOf(B);
  await a.send({ type: 'proAsk', feature: 'overlay' });
  const m = of(a, 'overlayLoad')[0];
  assert.equal(m.name, 'lantern.gltf');
  assert.equal(m.format, 'gltf');
  assert.equal(m.data.length, fs.statSync(B).size);
  assert.deepEqual(Object.keys(m.files).sort(), ['lantern-wood.png', 'lantern.bin']);
  await a.send({ type: 'proUsed', feature: 'overlay' });
  assert.equal(tries(ctx).overlay, 1);
  const opens = state.opens;
  // file B (another tab): the panel, no picker
  const b = await tab(A, ctx);
  await b.send({ type: 'proAsk', feature: 'overlay' });
  assert.equal(state.asks.length, 1);
  assert.equal(state.asks[0].title, 'Overlay model');
  assert.equal(state.asks[0].detail.toolId, 'overlay');
  // file A again: the panel too
  await a.send({ type: 'proAsk', feature: 'overlay' });
  assert.equal(state.asks.length, 2);
  assert.equal(state.opens, opens, 'no picker after the try');
  assert.equal(of(a, 'overlayLoad').length, 1);
  // Pro on: the picker every time, never the panel
  state.pro = true;
  await b.send({ type: 'proAsk', feature: 'overlay' });
  await a.send({ type: 'proAsk', feature: 'overlay' });
  assert.equal(state.asks.length, 2);
  assert.equal(of(a, 'overlayLoad').length, 2);
  assert.equal(of(b, 'overlayLoad').length, 1);
});

test('Overlay model: an OBJ model B brings its .mtl; a load the viewer could not show uses no try', async () => {
  const ctx = fresh();
  const a = await tab(A, ctx);
  state.openTarget = uriOf(OBJ);
  await a.send({ type: 'proAsk', feature: 'overlay' });
  const m = of(a, 'overlayLoad')[0];
  assert.equal(m.format, 'obj');
  assert.ok(Object.keys(m.files).includes('torus-knot.mtl'), Object.keys(m.files).join(','));
  // the viewer failed to build model B: it sends no proUsed, so the try is still there
  assert.equal(tries(ctx).overlay, undefined);
  await a.send({ type: 'proAsk', feature: 'overlay' });
  assert.equal(of(a, 'overlayLoad').length, 2);
  assert.equal(state.asks.length, 0);
});

test('Overlay model: bytes reach the viewer as bytes when readFile gives a Node Buffer (real VS Code)', async () => {
  // VS Code serializes a webview message with JSON.stringify and a replacer for ArrayBuffer views. Buffer.toJSON runs
  // first, so a Buffer would arrive as {type:'Buffer', data:[...]}: an empty model B in the viewer (found by the gate).
  const vsSerialize = (msg) => JSON.stringify(msg, (k, v) => (ArrayBuffer.isView(v) ? { $$bytes: v.byteLength } : v));
  const orig = vscodeMock.workspace.fs.readFile;
  vscodeMock.workspace.fs.readFile = async (u) => fs.readFileSync(u.fsPath); // a Buffer, like the extension host
  try {
    const ctx = fresh();
    const a = await tab(STL, ctx);
    state.openTarget = uriOf(B);
    await a.send({ type: 'proAsk', feature: 'overlay' });
    const m = JSON.parse(vsSerialize(of(a, 'overlayLoad')[0]));
    assert.deepEqual(m.data, { $$bytes: fs.statSync(B).size });
    assert.deepEqual(m.files['lantern.bin'], { $$bytes: fs.statSync(path.join(samples, 'lantern.bin')).size });
    // the free fallback path for remote files (needBytes) too
    await a.send({ type: 'needBytes' });
    const bm = of(a, 'bytes').at(-1);
    assert.ok(bm, 'bytes posted');
    assert.deepEqual(JSON.parse(vsSerialize(bm)).data, { $$bytes: fs.statSync(STL).size });
  } finally { vscodeMock.workspace.fs.readFile = orig; }
});

test('existing tools (HEXFIX1 rule): print check and section view ask on every run, in the same tab, a new tab and file B', async () => {
  for (const f of ['print', 'section']) {
    const ctx = fresh();
    const a = await tab(STL, ctx);
    // Escape or an error: proGo but no result, no try used; the next run is still free
    await a.send({ type: 'proAsk', feature: f });
    assert.equal(of(a, 'proGo').length, 1);
    assert.equal(tries(ctx)[f], undefined);
    await a.send({ type: 'proAsk', feature: f });
    await a.send({ type: 'proUsed', feature: f });
    assert.equal(tries(ctx)[f], 1);
    // same tab, next run: the panel
    await a.send({ type: 'proAsk', feature: f });
    assert.equal(of(a, 'proGo').length, 2, `${f}: no third go in the tab that used the try`);
    assert.equal(state.asks.length, 1);
    assert.equal(state.asks[0].detail.toolId, f);
    // a run the host did not allow counts nothing and unlocks nothing
    await a.send({ type: 'proUsed', feature: f });
    assert.equal(tries(ctx)[f], 1);
    // file B: the panel
    const b = await tab(A, ctx);
    await b.send({ type: 'proAsk', feature: f });
    assert.equal(of(b, 'proGo').length, 0);
    assert.equal(state.asks.length, 2);
    // a restored tab of file A: nothing shows by itself, the next run asks
    const r = await tab(STL, ctx);
    assert.equal(state.asks.length, 2);
    assert.equal(of(r, 'proGo').length + of(r, 'zovoReachRun').length, 0);
    await r.send({ type: 'proAsk', feature: f });
    assert.equal(state.asks.length, 3);
    // the toolbar row, palette and Explorer start check the counter too
    a.panel.active = true;
    await vscodeMock.commands.fns[f === 'print' ? 'modelViewer.printCheck' : 'modelViewer.sectionView']();
    a.panel.active = false;
    assert.equal(state.asks.length, 4);
    assert.equal(of(a, 'zovoReachRun').length, 0);
    // Pro on: never the panel, in any tab
    state.pro = true;
    for (const t of [a, b, r]) await t.send({ type: 'proAsk', feature: f });
    assert.equal(state.asks.length, 4);
    assert.equal(of(a, 'proGo').length + of(b, 'proGo').length + of(r, 'proGo').length, 5);
  }
});

test('existing tools: a report or SVG of the result on screen saves without a new try; another tab cannot save', async () => {
  const ctx = fresh();
  const a = await tab(STL, ctx);
  await a.send({ type: 'proAsk', feature: 'print' });
  await a.send({ type: 'proUsed', feature: 'print' });
  state.saveTarget = uriOf(path.join(tmp, 'gear-print.md'));
  await a.send({ type: 'saveText', kind: 'report-md', text: '# Print check' });
  assert.equal(fs.readFileSync(path.join(tmp, 'gear-print.md'), 'utf8'), '# Print check');
  const b = await tab(STL, ctx);
  state.saveTarget = uriOf(path.join(tmp, 'gear-print-b.md'));
  await b.send({ type: 'saveText', kind: 'report-md', text: '# Print check' });
  assert.equal(fs.existsSync(path.join(tmp, 'gear-print-b.md')), false);
  // section: closing the section view ends its result; Save SVG then needs a new run
  await a.send({ type: 'proAsk', feature: 'section' });
  await a.send({ type: 'proUsed', feature: 'section' });
  state.saveTarget = uriOf(path.join(tmp, 'gear.svg'));
  await a.send({ type: 'saveText', kind: 'section-svg', text: '<svg/>' });
  assert.equal(fs.readFileSync(path.join(tmp, 'gear.svg'), 'utf8'), '<svg/>');
  await a.send({ type: 'proClosed', feature: 'section' });
  state.saveTarget = uriOf(path.join(tmp, 'gear2.svg'));
  await a.send({ type: 'saveText', kind: 'section-svg', text: '<svg/>' });
  assert.equal(fs.existsSync(path.join(tmp, 'gear2.svg')), false);
  assert.deepEqual(tries(ctx), { print: 1, section: 1 });
});

test('webview: no tool stays unlocked in a tab; every start asks unless Pro; settings changes of a shown result are free', () => {
  const src = fs.readFileSync(path.join(root, 'src', 'webview', 'pro.js'), 'utf8');
  assert.doesNotMatch(src, /granted/);
  assert.match(src, /const allowedHere = \(\) => view\.pro;/);
  assert.match(src, /function ask\(f, run\) \{\n\s+if \(view\.pro\) \{ run\(\); return; \}/);
  assert.match(src, /text: 'Run again', onclick: \(\) => p\.start\(\)/);
  assert.match(src, /text: 'Try again', onclick: \(\) => p\.start\(\)/);
  assert.match(src, /used\('overlay'\)/);
  assert.match(src, /used\('asset'\)/);
  // overlay: model B's own materials are kept for colour and opacity (clear() of the old B runs before they are added)
  const load = src.slice(src.indexOf('o.load = async'), src.indexOf('used(\'overlay\')'));
  assert.ok(load.indexOf('clear();') > 0 && load.indexOf('clear();') < load.indexOf('mats.push(...own)'), 'clear() before mats.push(...own)');
  assert.doesNotMatch(load, /mats\.push\(mat\)/);
  const host = fs.readFileSync(path.join(root, 'src', 'extension.js'), 'utf8');
  assert.doesNotMatch(host, /granted/);
  assert.doesNotMatch(host, /https?:\/\//);
});

test('wiring: commands, palette, Explorer and title menus, the Pro tools row, the gate, proinfo and the README', () => {
  const pkg = require('../package.json');
  const cmds = new Map(pkg.contributes.commands.map((c) => [c.command, c]));
  assert.equal(cmds.get('modelViewer.assetCheck').title, 'glTF Asset Check (Zovo Pro)');
  assert.equal(cmds.get('modelViewer.overlayModel').title, 'Overlay a Second Model (Zovo Pro)');
  const pal = pkg.contributes.menus.commandPalette;
  const when = pal.find((m) => m.command === 'modelViewer.printCheck').when;
  for (const id of ['modelViewer.assetCheck', 'modelViewer.overlayModel']) assert.equal(pal.find((m) => m.command === id).when, when, id);
  const ex = pkg.contributes.menus['explorer/context'];
  assert.deepEqual(ex.filter((m) => m.command === 'modelViewer.zovoPro.asset').map((m) => m.when.split(' ')[2]), ['.glb', '.gltf']);
  assert.equal(ex.filter((m) => m.command === 'modelViewer.zovoPro.overlay').length, 6);
  for (const k of ['maxTextureSize', 'maxTriangles', 'maxDrawCalls']) assert.ok(pkg.contributes.configuration.properties[`modelViewer.assetCheck.${k}`], k);
  const cfg = require('../src/reach-config.js');
  assert.deepEqual(cfg.tools.map((t) => t.id), ['print', 'section', 'turntable', 'asset', 'overlay']);
  const { FEATURES } = require('../src/pro.js');
  assert.equal(FEATURES.asset.title, 'glTF asset check');
  assert.equal(FEATURES.overlay.title, 'Overlay model');
  for (const f of Object.values(FEATURES)) assert.doesNotMatch(f.detail, /covers one open file tab/);
  assert.deepEqual(P.PRO_FEATURES, ['print', 'section', 'turntable', 'asset', 'overlay']);
  assert.equal(P.validateWebviewMessage({ type: 'proAsk', feature: 'asset' }).ok, true);
  assert.equal(P.validateWebviewMessage({ type: 'proClosed', feature: 'overlay' }).ok, true);
  assert.equal(P.validateWebviewMessage({ type: 'saveText', kind: 'asset-json', text: '' }).ok, true);
  const lc = require('../src/license/config.js');
  assert.equal(lc.pro_info.triesKey, 'modelViewer.proTrial');
  assert.deepEqual(lc.pro_info.tools.map((t) => [t.id, t.title]), cfg.tools.map((t) => [t.id, t.title]));
  assert.equal(require('../src/license/index.js').MODULE_VERSION, '2026-11-21.reach2'); // EXP3 // EXP3 // EXP3
  // the Pro tools row shows the new tools with their free try
  const ctx = ctxOf(); ext.activate(ctx);
  const reach = require('../src/reach.js').createReach({ vscode: vscodeMock, context: ctx, ...cfg, licensed: () => false, shown: () => true });
  const html = reach.headHtml('n').replace(/\\u003c/g, '<').replace(/\\"/g, '"');
  assert.match(html, /glTF asset check<span class="zovo-reach1-pro" aria-hidden="true">PRO<\/span> <small>1 free try<\/small>/); // EXP3: PRO mark
  assert.match(html, /Overlay model<span class="zovo-reach1-pro" aria-hidden="true">PRO<\/span> <small>1 free try<\/small>/); // EXP3: PRO mark
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.match(readme, /glTF asset check/);
  assert.match(readme, /Overlay model/);
  assert.match(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'), /^## 0\.2\.9 \(2026-11-15\)/m);
});
