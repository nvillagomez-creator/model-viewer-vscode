# Changelog

## 0.2.15 (2026-11-27)

- Changed: each Pro tool in the in-editor Zovo Pro tools picker now shows a short summary of what it audits, compares or exports before you run it.
- Added: Open VSX links for related Zovo viewers and the Open VSX catalog in the README.
- No price change. Free features stay free. Nothing shows when a file opens.

## 0.2.14

- Confirmed live displayName parity with 0.2.13. (2026-11-24)

- Changed: the Zovo Pro checkout tag now names the editor host (for example VS Code, Cursor, Windsurf or VSCodium) and shows the current editor name in prompts.
- Changed: choosing "Not now (tell us why)" in the Zovo Pro window now closes the window in the editor without opening a browser tab.
- Added: a link to the extension page on zovo.one in the README.
- No price change. Free features stay free. Nothing shows when a file opens.

## 0.2.13 (2026-11-21)

- Changed: the Zovo Pro window and the README say "Pay once. Key works offline, no account. 14-day refund." The seller is Zovo.
- Changed: the rating question shows one time only, after 3 files opened without an error on 2 different days. It never shows after the Zovo Pro window, and never when a file opens.
- Changed: the name in the Marketplace is now "STL Viewer & 3D Viewer (OBJ, GLB, glTF, 3D Model Viewer, PLY)", so the words people search for are in it.
- No price change. Free features stay free.

## 0.2.12 (2026-11-20)

- Changed: after you click "Pay USD 19 by card", the Zovo Pro window no longer shows the GitHub Sponsors button. This stops a second payment for the same key. The order stays: the 7-day trial first (until you start it), then the card, then GitHub Sponsors.
- Fixed: a vscode:// license link with no valid key now shows one error message. Before, nothing happened.
- Changed: the Zovo Pro links ("Get Zovo Pro" and "Zovo Pro, USD 19") now open the Zovo Pro window in VS Code. Before, they opened a web page. The window opens only when you click a link.
- Changed: in the Zovo Pro window, "Pay USD 19 by card" is now before "Pay with GitHub Sponsors". Until you start a trial, the 7-day trial button stays first. The card button opens the card page directly.
- No price change. Free features stay free. Nothing shows when a file opens.

## 0.2.11 (2026-11-19)

- New: a 7-day trial of all Pro tools. The Zovo Pro window opens only when you click a Pro tool after its free try. Its first button is now "Try all Pro tools for 7 days, free, no card". The trial starts only when you click that button. No card and no account are necessary.
- During the trial, every Pro tool works and uses no free try. A status bar item shows the days left while a 3D Model Viewer tab is active. The trial ends on its own after 7 days. Then each Pro tool you did not use before has its free try again.
- The setting `zovo.3d.trial.enabled` removes the trial button when you set it to off.
- No price change. Free features stay free. Nothing shows when a file opens.

## 0.2.10 (2026-11-18)

- Each Pro tool now has a small "PRO" mark where you use it: in the Pro tools row, on the Section, Turntable and Overlay buttons, on the print check and glTF asset check panels, and in the status bar Pro tools list. After you use its free try, it also has a lock mark.
- The Zovo Pro window after the free try has a new button order: "Pay with GitHub Sponsors (USD 19 once)" first, the card button second, "See details" third. The price and the tier are the same.
- The Zovo Pro window now says "Free features stay free. USD 19 once funds the Pro tools." It also says how many files you opened with STL Viewer. Only this computer keeps that count. Nothing is sent.
- No price change. Each Pro tool still has 1 free try. Nothing shows when a file opens. The Zovo Pro window opens only after you click a Pro tool.

## 0.2.9 (2026-11-15)

- New Pro tool: glTF asset check. It checks a .glb or .gltf file before you ship it, with our own rules: structure and required fields, references, buffer and accessor ranges, accessor min/max against the data, index ranges, normals, degenerate triangles, missing, large and non-power-of-two textures, and unused nodes, meshes and materials. The report lists errors, warnings and notes with where they are, plus draw calls, triangles, texture memory and bytes by part. Copy it, or save it as Markdown or JSON. Budgets are in the new `modelViewer.assetCheck.*` settings.
- New Pro tool: Overlay model. It loads a second model into the same view in its own colour and opacity, aligned by origin or by the centre of the bounding boxes, with a scale for files in other units and a switch to show or hide it. Use it to compare a scan with a CAD part, or an old export with a new one.
- Both have 1 free try, like the other Pro tools. They are in the Pro tools row of the viewer, the Command Palette, the Explorer right-click menu, the title bar "..." menu and the Zovo Pro tab.
- Every run of a Pro tool now checks the free try, in any file and any tab. Before, a try of the print check or the section view kept that tool on for the rest of the tab. Settings of a result on screen (material, infill, the section slider) still change without a new try, and its report or SVG still saves.
- Prices and free features are unchanged. Nothing new shows on open.

## 0.2.8 (2026-11-15)

