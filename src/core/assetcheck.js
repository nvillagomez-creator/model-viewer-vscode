'use strict';
// glTF asset check (Zovo Pro, PROVAL4). Our own rule set for .gltf and .glb files, written for this viewer: container
// and required fields, references, buffer and accessor ranges, accessor min/max against the data, index ranges,
// normals, degenerate triangles, textures (missing, size, power of two), unused parts, animation and skin data, and
// scene stats with bytes by part. Runs in the extension host and in the tests: no vscode import, no network. Files the
// asset points to are read through the resolve() callback the caller passes (the host reads them next to the model).

const COMP = { 5120: { name: 'BYTE', size: 1, int: true }, 5121: { name: 'UNSIGNED_BYTE', size: 1, int: true }, 5122: { name: 'SHORT', size: 2, int: true }, 5123: { name: 'UNSIGNED_SHORT', size: 2, int: true }, 5125: { name: 'UNSIGNED_INT', size: 4, int: true }, 5126: { name: 'FLOAT', size: 4, int: false } };
const TYPES = { SCALAR: [1, 1], VEC2: [2, 1], VEC3: [3, 1], VEC4: [4, 1], MAT2: [2, 2], MAT3: [3, 3], MAT4: [4, 4] };
const MODES = { 0: 'points', 1: 'lines', 2: 'line loop', 3: 'line strip', 4: 'triangles', 5: 'triangle strip', 6: 'triangle fan' };
const DECODER_EXT = { KHR_draco_mesh_compression: 'a Draco decoder', EXT_meshopt_compression: 'a meshopt decoder', KHR_meshopt_compression: 'a meshopt decoder', KHR_texture_basisu: 'a KTX2/Basis texture decoder' };
const KNOWN_EXT = new Set(['KHR_materials_emissive_strength', 'KHR_materials_clearcoat', 'KHR_materials_ior', 'KHR_materials_iridescence', 'KHR_materials_sheen', 'KHR_materials_specular', 'KHR_materials_transmission', 'KHR_materials_unlit', 'KHR_materials_variants', 'KHR_materials_volume', 'KHR_materials_anisotropy', 'KHR_materials_dispersion', 'KHR_materials_pbrSpecularGlossiness', 'KHR_mesh_quantization', 'KHR_texture_transform', 'KHR_texture_basisu', 'KHR_lights_punctual', 'KHR_draco_mesh_compression', 'KHR_animation_pointer', 'KHR_xmp_json_ld', 'EXT_meshopt_compression', 'KHR_meshopt_compression', 'EXT_mesh_gpu_instancing', 'EXT_texture_webp', 'EXT_texture_avif']);
const SEVERITIES = ['error', 'warning', 'note'];
const MAX_EXAMPLES = 25;
const DEFAULTS = { maxTextureSize: 4096, maxTriangles: 0, maxDrawCalls: 0 };

const isInt = (v) => Number.isInteger(v) && v >= 0;
const isPow2 = (n) => n > 0 && (n & (n - 1)) === 0;
const fmtInt = (n) => Number(n).toLocaleString('en-US');
function fmtBytes(n) {
  if (!Number.isFinite(n) || n < 0) return '?';
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}

/** Width, height and MIME type from the first bytes of a PNG, JPEG, WebP or KTX2 image. null when unknown. */
function imageInfo(b) {
  if (!b || b.length < 12) return null;
  const be32 = (o) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
  const le32 = (o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    if (b.length < 24) return { mime: 'image/png', width: 0, height: 0 };
    return { mime: 'image/png', width: be32(16), height: be32(20) };
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let o = 2;
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) { o++; continue; }
      const m = b[o + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { o += 2; continue; }
      const len = (b[o + 2] << 8) + b[o + 3];
      if ((m >= 0xc0 && m <= 0xc3) || (m >= 0xc5 && m <= 0xc7) || (m >= 0xc9 && m <= 0xcb) || (m >= 0xcd && m <= 0xcf)) {
        return { mime: 'image/jpeg', height: (b[o + 5] << 8) + b[o + 6], width: (b[o + 7] << 8) + b[o + 8] };
      }
      o += 2 + len;
    }
    return { mime: 'image/jpeg', width: 0, height: 0 };
  }
  const tag = (o, n) => String.fromCharCode(...b.subarray(o, o + n));
  if (tag(0, 4) === 'RIFF' && tag(8, 4) === 'WEBP' && b.length >= 30) {
    const kind = tag(12, 4);
    if (kind === 'VP8 ') return { mime: 'image/webp', width: (b[26] | (b[27] << 8)) & 0x3fff, height: (b[28] | (b[29] << 8)) & 0x3fff };
    if (kind === 'VP8L') { const v = le32(21); return { mime: 'image/webp', width: (v & 0x3fff) + 1, height: ((v >>> 14) & 0x3fff) + 1 }; }
    if (kind === 'VP8X') return { mime: 'image/webp', width: (b[24] | (b[25] << 8) | (b[26] << 16)) + 1, height: (b[27] | (b[28] << 8) | (b[29] << 16)) + 1 };
    return { mime: 'image/webp', width: 0, height: 0 };
  }
  if (b[0] === 0xab && tag(1, 6) === 'KTX 20' && b.length >= 28) return { mime: 'image/ktx2', width: le32(20), height: le32(24) };
  return null;
}

/** Bytes of a data: URI, or null when it is not one. */
function dataUri(uri) {
  const m = /^data:([^,]*?),(.*)$/s.exec(uri);
  if (!m) return null;
  const meta = m[1], body = m[2];
  try {
    if (/;base64$/i.test(meta)) return { mime: meta.replace(/;base64$/i, '').split(';')[0], bytes: new Uint8Array(Buffer.from(body, 'base64')) };
    return { mime: meta.split(';')[0], bytes: new Uint8Array(Buffer.from(decodeURIComponent(body), 'utf8')) };
  } catch (e) { return { mime: '', bytes: null }; }
}

/** Splits a GLB into its JSON and BIN chunks. Problems go to add(). */
function readGlb(bytes, add) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20) { add('error', 'glb-header', 'GLB header is broken', 'file', `the file has ${bytes.length} bytes; a GLB needs at least 20`); return null; }
  const version = dv.getUint32(4, true), length = dv.getUint32(8, true);
  if (version !== 2) { add('error', 'glb-header', 'GLB header is broken', 'header.version', `version ${version}; only glTF 2.0 is checked`); return null; }
  if (length !== bytes.length) add(length > bytes.length ? 'error' : 'warning', 'glb-length', 'GLB length in the header does not match the file', 'header.length', `the header says ${fmtInt(length)} bytes, the file has ${fmtInt(bytes.length)}`);
  const end = Math.min(length, bytes.length);
  const chunks = [];
  let o = 12;
  while (o + 8 <= end) {
    const len = dv.getUint32(o, true), type = dv.getUint32(o + 4, true);
    const name = type === 0x4e4f534a ? 'JSON' : type === 0x004e4942 ? 'BIN' : `0x${type.toString(16)}`;
    if (o + 8 + len > end) { add('error', 'glb-chunk', 'GLB chunk runs past the end of the file', `chunk ${chunks.length} (${name})`, `${fmtInt(len)} bytes from offset ${fmtInt(o + 8)}`); break; }
    if (len % 4) add('warning', 'glb-align', 'GLB chunk length is not a multiple of 4', `chunk ${chunks.length} (${name})`, `${fmtInt(len)} bytes`);
    chunks.push({ name, data: bytes.subarray(o + 8, o + 8 + len) });
    o += 8 + len;
    while (o % 4 && o < end) o++;
  }
  if (o < end) add('warning', 'glb-tail', 'GLB has bytes after its last chunk', 'file', `${fmtInt(end - o)} bytes`);
  if (!chunks.length || chunks[0].name !== 'JSON') { add('error', 'glb-chunk', 'GLB has no JSON chunk first', 'chunk 0', chunks.length ? chunks[0].name : 'no chunks'); return null; }
  chunks.slice(1).forEach((c, i) => { if (c.name !== 'BIN' || i > 0) add('note', 'glb-extra', 'GLB has a chunk this check does not know', `chunk ${i + 1}`, c.name); });
  const bin = chunks[1] && chunks[1].name === 'BIN' ? chunks[1].data : null;
  return { jsonBytes: chunks[0].data, bin };
}

