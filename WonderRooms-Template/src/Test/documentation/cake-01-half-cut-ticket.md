# Ticket cake-01: cut only the top half (Programmer)

Read `cake-00-brief.md` (section 5.A) and `cake-team.md` first. Don't commit. No code comments.
Files: `src/anims/pink/AnimPink.js`, `src/anims/pink/CakeSideMaterial.js` (or a new `src/anims/pink/CakeCapMaterial.js`),
`src/anims/shared/TerrainWall.js`, `src/App.js` + `src/Stations.js` (`createAnims` only, wiring).

## 1. Wiring: the table top
- `App.js`: `stations.createAnims({ mountain, theme, table })`. `Stations.createAnims` passes `table` to every Anim (others ignore it).
- `AnimPink` takes `table`, and its setup waits for `Promise.all([mountain.ready, table?.ready])`.
  `this.tableTop` = `new THREE.Box3().setFromObject(table.group).max.y`, converted into mountain-group local Y
  (the group is at the origin today, but use `mountain.group.worldToLocal`). No table → `tableTop = 0`. Expected ≈ 0.528.

## 2. Cut height (one tunable constant)
- `const CUT_RATIO = 0.5;` and `const CUT_MARGIN = 0.03;` at the top of AnimPink.
- `sectionTop` = max `heightAt` over a 64×64 grid inside the section bounds.
- `bladeThickness` = height of `new THREE.Box3().setFromObject(this.spatula.blade)` (≈0.06).
- `this.cutY = Math.max(sectionTop * CUT_RATIO, this.tableTop + bladeThickness + CUT_MARGIN)`.

## 3. Split the section into a moving top and a static bottom
- At setup, build a **static copy** of the pink section: for every mesh in `mountain.getSectionMeshes("pink")`, a new `THREE.Mesh`
  sharing the geometry, with the same world transform, `castShadow/receiveShadow` true, and **cloned materials** whose
  `clippingPlanes` are the section's planes **plus** a plane keeping `y ≤ cutY` (`clipShadows` true). Add it to `mountain.group`, hidden.
  Keep a list of the static materials (cake-03 will patch them for the icing too).
- Add a plane keeping `y ≥ cutY` to the moving section's clip planes, but only while the cut exists: extend each `clipSets` entry's
  `original` / `moving` arrays when the cut is on, and restore the exact original arrays when it is off. `moveSlice` already
  transforms `original → moving` with the slice, so the new plane moves too.
- The cut is **on** under the same condition as today's walls (`progress > LIFT_START`; keep one `addCut()` / `removeCut()` pair
  that also handles walls and caps). Off ⇒ static copy hidden, extra plane removed, everything exactly as before.
- The slice is now only the top part: in setup use `cutY` (not `min(box.min.y, 0)`) as the slice box's `min.y`, so `pivotY` and
  `sliceCorners` (used by `visibleCarry`) describe the top half.

## 4. The 3 cake faces (+ the underside)
1–2. **Walls** on both sides of every neighbour edge (as today) with `bottom: this.cutY`.
   `TerrainWall`: clamp each column's top to `Math.max(point.y, bottom)` so columns below the cut are degenerate, never inverted,
   and map the body `v` to `(y - bottom) / (maxHeight - bottom)`. With `bottom = 0` the result must be identical to today
   (black/orange use it: check them).
3. **Cap** = the horizontal top face of the static half, at `y = cutY`, covering exactly where the terrain is above `cutY`.
   Build a grid geometry over the section bounds (≈96×96), with a per-vertex attribute `above = heightAt(x, z) - cutY`;
   keep the triangles of cells where any corner has `above > 0`, and **discard** fragments where the interpolated `above < 0`
   (`onBeforeCompile` on a `MeshStandardMaterial`), so the edge follows the terrain contour with no overhang.
   Planar UVs from x/z. Material: cake cross-section seen from above: sponge crumb (same colours/crumb as `CakeSideMaterial`)
   with a pink `#ff8fc2` icing rim where `above` is small (≈ the walls' `topBand` 0.12), plus a soft pink filling swirl or ring
   inside. Keep it simple; the Animator tunes the look in cake-04.
   Normal +Y, added to `mountain.group`, static.
4. **Underside** of the lifted slice: the same cap geometry, facing down (normal −Y, reversed winding), attached to the section
   so it moves with the slice.
- Caps and walls exist only while the cut is on; dispose everything (geometries, materials, textures) on `removeCut` / `dispose`.

## 5. Knife depth
- `moveKnife` plunges to `this.cutY`, not to 0 (`lerp(knifeTop + …, this.cutY, depth)`). Nothing else about the knife changes here.

## Acceptance criteria (Manager, `/?color=pink` and `/?color=multi`, default camera)
- [ ] Only the part above `cutY` lifts and leaves. The bottom half stays in place, its sponge cap visible, no holes, no z-fighting.
- [ ] The wall faces start at `cutY`, none inverted, no gaps against the cap. The lifted slice's underside shows cake.
- [ ] Release at any point (before cuts, mid-cuts, mid-lift, mid-carry, fully held): reverses smoothly. After a full reverse the
      section is exactly the original (no static copy, caps, walls or extra plane left).
- [ ] `cutY` logged once in a dev check equals `max(sectionTop * 0.5, tableTop + blade + 0.03)`, with `tableTop` ≈ 0.528 read at runtime.
- [ ] Black, orange (and the others) look and behave as before (`TerrainWall` backward compatible).
- [ ] `npm run build` passes; no console errors; no comments; dev server stopped and port free.

Report: `cake-01-half-cut-report.md`.
