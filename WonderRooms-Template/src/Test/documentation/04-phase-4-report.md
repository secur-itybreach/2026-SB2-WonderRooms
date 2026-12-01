# Phase 4 — swisstopo DEM source + source switch

## What was built
- `src/Test/terrain/DemHeightSource.js`: GeoTIFF URL → `HeightField` with a `geo` property.
- `src/Test/mountain-main.js`: Source dropdown, swisstopo folder, LV95 info, camera reframing,
  stale-load guard, phase 3 follow-ups.
- `package.json`, `package-lock.json`: `geotiff@^3.0.5` (plus the user's existing `allowScripts` block).
- `src/Test/Data/swissalti3d_2024_2614-1091_0.5_2056_5728.tif`: committed (17 MB), unchanged.
- `Mountain.js` and `HeightField.js` are unchanged.

## How it works
- **Decode:** `fetch` → `fromArrayBuffer` → `readRasters` (band 0; bilinear when above `maxSize`),
  no flipping. NoData/non-finite values become the minimum valid value.
- **cellSize:** 0.5 m at full size, else `0.5*(2000-1)/(cols-1)` (ticket formula).
- **geo:** EPSG 2056, origin (2614000, 1092000) = north-west corner, 0.5 m, 2000×2000.
- **Sandbox:** default `swisstopo` at 1000; segments = `min(cols-1, 1024)` after each load; a request
  counter drops stale results; Info title shows "loading…". Info and GLB name follow the displayed
  terrain: `mountain-swissalti3d-2614000-1092000.glb` (N is the north edge, not the tile name's 1091).
- **Camera:** fits the tile's bounding sphere, target at mid-relief, on source or size change. The
  diagonal is picked from the lower edges of the data (review fix).
- **Follow-ups:** revoke delay 1000 ms; grid at y=-1.

## Checks run
- ✅ `npm run build` passes (the sandbox and tif are not in `dist/`).
- ✅ Module crawl: 17 URLs all 200; tif served as `image/tiff`, 17,343,538 bytes.
- ✅ Node: full-size field equals the raw raster; 250 / 333 / 500 / 1000 / 2000 / Infinity all finite
  `Float32Array`. True min/max 2823.36 / 3703.18 m. The tile has 0 NoData pixels.
- ✅ **Orientation:** raster compared with swisstopo's height service
  (`api3.geo.admin.ch/rest/services/height`) at 8 points. Mean absolute error 0.40 m (max 1.25) as
  loaded, against 473 m flipped N–S, 86 m mirrored E–W, 480 m rotated 180°, 329 m transposed. The
  north-west vertex (-X, -Z) is raster pixel 0. North edge mean 2867 m, south 3495 m.
- ✅ Browser (test iframe, synthetic events, rerun on final code): width 999.5 m at 250 / 500 / 1000 /
  2000; segments 249 / 499 / 999 / 1024.
- ✅ Three procedural ↔ swisstopo round trips: live WebGL buffers stayed at 6, one canvas.
- ✅ Stale loads ignored (older resolution; switch to procedural while loading).
- ✅ Simulated 404: one `console.error`, terrain kept, next load recovers. No other errors or warnings.
- ✅ GLB (intercepted download): swisstopo 999.5 × 879.8 × 999.5 m, normals and UV, 56 MB at 1000;
  procedural 5120 m, `mountain-seed1.glb`.
- ✅ Screenshot in a fresh tab: default view shows the whole tile.
- Not checked: Blender import (phase 5), HMR during a load, frame rate, a tile with NoData.

Review fix applied: the fixed south-east camera looked at the culled underside of this tile (only a
thin ribbon visible).

## Deviations / open questions (architect)
1. **Downsampled horizontal scale.** `geotiff` "bilinear" uses `x * 2000/cols`, so for 1000 / 500 / 250
   it just picks every 2nd / 4th / 8th pixel (no averaging) and the samples span 999 / 998 / 996 m.
   The ticket formula stretches them to 999.5 m (error up to 3.5 m at 250). Options: `cellSize =
   0.5*2000/cols` (exact positions), or our own corner-aligned averaging resample (keeps 999.5 m).
2. **NoData with downsampling.** Replacement runs after resampling, so at non-integer ratios NoData
   could blend into neighbours. No effect on this tile; cleaning at full size first would fix it.
3. **Open surface.** Orbiting to the high (south) side still shows through the culled underside. A
   skirt or double-sided material would need a `Mountain` change.
4. Segments carry over to procedural mode (e.g. 999), so regeneration there is heavier than at 256.
5. While the first tif loads, a procedural placeholder is shown. After a failed switch to swisstopo
   the dropdown says swisstopo, the terrain stays procedural and its folder is hidden.
6. Each resolution change re-fetches (browser cache permitting) and decodes the tif on the main thread
   (under 1 s per load in node).

Environment: a dev server not started by the supervisor was running on port 5173; Vite refuses a
second one, so checks read from it and it was left running.

## Commit
`7d7e80a` (pushed to `Mountain_Test`). Open points 1-6 were deferred by the architect (see the plan's Backlog).