/**
 * Checks a glTF 2.0 asset.
 * bytes: the .gltf or .glb file. o: { name, resolve(uri) -> Promise<Uint8Array|null> (relative files next to the
 * model), maxTextureSize, maxTriangles, maxDrawCalls }. Returns the report object (see the README of the tool).
 */
async function checkAsset(bytes, o = {}) {
  const t0 = Date.now();
  const opts = { ...DEFAULTS, ...o };
  const name = o.name || 'model';
  const rules = new Map();
  function add(severity, id, title, where, detail) {
    let r = rules.get(id);
    if (!r) { r = { id, severity, title, count: 0, examples: [] }; rules.set(id, r); }
    if (SEVERITIES.indexOf(severity) < SEVERITIES.indexOf(r.severity)) r.severity = severity;
    r.count++;
    if (r.examples.length < MAX_EXAMPLES) r.examples.push(detail ? { where, detail } : { where });
  }
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const stats = { fileBytes: b.length, container: 'json', jsonBytes: 0, generator: '', version: '', scenes: 0, nodes: 0, meshes: 0, primitives: 0, drawCalls: 0, triangles: 0, trianglesDrawn: 0, vertices: 0, materials: 0, textures: 0, images: 0, texturePixels: 0, textureMemory: 0, animations: 0, skins: 0, cameras: 0, extensionsUsed: [], extensionsRequired: [], bytesByPart: { geometry: 0, animation: 0, textures: 0, other: 0, json: 0 } };
  const done = (json) => finish({ name, rules, stats, opts, ms: Date.now() - t0, json });

  // ---------- container ----------
  let jsonBytes = b, bin = null;
  if (b.length >= 4 && b[0] === 0x67 && b[1] === 0x6c && b[2] === 0x54 && b[3] === 0x46) {
    stats.container = 'glb';
    const g = readGlb(b, add);
    if (!g) return done(null);
    jsonBytes = g.jsonBytes; bin = g.bin;
  }
  stats.jsonBytes = jsonBytes.length;
  stats.bytesByPart.json = jsonBytes.length;
  let json;
  try {
    let text = new TextDecoder('utf-8', { fatal: true }).decode(jsonBytes);
    if (text.charCodeAt(0) === 0xfeff) { add('warning', 'json-bom', 'The JSON starts with a byte order mark', 'file'); text = text.slice(1); }
    json = JSON.parse(text);
  } catch (e) {
    add('error', 'json-parse', 'The glTF JSON cannot be read', stats.container === 'glb' ? 'JSON chunk' : 'file', String(e && e.message || e).slice(0, 200));
    return done(null);
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) { add('error', 'json-parse', 'The glTF JSON cannot be read', 'file', 'the top level is not an object'); return done(null); }

  // ---------- asset and extensions ----------
  if (!json.asset || typeof json.asset !== 'object') add('error', 'asset-missing', 'The required "asset" object is missing', 'asset');
  else {
    stats.generator = typeof json.asset.generator === 'string' ? json.asset.generator.slice(0, 120) : '';
    stats.version = typeof json.asset.version === 'string' ? json.asset.version : '';
    if (!stats.version) add('error', 'asset-version', 'asset.version is missing or not "2.x"', 'asset.version', 'missing');
    else if (!/^2\.\d+$/.test(stats.version)) add('error', 'asset-version', 'asset.version is missing or not "2.x"', 'asset.version', JSON.stringify(stats.version).slice(0, 40));
    if (json.asset.minVersion !== undefined && !/^2\.\d+$/.test(String(json.asset.minVersion))) add('error', 'asset-version', 'asset.version is missing or not "2.x"', 'asset.minVersion', String(json.asset.minVersion).slice(0, 40));
  }
  const arr = (k) => {
    if (json[k] === undefined) return [];
    if (!Array.isArray(json[k])) { add('error', 'not-array', 'A top-level list is not a JSON array', k); return []; }
    if (json[k].length === 0) add('note', 'empty-array', 'A top-level list is present but empty (leave it out)', k);
    return json[k];
  };
  const used = Array.isArray(json.extensionsUsed) ? json.extensionsUsed.filter((x) => typeof x === 'string') : [];
  const required = Array.isArray(json.extensionsRequired) ? json.extensionsRequired.filter((x) => typeof x === 'string') : [];
  stats.extensionsUsed = used.slice(0, 50); stats.extensionsRequired = required.slice(0, 50);
  for (const e of required) {
    if (!used.includes(e)) add('error', 'ext-required-unused', 'A required extension is not listed in extensionsUsed', 'extensionsRequired', e);
    if (DECODER_EXT[e]) add('warning', 'ext-decoder', 'Viewers need an extra decoder to draw this file', 'extensionsRequired', `${e} needs ${DECODER_EXT[e]}`);
  }
  for (const e of used) if (!KNOWN_EXT.has(e)) add('note', 'ext-unknown', 'An extension this check does not know (its data is not checked)', 'extensionsUsed', e);

  const buffers = arr('buffers'), views = arr('bufferViews'), accessors = arr('accessors'), meshes = arr('meshes'), nodes = arr('nodes'), scenes = arr('scenes');
  const materials = arr('materials'), textures = arr('textures'), images = arr('images'), samplers = arr('samplers'), animations = arr('animations'), skins = arr('skins'), cameras = arr('cameras');
  Object.assign(stats, { scenes: scenes.length, nodes: nodes.length, meshes: meshes.length, materials: materials.length, textures: textures.length, images: images.length, animations: animations.length, skins: skins.length, cameras: cameras.length });
  const refs = { buffers: new Set(), bufferViews: new Set(), accessors: new Set(), meshes: new Set(), nodes: new Set(), materials: new Set(), textures: new Set(), images: new Set(), samplers: new Set(), skins: new Set(), cameras: new Set() };
  const lists = { buffers, bufferViews: views, accessors, meshes, nodes, scenes, materials, textures, images, samplers, skins, cameras };
  /** A reference by index: true when it points to an item. Marks the item as used. */
  function ref(where, v, kind, mark = true) {
    if (v === undefined) return false;
    if (!isInt(v) || v >= lists[kind].length) { add('error', 'bad-ref', 'A reference points to an item that does not exist', where, `${JSON.stringify(v).slice(0, 30)}; ${kind} has ${lists[kind].length}`); return false; }
    if (mark && refs[kind]) refs[kind].add(v);
    return true;
  }

  // ---------- buffers ----------
  const bufData = [];
  for (let i = 0; i < buffers.length; i++) {
    const bf = buffers[i] || {};
    const w = `buffers[${i}]`;
    if (!isInt(bf.byteLength) || bf.byteLength < 1) add('error', 'buffer-length', 'buffer.byteLength is missing or not a positive whole number', w, String(bf.byteLength));
    let data = null;
    if (bf.uri === undefined) {
      if (stats.container === 'glb' && i === 0) { data = bin; if (!bin) add('error', 'glb-bin-missing', 'The first buffer has no uri and the GLB has no BIN chunk', w); }
      else add('error', 'buffer-uri', 'A buffer has no uri (only the first buffer of a GLB may leave it out)', w);
    } else data = await loadUri(bf.uri, `${w}.uri`, 'buffer');
    if (data && isInt(bf.byteLength)) {
      if (data.length < bf.byteLength) add('error', 'buffer-short', 'A buffer has fewer bytes than its byteLength', w, `${fmtInt(data.length)} of ${fmtInt(bf.byteLength)} bytes`);
      else if (stats.container === 'glb' && bf.uri === undefined && data.length - bf.byteLength > 3) add('note', 'buffer-long', 'The GLB BIN chunk is longer than the buffer it holds', w, `${fmtInt(data.length - bf.byteLength)} extra bytes`);
    }
    bufData.push(data);
  }
  async function loadUri(uri, where, what) {
    if (typeof uri !== 'string' || !uri) { add('error', 'uri-bad', 'A uri is empty or not a string', where); return null; }
    if (uri.startsWith('data:')) {
      const d = dataUri(uri);
      if (!d || !d.bytes) { add('error', 'uri-data', 'A data: uri cannot be decoded', where); return null; }
      return d.bytes;
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(uri) && !/^[a-z]:[\\/]/i.test(uri)) { add('warning', 'uri-remote', 'A file points to a web address (not read: the check works offline)', where, uri.slice(0, 120)); return null; }
    if (uri.startsWith('/') || /^[a-z]:[\\/]/i.test(uri)) add('warning', 'uri-absolute', 'A file is referenced by an absolute path that other computers will not have', where, uri.slice(0, 120));
    if (/\\/.test(uri)) add('warning', 'uri-backslash', 'A uri uses backslashes; use forward slashes', where, uri.slice(0, 120));
    let rel;
    try { rel = decodeURIComponent(uri); } catch (e) { rel = uri; }
    const got = o.resolve ? await o.resolve(rel.replace(/\\/g, '/')).catch(() => null) : null;
    if (!got) { add('error', 'uri-missing', `A ${what} file is missing next to the model`, where, uri.slice(0, 120)); return null; }
    return got instanceof Uint8Array ? got : new Uint8Array(got);
  }

  // ---------- buffer views ----------
  for (let i = 0; i < views.length; i++) {
    const v = views[i] || {};
    const w = `bufferViews[${i}]`;
    if (!ref(`${w}.buffer`, v.buffer, 'buffers')) { if (v.buffer === undefined) add('error', 'field-missing', 'A required field is missing', `${w}.buffer`); continue; }
    const off = v.byteOffset === undefined ? 0 : v.byteOffset;
    if (!isInt(off)) add('error', 'view-range', 'A buffer view reaches past the end of its buffer', `${w}.byteOffset`, String(v.byteOffset));
    if (!isInt(v.byteLength) || v.byteLength < 1) add('error', 'field-missing', 'A required field is missing', `${w}.byteLength`);
    else if (isInt(off) && isInt(buffers[v.buffer].byteLength) && off + v.byteLength > buffers[v.buffer].byteLength) add('error', 'view-range', 'A buffer view reaches past the end of its buffer', w, `bytes ${fmtInt(off)} to ${fmtInt(off + v.byteLength)}, buffer has ${fmtInt(buffers[v.buffer].byteLength)}`);
    if (v.byteStride !== undefined && (!isInt(v.byteStride) || v.byteStride < 4 || v.byteStride > 252 || v.byteStride % 4)) add('error', 'view-stride', 'byteStride must be a multiple of 4 from 4 to 252', `${w}.byteStride`, String(v.byteStride));
  }
  /** The bytes of a view, or null when it is out of range or its buffer was not read. */
  function viewBytes(vi) {
    const v = views[vi]; if (!v) return null;
    const d = bufData[v.buffer]; if (!d) return null;
    const off = v.byteOffset || 0;
    if (!isInt(off) || !isInt(v.byteLength) || off + v.byteLength > d.length) return null;
    return d.subarray(off, off + v.byteLength);
  }

  // ---------- accessors ----------
  const accInfo = [];
  for (let i = 0; i < accessors.length; i++) {
    const a = accessors[i] || {};
    const w = `accessors[${i}]`;
    const comp = COMP[a.componentType], type = TYPES[a.type];
    const info = { ok: false, comp, type, count: a.count, comps: type ? type[0] * type[1] : 0 };
    accInfo.push(info);
    if (!comp) { add('error', 'acc-type', 'An accessor has an unknown componentType or type', `${w}.componentType`, String(a.componentType)); continue; }
    if (!type) { add('error', 'acc-type', 'An accessor has an unknown componentType or type', `${w}.type`, String(a.type)); continue; }
    if (!isInt(a.count) || a.count < 1) { add('error', 'acc-count', 'accessor.count is missing or below 1', `${w}.count`, String(a.count)); continue; }
    if (a.normalized && (!comp.int || a.componentType === 5125)) add('error', 'acc-normalized', 'normalized is only allowed on byte and short components', w);
    if (a.min !== undefined && (!Array.isArray(a.min) || a.min.length !== info.comps)) add('error', 'acc-minmax-len', 'accessor min/max must have one value per component', `${w}.min`, `${Array.isArray(a.min) ? a.min.length : typeof a.min}, expected ${info.comps}`);
    if (a.max !== undefined && (!Array.isArray(a.max) || a.max.length !== info.comps)) add('error', 'acc-minmax-len', 'accessor min/max must have one value per component', `${w}.max`, `${Array.isArray(a.max) ? a.max.length : typeof a.max}, expected ${info.comps}`);
    // element layout: matrix columns start on 4-byte boundaries
    const [cols, rows] = type[1] > 1 ? [type[1], type[0]] : [1, type[0]];
    const colStride = type[1] > 1 ? Math.ceil((comp.size * rows) / 4) * 4 : comp.size * rows;
    info.elem = colStride * cols; info.rows = rows; info.cols = cols; info.colStride = colStride;
    if (a.sparse) add('note', 'acc-sparse', 'Sparse accessor: its values are not checked against min/max', w);
    if (a.bufferView === undefined) { if (!a.sparse) add('note', 'acc-zero', 'An accessor has no bufferView (all values are zero)', w); continue; }
    if (!ref(`${w}.bufferView`, a.bufferView, 'bufferViews')) continue;
    const v = views[a.bufferView] || {};
    const off = a.byteOffset === undefined ? 0 : a.byteOffset;
    const stride = v.byteStride || info.elem;
    info.stride = stride; info.offset = off;
    if (!isInt(off)) { add('error', 'acc-range', 'An accessor reads past the end of its buffer view', `${w}.byteOffset`, String(a.byteOffset)); continue; }
    if (((v.byteOffset || 0) + off) % comp.size) add('error', 'acc-align', 'An accessor does not start on a multiple of its component size', w, `offset ${fmtInt((v.byteOffset || 0) + off)}, component ${comp.size} bytes`);
    if (v.byteStride && v.byteStride < info.elem) add('error', 'acc-stride', 'The buffer view stride is smaller than one accessor element', w, `stride ${v.byteStride}, element ${info.elem} bytes`);
    const need = off + stride * (a.count - 1) + info.elem;
    if (isInt(v.byteLength) && need > v.byteLength) { add('error', 'acc-range', 'An accessor reads past the end of its buffer view', w, `needs ${fmtInt(need)} bytes, the view has ${fmtInt(v.byteLength)}`); continue; }
    const data = viewBytes(a.bufferView);
    if (!data) continue;
    info.dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    info.ok = !a.sparse;
    info.normalized = !!a.normalized;
  }
  /** Component c of element i, as stored (normalized integers become -1..1 or 0..1). */
  function getter(ai) {
    const f = accInfo[ai];
    if (!f || !f.ok) return null;
    const dv = f.dv, ct = accessors[ai].componentType, cs = f.comp.size;
    const raw = ct === 5126 ? (o) => dv.getFloat32(o, true) : ct === 5125 ? (o) => dv.getUint32(o, true) : ct === 5123 ? (o) => dv.getUint16(o, true) : ct === 5122 ? (o) => dv.getInt16(o, true) : ct === 5121 ? (o) => dv.getUint8(o) : (o) => dv.getInt8(o);
    const norm = !f.normalized ? null : ct === 5121 ? 255 : ct === 5123 ? 65535 : ct === 5120 ? 127 : 32767;
    return (i, c) => {
      const col = Math.floor(c / f.rows), row = c % f.rows;
      const v = raw(f.offset + i * f.stride + col * f.colStride + row * cs);
      return norm ? Math.max(v / norm, -1) : v;
    };
  }
  // min/max against the data, and non-finite floats
  const boundsOf = new Map();
  for (let i = 0; i < accessors.length; i++) {
    const a = accessors[i] || {}, f = accInfo[i];
    if (!f.ok) continue;
    const get = getter(i);
    const mn = new Array(f.comps).fill(Infinity), mx = new Array(f.comps).fill(-Infinity);
    let bad = 0;
    for (let e = 0; e < a.count; e++) for (let c = 0; c < f.comps; c++) {
      const v = get(e, c);
      if (!Number.isFinite(v)) { bad++; continue; }
      if (v < mn[c]) mn[c] = v;
      if (v > mx[c]) mx[c] = v;
    }
    boundsOf.set(i, { mn, mx });
    if (bad) add('error', 'acc-nan', 'An accessor holds NaN or infinite values', `accessors[${i}]`, `${fmtInt(bad)} values`);
    if (Array.isArray(a.min) && Array.isArray(a.max) && a.min.length === f.comps && a.max.length === f.comps) {
      const tol = (x) => (f.comp.int && !f.normalized ? 0 : 1e-5 * Math.max(1, Math.abs(x)));
      let outside = -1, loose = -1;
      for (let c = 0; c < f.comps; c++) {
        if (!Number.isFinite(mn[c])) continue;
        if (mn[c] < a.min[c] - tol(a.min[c]) || mx[c] > a.max[c] + tol(a.max[c])) { if (outside < 0) outside = c; }
        else if (Math.abs(mn[c] - a.min[c]) > tol(a.min[c]) || Math.abs(mx[c] - a.max[c]) > tol(a.max[c])) { if (loose < 0) loose = c; }
      }
      const show = (c) => `component ${c}: declared ${fmtNum(a.min[c])} to ${fmtNum(a.max[c])}, data ${fmtNum(mn[c])} to ${fmtNum(mx[c])}`;
      if (outside >= 0) add('error', 'acc-bounds-out', 'Accessor data lies outside its declared min/max', `accessors[${i}]`, show(outside));
      else if (loose >= 0) add('warning', 'acc-bounds-loose', 'Accessor min/max do not match the data (bounding boxes will be off)', `accessors[${i}]`, show(loose));
    }
  }

  // ---------- materials ----------
  const texRefs = []; // { mi, where, tex, texCoord }
  function walkTextures(obj, where, mi, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 6) return;
    for (const [k, v] of Object.entries(obj)) {
      if (v && typeof v === 'object' && !Array.isArray(v) && /Texture$/.test(k) && 'index' in v) {
        const w = `${where}.${k}`;
        if (ref(`${w}.index`, v.index, 'textures')) texRefs.push({ mi, where: w, tex: v.index, texCoord: isInt(v.texCoord) ? v.texCoord : 0 });
        if (v.texCoord !== undefined && !isInt(v.texCoord)) add('error', 'mat-value', 'A material value is out of range', `${w}.texCoord`, String(v.texCoord));
      } else if (v && typeof v === 'object') walkTextures(v, `${where}.${k}`, mi, depth + 1);
    }
  }
  const in01 = (x) => typeof x === 'number' && x >= 0 && x <= 1;
  for (let i = 0; i < materials.length; i++) {
    const m = materials[i] || {};
    const w = `materials[${i}]`;
    const pbr = m.pbrMetallicRoughness || {};
    if (pbr.baseColorFactor !== undefined && !(Array.isArray(pbr.baseColorFactor) && pbr.baseColorFactor.length === 4 && pbr.baseColorFactor.every(in01))) add('error', 'mat-value', 'A material value is out of range', `${w}.pbrMetallicRoughness.baseColorFactor`, JSON.stringify(pbr.baseColorFactor).slice(0, 60));
    for (const k of ['metallicFactor', 'roughnessFactor']) if (pbr[k] !== undefined && !in01(pbr[k])) add('error', 'mat-value', 'A material value is out of range', `${w}.pbrMetallicRoughness.${k}`, String(pbr[k]));
    if (m.emissiveFactor !== undefined && !(Array.isArray(m.emissiveFactor) && m.emissiveFactor.length === 3 && m.emissiveFactor.every(in01))) add('error', 'mat-value', 'A material value is out of range', `${w}.emissiveFactor`, JSON.stringify(m.emissiveFactor).slice(0, 60));
    if (m.alphaMode !== undefined && !['OPAQUE', 'MASK', 'BLEND'].includes(m.alphaMode)) add('error', 'mat-value', 'A material value is out of range', `${w}.alphaMode`, String(m.alphaMode).slice(0, 30));
    if (m.alphaCutoff !== undefined && m.alphaMode !== 'MASK') add('note', 'mat-cutoff', 'alphaCutoff is set but alphaMode is not MASK (it has no effect)', w);
    walkTextures(m, w, i);
  }

  // ---------- textures, samplers, images ----------
  for (let i = 0; i < textures.length; i++) {
    const t = textures[i] || {};
    const w = `textures[${i}]`;
    ref(`${w}.sampler`, t.sampler, 'samplers');
    let src = false;
    if (t.source !== undefined) src = ref(`${w}.source`, t.source, 'images');
    if (t.extensions && typeof t.extensions === 'object') for (const [k, e] of Object.entries(t.extensions)) if (e && e.source !== undefined) src = ref(`${w}.extensions.${k}.source`, e.source, 'images') || src;
    if (!src && t.source === undefined) add('warning', 'tex-no-source', 'A texture has no image', w);
  }
  const WRAPS = [33071, 33648, 10497], MAG = [9728, 9729], MIN = [9728, 9729, 9984, 9985, 9986, 9987];
  for (let i = 0; i < samplers.length; i++) {
    const s = samplers[i] || {};
    const w = `samplers[${i}]`;
    for (const [k, ok] of [['wrapS', WRAPS], ['wrapT', WRAPS], ['magFilter', MAG], ['minFilter', MIN]]) if (s[k] !== undefined && !ok.includes(s[k])) add('error', 'sampler-value', 'A sampler value is not one glTF allows', `${w}.${k}`, String(s[k]));
  }
  const imageBytesFromView = new Set();
  for (let i = 0; i < images.length; i++) {
    const im = images[i] || {};
    const w = `images[${i}]`;
    let data = null;
    if (im.uri !== undefined && im.bufferView !== undefined) add('error', 'img-both', 'An image has both uri and bufferView', w);
    if (im.bufferView !== undefined) {
      if (ref(`${w}.bufferView`, im.bufferView, 'bufferViews')) { data = viewBytes(im.bufferView); imageBytesFromView.add(im.bufferView); }
      if (!im.mimeType) add('error', 'img-mime-missing', 'An image in a buffer view needs a mimeType', w);
    } else if (im.uri !== undefined) {
      data = await loadUri(im.uri, `${w}.uri`, 'texture');
      if (data && !String(im.uri).startsWith('data:')) stats.bytesByPart.textures += data.length;
    } else add('error', 'img-no-data', 'An image has neither uri nor bufferView', w);
    if (!data) continue;
    if (String(im.uri || '').startsWith('data:')) stats.bytesByPart.textures += data.length;
    const inf = imageInfo(data);
    if (!inf) { add('error', 'img-format', 'An image is not PNG, JPEG, WebP or KTX2', w, `${fmtBytes(data.length)}`); continue; }
    if (im.mimeType && im.mimeType !== inf.mime) add('warning', 'img-mime', 'An image mimeType does not match its bytes', w, `says ${String(im.mimeType).slice(0, 30)}, bytes are ${inf.mime}`);
    if (!inf.width || !inf.height) { add('error', 'img-format', 'An image is not PNG, JPEG, WebP or KTX2', w, `${inf.mime} header cannot be read`); continue; }
    stats.texturePixels += inf.width * inf.height;
    stats.textureMemory += Math.round(inf.width * inf.height * 4 * 4 / 3); // RGBA8 with mipmaps, before GPU compression
    const label = `${w}${im.uri && !String(im.uri).startsWith('data:') ? ` (${String(im.uri).slice(0, 80)})` : im.name ? ` (${String(im.name).slice(0, 80)})` : ''}`;
    if (!isPow2(inf.width) || !isPow2(inf.height)) add('warning', 'img-npot', 'Texture size is not a power of two (some engines resize it; WebGL 1 cannot mipmap or repeat it)', label, `${inf.width} × ${inf.height}`);
    if (Math.max(inf.width, inf.height) > opts.maxTextureSize) add('warning', 'img-large', `Texture is larger than the ${opts.maxTextureSize} px budget`, label, `${inf.width} × ${inf.height}, about ${fmtBytes(Math.round(inf.width * inf.height * 4 * 4 / 3))} on the GPU`);
  }

  // ---------- meshes and primitives ----------
  const accChecked = new Set();
  const meshTris = [];
  const texCoordNeeds = new Map(); // material -> set of texCoord sets its textures use
  for (const r of texRefs) { if (!texCoordNeeds.has(r.mi)) texCoordNeeds.set(r.mi, new Set()); texCoordNeeds.get(r.mi).add(r.texCoord); }
  let degenerate = 0, badNormals = 0, zeroNormals = 0, badTangents = 0, badWeights = 0, unusedVerts = 0;
  const vertexAcc = new Set();
  for (let mi = 0; mi < meshes.length; mi++) {
    const mesh = meshes[mi] || {};
    const prims = Array.isArray(mesh.primitives) ? mesh.primitives : [];
    if (!prims.length) add('error', 'mesh-empty', 'A mesh has no primitives', `meshes[${mi}]`);
    let tris = 0;
    for (let pi = 0; pi < prims.length; pi++) {
      stats.primitives++;
      const p = prims[pi] || {};
      const w = `meshes[${mi}].primitives[${pi}]`;
      const mode = p.mode === undefined ? 4 : p.mode;
      if (!(mode in MODES)) add('error', 'prim-mode', 'A primitive has an unknown mode', `${w}.mode`, String(p.mode));
      if (p.extensions && p.extensions.KHR_draco_mesh_compression) { add('note', 'prim-draco', 'Draco-compressed primitive: its geometry is not checked', w); ref(`${w}.material`, p.material, 'materials'); continue; }
      const attrs = p.attributes && typeof p.attributes === 'object' ? p.attributes : null;
      if (!attrs) { add('error', 'field-missing', 'A required field is missing', `${w}.attributes`); continue; }
      let vcount = -1, countMismatch = false;
      for (const [k, ai] of Object.entries(attrs)) {
        if (!ref(`${w}.attributes.${k}`, ai, 'accessors')) continue;
        const a = accessors[ai] || {};
        if (vcount < 0) vcount = a.count; else if (a.count !== vcount) countMismatch = true;
        const t = a.type, ct = a.componentType;
        const want = attrRule(k);
        if (want && !(want.types.includes(t) && want.comps.some((c) => c === ct && (!want.norm || ct === 5126 || a.normalized)))) add('error', 'attr-format', 'A vertex attribute has a type glTF does not allow for it', `${w}.attributes.${k}`, `${t} ${COMP[ct] ? COMP[ct].name : ct}${a.normalized ? ' normalized' : ''}`);
      }
      if (countMismatch) add('error', 'attr-count', 'The vertex attributes of a primitive have different counts', `${w}.attributes`);
      const posI = attrs.POSITION;
      if (posI === undefined) { add('warning', 'prim-no-position', 'A primitive has no POSITION attribute (nothing to draw)', w); }
      else if (accessors[posI]) {
        vertexAcc.add(posI);
        const a = accessors[posI];
        if (!(Array.isArray(a.min) && Array.isArray(a.max))) add('error', 'pos-minmax', 'A POSITION accessor must have min and max', `accessors[${posI}]`, `used by ${w}`);
      }
      if (p.material !== undefined) { if (ref(`${w}.material`, p.material, 'materials')) for (const tc of texCoordNeeds.get(p.material) || []) if (attrs[`TEXCOORD_${tc}`] === undefined) add('warning', 'prim-no-uv', 'A material uses a texture but the primitive has no matching TEXCOORD', w, `TEXCOORD_${tc} for materials[${p.material}]`); }
      if (Array.isArray(p.targets)) p.targets.forEach((tg, ti) => { if (tg && typeof tg === 'object') for (const [k, ai] of Object.entries(tg)) if (ref(`${w}.targets[${ti}].${k}`, ai, 'accessors') && vcount >= 0 && accessors[ai].count !== vcount) add('error', 'attr-count', 'The vertex attributes of a primitive have different counts', `${w}.targets[${ti}].${k}`); });
      // indices
      let idx = null, n = vcount < 0 ? 0 : vcount;
      if (p.indices !== undefined && ref(`${w}.indices`, p.indices, 'accessors')) {
        const a = accessors[p.indices];
        const ok = a.type === 'SCALAR' && [5121, 5123, 5125].includes(a.componentType) && !a.normalized;
        if (!ok) add('error', 'idx-format', 'Indices must be unsigned byte, short or int scalars', `${w}.indices`, `${a.type} ${COMP[a.componentType] ? COMP[a.componentType].name : a.componentType}`);
        const v = isInt(a.bufferView) && views[a.bufferView];
        if (v && v.byteStride !== undefined) add('error', 'idx-stride', 'An index buffer view must not have byteStride', `bufferViews[${a.bufferView}]`);
        if (ok && accInfo[p.indices].ok) {
          const get = getter(p.indices);
          const restart = a.componentType === 5121 ? 255 : a.componentType === 5123 ? 65535 : 4294967295;
          let over = 0, rs = 0, maxSeen = 0;
          idx = new Uint32Array(a.count);
          for (let i = 0; i < a.count; i++) {
            const x = get(i, 0);
            idx[i] = x;
            if (x === restart) rs++;
            else if (vcount >= 0 && x >= vcount) { over++; if (x > maxSeen) maxSeen = x; }
          }
          if (over) add('error', 'idx-range', 'Indices point past the last vertex', `${w}.indices`, `${fmtInt(over)} indices, highest ${fmtInt(maxSeen)}, the primitive has ${fmtInt(vcount)} vertices`);
          if (rs) add('error', 'idx-restart', 'Indices use the primitive restart value, which glTF does not allow', `${w}.indices`, `${fmtInt(rs)} times`);
          if (over || rs) idx = null;
          if (idx && vcount > 0) {
            const seen = new Uint8Array(vcount); let k = 0;
            for (const x of idx) if (!seen[x]) { seen[x] = 1; k++; }
            if (vcount - k > 0) { unusedVerts += vcount - k; add('note', 'idx-unused-verts', 'Vertices that no index uses (they still cost memory)', `${w}`, `${fmtInt(vcount - k)} of ${fmtInt(vcount)}`); }
          }
        }
        n = a.count;
      }
      const evenBy = mode === 4 ? 3 : mode === 1 ? 2 : 1;
      if (n % evenBy) add('error', 'prim-count', `A ${MODES[mode]} primitive has a count that is not a multiple of ${evenBy}`, w, `${fmtInt(n)}`);
      const pt = mode === 4 ? Math.floor(n / 3) : mode === 5 || mode === 6 ? Math.max(0, n - 2) : 0;
      tris += pt;
      // degenerate triangles (TRIANGLES mode)
      if (mode === 4 && posI !== undefined && accInfo[posI] && accInfo[posI].ok && accessors[posI].type === 'VEC3' && (p.indices === undefined || idx)) {
        const gp = getter(posI);
        const bb = boundsOf.get(posI);
        const diag2 = bb ? (bb.mx[0] - bb.mn[0]) ** 2 + (bb.mx[1] - bb.mn[1]) ** 2 + (bb.mx[2] - bb.mn[2]) ** 2 : 1;
        const eps = 1e-14 * diag2 * diag2;
        let d = 0;
        for (let t = 0; t < pt; t++) {
          const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
          if (i0 === i1 || i1 === i2 || i0 === i2) { d++; continue; }
          if (i2 >= vcount) continue;
          const ax = gp(i1, 0) - gp(i0, 0), ay = gp(i1, 1) - gp(i0, 1), az = gp(i1, 2) - gp(i0, 2);
          const bx = gp(i2, 0) - gp(i0, 0), by = gp(i2, 1) - gp(i0, 1), bz = gp(i2, 2) - gp(i0, 2);
          const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
          if (cx * cx + cy * cy + cz * cz <= eps) d++;
        }
        if (d) { degenerate += d; add('warning', 'tri-degenerate', 'Degenerate triangles (zero area or a repeated corner)', w, `${fmtInt(d)} of ${fmtInt(pt)}`); }
      }
      // normals, tangents, weights (once per accessor)
      const nI = attrs.NORMAL;
      if (nI !== undefined && accInfo[nI] && accInfo[nI].ok && accessors[nI].type === 'VEC3' && !accChecked.has(nI)) {
        accChecked.add(nI);
        const g = getter(nI); let bad = 0, zero = 0;
        for (let i = 0; i < accessors[nI].count; i++) { const l = Math.hypot(g(i, 0), g(i, 1), g(i, 2)); if (l < 1e-6) zero++; else if (Math.abs(l - 1) > 0.01) bad++; }
        if (bad) { badNormals += bad; add('warning', 'normal-length', 'Normals are not unit length (more than 1% off)', `accessors[${nI}] (NORMAL)`, `${fmtInt(bad)} of ${fmtInt(accessors[nI].count)}`); }
        if (zero) { zeroNormals += zero; add('warning', 'normal-zero', 'Normals of zero length (the surface goes black or flickers)', `accessors[${nI}] (NORMAL)`, `${fmtInt(zero)} of ${fmtInt(accessors[nI].count)}`); }
      }
      const tI = attrs.TANGENT;
      if (tI !== undefined && accInfo[tI] && accInfo[tI].ok && accessors[tI].type === 'VEC4' && !accChecked.has(tI)) {
        accChecked.add(tI);
        const g = getter(tI); let bad = 0;
        for (let i = 0; i < accessors[tI].count; i++) { const l = Math.hypot(g(i, 0), g(i, 1), g(i, 2)); const s = g(i, 3); if (Math.abs(l - 1) > 0.01 || Math.abs(Math.abs(s) - 1) > 1e-3) bad++; }
        if (bad) { badTangents += bad; add('warning', 'tangent-bad', 'Tangents are not unit length or their w is not +1 or -1', `accessors[${tI}] (TANGENT)`, `${fmtInt(bad)} of ${fmtInt(accessors[tI].count)}`); }
      }
      for (const [k, ai] of Object.entries(attrs)) {
        if (!/^WEIGHTS_\d+$/.test(k) || !accInfo[ai] || !accInfo[ai].ok || accChecked.has(ai) || attrs.WEIGHTS_1 !== undefined) continue;
        accChecked.add(ai);
        const g = getter(ai); let bad = 0;
        for (let i = 0; i < accessors[ai].count; i++) { let s = 0; for (let c = 0; c < 4; c++) s += g(i, c); if (Math.abs(s - 1) > 0.01) bad++; }
        if (bad) { badWeights += bad; add('warning', 'weights-sum', 'Skin weights of a vertex do not add up to 1', `accessors[${ai}] (${k})`, `${fmtInt(bad)} of ${fmtInt(accessors[ai].count)}`); }
      }
    }
    meshTris[mi] = tris;
    stats.triangles += tris;
  }
  for (const ai of vertexAcc) stats.vertices += accessors[ai].count;

  // ---------- nodes and scenes ----------
  const parent = new Array(nodes.length).fill(-1);
  for (let i = 0; i < nodes.length; i++) {
    const nd = nodes[i] || {};
    const w = `nodes[${i}]`;
    if (Array.isArray(nd.children)) for (const c of nd.children) {
      if (!ref(`${w}.children`, c, 'nodes', false)) continue;
      if (c === i) add('error', 'node-cycle', 'The node tree has a loop', w, 'a node is its own child');
      else if (parent[c] >= 0 && parent[c] !== i) add('error', 'node-parents', 'A node has more than one parent', `nodes[${c}]`, `children of nodes[${parent[c]}] and nodes[${i}]`);
      else parent[c] = i;
    }
    if (nd.mesh !== undefined) ref(`${w}.mesh`, nd.mesh, 'meshes');
    if (nd.skin !== undefined) ref(`${w}.skin`, nd.skin, 'skins');
    if (nd.camera !== undefined) ref(`${w}.camera`, nd.camera, 'cameras');
    if (nd.matrix !== undefined && (nd.translation !== undefined || nd.rotation !== undefined || nd.scale !== undefined)) add('error', 'node-matrix-trs', 'A node has both a matrix and translation/rotation/scale', w);
    if (Array.isArray(nd.rotation) && nd.rotation.length === 4) { const l = Math.hypot(...nd.rotation); if (Math.abs(l - 1) > 0.001) add('warning', 'node-quat', 'A node rotation is not a unit quaternion', `${w}.rotation`, `length ${fmtNum(l)}`); }
    if (Array.isArray(nd.scale) && nd.scale.some((x) => x === 0)) add('note', 'node-zero-scale', 'A node has a scale of 0 (it and its children are invisible)', `${w}.scale`);
  }
  // loops longer than one step
  for (let i = 0; i < nodes.length; i++) {
    const seen = new Set(); let p = i;
    while (p >= 0 && !seen.has(p)) { seen.add(p); p = parent[p]; }
    if (p >= 0 && p === i) add('error', 'node-cycle', 'The node tree has a loop', `nodes[${i}]`);
  }
  const inScene = new Set();
  const defaultScene = json.scene !== undefined ? (ref('scene', json.scene, 'scenes', false) ? json.scene : -1) : (scenes.length ? 0 : -1);
  if (json.scene === undefined && scenes.length > 1) add('note', 'scene-default', 'No default scene is set; viewers pick the first one', 'scene');
  if (!scenes.length && nodes.length) add('warning', 'scene-none', 'The file has nodes but no scene (most viewers show nothing)', 'scenes');
  for (let s = 0; s < scenes.length; s++) {
    const sc = scenes[s] || {};
    const roots = Array.isArray(sc.nodes) ? sc.nodes : [];
    let instances = 0, drawn = 0;
    const walk = (ni, path) => {
      if (path.has(ni) || !nodes[ni]) return;
      path.add(ni); inScene.add(ni);
      const nd = nodes[ni];
      if (isInt(nd.mesh) && meshes[nd.mesh]) {
        const prims = Array.isArray(meshes[nd.mesh].primitives) ? meshes[nd.mesh].primitives.length : 0;
        instances += prims; drawn += meshTris[nd.mesh] || 0;
      }
      if (Array.isArray(nd.children)) for (const c of nd.children) if (isInt(c)) walk(c, path);
      path.delete(ni);
    };
    for (const r of roots) {
      if (!ref(`scenes[${s}].nodes`, r, 'nodes', false)) continue;
      if (parent[r] >= 0) add('error', 'scene-root-child', 'A scene root node is also the child of another node', `scenes[${s}].nodes`, `nodes[${r}]`);
      walk(r, new Set());
    }
    if (s === defaultScene) { stats.drawCalls = instances; stats.trianglesDrawn = drawn; }
  }
  // skins and joints
  for (let i = 0; i < skins.length; i++) {
    const sk = skins[i] || {};
    const w = `skins[${i}]`;
    const joints = Array.isArray(sk.joints) ? sk.joints : [];
    if (!joints.length) add('error', 'field-missing', 'A required field is missing', `${w}.joints`);
    for (const j of joints) if (ref(`${w}.joints`, j, 'nodes', false)) inScene.add(j);
    if (sk.skeleton !== undefined) ref(`${w}.skeleton`, sk.skeleton, 'nodes', false);
    if (sk.inverseBindMatrices !== undefined && ref(`${w}.inverseBindMatrices`, sk.inverseBindMatrices, 'accessors')) {
      const a = accessors[sk.inverseBindMatrices];
      if (a.type !== 'MAT4' || a.componentType !== 5126) add('error', 'skin-ibm', 'Inverse bind matrices must be float MAT4, one per joint', `${w}.inverseBindMatrices`, `${a.type} ${COMP[a.componentType] ? COMP[a.componentType].name : a.componentType}`);
      else if (a.count < joints.length) add('error', 'skin-ibm', 'Inverse bind matrices must be float MAT4, one per joint', `${w}.inverseBindMatrices`, `${a.count} matrices for ${joints.length} joints`);
    }
  }
  for (let i = 0; i < cameras.length; i++) {
    const c = cameras[i] || {};
    const w = `cameras[${i}]`;
    if (c.type === 'perspective') { const p = c.perspective || {}; if (!(p.yfov > 0) || !(p.znear > 0) || (p.zfar !== undefined && !(p.zfar > p.znear))) add('error', 'camera-value', 'A camera has values out of range', w); }
    else if (c.type === 'orthographic') { const p = c.orthographic || {}; if (!p.xmag || !p.ymag || !(p.zfar > (p.znear || 0)) || !(p.znear >= 0)) add('error', 'camera-value', 'A camera has values out of range', w); }
    else add('error', 'camera-value', 'A camera has values out of range', `${w}.type`, String(c.type).slice(0, 30));
  }

  // ---------- animations ----------
  const animAcc = new Set();
  const PATHS = ['translation', 'rotation', 'scale', 'weights'];
  for (let ai = 0; ai < animations.length; ai++) {
    const an = animations[ai] || {};
    const w = `animations[${ai}]`;
    const sm = Array.isArray(an.samplers) ? an.samplers : [];
    const ch = Array.isArray(an.channels) ? an.channels : [];
    if (!ch.length) add('error', 'field-missing', 'A required field is missing', `${w}.channels`);
    const samplerOk = sm.map((s, si) => {
      s = s || {};
      const sw = `${w}.samplers[${si}]`;
      if (s.interpolation !== undefined && !['LINEAR', 'STEP', 'CUBICSPLINE'].includes(s.interpolation)) add('error', 'anim-value', 'An animation value is not one glTF allows', `${sw}.interpolation`, String(s.interpolation).slice(0, 30));
      const okIn = ref(`${sw}.input`, s.input, 'accessors'), okOut = ref(`${sw}.output`, s.output, 'accessors');
      if (okIn) animAcc.add(s.input);
      if (okOut) animAcc.add(s.output);
      if (!okIn) return null;
      const a = accessors[s.input];
      if (a.type !== 'SCALAR' || a.componentType !== 5126) add('error', 'anim-input', 'Animation times must be float scalars with min and max, rising', `${sw}.input`, `${a.type} ${COMP[a.componentType] ? COMP[a.componentType].name : a.componentType}`);
      else {
        if (!(Array.isArray(a.min) && Array.isArray(a.max))) add('error', 'anim-input', 'Animation times must be float scalars with min and max, rising', `accessors[${s.input}]`, 'no min/max');
        const g = getter(s.input);
        if (g) { let prev = -Infinity, bad = 0; for (let i = 0; i < a.count; i++) { const t = g(i, 0); if (!(t > prev) || t < 0) bad++; prev = t; } if (bad) add('error', 'anim-input', 'Animation times must be float scalars with min and max, rising', `accessors[${s.input}]`, `${fmtInt(bad)} times out of order or below 0`); }
      }
      return { in: a.count, out: okOut ? accessors[s.output].count : -1, cubic: s.interpolation === 'CUBICSPLINE' };
    });
    for (let ci = 0; ci < ch.length; ci++) {
      const c = ch[ci] || {};
      const cw = `${w}.channels[${ci}]`;
      if (!isInt(c.sampler) || c.sampler >= sm.length) add('error', 'bad-ref', 'A reference points to an item that does not exist', `${cw}.sampler`, `${JSON.stringify(c.sampler)}; the animation has ${sm.length} samplers`);
      const t = c.target || {};
      if (!PATHS.includes(t.path) && !(t.extensions && t.extensions.KHR_animation_pointer)) add('error', 'anim-value', 'An animation value is not one glTF allows', `${cw}.target.path`, String(t.path).slice(0, 30));
      if (t.node !== undefined) ref(`${cw}.target.node`, t.node, 'nodes', false);
      const s = isInt(c.sampler) ? samplerOk[c.sampler] : null;
      if (s && s.out >= 0 && t.path !== 'weights' && PATHS.includes(t.path)) {
        const want = s.in * (s.cubic ? 3 : 1);
        if (s.out !== want) add('error', 'anim-count', 'Animation output count does not match its times', cw, `${fmtInt(s.out)} values for ${fmtInt(s.in)} times${s.cubic ? ' (cubic spline needs 3 per time)' : ''}`);
      }
    }
  }

  // ---------- unused parts ----------
  for (let i = 0; i < nodes.length; i++) if (!inScene.has(i)) add('warning', 'unused-node', 'Nodes that are in no scene (never shown)', `nodes[${i}]`, nodes[i] && nodes[i].name ? String(nodes[i].name).slice(0, 60) : undefined);
  const unused = (kind, sev, title) => { for (let i = 0; i < lists[kind].length; i++) if (!refs[kind].has(i)) add(sev, `unused-${kind}`, title, `${kind}[${i}]`, lists[kind][i] && lists[kind][i].name ? String(lists[kind][i].name).slice(0, 60) : undefined); };
  unused('meshes', 'warning', 'Meshes that no node uses');
  unused('materials', 'warning', 'Materials that no mesh uses');
  unused('textures', 'warning', 'Textures that no material uses');
  unused('images', 'warning', 'Images that no texture uses');
  unused('samplers', 'note', 'Samplers that no texture uses');
  unused('skins', 'note', 'Skins that no node uses');
  unused('cameras', 'note', 'Cameras that no node uses');
  unused('accessors', 'note', 'Accessors that nothing uses');
  unused('bufferViews', 'note', 'Buffer views that nothing uses');
  unused('buffers', 'warning', 'Buffers that nothing uses');

  // ---------- bytes by part and budgets ----------
  const viewPart = new Map();
  for (let i = 0; i < accessors.length; i++) {
    const a = accessors[i] || {};
    if (!isInt(a.bufferView) || !views[a.bufferView]) continue;
    const part = animAcc.has(i) ? 'animation' : 'geometry';
    if (!viewPart.has(a.bufferView) || part === 'geometry') viewPart.set(a.bufferView, part);
  }
  for (const vi of imageBytesFromView) viewPart.set(vi, 'textures');
  for (let i = 0; i < views.length; i++) {
    const v = views[i] || {};
    if (!isInt(v.byteLength)) continue;
    stats.bytesByPart[viewPart.get(i) || 'other'] += v.byteLength;
  }
  stats.degenerateTriangles = degenerate; stats.badNormals = badNormals + zeroNormals; stats.badTangents = badTangents; stats.badWeights = badWeights; stats.unusedVertices = unusedVerts;
  if (opts.maxTriangles > 0 && stats.trianglesDrawn > opts.maxTriangles) add('warning', 'budget-triangles', `More triangles on screen than the ${fmtInt(opts.maxTriangles)} budget`, 'scene', `${fmtInt(stats.trianglesDrawn)} triangles`);
  if (opts.maxDrawCalls > 0 && stats.drawCalls > opts.maxDrawCalls) add('warning', 'budget-draws', `More draw calls than the ${fmtInt(opts.maxDrawCalls)} budget`, 'scene', `${fmtInt(stats.drawCalls)} draw calls (one per primitive on screen)`);
  return done(json);
}

