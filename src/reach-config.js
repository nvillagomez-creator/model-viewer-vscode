'use strict';
// REACH1 (lane REACHB): this listing's Pro tools for the toolbar row and the Explorer entries (src/reach.js).
// CYCLE2B: cycle2b.titleWhen = when the editor title bar shows "Zovo Pro: <tool>"; cycle2b.status = the status bar
// item (only while one of these viewers is the active tab), or null when the listing has no viewer.
module.exports = {
  "prefix": "modelViewer",
  "triesKey": "modelViewer.proTrial",
  "slot": ".toolbar",
  "tools": [
    {
      "id": "print",
      "title": "Print check",
      "detail": "Audits mesh volume, weight, overhangs and non-manifold edges, then saves a Markdown or JSON report.",
      "command": "modelViewer.printCheck"
    },
    {
      "id": "section",
      "title": "Section view",
      "detail": "Slices the mesh along X, Y or Z and exports a true-scale cross-section SVG.",
      "command": "modelViewer.sectionView"
    },
    {
      "id": "turntable",
      "title": "Turntable export",
      "detail": "Exports a spinning turntable animation as a GIF or a folder of PNG frames.",
      "command": "modelViewer.turntableExport"
    },
    {
      "id": "asset",
      "title": "glTF asset check",
      "detail": "Audits glTF and GLB buffers, normals, textures and budgets, then saves a Markdown or JSON report.",
      "command": "modelViewer.assetCheck"
    },
    {
      "id": "overlay",
      "title": "Overlay model",
      "detail": "Overlays a second 3D model to compare shape, alignment and centre offset.",
      "command": "modelViewer.overlayModel"
    }
  ],
  "cycle2b": {
    "titleWhen": "activeCustomEditorId == modelViewer.preview && config.modelViewer.showProFeatures",
    "status": {
      "name": "3D Model Viewer",
      "viewTypes": [
        "modelViewer.preview"
      ],
      "priority": 99
    }
  }
};
