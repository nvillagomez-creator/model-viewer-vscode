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
      "command": "modelViewer.printCheck"
    },
    {
      "id": "section",
      "title": "Section view",
      "command": "modelViewer.sectionView"
    },
    {
      "id": "turntable",
      "title": "Turntable export",
      "command": "modelViewer.turntableExport"
    },
    {
      "id": "asset",
      "title": "glTF asset check",
      "command": "modelViewer.assetCheck"
    },
    {
      "id": "overlay",
      "title": "Overlay model",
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
