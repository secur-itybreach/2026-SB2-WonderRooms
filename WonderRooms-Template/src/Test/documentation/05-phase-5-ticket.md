# Phase 5 ticket — Cervin (Matterhorn) 6×6 km tile (from the architect)

## Input (analysed by the architect)
`src/Test/Data/Cervin.tiff.tif`: **576 MB**, 12000×12000, 0.5 m, Float32, **uncompressed**,
stripped (not tiled), LV95/EPSG:2056. Origin (NW corner) is E 2615000 / N 1095000; bbox is
E 2615000–2621000, N 1089000–1095000. Summit: 4475.5 m at about E 2617020 / N 1091680.
**There's no GDAL NoData tag, but 5 of the 36 one-km tiles are all 0** (missing data):
- the NE corner: N 1095–1094 × E 2619–2621 (2 tiles)
- the SW corner: N 1090–1089 × E 2615–2618 (3 tiles)

The lowest valid elevation is about 2114 m.

The raw file is too big for GitHub (100 MB limit) and too heavy for the browser, so it **stays
local and is gitignored**. We commit a converted file instead.

## User decisions
- Keep the **full 6×6 km**. Fill the holes **flat at the lowest valid elevation**.
- **2 m** resolution in the converted file.

## 1. Converter: `src/Test/tools/prepare-dem.mjs` (node, uses the installed `geotiff`)
`node src/Test/tools/prepare-dem.mjs <input.tif> <output.tif> --cell 2 [--nodata-zero]`
(run from `WonderRooms-Template/`; no npm script, so `package.json` stays unchanged).
- Read the source with `fromFile`. If memory is a problem, process it in row windows
  (`readRasters({ window })`).
- **Box-average** non-overlapping k×k blocks, where k = cell / sourceRes = 4. Output is
  3000×3000 px, each pixel 2 m (pixel-is-area, same convention as the source). Origin unchanged.
- With `--nodata-zero`, treat values ≤ 0 (and non-finite values, and the GDAL NoData value if
  there is one) as invalid. Average only the valid pixels in a block. Blocks with no valid pixels
  get filled with the **global minimum valid value**.
- Write a Float32 GeoTIFF with `writeArrayBuffer` from `geotiff`. Include `ModelPixelScale`,
  `ModelTiepoint` and GeoKeys (ProjectedCSTypeGeoKey 2056, GTModelType 1, GTRasterType 1), and
  `SampleFormat` 3 / `BitsPerSample` 32.
- Print a summary: size, res, origin, min/max, and the number of filled blocks.
- Output file: `src/Test/Data/cervin_6km_2m_2056.tif`. Commit it.

## 2. `src/Test/Data/.gitignore`
Ignore `Cervin.tiff.tif`, which is the raw file. Never stage it. Check with `git status`
before committing.

## 3. Sandbox (`mountain-main.js`)
- Replace the single `FILE` constant with a small `TILES` map, for example
  `{ cervin: { label: "Cervin 6×6 km (2 m)", file: "cervin_6km_2m_2056.tif" },
     alti2614: { label: "swissALTI3D 2614-1091 1 km (0.5 m)", file: "swissalti3d_2024_2614-1091_0.5_2056_5728.tif" } }`.
- In the swisstopo folder, add a **Tile** dropdown that reloads on change. The default tile is
  **cervin**. Keep the one-named-handler-per-control pattern.
- Data resolution options: 250 / 500 / 1000 / 1500 / 3000. Default 1000 (1500 for Cervin is also
  fine if it loads fast). Segments stay at `min(cols - 1, 1024)`.
- GLB download name: `mountain-<tileKey>-<resolution>.glb`.
- Camera reframing already handles size; check that the 6 km tile fills the view.

## Acceptance
- The converter runs to completion. Its output reads back through `DemHeightSource` with
  origin (2615000, 1095000), res 2 m, 3000×3000, **no zeros**, and min ≈ 2114 m.
  The max should be within a few metres of 4475 m (averaging lowers it slightly).
- The summit sits at about E 2617020 / N 1091680. Check that the mesh puts it where it should
  relative to the tile centre (E 2618000 / N 1092000): about 1 km west and 0.3 km south, which
  is x ≈ -980, z ≈ +320.
- The filled corners show as flat areas in the NE and SW corners (confirm the orientation).
- `npm run build` passes. The page loads both tiles with no errors, and switching
  tile / source / resolution doesn't leak.
- `git status`: `Cervin.tiff.tif` doesn't appear. The converted tif is committed.
- Report: `05-phase-5-report.md`.
