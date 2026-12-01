# Ticket 07 — Crop box (select a portion of the mountain)

Branch: `Mountain_Creation` · Worktree: `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/Mountain_Creation`
Folder: `WonderRooms-Template/src/Test/` only.

## Goal
In the sandbox (`mountain-main.js`), show a **cube** over the terrain that we move and resize to
choose the part of the mountain we want. "Apply crop" rebuilds the mesh from that part only, and
"Download GLB" exports only that part. That GLB is the file `src/MountainModel.js` loads
(`public/moutain-test.glb`). `MountainModel.js` already rescales by bounding box, so it needs **no change**.

## Files
1. **New `terrain/cropHeightField.js`**: pure function, no three.js import.
   ```js
   export default function cropHeightField(heightField, { minX, maxX, minZ, maxZ })
   // x/z in meters, Mountain-local (terrain centred on 0, -Z = north = row 0, -X = west = col 0)
   // → new HeightField
   ```
   - Snap outward to whole grid cells: `col0 = floor((minX + w/2) / cellSize)`, `col1 = ceil(...)`,
     same for rows; clamp to the grid; at least 2 cols and 2 rows.
   - **Copy the data exactly** (no resampling); same `cellSize`.
   - When the source has `geo`, copy it with `originX + col0 * cellSize` and
     `originY - row0 * cellSize`, and keep the other fields.
   - Must not modify the source HeightField.
2. **`mountain-main.js`**: Crop folder + cube (details below).
3. `Mountain.js`, `HeightField.js`, `DemHeightSource.js`, `ProceduralHeightSource.js`: **unchanged**.

## Sandbox behaviour
- Keep the full, uncropped HeightField from the current source as `fullHeightField`. Every load or
  regenerate updates it.
- `cropParams = { centerX, centerZ, sizeX, sizeZ, square, cropped }` (meters, in full-terrain coordinates).
  Default: the whole tile, `square: false`, `cropped: false`.
- **Cube**: a wireframe box (`EdgesGeometry(BoxGeometry)` + `LineSegments`, a bright colour) plus
  very transparent faces (`depthWrite: false`). It is as tall as the relief × heightScale plus a
  small margin, sits from y = 0, and is never exported (`exportGLB` exports only the mesh, so keep it
  outside `mountain.group`).
- **Drag**: `TransformControls` attached to the cube in translate mode, `showY = false`. Disable
  OrbitControls while dragging (`dragging-changed`). On `objectChange`, clamp the cube inside the
  terrain, write the result to `cropParams.centerX/Z`, and `updateDisplay()` the sliders. Add the
  helper with `transformControls.getHelper()` (three r169+); check the installed three version.
- **Crop folder (lil-gui)**:
  - `centerX`, `centerZ`, `sizeX`, `sizeZ` sliders (meters; size min = 10 × cellSize, max = full width/depth).
  - `square` toggle: when on, `sizeZ` follows `sizeX`.
  - `Apply crop` button → `mountain.setHeightField(cropHeightField(fullHeightField, box))`, segments
    = `min(cols - 1, 1024)` (same pattern as `loadDem`), hide the cube and TransformControls,
    `cropped = true`, `syncView()` (reframes the camera).
  - `Edit crop / Show full` button → put `fullHeightField` back, show the cube again, `cropped = false`.
  - `Reset to full tile` button → box = whole terrain.
  - Each callback calls one small named function, as the rest of the file does. No logic inside the GUI calls.
- **Clamp** the box on every change, so it always stays inside the full terrain.
- **Source/tile/resolution/procedural change**: leave crop mode (`cropped = false`), keep the box
  size and center but clamp them to the new terrain, and update the cube.
- **heightScale change**: update the cube height.
- **Info folder**: show the crop size in meters and, for DEM tiles, the crop's LV95 origin (it comes
  from the cropped `geo`).
- **GLB filename**: add `-crop-<sizeX>x<sizeZ>m` when cropped, e.g. `mountain-cervin-1000-crop-2400x2400m.glb`.
- **HMR dispose**: dispose the cube geometry/materials and TransformControls.

## Acceptance criteria
- [ ] `npm run build` passes. The `/src/Test/mountain.html` modules all return 200 under `npm run dev`.
- [ ] `cropHeightField` node check: on a 5×5 field with known values, the crop returns the exact
      sub-grid values. Snapping goes outward. The source is unchanged. The geo origin shifts correctly.
      A crop covering the full box returns identical data.
- [ ] Cube visible on the full terrain, draggable on X/Z only, cannot leave the terrain, sliders stay in sync.
- [ ] Apply → the mesh shows only the selected part, the camera reframes, and the Info width/depth
      equal the snapped crop size.
- [ ] Download GLB after Apply → the GLB contains only the cropped mesh (no cube, no gizmo), with
      normals and UVs 0..1. Its size in meters equals the crop.
- [ ] Edit crop → the full terrain and the cube are back, at the same place.
- [ ] Changing the tile while cropped leaves crop mode cleanly. No console errors. No WebGL buffer
      leak (the old geometry is disposed).

## Rules
Work only in `WonderRooms-Template/src/Test/`. No new npm dependencies. Don't touch `package.json`,
`App.js` or `MountainModel.js`. Don't commit. Reply with a short summary of the changes.
