'use strict';
// STL Viewer Pro features (lane PRO4; PROVAL4 adds glTF asset check and Overlay model) on the shared Zovo license module (src/license, copied unchanged from
// factory/sprint/license) and the gate in src/pro-gate.js: 1 free try per feature (TRIES3, 15 Nov; was 3), no prompt on open, no network
// except what the user starts. Everything that was free in 0.1.x stays free.
const { createLicense } = require('./license');
const { createProGate } = require('./pro-gate');

const SKU = '3d-pro';
const FEATURES = {
  print: {
    title: 'Print check',
    detail: 'Checks a part before you slice it: volume, surface area and size, whether it is watertight, with open, non-manifold and flipped edges marked on the model, the number of separate parts, and the weight, filament length and material cost for PLA, PETG, ABS and other materials at your infill. Copy or save the report as Markdown or JSON. The free try is one run of the check.',
  },
  section: {
    title: 'Section view',
    detail: 'Cuts the model with a plane along X, Y or Z that you move with a slider and shows the inside in colour, with the area and perimeter of the cut. Save the outline of the cut as an SVG drawing in millimetres. The free try is one opening of the section view.',
  },
  turntable: {
    title: 'Turntable export',
    detail: 'Saves a 360 degree turn of the model as an animated GIF for a README, a pull request or a shop page, or as numbered PNG frames, with the view, lights and background you set. Each saved export uses one free try.',
  },
  // PROVAL4 (15 Nov): two new Pro tools, 1 free try each, counted like the others
  asset: {
    title: 'glTF asset check',
    detail: 'Checks a .glb or .gltf file before you ship it: structure and required fields, references, buffer and accessor ranges, accessor min/max against the data, index ranges, normals, degenerate triangles, missing, oversized and non-power-of-two textures, unused nodes and materials, with scene stats, draw calls and bytes by part. Copy or save the report as Markdown or JSON. Each run of the check uses one free try.',
  },
  overlay: {
    title: 'Overlay model',
    detail: 'Loads a second model into the same view to compare them, such as a scan against the CAD part or an old export against a new one, with its own colour and opacity, aligned by origin or by the centre of the bounding boxes, and a switch to show or hide it. Each model you overlay uses one free try.',
  },
};
const FREE_LINE = 'Everything else in STL Viewer stays free: opening STL, OBJ, PLY, GLB, glTF and 3MF, measuring, wireframe, normals, bounds, the scene tree, animations and screenshots.';

function createPro({ vscode, context, license, enabled }) {
  return createProGate({ vscode, context, license, createLicense, sku: SKU, prefix: 'modelViewer', product: 'STL Viewer', features: FEATURES, freeLine: FREE_LINE, enabled });
}

module.exports = { createPro, FEATURES, SKU, FREE_LINE };
