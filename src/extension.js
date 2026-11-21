'use strict';
const vscode = require('vscode');
const path = require('path');
const { buildHtml } = require('./html');
const { validateWebviewMessage, sizePlan, fmtSize, formatOf } = require('./core/protocol');
const { createRatingPrompt } = require('./rate');
const { registerSupport, commandUris, showLinks } = require('./support');
const { createPro } = require('./pro');
const { createReach, currentSurface, runAs } = require('./reach');
const reachConfig = require('./reach-config');
const { SAVE_KINDS, PRINT_DEFAULTS, cleanPrefs, mtlLibs } = require('./core/protocol');
const AC = require('./core/assetcheck');

const VIEW_TYPE = 'modelViewer.preview';
let rating = { success() {}, failure() {} };
let pro = null;
// REACH1 (src/reach.js): the Pro row in the viewer toolbar and the "Zovo Pro:" Explorer entries. The Pro tools run in
// the webview, so the commands below start them in an open tab (the active one, or the tab of the clicked file).
let reach = null;
const tabs = new Map(); // panel -> { uri, panel, runTool }
const pendingRun = new Map(); // file uri -> { feature, surface }: run once that tab has loaded
let lastTab = null;
const PREFS_KEY = 'modelViewer.printPrefs';

// Turntable presets (Zovo Pro). Frames turn 360 degrees in `seconds`.
const TURNTABLE = [
  { label: 'GIF, 480 × 480, 3 s turn', detail: '36 frames, a small file for a README or a pull request', format: 'gif', width: 480, height: 480, frames: 36, seconds: 3 },
  { label: 'GIF, 640 × 480, 4 s turn', detail: '48 frames', format: 'gif', width: 640, height: 480, frames: 48, seconds: 4 },
  { label: 'GIF, 800 × 600, 6 s turn', detail: '72 frames, smooth, a larger file', format: 'gif', width: 800, height: 600, frames: 72, seconds: 6 },
  { label: 'PNG frames, 1280 × 960', detail: '72 numbered PNG files in a folder you pick, for video tools', format: 'png', width: 1280, height: 960, frames: 72, seconds: 6 },
];
let nextJob = 1;

function settings() {
  const c = vscode.workspace.getConfiguration('modelViewer');
  return {
    maxFileMB: c.get('maxFileMB', 1024),
    background: c.get('background', 'theme'),
    upAxis: c.get('upAxis', 'auto'),
  };
}
/** PROVAL4: the budgets of the glTF asset check (settings modelViewer.assetCheck.*); 0 turns a budget off. */
function assetBudgets() {
  const c = vscode.workspace.getConfiguration('modelViewer');
  const n = (k, d, max) => { const v = Number(c.get(k, d)); return Number.isFinite(v) && v >= 0 && v <= max ? Math.floor(v) : d; };
  return { maxTextureSize: n('assetCheck.maxTextureSize', 4096, 65536) || 4096, maxTriangles: n('assetCheck.maxTriangles', 0, 1e9), maxDrawCalls: n('assetCheck.maxDrawCalls', 0, 1e6) };
}
const MODEL_EXTS = ['glb', 'gltf', 'stl', 'obj', 'ply', '3mf'];
/** A file a model points to, relative to its folder: plain relative paths only (no scheme, no absolute path). */
function relFile(dir, rel) {
  if (typeof rel !== 'string' || !rel || rel.length > 1024 || /^[a-z][a-z0-9+.-]*:/i.test(rel) || rel.startsWith('/') || rel.startsWith('\\')) return null;
  let r = rel;
  try { r = decodeURIComponent(rel); } catch (e) { /* keep as written */ }
  return vscode.Uri.joinPath(dir, ...r.replace(/\\/g, '/').split('/').filter(Boolean));
}
/** Bytes the host posts to the webview. readFile gives a Node Buffer in the extension host; postMessage serializes with
 *  JSON.stringify, where Buffer.toJSON turns it into {type:'Buffer', data:[...]} (an empty array in the viewer). A plain
 *  Uint8Array view on the same memory goes over as bytes. */
