# Phase 5 — Cervin 6×6 km tile

## What was built
All paths are under `src/Test/`.
- `tools/prepare-dem.mjs`: offline converter (box average, empty blocks filled with the minimum).
- `Data/cervin_6km_2m_2056.tif`: 3000×3000 Float32, 2 m, 36 MB, committed.
- `Data/.gitignore`: ignores the 576 MB raw `Cervin.tiff.tif`.
- `mountain-main.js`: `TILES` map, Tile dropdown (default Cervin), resolutions 250–3000, GLB name
  `mountain-<tile>-<resolution>.glb`, reframing on tile change.
- `DemHeightSource.js`, `Mountain.js` and `HeightField.js` are unchanged.

## How it works
- **Convert:** reads 64 output rows at a time; each 2 m pixel averages the valid pixels of a 4×4 block.
  With `--nodata-zero`, values ≤ 0, non-finite values and GDAL NoData are invalid. The output is read
  back and compared before the summary is printed:
  `3000×3000 | 2 m | origin E 2615000 / N 1095000 | min/max 2113.970–4477.075 m | filled blocks 1250000`
- **URLs:** one static `new URL(...)` per tile, so Vite does not glob `Data/` (and the raw file).
- **Displayed terrain:** the GLB name and reframing follow what is on screen, not the dropdown.

## Checks run (supervisor)
- ✅ Independent Python check (own TIFF parser and box average): all 9 million pixels match
  (worst 0.00024 m); fill value equals the source minimum; no cell ≤ 0; exactly the 5 expected 1 km
  tiles are empty, none partially. Rerunning the converter gives an identical file.
- ✅ `DemHeightSource` at 250 / 500 / 1000 / 1500 / 3000: origin and 2 m source resolution correct, no
  zeros, min 2113.97 m. Load time in node 0.3–0.6 s.
- ✅ Orientation: swisstopo height API at 8 points, mean error 0.08 m as loaded (521–843 m for flips,
  rotation or transpose). Flat corners are NE (+X,-Z) and SW (-X,+Z).
- ✅ `npm run build` passes. Module crawl: 17 URLs all 200.
- ✅ Browser (test iframe, synthetic events): both tiles, all resolutions, three rounds of tile and
  source switching; live WebGL buffers stayed at 6, one canvas. Stale tile loads ignored. GLB name
  correct while pending and after a failed load. Only console error: the simulated 404.
- ✅ GLB: Cervin 5998 × 2362.9 × 5998 m, alti 999.5 × 879.8 × 999.5 m, normals and UV, 56 MB at 1000.
- ✅ Screenshots at 1291×848: both tiles fully visible; Cervin spans about 58 % of the window width.
- ✅ The raw tif is in no commit; committed converter, sandbox and DEM match the reviewed files.
- Not checked: Blender import (phase 6), frame rate, HMR during a load.

No problem needing a fix was found.

## Deviations / open questions
1. **Summit.** The file's highest cell is 4477.08 m at E 2617047 / N 1091673 (x -953, z +327); the raw
   maximum is 4477.34 m. The ticket's E 2617020 / N 1091680 reads 4476.1 m nearby.
2. **Mesh summit.** At data resolution 3000 the 1024-segment mesh (5.9 m spacing) misses that cell; its
   top vertex is the western point (x -1031, z +305, 4476.0 m). At 1000 it is at x -952, z +327.
3. **Default view.** The lower-edge camera rule looks from the north-east, so the filled NE corner is a
   flat pit in the foreground.
4. After a failed tile switch the dropdown shows the new tile while the old one stays (Backlog item).
5. The GLB name uses the selected resolution: alti at 3000 is really 2000×2000 data.

## Commit
`88a5175` (committed and pushed to `Mountain_Test` by the architect at the user's request, approved).
