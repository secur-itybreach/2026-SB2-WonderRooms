# Phase 3 — Sandbox page + lil-gui

## What was built
All paths are under `src/Test/`.
- `mountain.html`: dev-only page with a full-window canvas and an inline empty favicon.
- `mountain-main.js`: renderer, camera, lights, grid, OrbitControls, lil-gui, GLB download, cleanup.
- `documentation/02-phase-2-report.md`: phase 2 commit hash added.

Run: `cd WonderRooms-Template && npm run dev`, then open `/src/Test/mountain.html`.

## How it works
- **Camera/controls:** fov 45, near 5, far 60000, from (5500, 3500, 5500) toward
  (0, `maxElevation*0.3`, 0); damping; `maxPolarAngle` = PI/2 - 0.01.
- **Look:** `#dddddd` background, hemisphere light plus one directional light about 24° high, no shadows.
- **Grid:** 16 divisions at y=0, sized to the tile, replaced and disposed when the width changes.
- **GUI:** Source (`onFinishChange`, plus "Randomize seed"), Mesh (`onChange`), Info (read-only),
  Export (`mountain-seed<seed>.glb`). `baseAtZero` is not exposed.
- **Ranges:** data resolution 65–1025, cell size 5–40 m, peakHeight 0–5000 m, segments 16–1024,
  heightScale 0.5–5. `seed` is a number box with no slider.
- **Handlers:** each control calls one small named function driving one `Mountain` method (source
  changes: `setHeightField(source.generate(...))`); Info and grid sync through `syncView()`.
- **HMR:** the module self-accepts and disposes loop, listener, controls, GUI, mountain, grid and
  renderer (the template's `main.js` only registers `dispose`).

## Checks run
- ✅ `npm run build` passes; the sandbox is not in `dist/`.
- ✅ Dev server: crawled `mountain.html` and its static imports, 13 URLs all 200, no failures; server
  stopped afterwards.
- ✅ Orca browser: the page renders the mountain; real mouse drag and wheel orbit and zoom it.
- ✅ Test instance in an iframe, controls driven by synthetic DOM events: every Source and Mesh control
  plus "Randomize seed" ran. Info matched (129 res → 2560 m; cell 40 m → 5120 m; segments
  64 / 256 / 1024 → 4225 / 66049 / 1050625 vertices; peakHeight 3000 → max 3000.00). One canvas.
- ✅ No `console.error`/`warn`, uncaught errors or rejections captured from load through those actions.
- ✅ Download button produced `mountain-seed<seed>.glb` (3.7 MB, `glTF` header); the click was
  intercepted, so saving to disk was not checked.
- HMR cleanup: reported verified by Codex; I did not re-test it.
- Not checked: frame rate or stutter at 1025 data resolution / 1024 segments; Blender import (phase 4).

Review fix applied: the seed slider spanned 0–4294967295; now a number box.

## Deviations / open questions
For the user's inspection:
- **Shape:** with defaults it reads as a broad, jagged ridge mass more than a single summit.
  `falloff`, `ridged`, `octaves` and `gain` are the levers; the source may need tuning.
- With `falloff` 1 the flat outer area lies at y=0, coplanar with the grid (possible z-fighting).
- The camera and its target stay put when peak height or tile size changes.
- The GUI panel covers a large part of a narrow window.
- Segment dragging rebuilds on every change (`onChange`, as specified); high values may stutter.

## Follow-ups for the next phase (from the architect, not done)
- `revokeObjectURL` delay 0 → about 1000 ms (Firefox can cancel the download).
- Move the `GridHelper` slightly below y=0 (e.g. y=-1) to avoid z-fighting with flat terrain.
- Next phase will likely be a swisstopo COG GeoTIFF `DemHeightSource`; wait for instructions.

## Commit
`e17f62b` (pushed to `Mountain_Test`).