- Pro tools now have 1 free try each (before: 3). Each Pro tool still runs fully once on this computer. The next use opens the Zovo Pro window, and only after you click the tool. A try of the print check or the section view still covers the tab it ran in.
- If you already used a Pro tool once or more, its next use opens that window. A key or Zovo Pro you already have keeps working.
- The Pro tools row, the Pro buttons, the status bar, the Zovo Pro tab and the Pro window now count 1 free try ("1 free try", "0 of 1 free try used").
- "Get Zovo Pro" now opens a Zovo Pro tab first. It shows the price (USD 19 once, for every Zovo extension, for life), the Pro tools of STL Viewer with the free try left for each, how the key reaches you, and a "Pay by card" button. The Pro window of a used tool adds "Not now (tell us why)".
- After paying by card, "Open in VS Code" on the license page turns Zovo Pro on here in one click, with one message. VS Code asks first whether STL Viewer may open the link. "Copy key" and the new command "Zovo Pro: Enter a key" work too.

Prices and free features are unchanged. Nothing new shows on open.

## 0.2.6 (2026-11-13)

- The title bar "..." menu of the 3D Model Viewer tab now lists the Pro tools: "Zovo Pro: Print check", "Zovo Pro: Section view" and "Zovo Pro: Turntable export". They run on the open file and use the same free tries (3 per tool). They are hidden when the Show Pro Features setting is off.
- While a file is open in 3D Model Viewer, the status bar shows a small "Pro tools" item. Click it to pick a Pro tool for that file (with the tries left) or Get Zovo Pro. It is not shown for other editors, when you have Zovo Pro, when the Show Pro Features setting is off, or after you close the Pro row in the viewer toolbar. You can also hide it from the status bar's right-click menu.
- The README now starts with what the extension does, a screenshot, what is free and the Zovo Pro line.
- Nothing else changed: everything free stays free, and nothing opens or pops up when you open a file.

## 0.2.5 (2026-11-12)

- The viewer toolbar now has a small Zovo Pro row: Print check, Section view and Turntable export, each with the free tries left on this computer (3 per tool), and Get Zovo Pro. The × button hides it until you restart VS Code. It is not shown when you have Zovo Pro or when the Pro tools setting is off.
- Right-click an STL, OBJ, PLY, 3MF, GLB or glTF file in the Explorer to run a Pro tool directly: the entries start with "Zovo Pro:".
- Print Check, Section View and Turntable Export are also in the Command Palette while a model is open.
- The README and the GitHub Sponsors reply name only the Zovo Pro prices (USD 19, team USD 59).
- Nothing else changed: everything free stays free, and nothing opens or pops up when you open a file.

## 0.2.4 (2026-11-11)

- The "Zovo Pro, USD 19" footer link, "Get Zovo Pro" in the Command Palette and "Support the developer" open one short list: Pay by card (USD 19, no account) first, then GitHub Sponsors, PayPal and Enter a key. Nothing opens until you pick, and Escape opens nothing. The list says that VS Code asks once before it opens the checkout page. The Pro panel keeps its buttons, with the same line at the end.
- The footer link "Zovo Pro, USD 19" is never cut in a narrow editor.
- The rating question waits for a second good file at least 30 minutes after the first, never in the first 2 minutes of a window, and still asks at most 2 times in all.
- README: the first screen shows what the extension does, a real screenshot, then what Zovo Pro adds and its price.
- Nothing else changed: everything free stays free, and nothing shows when you open a file.

## 0.2.3 (2026-11-10)

- Zovo Pro panel: Pay by card (USD 19) comes first, then GitHub Sponsors, PayPal and Enter a key. A Pay by card command is in the Zovo Pro palette group. After a card payment the checkout page shows your license key.
- README: the first line says what Zovo Pro costs and adds here, and Getting Pro explains the card checkout.
- Nothing else changed: everything free stays free, and nothing about Pro shows until you start a Pro tool.

## 0.2.1 (2026-11-10)

### Links to other Zovo extensions

- "More free viewers" now starts with the Zovo extensions most related to this one. Picking one opens its Marketplace page, where you choose to install it.
- The README has a "Support Zovo" section with GitHub Sponsors and the developer's GitHub profile, and "More tools by Zovo" lists related extensions.
- The walkthrough ends with a step that links free Zovo extensions for the files that often come with this one. A link opens the extension page; nothing installs on its own.
- The footer reads "Rate · More free viewers · Zovo Pro, USD 19 · PayPal · Hide". "Zovo Pro, USD 19" and the Marketplace Sponsor button open the Zovo Pro tier; "PayPal" opens the PayPal steps with the amount.

### Zovo Pro

- Zovo Pro buy path: the Pro message names the other Pro tools in STL Viewer and the number of Zovo extensions Pro covers, with 4 buttons: Get Zovo Pro (USD 19), Pay with PayPal, I already paid, Cancel. "I already paid" turns Pro on with GitHub Sponsors or a license key.
- Turn Zovo Pro on once per computer: the other Zovo extensions you have pick it up from `~/.zovo/pro.json`, with no second sign-in or paste. After you activate it, you get one offer to turn it on in your other Zovo tools; "Not now" is final.
- "Support the developer" lists Zovo Pro first. Every Pro link opens the USD 19 Zovo Pro tier on GitHub Sponsors, not the general Sponsors page.
- The 5 Zovo Pro commands share one "Zovo Pro" group in the Command Palette, with the same names in every Zovo extension.

