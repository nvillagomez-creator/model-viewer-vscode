'use strict';
// REACH1 (lane REACHB): this listing's Pro tools for the toolbar row and the Explorer entries (src/reach.js).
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
    }
  ]
};
