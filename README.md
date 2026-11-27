# STL Viewer, OBJ Viewer, GLB & glTF Viewer

Click a .stl, .obj, .glb, .gltf, .ply or .3mf file to turn it, measure it and play its animations in VS Code.

![A robot arm GLB in 3D Model Viewer in VS Code, playing its Wave animation. The panel lists 10 meshes, 1,738 vertices, 1,840 triangles and the scene tree.](https://github.com/theluckystrike/model-viewer-vscode/raw/HEAD/images/list2-first.gif)

- Vertex, triangle and material counts, the size, and every node with a checkbox.
- Click two points to measure, and turn on wireframe, normals or the bounding box.
- No network calls. It reads .bin, .mtl and texture files next to the model.

Zovo Pro is USD 19 once and turns on the Pro tools in every Zovo extension on your computer. Here it adds a print check (volume, weight, filament and cost, and a watertight check), a section view, a turntable GIF export, a glTF asset check (a report of what is wrong in a .glb or .gltf before you ship it) and Overlay model (a second model in the same view, to compare a scan with a CAD part), with 1 free try each. Pay by card, no account needed ([what is free and what is Pro](#pro-tools-for-3d-printing-and-sharing)).

Pay once. Key works offline, no account. 14-day refund. Seller: Zovo.

## More about it

![A robot arm GLB open in 3D Model Viewer inside VS Code. The Wave clip is playing. The panel on the right lists 10 meshes, 1,738 vertices, 1,840 triangles, 4 materials, 3 animations and a size of 0.84 by 1.64 by 0.84 metres, and the scene tree shows Base, Turntable, Shoulder, LowerArm, Elbow, UpperArm, Wrist, Camera and the two fingers, each with a visibility checkbox.](https://github.com/theluckystrike/model-viewer-vscode/raw/HEAD/images/robot-arm.png)

*Real output from VS Code 1.142 on macOS. The file is `robot-arm.glb`, made by `scripts/make-samples.mjs`. `scripts/e2e-vscode.mjs` installed the packaged extension in a clean VS Code profile, opened the file and saved the window through the debug port.*

![License MIT](https://img.shields.io/badge/license-MIT-blue)
![Works offline](https://img.shields.io/badge/network-none-green)
![VS Code 1.90+](https://img.shields.io/badge/VS%20Code-1.90%2B-007ACC)

- You see what is in the file. The panel counts vertices, triangles, materials and textures, gives the size in model units, and lists every node with a checkbox to hide it.
- You can check a part before you print or ship it. Click two points to get the distance with its X, Y and Z parts, and switch on wireframe, vertex normals or the bounding box.
- It stays local and light. The viewer draws with three.js inside VS Code, makes no network calls, and reads `.bin` buffers, `.mtl` files and textures from the folder next to the model.
- Pro, if you want it: a print check (volume, weight, filament and cost, and a watertight check with the bad edges marked), a section view that cuts the model and measures the cut, a turntable GIF export, a glTF asset check with a saved report, and Overlay model to compare two models in one view. Each Pro tool has 1 free try. Zovo Pro is USD 19 once for every Zovo viewer.

## Quick start

1. Install 3D Model Viewer.
2. Click a model file in the Explorer. Drag to orbit, right-drag or Shift-drag to pan, and scroll to zoom.

If another viewer opens, right-click the file and pick "Open in 3D Model Viewer", or use "Reopen Editor With..." from the editor title menu. "3D Model Viewer: Get Started" in the Command Palette opens a short tour.

## What it opens

| Format | Notes |
|---|---|
| GLB and glTF 2.0 | Embedded or external `.bin` buffers and textures, PBR materials, node tree, skins, morph targets and animations |
| STL | Binary and ASCII, with per-face colours when the file has them |
| OBJ | With the `.mtl` file named by `mtllib`, when it sits next to the model |
| PLY | ASCII and binary, meshes and point clouds, vertex colours |
| 3MF | Objects, build items and base material colours |

glTF files that need Draco or meshopt compression or KTX2 textures show a message that names the extension. The rest of the format list is in Limits below.

## Inspect and measure

![The gear STL with Measure on. Two red points on opposite sides of the gear are joined by a line labelled 51.36 units, and the status bar reads Distance 51.36 units, delta x 41.09, delta y 30.82, delta z 0.](https://github.com/theluckystrike/model-viewer-vscode/raw/HEAD/images/gear-stl-measure.png)

Press Measure (or M) and click two points on the surface. The label sits on the line, and the status bar adds the X, Y and Z parts. A third click starts over and Esc stops.

![The robot arm with Wireframe, Normals, Bounds and Axes on. Cyan vertex normals stick out of every surface and an orange box surrounds the arm.](https://github.com/theluckystrike/model-viewer-vscode/raw/HEAD/images/robot-arm-helpers.png)

| Toolbar | Key | What it does |
|---|---|---|
| Fit | F | Frames the whole model. Clicking a node name in the scene tree frames that node. |
| Grid | G | Ground grid under the model. The panel lists the cell size. |
| Axes | A | Model axes, X red, Y green, Z blue |
| Wireframe | W | Triangle edges |
| Normals | N | Vertex normals in cyan, for models up to 250,000 vertices |
| Bounds | B | Bounding box. The status bar gives its size. |
| Shading | | As stored, smooth or flat. Smooth merges shared corners, which fixes the faceted look of STL files. |
| Background | | Theme colour, dark or light |
| Up axis | | Y up or Z up. STL and 3MF open Z up and the rest Y up. |
| Measure | M | Distance between two clicked points |
| Screenshot | | Saves the view as a PNG through a save dialog |
| Panel | P | Shows or hides the stats and the scene tree |

Units come from the format. glTF is in metres and 3MF in millimetres unless the file says otherwise. STL, OBJ and PLY have no unit, so sizes are raw coordinates.

## Animations and the scene tree

glTF files with animations get a bar with a clip picker, Play and Pause (or Space) and a time slider you can drag. The scene tree lists up to 3,000 nodes with their triangle or point counts. Unchecking a node hides it and its children.

![A 160,000 point terrain scan from a binary PLY file, coloured by height from green to brown to white.](https://github.com/theluckystrike/model-viewer-vscode/raw/HEAD/images/terrain-points.png)

PLY files without faces open as point clouds, with their colours.

![A torus knot OBJ with copper and slate materials from its MTL file, 103,716 vertices and 34,572 triangles.](https://github.com/theluckystrike/model-viewer-vscode/raw/HEAD/images/torus-knot-obj.png)

## Settings

| Setting | Default | What it does |
|---|---|---|
| `modelViewer.background` | theme | Background when a file opens, the theme editor colour, dark or light |
| `modelViewer.upAxis` | auto | Z up for STL and 3MF, Y up for the rest. Set y or z to force one. |
| `modelViewer.maxFileMB` | 1024 | Files larger than this show a message and are not read |
| `modelViewer.askForRating` | true | Ask for a rating after models opened without an error in 2 sessions at least 4 hours apart. "Later" asks one more time after 7 days, "No thanks" never again. It never asks after an error. In Cursor, Windsurf and VSCodium "Rate it" opens Open VSX. Turn it off with `false`. |
| `modelViewer.showSupportLinks` | true | Show the small Rate, More free viewers, Zovo Pro and PayPal links in the status line. |
| `modelViewer.assetCheck.maxTextureSize` | 4096 | glTF asset check (Pro): textures wider or taller than this many pixels get a warning. |
| `modelViewer.assetCheck.maxTriangles` | 0 | glTF asset check (Pro): warn when the default scene draws more triangles than this. 0 is off. |
| `modelViewer.assetCheck.maxDrawCalls` | 0 | glTF asset check (Pro): warn when the default scene needs more draw calls than this. 0 is off. |
| `modelViewer.showProFeatures` | true | Off: hide the Pro tools (Print check, Section, Turntable, glTF asset check, Overlay), their PRO badges and the Zovo Pro commands, so you see only the free viewer. With a Zovo Pro license they always show. |

## Pro tools for 3D printing and sharing

Everything above is free and stays free. Five tools for people who print, ship or compare models are part of Zovo Pro. Each one has 1 free try on your computer, so you can see what it does on your own files first.

![The gear STL in STL Viewer with the Print check panel: 81.53 by 81.53 by 22.80 mm, 63.08 cm³, 180.7 cm², watertight yes, 2 separate shells, and for PLA at 15 percent infill a weight of 27.0 g (solid 78.2 g), the filament length and the cost](https://github.com/theluckystrike/model-viewer-vscode/raw/9db879ca704bffea8a0fdf2e83c333a13ff5a774/images/print-check.png)

### Print check

Press "Run print check" in the side panel before you slice. It gives the size, volume and surface area, and checks whether the mesh is watertight: open edges, non-manifold edges, faces that point the wrong way, zero-area triangles and the number of separate parts. "Mark problems" draws the bad edges on the model, open ones in red and the rest in magenta. Pick a material (PLA, PETG, ABS, ASA, TPU, nylon, PC or resin), the infill, the wall thickness, the filament diameter and your price per kg, and it estimates the weight, the filament length and the material cost. Copy the report, or save it as Markdown or JSON. STL, OBJ and PLY have no unit, so the check reads them as millimetres; change the unit in the panel if your file uses another one.

![The gear cut at z = 10.60 mm with the Section view: the cut face is orange, and the bar reads Area 42.03 cm², perimeter 587.8 mm, 7 outlines](https://github.com/theluckystrike/model-viewer-vscode/raw/9db879ca704bffea8a0fdf2e83c333a13ff5a774/images/section.png)

### Section view

Press Section to cut the model with a plane along X, Y or Z and move it with the slider. The cut face shows in orange, its outline in yellow, and the bar gives the area and perimeter of the cut and the number of outlines. Flip shows the other half. "Save SVG" writes the outline as a drawing in millimetres, with holes cut out, for a laser cutter or a drawing.

### Turntable export

Press Turntable and pick a size: a GIF of 480 × 480, 640 × 480 or 800 × 600 pixels that turns 360 degrees in 3 to 6 seconds, or 72 numbered PNG frames for a video tool. It uses the view, lights and background you set. Esc stops it.

### glTF asset check

Open a .glb or .gltf file and press "Run asset check" in the side panel, or run "glTF Asset Check (Zovo Pro)" from the Command Palette. It reads the file and the `.bin` and texture files it points to, and lists what it finds as errors, warnings and notes, each with the place in the file (for example `accessors[3]` or `meshes[0].primitives[1].indices`):

- the GLB header and chunks, the JSON, `asset.version` and required fields, and every reference to a node, mesh, accessor, material, texture or image;
- buffer views and accessors that reach past the end of their data, accessor min/max against the real values, indices past the last vertex, and NaN values;
- normals that are not unit length, degenerate triangles, skin weights that do not add up to 1, and animation times that do not rise;
- missing or unreadable textures, textures that are not a power of two or are larger than your budget, and nodes, meshes, materials, textures and images that nothing uses.

Under the findings it lists the scene stats: draw calls, triangles on screen, vertices, texture pixels and their GPU memory, and the bytes for geometry, textures, animation and JSON. Copy the report, or save it as Markdown or JSON for a pull request or a build log. Set texture, triangle and draw call budgets with the `modelViewer.assetCheck.*` settings. The rules are our own; the check runs on your computer.

### Overlay model

Press Overlay (or run "Overlay a Second Model (Zovo Pro)") and pick a second model: a scan to lay over the CAD part, or the new export over the old one. Model B shows in the same view in its own colour, with an opacity slider. Align it by the origins or by the centres of the two bounding boxes, set its scale when the files use different units (mm, m or inches), switch it on and off with "Show B", and "Fit both" frames the two. The bar gives the triangle count of model B and how far its centre is from this model's centre. Any format the viewer opens works as model B, with its `.bin`, `.mtl` and texture files.

### How the free tries count

Each Pro tool has 1 free try on this computer. A try is used when the tool has given its result: the print check report, the section view, a saved turntable, the asset check report, or model B on screen. Escape, a cancelled dialog or an error uses none. After the try, the next run of that tool opens the Zovo Pro window when you click it, in any file and any tab, including the tab that used the try. While a result is on screen you can still change its settings (material, infill, the section slider, the overlay colour) and save it.

### Getting Pro

Zovo Pro is USD 19 once, by card, on GitHub Sponsors (the ["$19 one time" tier](https://github.com/sponsors/theluckystrike/sponsorships?tier_id=679878)) or by PayPal, and it unlocks the Pro features in every Zovo VS Code viewer: this one, [Hex Viewer](https://marketplace.visualstudio.com/items?itemName=zovo.zovo-hex-viewer) and [DOCX Viewer](https://marketplace.visualstudio.com/items?itemName=zovo.docx-viewer-vscode) today, and the Pro features other Zovo viewers get later. See [what Zovo Pro includes](https://theluckystrike.github.io/zovo-plugin-factory/pro.html).

- "Pay by card (USD 19)" (the first button in the Pro panel, or the command "Zovo Pro: Pay for Zovo Pro by card (USD 19)") opens a card checkout in your browser; no GitHub account is needed. After you pay, the page shows your license key, which starts with `ZOVO1.`. Paste it with "Zovo Pro: Enter Zovo Pro license key".
- The footer link "Zovo Pro, USD 19", "Get Zovo Pro" in the panel and the command "Zovo Pro: Get Zovo Pro" open one short list: Pay by card (no account) first, then GitHub Sponsors, PayPal and Enter a key. VS Code asks once before it opens the checkout page; choose Open.
- "GitHub Sponsors" in that list (or "Get Zovo Pro with GitHub Sponsors" in the Pro panel) opens the Zovo Pro tier on GitHub Sponsors in your browser. Then run "Zovo Pro: I already paid: activate with GitHub Sponsors". VS Code asks you to sign in with GitHub, and the viewer asks GitHub one question: has this account bought the Zovo Pro tier? If you bought it before, this is all you need. The Obsidian plugin tiers on the same page do not include Zovo Pro.
- No GitHub account? Send USD 19 to [paypal.com/paypalme/najzzz/19](https://www.paypal.com/paypalme/najzzz/19) with "Zovo Pro" in the note, and you get a license key by email within a day.
- If you got a license key (it starts with ZOVO1.), paste it with "Zovo Pro: Enter Zovo Pro license key". Turn Pro on once: the other Zovo extensions on the same computer read it from `~/.zovo/pro.json` (readable only by you; the key, or your GitHub login and tier, never a token) and are Pro too, with no second sign-in or paste. The key is checked on your computer and kept in VS Code's secret storage.

"Zovo Pro: Remove Zovo Pro from this editor" removes it.

Nothing about Pro shows up on its own: there is no popup when a file opens, no counter and no reminder. A Pro tool explains itself only when you click it after its free try. `modelViewer.showProFeatures: false` hides the Pro tools.

## Privacy and safety

The extension has no telemetry and makes no network calls, except one call to GitHub when you choose "Zovo Pro: I already paid: activate with GitHub Sponsors" (a monthly sponsor gets one silent recheck every 30 days). A license key is checked on your computer. "Get Zovo Pro, USD 19" opens a page in your browser. The model file is never written. The extension writes only the files you save: the Screenshot PNG, and with Pro the print check report, the section SVG, the turntable GIF or PNG frames and the asset check report. Overlay model only reads the model you pick and the files next to it. After you turn on Zovo Pro it also writes `~/.zovo/pro.json`, so your other Zovo extensions are Pro too. The webview runs under a strict Content Security Policy with no remote sources, and names from the file are shown as plain text. Sibling files (`.bin`, `.mtl`, textures) load only from the model folder and the open workspace folders.

## Limits

### Files and formats

- It does not open FBX, DAE, USD, STEP, IGES or glTF 1.0 files.
- Draco and meshopt compressed glTF and KTX2 textures are not decoded yet. The message names the missing extension.
- The whole file is read into memory and parsed in the viewer, so the default limit is 1 GB. Files over the limit show the message and are never read. Very large meshes can take several seconds to appear.

### Fit, measure and print tools

- Fit uses the pose on screen, so an animated model can move out of the frame during a clip. Press F again.
- Measure picks the nearest visible surface. On point clouds it snaps to the nearest point within a small radius.
- The print check and the section view read the visible meshes in their rest pose, up to 3 million triangles. Hide parts in the scene tree to check one part. Point clouds have no volume, so these two tools need a mesh.
- The weight is an estimate: walls are counted solid and the inside at the infill. Supports, brim and the top and bottom layers are not counted; your slicer gives the exact figure.

## Support Zovo

Zovo Pro: USD 19 once, every Zovo viewer. [Get Zovo Pro on GitHub Sponsors](https://github.com/sponsors/theluckystrike/sponsorships?tier_id=679878) to turn on the Pro tools in this extension and in the other Zovo extensions you use. The free features stay free.

Zovo extensions have no ads and no tracking. They are made by [theluckystrike](https://github.com/theluckystrike) on GitHub. You can also support the work with no Pro:

- [Sponsor on GitHub](https://github.com/sponsors/theluckystrike)
- [PayPal](https://www.paypal.com/paypalme/najzzz)
- [Follow theluckystrike on GitHub](https://github.com/theluckystrike)

### Need your format supported?

Open a [format request](https://github.com/theluckystrike/model-viewer-vscode/issues/new?template=format-request.yml) with a sample file, and I reply there whether it can be done.

## More tools by Zovo

- [DXF Viewer & CAD Viewer for 2D Drawings](https://marketplace.visualstudio.com/items?itemName=zovo.dxf-viewer) opens ASCII and binary DXF drawings with layers, measuring and PNG or SVG export.
- [GCode Viewer, CNC Viewer & 3D Print Preview](https://marketplace.visualstudio.com/items?itemName=zovo.zovo-gcode-viewer) shows GCode toolpaths in 3D layer by layer, with print time and filament use.
- [MP4, MOV, MKV & WebM Viewer, Video Player & Preview with Sound](https://marketplace.visualstudio.com/items?itemName=zovo.video-preview-with-sound) plays MP4, MOV, MKV and WebM files with their sound.
- [Audio Player & WAV Player, Music & Wave Viewer (MP3, FLAC)](https://marketplace.visualstudio.com/items?itemName=zovo.audio-preview-vscode) plays audio files with a waveform, a spectrogram and LUFS loudness.
- [Font Viewer, TTF Viewer, OTF & WOFF Viewer, Font Preview](https://marketplace.visualstudio.com/items?itemName=zovo.font-viewer-vscode) opens TTF, OTF and WOFF fonts with a glyph grid and a type tester.

See the [extension page on zovo.one](https://vscode.zovo.one/extensions/3d-model-viewer/) or [all Zovo extensions on the Marketplace](https://marketplace.visualstudio.com/publishers/zovo).

### More Zovo viewers on Open VSX

- [DXF Viewer & CAD Viewer](https://open-vsx.org/extension/zovo/dxf-viewer): open ASCII and binary DXF drawings with layers, measuring and PNG or SVG export.
- [GCode Viewer & 3D Print Preview](https://open-vsx.org/extension/zovo/zovo-gcode-viewer): inspect GCode toolpaths in 3D layer by layer with print time and filament use.
- [PDF Viewer (Dark Mode)](https://open-vsx.org/extension/zovo/pdf-viewer-dark): read PDF files in dark mode with search, outline and thumbnails.

Browse all Zovo extensions for Cursor, Windsurf and VSCodium at [vscode.zovo.one/open-vsx](https://vscode.zovo.one/open-vsx/).

## License

MIT. The viewer bundles [three.js](https://github.com/mrdoob/three.js) (MIT). See THIRD-PARTY-NOTICES.md.