const plainBytes = d => (d && Buffer.isBuffer(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : d);
async function readOrNull(u) { try { return u ? plainBytes(await vscode.workspace.fs.readFile(u)) : null; } catch (e) { return null; } }
/** PROVAL4 overlay: the files next to model B that it needs (glTF buffers and images, OBJ material and its textures),
 *  read here so the webview can load B from any folder. Up to `budget` bytes in total. */
async function overlayFiles(uri, fmt, data, budget) {
  const dir = uri.with({ path: path.posix.dirname(uri.path) });
  const names = new Set();
  if (fmt === 'gltf' || (fmt === 'glb' && data[0] === 0x7b)) {
    try {
      const j = JSON.parse(Buffer.from(data).toString('utf8'));
      for (const x of [...(Array.isArray(j.buffers) ? j.buffers : []), ...(Array.isArray(j.images) ? j.images : [])]) if (x && typeof x.uri === 'string' && !x.uri.startsWith('data:')) names.add(x.uri);
    } catch (e) { /* the loader reports a broken file */ }
  } else if (fmt === 'obj') {
    const text = Buffer.from(data.subarray(0, 2e6)).toString('utf8');
    for (const lib of mtlLibs(text).slice(0, 1)) {
      names.add(lib);
      const mtl = await readOrNull(relFile(dir, lib));
      if (mtl) for (const m of Buffer.from(mtl).toString('utf8').matchAll(/^\s*(?:map_\w+|bump|disp|norm)\s+(?:-\S+\s+\S+\s+)*(.+?)\s*$/gim)) names.add(m[1]);
    }
  }
  const files = {};
  let total = 0;
  for (const n of [...names].slice(0, 64)) {
    const d = await readOrNull(relFile(dir, n));
    if (!d || total + d.length > budget) continue;
    total += d.length;
    files[n] = d;
  }
  return files;
}

class ModelEditorProvider {
  constructor(context) { this.context = context; }

  openCustomDocument(uri) { return { uri, dispose() {} }; }

  async resolveCustomEditor(document, panel) {
    const ctx = this.context;
    const uri = document.uri;
    const dist = vscode.Uri.joinPath(ctx.extensionUri, 'dist');
    const media = vscode.Uri.joinPath(ctx.extensionUri, 'media');
    const folder = uri.with({ path: path.posix.dirname(uri.path) });
    // The model folder (and the workspace folders) are readable, so .bin, .mtl and textures next to the model load.
    const roots = [dist, media, folder, ...((vscode.workspace.workspaceFolders || []).map(f => f.uri))];
    // Command links are limited to the two support commands and the settings page (footer "Hide" link).
    panel.webview.options = { enableScripts: true, localResourceRoots: roots, enableCommandUris: [...new Set([...commandUris('modelViewer'), ...(reach ? reach.commandIds() : [])])] };
    const reachSub = reach ? reach.attach(panel.webview) : null;
    // EXP3 (CONV6 T7): the local count of the files opened with the viewer, for the Pro panel's maker note. A count and
    // short hashes in globalState only; nothing shows.
    try { if (pro && pro.license && typeof pro.license.noteOpen === 'function') pro.license.noteOpen(uri); } catch (e) { /* optional */ }
    const name = path.posix.basename(uri.path);
    panel.webview.html = buildHtml({
      cspSource: panel.webview.cspSource,
      scriptUri: panel.webview.asWebviewUri(vscode.Uri.joinPath(dist, 'webview.js')).toString(),
      styleUri: panel.webview.asWebviewUri(vscode.Uri.joinPath(media, 'webview.css')).toString(),
      title: name,
      showSupportLinks: showLinks(vscode, 'modelViewer'),
      head: reach ? (n) => reach.headHtml(n) : undefined,
    });
    let disposed = false;
    let counted = false; // one success per opened tab, for the rating prompt
    const post = m => (disposed ? Promise.resolve(false) : panel.webview.postMessage(m));
    // Zovo Pro. PROVAL4 (HEXFIX1 rule): a free try never covers a tab. Every new run of a Pro tool asks the shared
    // counter first (pro.allow), in any file, tab or session; only Zovo Pro skips that. An allowed run gets one ticket
    // here, and the try is used when the run reports its result (proUsed), so Escape, cancel or an error use none.
    // `shown` = tools whose result this tab shows now: Save of that result needs no new try.
    const tickets = new Set();
    const shown = new Set();
    let assetReport = null; // the glTF asset check report this tab shows: { md, json }
    let job = null;
    const postPro = () => { if (reach) reach.refresh(); return post({ type: 'pro', ...(pro ? pro.view() : { shown: false, pro: false, features: {} }), prefs: cleanPrefs(ctx.globalState.get(PREFS_KEY) || PRINT_DEFAULTS) }); };
    const fmtA = formatOf(name);
    /** glTF asset check (Zovo Pro): reads the file and the files it points to, runs src/core/assetcheck.js here and
     *  sends the report to the viewer, which shows it and then reports proUsed. */
    const assetCheck = async () => {
      if (fmtA !== 'glb' && fmtA !== 'gltf') { await post({ type: 'hint', text: `The glTF asset check reads .glb and .gltf files. ${name} is ${fmtA ? fmtA.toUpperCase() : 'another type'}. No free try was used.` }); return; }
      if (!(await pro.allow('asset'))) { await postPro(); return; }
      const stat = await vscode.workspace.fs.stat(uri);
      const plan = sizePlan(stat.size, settings().maxFileMB);
      if (!plan.load) { await post({ type: 'hint', text: plan.message + ' No free try was used.' }); return; }
      await post({ type: 'assetBusy' });
      let report;
      try {
        const data = await vscode.workspace.fs.readFile(uri);
        report = await AC.checkAsset(data, { name, resolve: rel => readOrNull(relFile(folder, rel)), ...assetBudgets() });
      } catch (e) {
        await post({ type: 'assetFailed', message: `The asset check stopped: ${e && e.message ? e.message : e}. No free try was used.` });
        return;
      }
      const md = AC.toMarkdown(report), json = AC.toJson(report);
      tickets.add('asset');
      assetReport = { md, json, pending: !pro.isPro() }; // Pro on: the viewer reports no proUsed, the report saves at once
      await post({ type: 'assetReport', report, md, rows: AC.statRows(report), statusText: AC.STATUS_TEXT[report.status] });
    };
    /** Overlay a second model (Zovo Pro): the user picks model B; the viewer loads it next to this one and reports
     *  proUsed once it is on screen. */
    const overlay = async () => {
      if (!(await pro.allow('overlay'))) { await postPro(); return; }
      const picked = await vscode.window.showOpenDialog({ canSelectFiles: true, canSelectFolders: false, canSelectMany: false, defaultUri: folder, filters: { '3D models': MODEL_EXTS }, openLabel: 'Overlay This Model', title: `Model to overlay on ${name} (Zovo Pro)` });
      if (!picked || !picked[0]) return;
      const b = picked[0];
      const bname = path.posix.basename(b.path);
      const bfmt = formatOf(bname);
      if (!bfmt) { await post({ type: 'hint', text: 'Pick a .glb, .gltf, .stl, .obj, .ply or .3mf file to overlay. No free try was used.' }); return; }
      const stat = await vscode.workspace.fs.stat(b);
      const plan = sizePlan(stat.size, settings().maxFileMB);
      if (!plan.load) { await post({ type: 'hint', text: plan.message + ' No free try was used.' }); return; }
      const data = plainBytes(await vscode.workspace.fs.readFile(b));
      const files = await overlayFiles(b, bfmt, data, Math.max(0, plan.limitMB * 1048576 - data.length));
      tickets.add('overlay');
      await post({ type: 'overlayLoad', name: bname, format: bfmt, data, files });
    };
    const turntable = async () => {
      if (job) { await post({ type: 'hint', text: 'A turntable export is already running.' }); return; }
      if (!(await pro.allow('turntable'))) { await postPro(); return; }
      const pick = await vscode.window.showQuickPick(TURNTABLE.map(t => ({ label: t.label, detail: t.detail, t })), { title: 'Turntable export (Zovo Pro)', placeHolder: 'Size and length of the turn' });
      if (!pick) return;
      const t = pick.t;
      const base = name.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_') || 'model';
      const j = { id: nextJob++, format: t.format, base, written: 0, bytes: 0 };
      if (t.format === 'gif') {
        const target = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.joinPath(folder, `${base}-turntable.gif`), filters: { 'GIF image': ['gif'] }, saveLabel: 'Save Turntable' });
        if (!target) return;
        if (target.toString() === uri.toString() || !/\.gif$/i.test(target.path)) { await post({ type: 'error', message: 'Choose a file name that ends in .gif. The model file is never overwritten.', soft: true }); return; }
        j.target = target;
      } else {
        const dirs = await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true, canSelectMany: false, defaultUri: folder, openLabel: 'Save Frames Here' });
        if (!dirs || !dirs[0]) return;
        j.dir = dirs[0];
      }
      job = j;
      await post({ type: 'turntable', job: j.id, format: t.format, width: t.width, height: t.height, frames: t.frames, seconds: t.seconds });
    };
    // REACH1: a Pro tool started from the toolbar row, the palette or the Explorer. The host asks first (the modal
    // carries the surface), then the webview runs print check or section view; turntable runs here as before.
    const runTool = async (f) => {
      if (!pro) return;
      if (f === 'turntable') { await turntable(); return; }
      if (f === 'asset') { await assetCheck(); await postPro(); return; }
      if (f === 'overlay') { await overlay(); await postPro(); return; }
      if (await pro.allow(f)) { tickets.add(f); await post({ type: 'zovoReachRun', feature: f }); }
      await postPro();
    };
    const tab = { uri, panel, runTool };
    tabs.set(panel, tab); lastTab = tab;
    if (panel.onDidChangeViewState) panel.onDidChangeViewState(e => { if (e.webviewPanel.active) lastTab = tab; });
    const proSub = pro ? pro.onDidChange(() => postPro()) : null;
    const cfgSub = vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('modelViewer.showProFeatures')) postPro(); });

    panel.webview.onDidReceiveMessage(async raw => {
      if (reach && reach.onMessage(raw)) return;
      const v = validateWebviewMessage(raw);
      if (!v.ok) return;
      const msg = v.msg;
      try {
        if (msg.type === 'ready') {
          const stat = await vscode.workspace.fs.stat(uri);
          const s = settings();
          const plan = sizePlan(stat.size, s.maxFileMB);
          await post({
            type: 'init', name, format: formatOf(name), size: stat.size, sizeText: fmtSize(stat.size), plan,
            src: panel.webview.asWebviewUri(uri).toString(), background: s.background, upAxis: s.upAxis,
          });
          await postPro();
          const p = pendingRun.get(uri.toString());
          if (p) { pendingRun.delete(uri.toString()); runAs(p.surface, () => runTool(p.feature)).catch(() => {}); }
          return;
        }
        if (msg.type === 'proAsk') {
          if (!pro) return;
          const f = msg.feature;
          if (f === 'turntable') { await turntable(); return; }
          if (f === 'asset') { await assetCheck(); await postPro(); return; }
          if (f === 'overlay') { await overlay(); await postPro(); return; }
          if (await pro.allow(f)) { tickets.add(f); await post({ type: 'proGo', feature: f }); }
          await postPro();
          return;
        }
        if (msg.type === 'proUsed') {
          // PROVAL4: one try per allowed run (its ticket). A run the host did not allow (no ticket) counts nothing and
          // unlocks nothing; the next run asks again.
          if (!pro || msg.feature === 'turntable' || !tickets.has(msg.feature)) return;
          tickets.delete(msg.feature);
          shown.add(msg.feature);
          if (msg.feature === 'asset' && assetReport) assetReport.pending = false;
          await pro.use(msg.feature);
          await postPro();
          return;
        }
        if (msg.type === 'proClosed') { shown.delete(msg.feature); return; }
        if (msg.type === 'proCmd') {
          if (!pro) return;
          if (msg.cmd === 'getPro') await pro.license.getPro('panel'); // CARD2: the webview Pro section is a panel surface
          else if (msg.cmd === 'unlock') await pro.license.unlock();
          else if (msg.cmd === 'enterKey') await pro.license.unlock('license-key');
          else if (msg.cmd === 'hide') await vscode.commands.executeCommand('workbench.action.openSettings', 'modelViewer.showProFeatures');
          await postPro();
          return;
        }
        if (msg.type === 'printPrefs') { await ctx.globalState.update(PREFS_KEY, cleanPrefs({ ...(ctx.globalState.get(PREFS_KEY) || PRINT_DEFAULTS), ...msg.prefs })); return; }
        if (msg.type === 'saveText') {
          // Only a result this tab shows (the webview shows Save only then). The asset check report is saved from the
          // host's own copy.
          const feature = SAVE_KINDS[msg.kind].feature;
          if (!pro || (!shown.has(feature) && !pro.isPro())) return;
          if (feature === 'asset' && (!assetReport || assetReport.pending)) return;
          const text = feature === 'asset' ? (msg.kind === 'asset-json' ? assetReport.json : assetReport.md) : msg.text;
          const k = SAVE_KINDS[msg.kind];
          const base = name.replace(/\.[^.]+$/, '');
          const target = await vscode.window.showSaveDialog({
            defaultUri: vscode.Uri.joinPath(folder, `${base}${k.suffix}.${k.ext}`), filters: { [k.filter]: [k.ext] }, saveLabel: 'Save',
          });
          if (!target) return;
          if (target.toString() === uri.toString()) { await post({ type: 'error', message: 'The model file is never overwritten. Choose another name.', soft: true }); return; }
          await vscode.workspace.fs.writeFile(target, Buffer.from(text, 'utf8'));
          await post({ type: 'hint', text: `Saved ${target.scheme === 'file' ? target.fsPath : target.toString()}` });
          return;
        }
        if (msg.type === 'turntableFrame') {
          const j = job;
          if (!j || j.id !== msg.job || j.format !== 'png') return;
          const file = vscode.Uri.joinPath(j.dir, `${j.base}-turntable-${String(msg.index).padStart(3, '0')}.png`);
          try { await vscode.workspace.fs.writeFile(file, msg.data); } catch (e) {
            await post({ type: 'turntableAck', job: j.id, index: msg.index, error: e && e.message ? e.message : String(e) });
            return;
          }
          j.written++;
          await post({ type: 'turntableAck', job: j.id, index: msg.index });
          return;
        }
        if (msg.type === 'turntableData') {
          const j = job;
          if (!j || j.id !== msg.job || j.format !== 'gif') return;
          // turntableEnd can arrive while this write runs; it waits for j.pending.
          j.pending = Promise.resolve(vscode.workspace.fs.writeFile(j.target, msg.data)).then(() => { j.written = 1; j.bytes = msg.data.length; });
          await j.pending;
          return;
        }
        if (msg.type === 'turntableEnd') {
          const j = job;
          if (!j || j.id !== msg.job) return;
          job = null;
          let writeError = '';
          if (j.pending) await j.pending.catch(e => { writeError = e && e.message ? e.message : String(e); });
          if (writeError) { await post({ type: 'hint', text: `Turntable export failed: ${writeError}. No free try was used.` }); await postPro(); return; }
          if (msg.ok && j.written) {
            await pro.use('turntable');
            const where = j.format === 'gif' ? `${j.target.scheme === 'file' ? j.target.fsPath : j.target.toString()} (${fmtSize(j.bytes)})` : `${j.written} PNG files in ${j.dir.scheme === 'file' ? j.dir.fsPath : j.dir.toString()}`;
            await post({ type: 'hint', text: `Turntable saved: ${where}` });
          } else {
            await post({ type: 'hint', text: msg.cancelled ? 'Turntable export stopped. No free try was used.' : `Turntable export failed: ${msg.error || 'unknown error'}. No free try was used.` });
          }
          await postPro();
          return;
        }
        if (msg.type === 'needBytes') {
          const stat = await vscode.workspace.fs.stat(uri);
          if (!sizePlan(stat.size, settings().maxFileMB).load) return;
          const data = plainBytes(await vscode.workspace.fs.readFile(uri)); // PROVAL4: bytes, not a JSON Buffer
          await post({ type: 'bytes', data });
          return;
        }
        if (msg.type === 'rendered') { if (!counted) { counted = true; rating.success(); } return; }
        if (msg.type === 'failed') { rating.failure(); return; }
        if (msg.type === 'copy') { await vscode.env.clipboard.writeText(msg.text); await post({ type: 'copied' }); return; }
        if (msg.type === 'screenshot') {
          const base = name.replace(/\.[^.]+$/, '');
          const target = await vscode.window.showSaveDialog({
            defaultUri: vscode.Uri.joinPath(folder, `${base}.png`), filters: { 'PNG image': ['png'] }, saveLabel: 'Save Screenshot',
          });
          if (!target) { await post({ type: 'saved', cancelled: true }); return; }
          if (target.toString() === uri.toString() || !/\.png$/i.test(target.path)) {
            await post({ type: 'error', message: 'Choose a file name that ends in .png. The model file is never overwritten.', soft: true });
            return;
          }
          await vscode.workspace.fs.writeFile(target, msg.data);
          await post({ type: 'saved', path: target.scheme === 'file' ? target.fsPath : target.toString(), bytes: msg.data.length });
        }
      } catch (e) {
        const opening = msg.type === 'ready' || msg.type === 'needBytes';
        if (opening) rating.failure();
        // Errors of a save or a Pro tool go to the status line; the model stays on screen.
        await post({ type: 'error', message: e && e.message ? e.message : String(e), soft: !opening });
      }
    });
    panel.onDidDispose(() => { disposed = true; job = null; if (proSub) proSub.dispose(); cfgSub.dispose(); if (reachSub) reachSub.dispose(); tabs.delete(panel); if (lastTab === tab) lastTab = null; });
  }
}