Nothing that was free changed. No popup on open.

## 0.2.0 (2026-11-09)

### Zovo Pro

- New, optional Zovo Pro tools, each with 3 free tries on your computer:
  - Print check: size, volume, surface area, watertight or not (open, non-manifold and flipped edges, zero-area triangles, separate parts), problem edges marked on the model, and weight, filament length and material cost for 8 materials at your infill. Copy, or save as Markdown or JSON.
  - Section view: cut the model along X, Y or Z with a slider, see the cut face, read its area and perimeter, and save the outline as an SVG in millimetres.
  - Turntable export: a 360 degree GIF (480 to 800 pixels) or 72 PNG frames, with your view and background.
- Zovo Pro is USD 19 once for every Zovo viewer: GitHub Sponsors, or PayPal for a license key. New commands: Get Zovo Pro, Activate Zovo Pro with GitHub Sponsors, Enter Zovo Pro License Key, Remove Zovo Pro from This Editor.

### Rating, fixes and links

- The rating question now counts 2 models in 2 sessions at least 4 hours apart, also in a window that stays open, and "Rate it" opens Open VSX in Cursor, Windsurf and VSCodium. Rate comes first in the footer.
- STL files whose facet normals are all zero (many exporters write them that way) no longer draw black: the normals are computed, and the status line says so.
- "More free viewers" starts with the Zovo extensions most related to this one. The README names the custom format work offer.

Everything that was free stays free: opening all six formats, measuring, the helpers, shading, the scene tree, animations, Copy and Screenshot. Nothing about Pro shows when a file opens. `modelViewer.showProFeatures: false` hides the Pro tools.

## 0.1.8 (2026-11-09)

- PayPal is now in the footer links and in the README "Support Zovo" section, next to GitHub Sponsors. Both are optional; the viewer works the same without them.
- README: a short "Free and Zovo Pro" note. This viewer stays free and complete; nothing in it becomes paid.
- No change to how files open or look.

## 0.1.6 (2026-11-08)

- The rating question now comes after 3 models that opened without an error, on 2 different days, and never after an error. "Later" asks one more time after 7 days, "No thanks" ends it, and it never asks more than 2 times. `modelViewer.askForRating: false` turns it off. Nothing else changed.

## 0.1.5 (2026-11-08)

- The "More free viewers" list and the README now use the current Marketplace names and include the newest Zovo extensions: ZIP, GCode, EPUB, HAR, font and audio viewers.

## 0.1.4 (2026-11-07)

- The Marketplace name is now "STL Viewer, OBJ Viewer, GLB & glTF Viewer" (it was "STL Viewer, OBJ Viewer & glTF 3D Model Viewer"). The extension id, commands and settings stay the same.

## 0.1.3 (2026-11-07)

- The Marketplace name is now "STL Viewer, OBJ Viewer & glTF 3D Model Viewer" (it was "3D Model Viewer (GLB, glTF, STL, OBJ, PLY)"), so it matches what people type in the Extensions search. The extension id, commands and settings stay the same.
- The Marketplace description now starts with "STL viewer, OBJ viewer, GLB viewer and glTF viewer for 3D models in VS Code".
- Marketplace search keywords updated, with the phrases people search for first.

## 0.1.2 (2026-11-07)

- "More free viewers" now starts with the Zovo extensions most related to this one. Picking one opens its Marketplace page, where you choose to install it.
- The README has a "Support Zovo" section with GitHub Sponsors and the developer's GitHub profile, and "More tools by Zovo" lists related extensions.

## 0.1.1 (2026-11-06)

- The status line at the bottom of the viewer has two small links, "Sponsor" (GitHub Sponsors) and "More free viewers". The new setting `modelViewer.showSupportLinks` (default `true`) hides them, and so does the "Hide" link next to them. There is no popup, and nothing is sent anywhere.
- New commands "3D Model Viewer: Support the developer" and "3D Model Viewer: More free viewers". The second one lists the other Zovo extensions and installs only the one you pick. Ones that are not on the Marketplace yet open their GitHub page.
- The listing gets a Sponsor button. The README has a short Support section and lists all Zovo extensions.
- The "More free viewers" list and the README list now show the 15 Zovo extensions on the Marketplace under their current names, and 11 that are coming soon.
- Extensions for related files now come first, starting with DXF Viewer & CAD Viewer for 2D Drawings.

## 0.1.0

- First release. Opens .glb, .gltf, .stl, .obj (with its .mtl), .ply and .3mf files as a read-only custom editor.
- Orbit, pan, zoom and fit to view, with grid, axes, wireframe, vertex normals and bounding box toggles, smooth or flat shading and a theme, dark or light background.
- glTF animations with a clip picker, play and pause, and a time slider. A scene tree with visibility toggles.
- Model stats (vertices, triangles, materials, textures and size), a two-point distance measure and PNG screenshots.
- Files over 1 GB show a message and are not read.
