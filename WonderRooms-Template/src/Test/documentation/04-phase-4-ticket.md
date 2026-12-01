# Phase 4 ticket — swisstopo DEM source (from the architect)

The supervisor turns this into a ticket for Codex. Codex starts in a fresh session, as usual.

## Input
`src/Test/Data/swissalti3d_2024_2614-1091_0.5_2056_5728.tif`. It's a swissALTI3D COG:
2000×2000 px, 0.5 m pixels (a 1 × 1 km tile), single-band Float32 meters, LZW, LV95
(EPSG:2056). The folder is **`Data`** with a capital D.

## Dependency (user approved)
`npm install geotiff` in `WonderRooms-Template/`. This is the only allowed change outside `src/Test/`.
Commit `package.json` and `package-lock.json` as they are, including the pre-existing
`allowScripts` block (that block came from the user's own npm install).

## 1. `src/Test/terrain/DemHeightSource.js`
```js
export default class DemHeightSource {
  async load(url, { maxSize = 1000 } = {})   // → HeightField
}
```
- Use `fromUrl(url)` (or fetch → `fromArrayBuffer`), `getImage()`, and
  `readRasters({ samples: [0], interleave: true, width, height, resampleMethod: "bilinear" })`
  when downsampling. When `max(width, height) > maxSize`, scale both dimensions so the larger
  one equals `maxSize`. `maxSize = Infinity` means full resolution.
- Output must be a `Float32Array`, row-major. Row 0 is the tif's first row (north), which
  `Mountain` places at -Z. Col 0 is west, at -X. **Don't flip anything.** Check in review that the
  north edge of the real tile ends up at -Z.
- **cellSize:** `|image.getResolution()[0]|` at full resolution. When downsampled, use
  `fullCellSize * (fullCols - 1) / (cols - 1)` so the tile's physical width stays the same.
- **NoData:** `image.getGDALNoData()`. Replace NoData and non-finite values with the minimum
  valid value.
- Attach metadata to the returned HeightField as a plain extra property:
  `heightField.geo = { epsg: 2056, originX, originY, resolution, sourceCols, sourceRows }`
  (from `getOrigin()`/`getResolution()`). Don't change the HeightField constructor contract.

## 2. Sandbox (`mountain-main.js`)
- Add a top-level **Source** dropdown with `procedural` and `swisstopo` (default: `swisstopo`).
- In swisstopo mode:
  - hide the procedural folder, and show a "swisstopo" folder with a **Data resolution**
    dropdown (250 / 500 / 1000 / 2000, default 1000) that reloads on change;
  - set mesh segments to `min(cols - 1, 1024)` after each load, and update the GUI display.
- Load the tif URL the Vite way: `new URL("./Data/<file>.tif", import.meta.url).href`.
  Keep the filename in one constant so other tiles are easy to swap in.
- Info: add the LV95 origin (E/N) when it's available, and keep showing the **true** min/max
  elevation. The mesh itself stays `baseAtZero`.
- **Reframe the camera** whenever the source or tile size changes: target the tile centre at
  mid-relief and place the camera at a distance proportional to `max(width, depth)`. Adjust
  `near`/`far` to the tile. A 1 km tile and a 5 km tile should both fill the view.
- Keep the one-named-handler-per-control pattern. Async loads must be safe: ignore a load
  result that arrives after a newer request.
- Show a simple "loading…" state (for example a disabled Info title or a console message). Keep it minimal.

## 3. Phase 3 follow-ups
- `revokeObjectURL` delay: change it to about 1000 ms.
- `GridHelper` at y = -1, to avoid z-fighting.
- GLB download name for swisstopo: `mountain-swissalti3d-<E>-<N>.glb`.

## 4. Commit
The tif (17 MB) **is committed**: the user approved it. It goes in the same phase commit.

## Acceptance
- `npm run build` passes.
- The dev page loads the tif with no 404, CORS or decode errors. Info shows about 999.5 m width at
  2000 px, about 999 m at 1000 px, and a plausible alpine min/max.
- **Orientation check:** open the same tile on map.geo.admin.ch, or reason from the elevation
  gradient, and confirm north is at -Z and the result isn't mirrored. State in the report how
  you verified it.
- Switching procedural ↔ swisstopo back and forth doesn't leak geometry or break the GUI.
- The GLB from swisstopo mode exports with the correct size (about 1000 m).
- Report: `04-phase-4-report.md`.