const TOOL_TITLES = { print: 'Print check', section: 'Section view', turntable: 'Turntable export', asset: 'glTF asset check', overlay: 'Overlay model' };
/** Runs a Pro tool: in the tab of the clicked file (opened first if needed), else in the active STL Viewer tab. */
async function proTool(f, uri) {
  const surface = currentSurface();
  if (uri && uri.scheme) {
    const open = [...tabs.values()].find(t => t.uri.toString() === uri.toString());
    if (open) { if (open.panel.reveal) open.panel.reveal(); return open.runTool(f); }
    pendingRun.set(uri.toString(), { feature: f, surface });
    await vscode.commands.executeCommand('vscode.openWith', uri, VIEW_TYPE);
    return undefined;
  }
  const t = [...tabs.values()].find(x => x.panel.active) || lastTab;
  if (!t) { vscode.window.setStatusBarMessage(`STL Viewer: open a model first, then start ${TOOL_TITLES[f]}.`, 6000); return undefined; }
  return t.runTool(f);
}

function activate(context) {
  rating = createRatingPrompt({ vscode, context, extensionId: 'zovo.3d-model-viewer', section: 'modelViewer', name: 'STL Viewer', policy: 'reach2' }); // RATE7: ask once, after 3 good uses on 2 days, never after a Pro panel
  registerSupport({ vscode, context, prefix: 'modelViewer', selfId: 'zovo.3d-model-viewer' });
  // Zovo Pro (print check, section view, turntable export, glTF asset check, overlay model). Reads local caches only: no network on start.
  pro = createPro({ vscode, context });
  reach = createReach({ vscode, context, ...reachConfig, licensed: () => pro.isPro(), shown: () => pro.shown() });
  reach.registerCtx();
  // CYCLE2B: "Zovo Pro: <tool>" in the editor title bar "..." menu, and the status bar item while our viewer is
  // the active tab (src/reach.js). Nothing is shown on open beyond that; clicks are tagged title / status.
  reach.registerTitle();
  if (reachConfig.cycle2b && reachConfig.cycle2b.status) reach.registerStatus(reachConfig.cycle2b.status);
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('modelViewer.showProFeatures')) reach.refresh(); }));
  if (vscode.window.registerUriHandler) context.subscriptions.push(vscode.window.registerUriHandler({ handleUri: u => pro.handleUri(u) }));
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(VIEW_TYPE, new ModelEditorProvider(context), {
      supportsMultipleEditorsPerDocument: true,
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.commands.registerCommand('modelViewer.openWalkthrough', () =>
      vscode.commands.executeCommand('workbench.action.openWalkthrough', 'zovo.3d-model-viewer#modelViewer.start', false)),
    vscode.commands.registerCommand('modelViewer.printCheck', reach.wrap(uri => proTool('print', uri))),
    vscode.commands.registerCommand('modelViewer.sectionView', reach.wrap(uri => proTool('section', uri))),
    vscode.commands.registerCommand('modelViewer.turntableExport', reach.wrap(uri => proTool('turntable', uri))),
    vscode.commands.registerCommand('modelViewer.assetCheck', reach.wrap(uri => proTool('asset', uri))),
    vscode.commands.registerCommand('modelViewer.overlayModel', reach.wrap(uri => proTool('overlay', uri))),
    vscode.commands.registerCommand('modelViewer.openWith', async uri => {
      const target = uri || (vscode.window.activeTextEditor && vscode.window.activeTextEditor.document.uri);
      if (target) await vscode.commands.executeCommand('vscode.openWith', target, VIEW_TYPE);
    }),
  );
}

function deactivate() {}

module.exports = { activate, deactivate, ModelEditorProvider, VIEW_TYPE };
