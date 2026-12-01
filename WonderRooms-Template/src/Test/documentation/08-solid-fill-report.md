# Phase 8 — Solid fill (the mountain as a closed volume)

## What was built
- `src/Test/Mountain.js`: `base` option, `setBase()`, `bottomY`, walls and bottom, three named materials, groups.
- `src/Test/mountain-main.js`: `Solid` toggle (on), `Base depth (m)` slider (0–1000, default 200), crop cube and camera framing include the base, `-base<depth>m` GLB suffix.
- `App.js`, `MountainModel.js`, `package.json`, the terrain sources: untouched by this ticket. Nothing built for slicing.

## How it works
- One indexed mesh, groups `top` / `sides` / `bottom`. The top is the previous displaced plane; the walls have their own vertices and flat normals; the bottom is one quad.
- `base: null` keeps the single-material open surface.
- A depth change on an existing solid rewrites only wall/bottom y and side V in place. A height-scale change displaces the top in place and then the walls. Topology changes rebuild and dispose the old geometry.

## Checks run
Review fix made by the Programmer: `setBase` and `setHeightScale` rebuilt the whole merged geometry (999×999 in node: 744 ms and 677 ms). After the fix: under 1 ms and about 300 ms (open surface: about 200 ms).

| Criterion | Result |
|---|---|
| `npm run build`; sandbox page, modules and the 12×7 km tile return 200 | ✅ |
| Watertight (exact position merge, no tolerance): every edge in exactly 2 triangles, opposite directions, positive volume, no degenerate triangle. Cropped 401×301 DEM, procedural, coarse and 1×1 segments, depth 200 / 1 / 0, `baseAtZero` on and off | ✅ (exception below: flat terrain with depth 0) |
| Wall normals outward and matching winding, bottom −Y; top position/normal/UV and `base: null` identical to the previous `Mountain.js` | ✅ |
| In-place updates equal a fresh build (position, normal, UV, bounding box) and stay watertight, including depth-0 transitions; replaced geometries disposed | ✅ |
| Browser: walls follow base depth, crop, tile change; cube starts at the bottom; Solid off returns the open surface | ✅ |
| GLB (cropped, height scale 1.5, depth 300): one node `Mountain`, 3 primitives `MountainTop` / `MountainSides` / `MountainBottom`, each with POSITION/NORMAL/TEXCOORD_0, top UV 0..1, Y from −300 to 977.15 (= 651.43 × 1.5 + 300). Solid off: 1 primitive, no `-base` suffix | ✅ |
| Net WebGL buffer count stays 0 over Solid toggles, depth slider, Apply/Edit crop, segments and tile change; no console errors or warnings captured | ✅ |

The procedural source was checked in node, not in the browser. The GLB was not opened in Blender.

## Deviations / open questions
- **Wall triangulation (architect's call):** quads reaching `bottomY` at every edge vertex plus a one-quad bottom would leave T-junctions, so not watertight. The Programmer added a row halfway between the lowest top point and the bottom: quads above it, a fan from one bottom corner below it. Watertight and UVs stay linear, but the fan has long thin triangles. Alternative: a bottom that uses every perimeter vertex, with plain wall quads.
- **Depth 0** uses a separate triangulation path (`ShapeUtils`). A perfectly flat terrain at depth 0 has no volume and is not watertight. A slider minimum of 1 m would let that path be removed.
- The ground grid stays at y = −1, so it now meets the walls above the bottom. Possible follow-up: place it under `bottomY`.
- With `base: null` the material is now named `MountainTop`; otherwise the open surface is unchanged.
- The working tree also holds the `cervinBig` tile changes, which are not part of this ticket. `Data/cervin_12x7km_2m_2056.tif` (84 MB) is untracked.

### After the architect review (supersedes the items above where they differ)
- **Walls** are plain quads: each top-edge vertex has a matching vertex at `bottomY`. No middle row, no fan.
- **Bottom** is a fan from one centre vertex `(0, bottomY, 0)` to every perimeter vertex, UV from x/z. This resolves the T-junction question.
- **Depth** minimum is 1 m (slider, and `Mountain` clamps in the constructor and `setBase`). The `ShapeUtils` depth-0 path is gone.
- **Grid** sits at `bottomY - 1` when solid, −1 when open. This resolves the grid item.
- The `cervinBig` tile changes are the user's own and are kept.

Re-checked:
- Build ✅.
- Node, 40 meshes (DEM crop, procedural, coarse, 1×1, flat; depth 200 / 1 / 0 / −5; `baseAtZero` on and off): watertight, outward normals and winding, no degenerate triangles (flat terrain included), group triangle counts as expected, depth clamped ✅. In-place equals fresh build, disposal, top and `base: null` unchanged ✅. 999×999: depth change under 1 ms, height scale 246 ms.
- GLB, cropped, height scale 1.5, depth 300: node `Mountain`, 3 named primitives with POSITION/NORMAL/TEXCOORD_0, top UV 0..1, Y −300..977.15, sides 1408 and bottom 704 triangles ✅. Solid off: 1 primitive ✅. Procedural: 3 primitives, Y −300..2628.28 ✅.
- Browser (including the procedural source this time): net WebGL buffer count 0 after Solid toggles, depth changes, Apply/Edit crop, segments, tile and source changes; no console errors or warnings captured ✅.
- The GLB has still not been opened in Blender.

## Commit
Approved, not committed (waiting for the user)