/** Which component types and types an attribute may use. */
function attrRule(k) {
  const F = [5126], UBS = [5121, 5123];
  if (k === 'POSITION' || k === 'NORMAL') return { types: ['VEC3'], comps: F };
  if (k === 'TANGENT') return { types: ['VEC4'], comps: F };
  if (/^TEXCOORD_\d+$/.test(k)) return { types: ['VEC2'], comps: [5126, 5121, 5123], norm: true };
  if (/^COLOR_\d+$/.test(k)) return { types: ['VEC3', 'VEC4'], comps: [5126, 5121, 5123], norm: true };
  if (/^JOINTS_\d+$/.test(k)) return { types: ['VEC4'], comps: UBS };
  if (/^WEIGHTS_\d+$/.test(k)) return { types: ['VEC4'], comps: [5126, 5121, 5123], norm: true };
  return null;
}

function fmtNum(x) {
  if (!Number.isFinite(x)) return String(x);
  const a = Math.abs(x);
  if (a !== 0 && (a < 1e-3 || a >= 1e7)) return x.toExponential(4);
  return String(Math.round(x * 1e6) / 1e6);
}

function finish({ name, rules, stats, opts, ms, json }) {
  const order = (r) => SEVERITIES.indexOf(r.severity);
  const issues = [...rules.values()].sort((a, b) => order(a) - order(b) || b.count - a.count);
  const counts = { error: 0, warning: 0, note: 0 };
  for (const r of issues) counts[r.severity] += r.count;
  const status = counts.error ? 'fail' : counts.warning ? 'warn' : 'pass';
  return { tool: 'glTF asset check', file: name, status, counts, issues, stats, budgets: { maxTextureSize: opts.maxTextureSize, maxTriangles: opts.maxTriangles, maxDrawCalls: opts.maxDrawCalls }, readJson: !!json, ms };
}

