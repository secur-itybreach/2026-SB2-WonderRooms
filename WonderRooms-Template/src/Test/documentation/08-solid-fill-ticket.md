# Ticket 08 — Solid fill (the mountain as a closed volume)

Branch: `Mountain_Creation` · Worktree: `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/Mountain_Creation`
Folder: `WonderRooms-Template/src/Test/` only. Read the "Pipeline" section of `00-plan.md` first.

## Goal
Today `Mountain` is an open surface. Close it into a **solid block**: four side walls that follow
the terrain edge down to a flat bottom. The builder (`mountain-main.js`) gets a **Base depth** slider
so the user picks the thickness in the sandbox, and the exported GLB is the closed shape that goes
to Blender. With the crop (ticket 07), the crop edges become the walls.

**Out of scope:** slicing or cutting inside the volume (parked, see plan phase 9). `MountainModel.js`,
`App.js` and `package.json` are not touched.

## API (`Mountain.js`)
```js
new Mountain({ ..., base = null })   // null = open surface (current behaviour), or { depth } in meters
setBase(base)                         // null or { depth }; updates the mesh
get bottomY                           // local y of the flat bottom (only when base is set)
```
- `bottomY = (minElevation - (baseAtZero ? minElevation : 0)) * heightScale - depth`. The depth is
  in **true meters** and is **not** multiplied by heightScale.
- Everything else in the current API keeps working. `getHeightAt()` still returns the top surface.

## Geometry
- **One mesh, three groups / materials**, in this order: `0 top`, `1 sides`, `2 bottom`.
  `mesh.material` becomes an array when `base` is set (a single material when `base` is null).
  Colours: top `#808080`, sides `#6b6258`, bottom `#4a4a4a`. Name the materials
  `MountainTop` / `MountainSides` / `MountainBottom`, because Blender shows them as material slots.
- **Top:** exactly the current displaced `PlaneGeometry`. **Its UVs stay 0..1.**
- **Sides:** for each of the 4 edges, a strip of quads between the edge's top vertices (same
  positions as the top's edge vertices) and the same x/z at `bottomY`. Use **separate vertices**
  (not shared with the top) for sharp edges. Normals point outwards (flat: ±X / ±Z).
  The winding must face outwards. Side UVs: `u` = distance along the perimeter / perimeter (0..1,
  continuous around the block); `v` = (y − bottomY) / (top max y − bottomY).
- **Bottom:** one quad (2 triangles) at `bottomY`, normal −Y, facing down; UV from x/z like the top.
- Merging with `mergeGeometries(geoms, true)` from `three/addons/utils/BufferGeometryUtils.js` is
  fine (all parts indexed, with the same attributes: position, normal, uv). Don't call
  `computeVertexNormals()` on the merged result in a way that changes the flat wall/bottom
  normals. Compute the top's normals before merging, and set the sides and bottom explicitly.
- The mesh must be **closed (watertight)**: the boundary edges of the top, sides and bottom must
  coincide exactly in position. Check this in the review (see the criteria).
- `setHeightScale`, `setHeightField`, `setResolution` and `setBase` must keep the walls in sync.
  It's fine to rebuild the walls and bottom (they are small); the top can still be displaced in
  place. **No geometry leak**: dispose every replaced geometry.
- `setWireframe`, `setFlatShading`, `exportGLB` and `dispose` must handle the material array.
  `exportGLB` clones all materials, turns wireframe off, and exports one mesh named `"Mountain"`
  with 3 primitives.

## Sandbox (`mountain-main.js`)
- In the Mesh folder: **`Solid` toggle (default on)** and **`Base depth (m)` slider, 0–1000, step 1,
  default 200**. Each calls one small named function → `mountain.setBase(...)`.
- The crop cube (ticket 07) starts at `bottomY` when solid (else at 0), so it encloses the block.
- The camera reframe includes the base in the relief (only when the terrain changes, as now).
- GLB filename: add `-base<depth>m` when solid, e.g. `mountain-cervin-3000-crop-2400x1800m-base200m.glb`.

## Acceptance criteria
- [ ] `npm run build` passes; `/src/Test/mountain.html` modules return 200 under `npm run dev`.
- [ ] Sandbox: Solid on shows walls and a bottom. The slider changes the thickness live, and Solid
      off goes back to the open surface. heightScale, segments, tile and crop changes keep the
      walls attached (no gaps, no stale walls).
- [ ] Watertight check (node or browser script): merge vertices by position (`mergeVertices` with a
      small tolerance), and every edge is shared by exactly 2 triangles. Do this for a cropped
      non-square DEM and for a procedural terrain.
- [ ] Normals: wall normals point out of the block, bottom normal −Y, top unchanged versus before
      this ticket (compare a few vertices).
- [ ] GLB: one node `Mountain`, 3 primitives with materials `MountainTop` / `MountainSides` /
      `MountainBottom`, POSITION/NORMAL/TEXCOORD_0 on each, top UVs 0..1. Bounding box height =
      relief × heightScale + depth.
- [ ] No WebGL buffer leak over repeated slider moves, Solid toggles and Apply/Edit crop. No
      console errors.
- [ ] `base: null` gives the same result as before (open surface, single material).

## Rules
Work only in `WonderRooms-Template/src/Test/`. No new npm dependencies. Don't touch `package.json`,
`App.js` or `MountainModel.js`. Don't commit. Reply with a short summary of the changes.
