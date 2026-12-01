# Mountain test — execution plan

Branch: `Mountain_Test` · Folder: `WonderRooms-Template/`

## Goal

A reusable `Mountain` class (`src/Test/Mountain.js`) that turns an elevation grid into a
subdivided-plane mesh **in true meters**. A small sandbox page drives it with lil-gui so we can
tune it, and exports a **GLB** for texturing, lighting and baking in Blender. No texture, no
Firebase, no clicking on the terrain yet.

Later, the interactive world creates it and scales it down:
`mountain.group.scale.setScalar(9 / mountain.widthMeters)`.

## Pipeline (confirmed by the user on 2026-12-01)

```
mountain-main.js (builder)  →  GLB  →  Blender (textures, bake)  →  GLB  →  src/MountainModel.js (app)
```
- **`mountain-main.js` is the builder.** It holds everything about the mountain's **shape**: the
  source, the crop cube (ticket 07), and the **solid fill** (the mountain is a closed volume, not an
  open surface). What it exports is the shape we texture in Blender.
- **Blender** does texturing and baking only, and exports the final GLB.
- **`src/MountainModel.js`** only loads, scales and places that Blender GLB in the app. It doesn't
  build any shape.
- *(Slicing / cutting inside the volume: possibly in `MountainModel.js`. **Parked: not to be built
  until the user clarifies it.**)*

## Decisions (made by the user)

| Topic | Decision |
|---|---|
| Location | `src/Test/Mountain.js`, a class built like `GlassCase` (`.group`, `dispose()`), with no interaction inside |
| Elevation | Real DEM if we find one; procedural noise as fallback. The height source is pluggable |
| Interaction | lil-gui parameter panel only. GUI → plain `addEventListener`/`onChange` → public setters on `Mountain`, so these listeners can be swapped for Firebase listeners later. Clicking on the terrain comes later |
| Look | Untextured neutral grey `MeshStandardMaterial`. Texturing happens in Blender |
| Export | GLB via `GLTFExporter` |
| Scale | True meters inside `Mountain`; the caller scales `group` |
| Dependencies | None new. Use `three/addons/libs/lil-gui.module.min.js`, `three/addons/math/SimplexNoise.js` (seeded via its `r.random()` arg), `three/addons/exporters/GLTFExporter.js` |

## Architecture

**Everything lives in `src/Test/`. Nothing new goes directly in `src/` or the project root.**
```
src/Test/
  documentation/              ← this plan (00-plan.md) + one report per phase
  Mountain.js                 ← the deliverable (already exists, empty)
  terrain/
    HeightField.js            ← data container + bilinear sampling
    ProceduralHeightSource.js ← seeded noise → HeightField
    DemHeightSource.js        ← real data → HeightField (phase 5, format TBD)
  mountain-main.js            ← sandbox entry (camera, lights, OrbitControls, lil-gui)
  mountain.html               ← sandbox page (Vite dev serves it at /src/Test/mountain.html)
  Data/                       ← swisstopo DEM tiles (committed), e.g. swissalti3d_2024_2614-1091_0.5_2056_5728.tif
```
`App.js`, `main.js`, `index.html`, `package.json` and the existing classes are **not touched**.
**No file is created outside `src/Test/`** (so no `vite.config.js`). The test page is dev-only.
Exception approved by the user on 2026-11-30: the `geotiff` dependency in `package.json` and `package-lock.json`.

### HeightField (the contract between data and mesh)
```js
class HeightField {
  constructor({ cols, rows, cellSize /* m */, data /* Float32Array, row-major, meters */ })
  get widthMeters()  // (cols-1)*cellSize
  get depthMeters()  // (rows-1)*cellSize
  min, max           // computed once
  sample(u, v)       // bilinear, u,v ∈ [0,1] → meters
}
```

### ProceduralHeightSource
`generate({ seed, cols, rows, cellSize, octaves, lacunarity, gain, ridged, peakHeight, falloff })`
→ `HeightField`. Seeded PRNG (mulberry32) passed into `new SimplexNoise({ random })`. Blend fBm
and ridged noise, with an optional radial falloff so the result is a single massif rather than
endless terrain. Deterministic: same seed gives the same mountain.

### Mountain
```js
new Mountain({
  heightField,              // required
  segmentsX = 256, segmentsZ = 256,   // plane subdivision (cap 1024)
  heightScale = 1,          // vertical exaggeration (1 = true meters)
  baseAtZero = true,        // shift so min elevation sits at y = 0
  flatShading = false, wireframe = false,
})
.group / .mesh              // mesh.name = "Mountain"
.widthMeters / .depthMeters / .minElevation / .maxElevation
setHeightField(hf)          // rebuild
setResolution(sx, sz)       // rebuild geometry
setHeightScale(s)           // re-displace only, no new geometry
setWireframe(b) / setFlatShading(b)
getHeightAt(x, z)           // world-local meters, ready for later raycast/probe
async exportGLB()           // → Blob (binary glTF), mesh only, no helpers
dispose()
```
Geometry: `PlaneGeometry(w, d, sx, sz).rotateX(-π/2)`, centred on the origin. Each vertex's
y = `hf.sample(u,v)` (minus min if `baseAtZero`) × `heightScale`, then
`computeVertexNormals()` and `computeBoundingBox/Sphere()`. **Keep the UVs at 0..1**, because
Blender baking depends on them. Y-up in meters, which matches glTF; Blender converts to Z-up
on import.

