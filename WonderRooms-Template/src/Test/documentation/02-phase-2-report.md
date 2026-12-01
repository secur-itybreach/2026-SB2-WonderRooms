# Phase 2 — Mountain.js

## What was built
All paths are under `src/Test/`.
- `Mountain.js`: default-export class; `HeightField` → subdivided-plane mesh in true meters.
- `terrain/ProceduralHeightSource.js`: output normalised so `max` is the summit height (architect fix a).
- `documentation/01-phase-1-report.md`: phase 1 commit hash added.

## How it works
- **API:** the full `Mountain` API from the plan, including `exportGLB()`.
- **Displacement (architect fix b):** by grid index, `hf.sample(ix/segmentsX, iz/segmentsZ)`; row 0 is at
  -Z, col 0 at -X. PlaneGeometry UVs are left untouched.
- **Height:** `y = (sample - (baseAtZero ? hf.min : 0)) * heightScale`; normals and bounds recomputed.
- **Elevations:** `minElevation`/`maxElevation` are raw `HeightField` values, unaffected by
  `heightScale`/`baseAtZero`.
- **`getHeightAt(x, z)`:** mesh-local meters; samples the `HeightField` (clamped at the edges), not the
  triangles, so it can differ slightly from the surface when the mesh is coarser than the data.
- **Setters:** `setResolution`/`setHeightField` build new geometry and dispose the old one;
  `setHeightScale` re-displaces in place. Segments are truncated and clamped to 1..1024.
- **`exportGLB()`:** exports a temporary clone with `wireframe` off (`GLTFExporter` would otherwise
  write lines), without the group transform; the clones are disposed in `finally`.
- **Material:** `MeshStandardMaterial`, `#808080`.
- **Normalisation:** raw noise is rescaled by `peakHeight / rawMax`; always `Float32Array`.

## Checks run
Throwaway node scripts (scratchpad, not committed): phase 1 and phase 2 scripts, 0 failures.
- ✅ Builds from a `HeightField`; asymmetric 3×2 field lands as row 0 at -Z, col 0 at -X.
- ✅ Real-meter dimensions; UVs identical to a fresh `PlaneGeometry`; normals point up.
- ✅ Replaced geometries are disposed (5 of 5 geometries, 1 material after `dispose()`); group
  removed from its parent. Checked through three.js dispose events, not GPU memory.
- ✅ `setHeightScale` keeps the same geometry object and updates bounds.
- ✅ `setFlatShading` bumps the material version; `setWireframe` applies.
- ✅ `max` equals `Math.fround(peakHeight)` for 5 seeds × 3 `ridged` × 3 heights; doubling
  `peakHeight` doubles every sample; finite output for all-zero cases.
- ✅ GLB (node, with a `FileReader` shim): one node and mesh named `Mountain`, triangles with wireframe
  on, no transform despite a scaled and moved group, 5000×5000 m, normals and `TEXCOORD_0` present,
  live mesh unchanged.
- ✅ `npm run build` passes (nothing imports the test files, so it does not exercise them).
- Not checked: rendering in a browser (phase 3), Blender import (phase 4).

Review fix applied: Codex had switched to `Float64Array` for non-Float32 `peakHeight`, breaking the
`HeightField` contract; reverted to `Float32Array`.

## Deviations / open questions
- **`exportGLB()` is already implemented** because it is part of the plan's `Mountain` API. Phase 4
  (download and Blender verification) has not been started.
- With `baseAtZero`, the mesh's top is `peakHeight - min`, not `peakHeight` (e.g. about 1759 m for
  1800 m). A mesh coarser than the data can also miss the exact summit and minimum vertices.
- `heightScale` and constructor `heightField` shape are not validated beyond presence.

## Commit
`82c08f2` (pushed to `Mountain_Test`).
