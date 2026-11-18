// Zovo Pro tools in the webview (lane PRO4): Print check, Section view, Turntable export. PROVAL4: + glTF asset check
// (the host runs the check, this file shows the report) and Overlay model (a second model in the same view).
// The host decides whether a tool may run (license or a free try) and saves every file. Nothing here talks to the
// network. All text goes in with textContent.
import * as THREE from 'three';
import PC from '../core/printcheck.js';
import G from '../core/gif.js';

const AXES = ['X', 'Y', 'Z'];
const UNITLESS = new Set(['stl', 'obj', 'ply']);

export function setupPro(c) {
  const { h, ui, vscode } = c;
  const view = { shown: false, pro: false, features: {}, prefs: { material: 'PLA', infill: 15, wall: 0.8, diameter: 1.75, pricePerKg: 20, unit: 'mm' } };
  const waiting = {}; // feature -> function to run when the host says go
  const badge = () => h('span', { class: 'pro-badge', text: 'PRO' });
  // EXP3 (CONV6 pattern): a lock mark in the PRO badge once the free try of the tool is used (no lock for a Pro user).
  const LOCK = '<svg class="pro-lock" width="8" height="9" viewBox="0 0 9 10" aria-hidden="true" focusable="false"><path fill="currentColor" d="M2 4V3a2.5 2.5 0 0 1 5 0v1h1v6H1V4h1zm1 0h3V3a1.5 1.5 0 0 0-3 0v1z"/></svg>';
  const triedOut = (f) => !view.pro && !!view.features[f] && view.features[f].left === 0;
  function markBadge(b, f) {
    if (!b) return;
    const out = triedOut(f);
    b.classList.toggle('pro-locked', out);
    if (out) b.innerHTML = 'PRO' + LOCK; else b.textContent = 'PRO';
  }

  // ---------- shared ----------
  // PROVAL4 (HEXFIX1 rule): a free try never unlocks a tool for this tab. Every new run asks the host, which checks
  // the shared counter; only Zovo Pro skips the ask. `fresh` marks a run the host allowed: its result reports proUsed
  // once. Changing the settings of a result already on screen (material, infill, unit, the section slider, the
  // overlay colour) is the same run.
  const fresh = new Set();
  const allowedHere = () => view.pro;
  function ask(f, run) {
    if (view.pro) { run(); return; }
    waiting[f] = run;
    vscode.postMessage({ type: 'proAsk', feature: f });
  }
  function used(f) { if (fresh.has(f)) { fresh.delete(f); if (!view.pro) vscode.postMessage({ type: 'proUsed', feature: f }); } }
  function closed(f) { if (!view.pro) vscode.postMessage({ type: 'proClosed', feature: f }); }
  /** Millimetres per model unit: glTF is in metres, 3MF in millimetres, STL, OBJ and PLY in the unit the user picks. */
  function mmPerUnit() {
    if (c.fmt === 'glb' || c.fmt === 'gltf') return 1000;
    if (c.fmt === '3mf') return 1;
    return PC.UNIT_MM[view.prefs.unit] || 1;
  }

  let soupCache = null;
  /** Visible mesh triangles in model coordinates (before the up-axis turn), in millimetres. */
  function soup() {
    const scale = mmPerUnit();
    if (soupCache && soupCache.scale === scale) return soupCache;
    const model = c.model;
    const inv = new THREE.Matrix4().copy(c.root.matrixWorld).invert();
    const meshes = [];
    let total = 0;
    model.updateMatrixWorld(true);
    model.traverseVisible(o => {
      if (!o.isMesh || o.userData.helper || !o.geometry || !o.geometry.attributes.position) return;
      const g = o.userData.fileGeometry || o.geometry;
      const pos = g.attributes.position;
      const n = g.index ? g.index.count : pos.count;
      const tris = Math.floor(Math.min(n, g.drawRange && Number.isFinite(g.drawRange.count) ? g.drawRange.count : n) / 3);
      if (!tris) return;
      meshes.push({ o, g, tris });
      total += tris;
    });
    if (total > PC.MAX_TRIANGLES) throw new Error(`The Pro tools read up to ${PC.MAX_TRIANGLES.toLocaleString('en-US')} triangles. The visible meshes have ${total.toLocaleString('en-US')}. Hide parts in the scene tree and try again.`);
    const out = new Float64Array(total * 9);
    const m = new THREE.Matrix4(), v = new THREE.Vector3();
    let k = 0;
    for (const { o, g, tris } of meshes) {
      m.multiplyMatrices(inv, o.matrixWorld);
      const pos = g.attributes.position, idx = g.index;
      const start = g.drawRange ? g.drawRange.start || 0 : 0;
      for (let t = 0; t < tris; t++) for (let j = 0; j < 3; j++) {
        const i = start + t * 3 + j;
        v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m);
        out[k++] = v.x * scale; out[k++] = v.y * scale; out[k++] = v.z * scale;
      }
    }
    soupCache = { scale, data: out, triangles: total };
    return soupCache;
  }
  function modelChanged() { soupCache = null; if (print.result) print.stale(); if (section.on) section.rebuild(); }

  // ---------- Print check (side panel) ----------
  const print = (() => {
    const head = h('h2', {}, 'Print check ', badge());
    const body = h('div', { class: 'pro-body' });
    const el = h('section', { class: 'pro-print' }, head, body);
    let problems = null;
    const p = {
      el, result: null, showing: false,
      intro() {
        body.textContent = '';
        const f = view.features.print || {};
        body.append(
          h('p', { class: 'pro-note', text: 'Volume, weight, filament and cost, and a watertight check with open and flipped edges marked, before you slice.' }),
          h('button', { type: 'button', class: 'pro-run', text: 'Run print check', title: 'Zovo Pro', onclick: () => p.start() }),
          h('div', { class: 'pro-meta', text: f.label || '' }),
          links());
      },
      start(go) {
        if (!c.model) return;
        if (!c.stats || !c.stats.meshes) { c.setHint('The print check needs a mesh. This file has only points.'); return; }
        if (go) { fresh.add('print'); p.run(); } else ask('print', () => p.run());
      },
      run() {
        p.running = true;
        body.textContent = '';
        body.append(h('p', { class: 'pro-note', text: 'Checking the mesh...' }));
        setTimeout(() => {
          try {
            const s = soup();
            const t0 = performance.now();
            p.result = PC.analyze(s.data);
            p.ms = performance.now() - t0;
            p.running = false;
            used('print');
            p.render();
          } catch (e) { p.running = false; body.textContent = ''; body.append(h('p', { class: 'pro-note err', text: e && e.message ? e.message : String(e) }), h('button', { type: 'button', text: 'Try again', onclick: () => p.start() })); }
        }, 20);
      },
      stale() {
        const b = body.querySelector('.pro-stale');
        if (b) return;
        body.prepend(h('p', { class: 'pro-note warn pro-stale' }, 'The visible parts changed. ', h('button', { type: 'button', class: 'link', text: 'Run again', onclick: () => p.start() })));
      },
      estimate() {
        const r = p.result, pr = view.prefs;
        return PC.estimate({ volume: r.volume, area: r.area, density: PC.MATERIALS[pr.material] || 1.24, infill: pr.infill / 100, wall: pr.wall, diameter: pr.diameter, pricePerKg: pr.pricePerKg });
      },
      params() { const pr = view.prefs; return { material: pr.material, density: PC.MATERIALS[pr.material], infill: pr.infill / 100, wall: pr.wall, diameter: pr.diameter, pricePerKg: pr.pricePerKg }; },
      render() {
        const r = p.result;
        body.textContent = '';
        const row = (k, v, cls) => h('div', { class: 'row' + (cls ? ' ' + cls : '') }, h('span', { class: 'k', text: k }), h('span', { class: 'v', text: v }));
        const n = x => x.toLocaleString('en-US');
        const f = PC.fmtNum;
        const unitNote = UNITLESS.has(c.fmt) ? `${c.fmt.toUpperCase()} has no unit. Read as` : null;
        const checks = h('div', { class: 'stats' },
          row('Size', `${f(r.max[0] - r.min[0])} × ${f(r.max[1] - r.min[1])} × ${f(r.max[2] - r.min[2])} mm`),
          row('Volume', `${f(Math.abs(r.volume) / 1000)} cm³`),
          row('Surface', `${f(r.area / 100)} cm²`),
          row('Watertight', r.watertight ? (r.flippedEdges ? 'yes, but some faces are flipped' : 'yes') : 'no', r.watertight && !r.flippedEdges ? 'ok' : 'warn'),
          r.openEdges ? row('Open edges', n(r.openEdges), 'warn') : null,
          r.nonManifoldEdges ? row('Non-manifold', `${n(r.nonManifoldEdges)} edges`, 'warn') : null,
          r.flippedEdges ? row('Flipped', `${n(r.flippedEdges)} edges between faces that point opposite ways`, 'warn') : null,
          r.inverted ? row('Inside out', 'the faces point inwards (negative volume)', 'warn') : null,
          r.degenerate ? row('Degenerate', `${n(r.degenerate)} zero-area triangles`) : null,
          row('Parts', `${n(r.shells)} ${r.shells === 1 ? 'shell' : 'separate shells'}`),
          row('Triangles', `${n(r.triangles)} (${Math.round(p.ms)} ms)`));
        const mat = h('select', { 'aria-label': 'Material' }, ...Object.keys(PC.MATERIALS).map(m => h('option', { value: m, text: `${m} (${PC.MATERIALS[m]} g/cm³)` })));
        mat.value = view.prefs.material;
        const numIn = (key, label, min, max, step, suffix) => {
          const i = h('input', { type: 'number', min: String(min), max: String(max), step: String(step), 'aria-label': label, class: 'pro-num' });
          i.value = String(view.prefs[key]);
          i.addEventListener('change', () => { const v = Number(i.value); if (Number.isFinite(v) && v >= min && v <= max) { view.prefs[key] = v; savePrefs(key); p.renderEstimate(); } else i.value = String(view.prefs[key]); });
          return h('label', { class: 'pro-field' }, h('span', { text: label }), i, suffix ? h('span', { class: 'pro-suffix', text: suffix }) : null);
        };
        const dia = h('select', { 'aria-label': 'Filament diameter' }, h('option', { value: '1.75', text: '1.75 mm' }), h('option', { value: '2.85', text: '2.85 mm' }), h('option', { value: '3', text: '3 mm' }));
        dia.value = String(view.prefs.diameter);
        mat.addEventListener('change', () => { view.prefs.material = mat.value; savePrefs('material'); p.renderEstimate(); });
        dia.addEventListener('change', () => { view.prefs.diameter = Number(dia.value); savePrefs('diameter'); p.renderEstimate(); });
        const fields = h('div', { class: 'pro-fields' },
          h('label', { class: 'pro-field' }, h('span', { text: 'Material' }), mat),
          numIn('infill', 'Infill', 0, 100, 5, '%'), numIn('wall', 'Walls', 0, 20, 0.1, 'mm'),
          h('label', { class: 'pro-field' }, h('span', { text: 'Filament' }), dia),
          numIn('pricePerKg', 'Price', 0, 100000, 1, 'per kg'));
        if (unitNote) {
          const u = h('select', { 'aria-label': 'Model unit' }, ...['mm', 'cm', 'm', 'in'].map(x => h('option', { value: x, text: x })));
          u.value = view.prefs.unit;
          u.addEventListener('change', () => { view.prefs.unit = u.value; savePrefs('unit'); soupCache = null; p.run(); if (section.on) section.rebuild(); });
          fields.prepend(h('label', { class: 'pro-field' }, h('span', { text: 'Unit' }), u, h('span', { class: 'pro-suffix', text: 'per model unit' })));
        }
        p.est = h('div', { class: 'stats' });
        const probs = r.openEdges + r.nonManifoldEdges + r.flippedEdges;
        const showBtn = probs ? h('button', { type: 'button', 'aria-pressed': String(p.showing), text: 'Mark problems', title: 'Open edges in red, non-manifold and flipped edges in magenta', onclick: () => { p.mark(!p.showing); showBtn.setAttribute('aria-pressed', String(p.showing)); } }) : null;
        const actions = h('div', { class: 'pro-actions' }, showBtn,
          h('button', { type: 'button', text: 'Copy report', onclick: () => vscode.postMessage({ type: 'copy', text: p.markdown() }) }),
          h('button', { type: 'button', text: 'Save .md', onclick: () => vscode.postMessage({ type: 'saveText', kind: 'report-md', text: p.markdown() }) }),
          h('button', { type: 'button', text: 'Save .json', onclick: () => vscode.postMessage({ type: 'saveText', kind: 'report-json', text: p.json() }) }));
        body.append(checks, h('h3', { text: 'Weight and cost (estimate)' }), fields, p.est, actions,
          h('p', { class: 'pro-note small', text: (unitNote ? `${unitNote} ${view.prefs.unit}. ` : '') + 'Walls are printed solid and the inside at the infill. Supports, brim and top and bottom layers are not counted; your slicer gives the exact figure.' }));
        p.renderEstimate();
        if (p.showing) p.mark(true);
      },
      renderEstimate() {
        if (!p.est) return;
        const e = p.estimate(), f = PC.fmtNum;
        p.est.textContent = '';
        const row = (k, v) => h('div', { class: 'row' }, h('span', { class: 'k', text: k }), h('span', { class: 'v', text: v }));
        p.est.append(row('Weight', `${f(e.grams, 1)} g (solid ${f(e.solidGrams, 1)} g)`), row('Filament', `${f(e.filamentMeters, 2)} m`), row('Cost', `${f(e.cost, 2)} at ${f(view.prefs.pricePerKg, 2)} per kg`));
      },
      markdown() { return PC.reportMarkdown(p.result, p.estimate(), { ...p.params(), material: view.prefs.material }, c.name); },
      json() {
        const r = p.result, e = p.estimate();
        return JSON.stringify({
          file: c.name, mmPerModelUnit: mmPerUnit(), sizeMm: [0, 1, 2].map(i => r.max[i] - r.min[i]), volumeCm3: Math.abs(r.volume) / 1000, areaCm2: r.area / 100,
          triangles: r.triangles, watertight: r.watertight, openEdges: r.openEdges, nonManifoldEdges: r.nonManifoldEdges, flippedEdges: r.flippedEdges,
          degenerateTriangles: r.degenerate, shells: r.shells, insideOut: r.inverted,
          estimate: { ...p.params(), grams: e.grams, solidGrams: e.solidGrams, filamentMeters: e.filamentMeters, cost: e.cost },
        }, null, 2) + '\n';
      },
      mark(on) {
        p.showing = on;
        if (problems) { c.root.remove(problems); problems.traverse(o => o.geometry && o.geometry.dispose()); problems = null; }
        if (on && p.result) {
          const s = 1 / mmPerUnit();
          problems = new THREE.Group();
          problems.userData.helper = true;
          const add = (list, color) => {
            if (!list.length) return;
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(list.map(x => x * s), 3));
            const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, depthTest: false }));
            l.renderOrder = 997; l.userData.helper = true;
            problems.add(l);
          };
          add(p.result.openEdgeList, 0xff2d2d);
          add(p.result.badEdgeList, 0xff38f5);
          c.root.add(problems);
          c.setHint(`Marked ${(p.result.openEdges + p.result.nonManifoldEdges + p.result.flippedEdges).toLocaleString('en-US')} problem edges: open in red, non-manifold and flipped in magenta.`);
        }
        c.invalidate();
      },
    };
    return p;
  })();

  function links() {
    if (view.pro) return null;
    const a = (text, cmd, title) => h('button', { type: 'button', class: 'link', text, title, onclick: () => vscode.postMessage({ type: 'proCmd', cmd }) });
    return h('div', { class: 'pro-links' }, a('Get Zovo Pro', 'getPro', 'USD 19 once, all Zovo viewers'), ' · ', a('Unlock', 'unlock', 'GitHub Sponsors or a license key'), ' · ', a('Hide Pro tools', 'hide', 'Setting modelViewer.showProFeatures'));
  }
  /** Send only the field that changed, so two quick changes can never undo each other. */
  function savePrefs(key) { vscode.postMessage({ type: 'printPrefs', prefs: { [key]: view.prefs[key] } }); }

  // ---------- Section view ----------
  const section = (() => {
    const plane = new THREE.Plane();
    const axisSel = h('select', { 'aria-label': 'Section axis', title: 'Cut along this model axis' }, ...AXES.map((a, i) => h('option', { value: String(i), text: a })));
    const slider = h('input', { type: 'range', min: '0', max: '1000', step: '1', value: '500', 'aria-label': 'Section position' });
    const pos = h('span', { class: 'timetext' });
    const flip = h('button', { type: 'button', text: 'Flip', title: 'Show the other side of the cut', 'aria-pressed': 'false' });
    const read = h('span', { class: 'pro-read' });
    const svg = h('button', { type: 'button', text: 'Save SVG', title: 'Save the outline of the cut as an SVG drawing in millimetres' });
    const close = h('button', { type: 'button', text: 'Close', title: 'Close the section view' });
    const bar = h('div', { class: 'animbar sectionbar', hidden: true }, h('span', { class: 'label', text: 'Section' }), axisSel, slider, pos, flip, read, h('span', { class: 'grow' }), svg, close);
    const s = { bar, on: false, axis: 2, t: 0.5, flipped: false, sec: null, bounds: null, outline: null, caps: [], sides: new Map(), raf: 0 };
    const capMat = new THREE.MeshBasicMaterial({ color: 0xe8743b, side: THREE.BackSide, clippingPlanes: [plane] });

    function bounds() {
      const d = soup().data;
      const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < d.length; i += 3) for (let k = 0; k < 3; k++) { const v = d[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
      return { mn, mx };
    }
    function valueMm() { const b = s.bounds; return b.mn[s.axis] + s.t * (b.mx[s.axis] - b.mn[s.axis]); }
    function update() {
      s.raf = 0;
      const span = s.bounds.mx[s.axis] - s.bounds.mn[s.axis];
      // Nudged off the exact value, so a plane through a row of corners still cuts cleanly.
      const v = valueMm() + span * 1.2345e-7;
      const scale = mmPerUnit();
      const n = new THREE.Vector3();
      n.setComponent(s.axis, s.flipped ? 1 : -1);
      plane.copy(new THREE.Plane(n, s.flipped ? -v / scale : v / scale)).applyMatrix4(c.root.matrixWorld);
      s.sec = PC.section(soup().data, s.axis, v);
      if (s.outline) { c.root.remove(s.outline); s.outline.geometry.dispose(); s.outline = null; }
      if (s.sec.segments.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(s.sec.segments.map(x => x / scale), 3));
        s.outline = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffd400, depthTest: false }));
        s.outline.renderOrder = 996; s.outline.userData.helper = true;
        c.root.add(s.outline);
      }
      pos.textContent = `${AXES[s.axis].toLowerCase()} = ${PC.fmtNum(v)} mm`;
      const loops = s.sec.loops.filter(l => l.closed).length;
      read.textContent = s.sec.loops.length
        ? `Area ${PC.fmtNum(s.sec.area / 100)} cm², perimeter ${PC.fmtNum(s.sec.perimeter)} mm, ${loops} ${loops === 1 ? 'outline' : 'outlines'}${s.sec.open ? `, ${s.sec.open} open (the mesh has a hole here)` : ''}`
        : 'The plane misses the model here.';
      svg.disabled = !loops;
      c.invalidate();
    }
    const schedule = () => { if (!s.raf) s.raf = requestAnimationFrame(update); };
    function clip(on) {
      for (const cap of s.caps) cap.parent && cap.parent.remove(cap);
      s.caps = [];
      c.renderer.localClippingEnabled = on;
      c.eachMaterial(m => {
        if (on) { if (!s.sides.has(m)) s.sides.set(m, m.side); m.side = THREE.FrontSide; m.clippingPlanes = [plane]; }
        else { if (s.sides.has(m)) m.side = s.sides.get(m); m.clippingPlanes = null; }
        m.needsUpdate = true;
      });
      if (!on) s.sides.clear();
      if (on) {
        const meshes = [];
        c.model.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && !o.userData.helper) meshes.push(o); });
        for (const o of meshes) {
          const cap = new THREE.Mesh(o.geometry, capMat);
          cap.userData.helper = true;
          cap.raycast = () => {};
          o.add(cap);
          s.caps.push(cap);
        }
      }
    }
    s.open = (go) => {
      if (!c.model) return;
      if (!c.stats || !c.stats.meshes) { c.setHint('The section view needs a mesh. This file has only points.'); return; }
      if (go) fresh.add('section');
      (go ? (fn) => fn() : (fn) => ask('section', fn))(() => {
        try { s.bounds = bounds(); } catch (e) { c.setHint(e && e.message ? e.message : String(e)); return; }
        s.on = true;
        s.axis = c.upAxis === 'z' ? 2 : 1;
        axisSel.value = String(s.axis);
        bar.hidden = false;
        ui.sectionBtn.setAttribute('aria-pressed', 'true');
        clip(true);
        update();
        used('section');
        c.resize();
        c.setHint('Section: drag the slider to move the cut. The cut face shows in orange.');
      });
    };
    s.close = () => {
      if (!s.on) return;
      s.on = false;
      closed('section');
      bar.hidden = true;
      ui.sectionBtn.setAttribute('aria-pressed', 'false');
      clip(false);
      if (s.outline) { c.root.remove(s.outline); s.outline.geometry.dispose(); s.outline = null; }
      c.resize();
      c.invalidate();
    };
    s.rebuild = () => { if (!s.on) return; try { s.bounds = bounds(); clip(true); update(); } catch (e) { c.setHint(e && e.message ? e.message : String(e)); s.close(); } };
    slider.addEventListener('input', () => { s.t = Number(slider.value) / 1000; schedule(); });
    axisSel.addEventListener('change', () => { s.axis = Number(axisSel.value); schedule(); });
    flip.addEventListener('click', () => { s.flipped = !s.flipped; flip.setAttribute('aria-pressed', String(s.flipped)); schedule(); });
    close.addEventListener('click', () => s.close());
    svg.addEventListener('click', () => {
      if (!s.sec) return;
      const text = PC.sectionSvg(s.sec, `${c.name}, section at ${AXES[s.axis].toLowerCase()} = ${PC.fmtNum(valueMm())} mm`);
      if (text) vscode.postMessage({ type: 'saveText', kind: 'section-svg', text });
    });
    return s;
  })();

  // ---------- Turntable export ----------
  const turn = { busy: false, cancel: false, acks: new Map() };
  async function runTurntable(j) {
    if (turn.busy || !c.model) { vscode.postMessage({ type: 'turntableEnd', job: j.job, ok: false, error: 'another export is running' }); return; }
    turn.busy = true; turn.cancel = false;
    const r = c.renderer, cam = c.camera, target = c.controls.target.clone();
    const prev = { pr: r.getPixelRatio(), size: r.getSize(new THREE.Vector2()), pos: cam.position.clone(), aspect: cam.aspect, playing: c.isPlaying() };
    if (prev.playing) c.setPlaying(false);
    const w = j.width, hh = j.height;
    let frames = 0;
    try {
      r.setPixelRatio(1);
      r.setSize(w, hh, false);
      cam.aspect = w / hh;
      cam.updateProjectionMatrix();
      const sph = new THREE.Spherical().setFromVector3(prev.pos.clone().sub(target));
      const theta0 = sph.theta;
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = hh;
      const g2 = canvas.getContext('2d', { willReadFrequently: true });
      const gif = j.format === 'gif' ? G.createGifWriter(w, hh) : null;
      const delay = Math.round((j.seconds * 100) / j.frames);
      for (let i = 0; i < j.frames; i++) {
        if (turn.cancel) throw Object.assign(new Error('stopped'), { cancelled: true });
        sph.theta = theta0 + (i / j.frames) * Math.PI * 2;
        cam.position.setFromSpherical(sph).add(target);
        cam.lookAt(target);
        r.render(c.scene, cam);
        g2.clearRect(0, 0, w, hh);
        g2.drawImage(r.domElement, 0, 0, w, hh);
        if (gif) gif.addFrame(g2.getImageData(0, 0, w, hh).data, delay);
        else {
          const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
          if (!blob) throw new Error('The frame could not be encoded as PNG.');
          const data = new Uint8Array(await blob.arrayBuffer());
          const ack = new Promise((res, rej) => { turn.acks.set(i, { res, rej }); setTimeout(() => rej(new Error('VS Code did not confirm the frame within 30 s.')), 30000); });
          vscode.postMessage({ type: 'turntableFrame', job: j.job, index: i, data });
          await ack;
        }
        frames++;
        c.setHint(`Turntable: frame ${i + 1} of ${j.frames}${gif ? `, ${(gif.size / 1048576).toFixed(1)} MB` : ''}. Esc stops.`);
        await new Promise(res => setTimeout(res, 0));
      }
      if (gif) vscode.postMessage({ type: 'turntableData', job: j.job, data: gif.finish() });
      vscode.postMessage({ type: 'turntableEnd', job: j.job, ok: true, frames });
    } catch (e) {
      vscode.postMessage({ type: 'turntableEnd', job: j.job, ok: false, cancelled: !!(e && e.cancelled), frames, error: e && e.message ? String(e.message).slice(0, 400) : String(e) });
    } finally {
      turn.acks.clear();
      r.setPixelRatio(prev.pr);
      r.setSize(prev.size.x, prev.size.y, false);
      cam.aspect = prev.aspect;
      cam.updateProjectionMatrix();
      cam.position.copy(prev.pos);
      cam.lookAt(target);
      c.controls.update();
      if (prev.playing) c.setPlaying(true);
      turn.busy = false;
      c.resize();
      c.invalidate();
    }
  }
  window.addEventListener('keydown', e => { if (turn.busy && e.key === 'Escape') { turn.cancel = true; e.preventDefault(); e.stopPropagation(); } }, true);

  // ---------- glTF asset check (PROVAL4) ----------
  // The host reads the file and runs src/core/assetcheck.js; this panel shows the report. Copy and Save use the host's
  // copy of the report text.
  const asset = (() => {
    const head = h('h2', {}, 'glTF asset check ', badge());
    const body = h('div', { class: 'pro-body' });
    const el = h('section', { class: 'pro-asset' }, head, body);
    const SEV = { error: 'Error', warning: 'Warning', note: 'Note' };
    const a = {
      el, report: null, busy: false,
      applies: () => c.fmt === 'glb' || c.fmt === 'gltf',
      intro() {
        body.textContent = '';
        const f = view.features.asset || {};
        body.append(
          h('p', { class: 'pro-note', text: 'Checks this file before you ship it: structure, references, buffer and accessor ranges, min/max, indices, normals, degenerate triangles, textures, unused parts, with scene stats and bytes by part.' }),
          h('button', { type: 'button', class: 'pro-run', text: 'Run asset check', title: 'Zovo Pro', onclick: () => a.start() }),
          h('div', { class: 'pro-meta', text: f.label || '' }));
      },
      start() { if (!a.busy) vscode.postMessage({ type: 'proAsk', feature: 'asset' }); },
      busyNow() { a.busy = true; c.showPanel(); body.textContent = ''; body.append(h('p', { class: 'pro-note', text: 'Checking the asset...' })); },
      failed(text) { a.busy = false; body.textContent = ''; body.append(h('p', { class: 'pro-note err', text }), h('button', { type: 'button', text: 'Try again', onclick: () => a.start() })); },
      show(m) {
        a.busy = false;
        a.report = m;
        fresh.add('asset');
        const r = m.report;
        body.textContent = '';
        const n = x => Number(x).toLocaleString('en-US');
        const cls = r.status === 'fail' ? 'warn' : r.status === 'warn' ? 'caution' : 'ok';
        body.append(h('div', { class: 'stats' },
          h('div', { class: 'row ' + cls }, h('span', { class: 'k', text: 'Result' }), h('span', { class: 'v', text: m.statusText })),
          h('div', { class: 'row' }, h('span', { class: 'k', text: 'Found' }), h('span', { class: 'v', text: `${n(r.counts.error)} errors, ${n(r.counts.warning)} warnings, ${n(r.counts.note)} notes` }))));
        const list = h('div', { class: 'asset-list' });
        for (const i of r.issues.slice(0, 200)) {
          const ex = i.examples.map(e => h('li', { text: e.where + (e.detail ? `: ${e.detail}` : '') }));
          if (i.count > i.examples.length) ex.push(h('li', { class: 'more', text: `and ${n(i.count - i.examples.length)} more (all in Save .json)` }));
          list.append(h('details', { class: 'asset-item sev-' + i.severity },
            h('summary', {}, h('span', { class: 'sev', text: SEV[i.severity] || i.severity }), ' ', i.title, h('span', { class: 'cnt', text: ` ${n(i.count)}` })),
            h('ul', {}, ...ex)));
        }
        if (r.issues.length) body.append(list);
        const rows = h('div', { class: 'stats' }, ...m.rows.map(([k, v]) => h('div', { class: 'row' }, h('span', { class: 'k', text: k }), h('span', { class: 'v', text: v }))));
        body.append(h('h3', { text: 'Scene stats' }), rows,
          h('div', { class: 'pro-actions' },
            h('button', { type: 'button', text: 'Copy report', onclick: () => vscode.postMessage({ type: 'copy', text: m.md }) }),
            h('button', { type: 'button', text: 'Save .md', onclick: () => vscode.postMessage({ type: 'saveText', kind: 'asset-md', text: '' }) }),
            h('button', { type: 'button', text: 'Save .json', onclick: () => vscode.postMessage({ type: 'saveText', kind: 'asset-json', text: '' }) }),
            h('button', { type: 'button', text: 'Run again', title: 'Check the file again (a new run)', onclick: () => a.start() })),
          h('p', { class: 'pro-note small', text: `Budgets: textures up to ${r.budgets.maxTextureSize} px${r.budgets.maxTriangles ? `, ${n(r.budgets.maxTriangles)} triangles` : ''}${r.budgets.maxDrawCalls ? `, ${n(r.budgets.maxDrawCalls)} draw calls` : ''} (settings modelViewer.assetCheck.*). Checked offline in ${r.ms} ms.` }));
        c.showPanel();
        if (el.scrollIntoView) el.scrollIntoView({ block: 'start' });
        used('asset');
        c.setHint(`glTF asset check: ${m.statusText}.`);
      },
    };
    return a;
  })();

  // ---------- Overlay model (PROVAL4) ----------
  // Model B in its own group next to the viewer's model, with its own colour and opacity, aligned by origin or by the
  // centre of the bounding boxes. Each load of a model B is one run; its controls change only how B is drawn.
  const overlay = (() => {
    const group = new THREE.Group();
    group.name = 'overlay';
    group.userData.helper = true; // not part of the viewer's model: stats, measure and the A-side Pro tools ignore it
    const name = h('span', { class: 'ov-name' });
    const color = h('input', { type: 'color', value: '#ff4fa3', 'aria-label': 'Colour of the overlay model', title: 'Colour of the overlay model' });
    const opacity = h('input', { type: 'range', min: '10', max: '100', step: '5', value: '60', 'aria-label': 'Opacity of the overlay model', title: 'Opacity' });
    const align = h('select', { 'aria-label': 'Align', title: 'How model B sits against this model' }, h('option', { value: 'origin', text: 'Align: origins' }), h('option', { value: 'center', text: 'Align: box centres' }));
    const SCALES = [['1', 'Scale: 1:1'], ['0.001', 'Scale: mm to m'], ['1000', 'Scale: m to mm'], ['25.4', 'Scale: in to mm'], ['0.0393700787', 'Scale: mm to in']];
    const scale = h('select', { 'aria-label': 'Scale of the overlay model', title: 'Scale of model B, for files in other units' }, ...SCALES.map(([v, t]) => h('option', { value: v, text: t })));
    const up = h('select', { 'aria-label': 'Up axis of the overlay model', title: 'Which axis of model B points up' }, h('option', { value: 'y', text: 'B: Y up' }), h('option', { value: 'z', text: 'B: Z up' }));
    const visible = h('button', { type: 'button', text: 'Show B', 'aria-pressed': 'true', title: 'Show or hide the overlay model' });
    const fit = h('button', { type: 'button', text: 'Fit both', title: 'Fit both models in view' });
    const read = h('span', { class: 'pro-read' });
    const remove = h('button', { type: 'button', text: 'Remove', title: 'Remove the overlay model' });
    const bar = h('div', { class: 'animbar overlaybar', hidden: true }, h('span', { class: 'label', text: 'Overlay' }), name, color, opacity, align, scale, up, visible, fit, read, h('span', { class: 'grow' }), remove);
    const o = { bar, group, on: false, obj: null, name: '', fmt: '' };
    const mats = [];
    function paint() {
      const col = new THREE.Color(color.value), op = Number(opacity.value) / 100;
      for (const m of mats) { m.color.copy(col); m.opacity = op; m.transparent = op < 1; m.depthWrite = op >= 1; m.needsUpdate = true; }
      c.invalidate();
    }
    function place() {
      if (!o.obj) return;
      const sc = Number(scale.value) || 1;
      group.position.set(0, 0, 0);
      group.rotation.set(up.value === 'z' ? -Math.PI / 2 : 0, 0, 0);
      group.scale.setScalar(sc);
      group.updateMatrixWorld(true);
      const bb = c.visibleBox(group), ba = c.visibleBox(c.root);
      if (align.value === 'center' && !bb.isEmpty() && !ba.isEmpty()) {
        group.position.copy(ba.getCenter(new THREE.Vector3()).sub(bb.getCenter(new THREE.Vector3())));
        group.updateMatrixWorld(true);
      }
      // the offset of the box centres, in the axes and unit of this model (before its up-axis turn)
      const b2 = c.visibleBox(group);
      if (!b2.isEmpty() && !ba.isEmpty()) {
        const inv = new THREE.Matrix4().copy(c.root.matrixWorld).invert();
        const d = b2.getCenter(new THREE.Vector3()).sub(ba.getCenter(new THREE.Vector3())).applyMatrix3(new THREE.Matrix3().setFromMatrix4(inv));
        const f = x => PC.fmtNum(Math.abs(x) < 1e-9 ? 0 : x);
        read.textContent = `${o.tris.toLocaleString('en-US')} tris · centre offset ${f(d.x)}, ${f(d.y)}, ${f(d.z)} ${c.sceneUnit}`;
      }
      c.invalidate();
    }
    function clear() {
      if (o.obj) { group.remove(o.obj); o.obj.traverse(x => { if (x.geometry) x.geometry.dispose(); }); }
      for (const m of mats) m.dispose();
      mats.length = 0;
      o.obj = null;
    }
    o.close = () => {
      if (!o.on) return;
      clear();
      o.on = false;
      bar.hidden = true;
      ui.overlayBtn.setAttribute('aria-pressed', 'false');
      closed('overlay');
      c.resize(); c.invalidate();
      c.setHint('Overlay removed.');
    };
    o.load = async (m) => {
      const bytes = m.data instanceof Uint8Array ? m.data : new Uint8Array(m.data);
      c.setHint(`Loading ${m.name} as the overlay...`);
      let res;
      try { res = await c.parseModel(bytes, m.format, m.name, m.files || {}); } catch (e) {
        fresh.delete('overlay');
        c.setHint(`${m.name} could not be overlaid: ${String(e && e.message ? e.message : e).replace(/\.+$/, '')}. No free try was used.`);
        return;
      }
      // the materials of the new model B; they replace the old overlay's only once B has something to draw
      let tris = 0;
      const own = [];
      res.object.traverse(x => {
        if (x.isMesh && x.geometry) {
          const g = x.geometry, mat = new THREE.MeshStandardMaterial({ metalness: 0, roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
          own.push(mat); x.material = mat;
          tris += Math.floor((g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0) / 3);
        } else if (x.isPoints) { const mat = new THREE.PointsMaterial({ size: x.material && x.material.size ? x.material.size : 0.01, sizeAttenuation: true }); own.push(mat); x.material = mat; }
        x.userData.helper = true;
      });
      if (!own.length) { fresh.delete('overlay'); c.setHint(`${m.name} has no meshes or points to overlay. No free try was used.`); return; }
      clear(); // removes the old model B and its materials; then B's own materials take colour and opacity in paint()
      mats.push(...own);
      o.obj = res.object; o.tris = tris; o.name = m.name; o.fmt = m.format;
      group.add(o.obj);
      if (!group.parent) c.scene.add(group);
      // B's own up axis (the up-axis setting, else by format) and units that match this model where the formats tell
      const set = c.initUp === 'y' || c.initUp === 'z' ? c.initUp : (m.format === 'stl' || m.format === '3mf' ? 'z' : 'y');
      up.value = set;
      const unitOf = f => (f === 'glb' || f === 'gltf' ? 'm' : f === '3mf' ? 'mm' : '');
      const ua = unitOf(c.fmt), ub = unitOf(m.format);
      scale.value = ua === 'm' && ub === 'mm' ? '0.001' : ua === 'mm' && ub === 'm' ? '1000' : '1';
      group.visible = true; visible.setAttribute('aria-pressed', 'true');
      name.textContent = m.name;
      name.title = m.name;
      o.on = true;
      bar.hidden = false;
      ui.overlayBtn.setAttribute('aria-pressed', 'true');
      paint();
      place();
      c.resize();
      const both = c.visibleBox(c.root).union(c.visibleBox(group));
      if (!both.isEmpty()) c.fitBox(both);
      used('overlay');
      c.setHint(`Overlay: ${m.name} in colour over ${c.name}.${res.notes.length ? ' ' + res.notes.join(' ') : ''} Change its colour, opacity and alignment in the bar above.`);
    };
    color.addEventListener('input', paint);
    opacity.addEventListener('input', paint);
    for (const s of [align, scale, up]) s.addEventListener('change', place);
    visible.addEventListener('click', () => { group.visible = !group.visible; visible.setAttribute('aria-pressed', String(group.visible)); c.invalidate(); });
    fit.addEventListener('click', () => { const b = c.visibleBox(c.root).union(c.visibleBox(group)); if (!b.isEmpty()) c.fitBox(b); });
    remove.addEventListener('click', () => o.close());
    o.realign = () => { if (o.on) place(); };
    o.probe = () => (o.on ? { name: o.name, format: o.fmt, tris: o.tris, visible: group.visible, align: align.value, scale: Number(scale.value), opacity: Number(opacity.value) / 100, color: color.value, readout: read.textContent, drawn: mats.map(x => ({ color: '#' + x.color.getHexString(), opacity: x.opacity })) } : null);
    return o;
  })();

  // ---------- toolbar, panel, state ----------
  ui.sectionBtn = h('button', { type: 'button', title: 'Section view: cut the model with a plane and measure the cut (Zovo Pro)', 'aria-pressed': 'false', onclick: () => (section.on ? section.close() : section.open()) }, 'Section ', badge());
  ui.turnBtn = h('button', { type: 'button', title: 'Turntable export: save a 360 degree turn as a GIF or PNG frames (Zovo Pro)', onclick: () => { if (!turn.busy) vscode.postMessage({ type: 'proAsk', feature: 'turntable' }); } }, 'Turntable ', badge());
  ui.overlayBtn = h('button', { type: 'button', title: 'Overlay model: load a second model into this view to compare them (Zovo Pro)', 'aria-pressed': 'false', onclick: () => { if (c.model) vscode.postMessage({ type: 'proAsk', feature: 'overlay' }); } }, 'Overlay ', badge());

  function applyView() {
    const show = view.shown || view.pro;
    for (const b of [ui.sectionBtn, ui.turnBtn, ui.overlayBtn]) b.hidden = !show;
    print.el.hidden = !show;
    asset.el.hidden = !(show || asset.report) || !asset.applies();
    const lab = f => (view.features[f] && view.features[f].label) || '';
    const set = (btn, f) => { const b = btn.querySelector('.pro-badge'); if (!b) return; b.hidden = allowedHere(f); markBadge(b, f); b.title = lab(f) || 'Zovo Pro'; };
    set(ui.sectionBtn, 'section'); set(ui.turnBtn, 'turntable'); set(ui.overlayBtn, 'overlay');
    const ab = asset.el.querySelector('h2 .pro-badge');
    if (ab) { ab.hidden = view.pro; markBadge(ab, 'asset'); ab.title = lab('asset'); }
    if (!asset.report && !asset.busy) asset.intro();
    const pb = print.el.querySelector('h2 .pro-badge');
    if (pb) { pb.hidden = allowedHere('print'); markBadge(pb, 'print'); pb.title = lab('print'); }
    if (!print.result && !print.running) print.intro();
  }

  applyView(); // hidden until the host sends the Pro state

  // REACH1: the host asked to start a tool (toolbar row, palette or Explorer) after its own check. Waits for the model.
  let reachPending = null;
  function reachRun(f) {
    if (!c.model) { reachPending = f; return; }
    // PROVAL4: the host already checked the counter for this run, so it starts without a second ask
    if (f === 'print') { if (ui.side && ui.side.hidden && ui.panelBtn) ui.panelBtn.click(); print.start(true); }
    else if (f === 'section') { if (!section.on) section.open(true); }
  }

  return {
    sectionBar: section.bar,
    overlayBar: overlay.bar,
    panel: print.el,
    assetPanel: asset.el,
    busy: () => turn.busy,
    modelChanged() { modelChanged(); overlay.realign(); },
    loaded() { applyView(); if (reachPending) { const f = reachPending; reachPending = null; reachRun(f); } },
    onMessage(m) {
      if (m.type === 'pro') {
        view.shown = !!m.shown; view.pro = !!m.pro; view.features = m.features || {};
        if (m.prefs) view.prefs = { ...view.prefs, ...m.prefs };
        applyView();
        return true;
      }
      if (m.type === 'zovoReachRun') { reachRun(m.feature); return true; }
      if (m.type === 'proGo') { const run = waiting[m.feature]; delete waiting[m.feature]; if (run) { fresh.add(m.feature); run(); } return true; }
      if (m.type === 'assetBusy') { asset.busyNow(); return true; }
      if (m.type === 'assetFailed') { asset.failed(String(m.message || '')); return true; }
      if (m.type === 'assetReport') { asset.show(m); return true; }
      if (m.type === 'overlayLoad') { fresh.add('overlay'); overlay.load(m); return true; }
      if (m.type === 'turntable') { runTurntable(m); return true; }
      if (m.type === 'turntableAck') {
        const a = turn.acks.get(m.index);
        if (a) { turn.acks.delete(m.index); if (m.error) a.rej(new Error(m.error)); else a.res(); }
        return true;
      }
      return false;
    },
    probe: () => ({ view: { ...view }, print: print.result ? { watertight: print.result.watertight, volume: print.result.volume, area: print.result.area, openEdges: print.result.openEdges, shells: print.result.shells } : null, section: section.on ? { axis: section.axis, area: section.sec && section.sec.area, loops: section.sec && section.sec.loops.length } : null, turntableBusy: turn.busy, asset: asset.report ? { status: asset.report.report.status, counts: asset.report.report.counts } : null, overlay: overlay.probe() }),
  };
}