const STATUS_TEXT = { fail: 'FAIL: errors that break the asset in some viewers or engines', warn: 'PASS with warnings', pass: 'PASS: no problems found' };
/** The stats as [label, value] rows (shared by the viewer panel and the Markdown report). */
function statRows(r) {
  const s = r.stats;
  const rows = [
    ['Container', s.container === 'glb' ? 'GLB (binary)' : 'glTF (JSON)'],
    ['File size', fmtBytes(s.fileBytes)],
  ];
  if (s.version) rows.push(['glTF version', s.version]);
  if (s.generator) rows.push(['Made with', s.generator]);
  rows.push(['Scenes / nodes', `${fmtInt(s.scenes)} / ${fmtInt(s.nodes)}`], ['Meshes / primitives', `${fmtInt(s.meshes)} / ${fmtInt(s.primitives)}`],
    ['Draw calls (default scene)', fmtInt(s.drawCalls)], ['Triangles on screen', fmtInt(s.trianglesDrawn)], ['Triangles in meshes', fmtInt(s.triangles)], ['Vertices', fmtInt(s.vertices)],
    ['Materials / textures / images', `${fmtInt(s.materials)} / ${fmtInt(s.textures)} / ${fmtInt(s.images)}`]);
  if (s.texturePixels) rows.push(['Texture pixels', `${(s.texturePixels / 1e6).toFixed(2)} MP, about ${fmtBytes(s.textureMemory)} on the GPU uncompressed`]);
  if (s.animations || s.skins) rows.push(['Animations / skins', `${fmtInt(s.animations)} / ${fmtInt(s.skins)}`]);
  const p = s.bytesByPart;
  rows.push(['Bytes by part', `geometry ${fmtBytes(p.geometry)}, textures ${fmtBytes(p.textures)}, animation ${fmtBytes(p.animation)}, JSON ${fmtBytes(p.json)}${p.other ? `, other ${fmtBytes(p.other)}` : ''}`]);
  if (s.extensionsUsed.length) rows.push(['Extensions', s.extensionsUsed.join(', ') + (s.extensionsRequired.length ? ` (required: ${s.extensionsRequired.join(', ')})` : '')]);
  return rows;
}

