# Phase 7 — Crop box (select a portion of the mountain)

## What was built
- `src/Test/terrain/cropHeightField.js` (new): pure crop of a `HeightField`, no three.js.
- `src/Test/mountain-main.js`: crop cube, X/Z gizmo, Crop folder, crop size in Info, GLB suffix, HMR dispose.
- `Mountain.js`, `HeightField.js`, both sources, `MountainModel.js`, `App.js`, `package.json`: unchanged.

## How it works
- Bounds snap outward to grid cells, are clamped to the grid (min 2×2), and rows are copied exactly. `geo.originX/originY` shift by `col0`/`row0`.
- `fullHeightField` holds the uncropped terrain. Apply sets the cropped field on `Mountain`; Edit restores the full one with its previous segment count.
- The cube lives in the scene, outside `mountain.group`, so it is never exported. `updateCropBox()` is the single place that clamps and syncs cube and sliders.
- TransformControls (three 0.187, `getHelper()`) translates on X/Z and disables OrbitControls while dragging.
- `isPreviewTerrain` lets the first DEM take over an untouched crop box from the procedural start-up preview.

## Checks run
Review fixes made by the Programmer: (1) every new terrain forced a camera reframe, losing the view on slider changes; (2) the first-load check relied on `requestId === 1`.

| Criterion | Result |
|---|---|
| `npm run build`; 7 sandbox page/module URLs return 200 in dev | ✅ |
| Node check on a 5×5 field: exact values, outward snap, source unchanged, geo shift, full and oversize box, 2×2 minimum, no geo | ✅ |
| Cube visible; real pointer drag moves it; X clamped at the edge (1799 m); sliders follow | ✅ (X and Z moved; only the X limit was reached by dragging, Z clamp checked in code) |
| Apply: only the selection, camera reframes, Info width/depth = snapped size (2401.6 × 1807.21 m) | ✅ |
| GLB: one node `Mountain`, POSITION/NORMAL/TEXCOORD_0, UV 0..1, bounds 2401.6 × 1807.2 m; name `mountain-cervin-1000-crop-2401.6x1807.21m.glb` | ✅ |
| Edit crop: full terrain and cube back at the same place | ✅ |
| Tile change while cropped leaves crop mode, box clamped; no console errors | ✅ |
| No WebGL buffer leak: net buffer count stable at 0 over repeated Apply/Edit and after the tile change | ✅ |
| After orbiting, a new procedural seed keeps the view | ✅ |

HMR dispose was checked by reading the code only. The GLB was not loaded through `MountainModel.js` and `public/moutain-test.glb` was not replaced.

## Deviations / open questions
- **Non-square crops (architect's call):** the ticket's `segments = min(cols - 1, 1024)` is used for both axes. A crop deeper than it is wide loses Z detail; a wider one oversamples Z (2401 × 1807 m gave 400×400 segments for about 400×301 cells). Possible fix: `setResolution(cols - 1, rows - 1)`, which needs the single segments slider to be reconsidered.
- Cosmetic: after a drag, the centre sliders show long decimals, as do Info width/depth for non-integer cell sizes.
- Crop size in Info shows the requested box while editing and the snapped size after Apply.
- Reset to full tile also leaves crop mode, and turns `square` off on non-square terrain.
- Changing crop sliders while cropped does not rebuild; press Apply again.
- `manager-brief.md` and the ticket are untracked, like this report.

### After the architect review (supersedes the items above where they differ)
- **Fixed, per-axis segments:** `setTerrain(heightField, segmentsX, segmentsZ)`; a crop uses `min(cols-1, 1024)` × `min(rows-1, 1024)`. The full DEM stays square; the segments slider sets both axes and shows X while cropped. This resolves the "Non-square crops" question.
- **Fixed, decimals:** the centre is rounded to 0.1 m after a drag and the four crop sliders use `step(0.1)`. A centre clamped at an edge can still show more decimals, and so can Info width/depth.
- **Re-checked:** build ✅; 2400×1800 m request → 401×301 segments (121404 vertices), GLB 2407.6 × 1807.2 m with normals and UV 0..1; 1200×3000 m → 201×501; slider at 128 while cropped → 128×128; Edit → 999×999; drag gave centre X 1074.2; no console errors captured.

## Commit
Approved, not committed (waiting for the user)