### Sandbox (`mountain-main.js`)
Perspective camera (`far` ≈ 50 km), OrbitControls, a hemisphere light plus a directional light,
and a ground grid helper (not exported). The lil-gui folders are Source (seed, octaves, peak
height, falloff, regenerate), Mesh (segments, heightScale, wireframe, flatShading) and Export
(“Download GLB” → `mountain.glb`). Each control calls exactly one `Mountain` or source method.
No logic lives in the GUI callbacks.

## Phases and acceptance criteria

1. **HeightField + ProceduralHeightSource.** Same seed gives identical data; `min`/`max` are
   correct; `sample()` matches grid values exactly at the grid corners.
2. **Mountain.js.** Builds from a HeightField; real-meter dimensions; changing a setter doesn't
   leak memory (old geometry gets disposed); `dispose()` frees everything.
3. **Sandbox page + lil-gui.** `npm run dev` and then `/src/Test/mountain.html` shows an orbitable
   mountain, and every slider works live. No console errors. `npm run build` still passes (the
   test page is dev-only and isn't part of the build).
4. **swisstopo DEM (`DemHeightSource`) + sandbox source switch.** Input: swissALTI3D COG
   GeoTIFF (2000×2000, 0.5 m, Float32, LZW, LV95/EPSG:2056), read with the `geotiff` npm
   package (user approved). Returns the same `HeightField`, and `Mountain.js` is unchanged.
   tif row 0 = north = -Z, col 0 = west = -X. NoData is replaced. Optional downsampling for
   speed. The sandbox gets a Source dropdown (procedural / swisstopo) and the camera reframes
   to the tile.
5. **Cervin 6×6 km tile.** Convert the 576 MB raw mosaic offline (box-average to 2 m, fill the
   empty corner tiles flat at the minimum), commit the converted file, and add a Tile dropdown.
   See `05-phase-5-ticket.md`.
6. **Blender check.** Import the GLB; real size; normals and UV present. Done by the user.
7. **Crop cube** in the builder. Done: see `07-crop-box-ticket.md` / `07-crop-box-report.md`.
8. **Solid fill** (scheduled, ticket to write). Optional `base: { depth }` in `Mountain`: four side
   walls that follow the terrain edge down to a flat bottom at `minElevation - depth`, giving a
   closed mesh. Three material groups (top / sides / bottom) so Blender can texture them separately;
   the top UVs stay at 0..1. Works with the crop: the crop edges become the walls. Sandbox gets a
   "Base depth" slider (default to be decided by the user).
9. *(Slicing inside the volume, maybe in `MountainModel.js`. **Parked until the user clarifies it.
   Don't build.**)*

## Backlog (from the phase 4 review, not scheduled)
- **DEM downsampling:** decode at full resolution, clean NoData, then resample corner-aligned
  through `HeightField.sample()`. Exact 999.5 m spacing and no NoData bleeding. geotiff's
  "bilinear" is really point-picking. Current error is at most 3.5 m horizontally, so it's not urgent.
- ~~**Open surface**~~: decided by the user on 2026-12-01. It became phase 8 (solid fill).
- Per-source segment defaults (procedural resets to 256).
- Keep the dropdown in sync with the shown terrain after a failed load.
- Cache the decoded full-res raster so changing resolution doesn't re-fetch and re-decode.

## Roles and workflow

- **Architect (Claude Opus):** owns this plan and the interfaces. Reviews every phase report
  and diff, and replies APPROVED or with a list of fixes. Interface changes need the architect's OK.
- **Supervisor (Claude Code Sonnet, Orca terminal "Claude Code"):** for each phase:
  1. Starts a **fresh Codex session** (sends `/new` to the Codex terminal) so context stays clean.
  2. Sends Codex one precise ticket for that phase only, pointing it at this plan.
  3. Reviews Codex's diff against the acceptance criteria, runs the checks, and asks Codex for fixes.
  4. Writes `src/Test/documentation/0N-phase-N-report.md` (template below).
  5. Notifies the architect and waits for APPROVED or a list of fixes.
  6. Once approved, commits (only `src/Test/`) and pushes `Mountain_Test`. **Never merges.**

  The supervisor doesn't write feature code itself.
- **Programmer (Codex, Orca terminal "main"):** implements the ticket inside
  `WonderRooms-Template/src/Test/`, in the template's style (ES classes, `dispose()`, short
  comments), and summarises what changed.
- **Stop point:** after phase 3 (the mountain is visible in the sandbox) everything stops. The user
  inspects the model before phases 4 and 5 begin.
- Git: commit and push to `Mountain_Test` are allowed. **Merging into `main` needs the
  user's explicit authorisation.** Never stage `package.json` (it has an unrelated local change).

### Phase report template (`0N-phase-N-report.md`)
```
# Phase N — <title>
## What was built        (files + one line each)
## How it works          (key decisions, algorithms, public API added)
## Checks run            (commands + results; acceptance criteria ✅/❌)
## Deviations / open questions
## Commit                (hash, after approval)
```