const mdCell = (t) => String(t).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
function toMarkdown(r) {
  const L = [`# glTF asset check: ${mdCell(r.file)}`, '', `**${STATUS_TEXT[r.status]}**`, '', `${fmtInt(r.counts.error)} errors, ${fmtInt(r.counts.warning)} warnings, ${fmtInt(r.counts.note)} notes.`, ''];
  if (r.issues.length) {
    L.push('## Findings', '', '| Severity | Finding | Count | Where (first ones) |', '|---|---|---|---|');
    for (const i of r.issues) L.push(`| ${i.severity} | ${mdCell(i.title)} | ${fmtInt(i.count)} | ${mdCell(i.examples.slice(0, 5).map((e) => e.where + (e.detail ? `: ${e.detail}` : '')).join('; '))}${i.count > 5 ? '; ...' : ''} |`);
    L.push('');
    for (const i of r.issues) {
      if (i.count <= 5) continue;
      L.push(`### ${mdCell(i.title)} (${fmtInt(i.count)})`, '');
      for (const e of i.examples) L.push(`- ${mdCell(e.where)}${e.detail ? `: ${mdCell(e.detail)}` : ''}`);
      if (i.count > i.examples.length) L.push(`- and ${fmtInt(i.count - i.examples.length)} more`);
      L.push('');
    }
  }
  L.push('## Scene stats', '', '| | |', '|---|---|');
  for (const [k, v] of statRows(r)) L.push(`| ${mdCell(k)} | ${mdCell(v)} |`);
  L.push('', `Budgets: textures up to ${r.budgets.maxTextureSize} px${r.budgets.maxTriangles ? `, ${fmtInt(r.budgets.maxTriangles)} triangles` : ''}${r.budgets.maxDrawCalls ? `, ${fmtInt(r.budgets.maxDrawCalls)} draw calls` : ''}. Checked in ${r.ms} ms by 3D Model Viewer (Zovo Pro), offline.`, '');
  return L.join('\n');
}
function toJson(r) { return JSON.stringify(r, null, 2) + '\n'; }

module.exports = { checkAsset, toMarkdown, toJson, statRows, imageInfo, dataUri, fmtBytes, STATUS_TEXT, DEFAULTS, SEVERITIES };
