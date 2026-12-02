# Ticket cake-01 — Cut only the top half

## What was built
- `src/App.js`: passes `table` to `stations.createAnims` (wiring only).
- `src/Stations.js`: `createAnims({ mountain, theme, table })` forwards `table` to every Anim. Button code untouched.
- `src/anims/pink/AnimPink.js`: `CUT_RATIO = 0.5`, `CUT_MARGIN = 0.03`; runtime `tableTop`, `sectionTop` (64×64 grid), `cutY`; static bottom copy; extra moving clip plane; `addCut()` / `removeCut()` (static copy + cap + underside + walls); knife plunges to `cutY`; slice box starts at `cutY`.
- `src/anims/pink/CakeCap.js` (new): 96×96 grid cap at `cutY` with an `above` attribute, fragments discarded where `above < 0`, crumb texture + pink rim/ring; `top` (+Y) and `underside` (−Y, reversed winding) meshes; `dispose()`.
- `src/anims/pink/CakeSideMaterial.js`: crumb drawing split out as exported `drawCakeCrumb` (reused by the cap). Bands unchanged.
- `src/anims/shared/TerrainWall.js`: column top clamped to `max(y, bottom)`; body `v = (y - bottom) / (maxHeight - bottom)`. Identical output for `bottom = 0`.

## How it works
- Setup waits for `Promise.all([mountain.ready, table?.ready])`. `tableTop` = table `Box3.max.y` through `mountain.group.worldToLocal`, `0` without a table.
- `cutY = max(sectionTop * CUT_RATIO, tableTop + bladeThickness + CUT_MARGIN)`.
- Static bottom: meshes sharing the section geometry, cloned materials with section planes + `y ≤ cutY`, `clipShadows` true, hidden until the cut is on. Materials kept in `this.staticMaterials` for cake-03.
- Moving section: each `clipSets` entry has `original`, `cut` (= original + `y ≥ cutY`) and `moving`. On `addCut` the materials use `cut`; `moveSlice` transforms `cut → moving`; `removeCut` restores the exact `original` arrays.
- The cut is on when `progress > LIFT_START` (same trigger as the old walls). The underside cap is `attach`ed to the section so it moves with the slice.

## Checks run
- `npm run build` (with a temporary `config/firebaseConfig.js` stand-in, since the file is gitignored and missing in this worktree; removed afterwards): ✅ passes (only the usual large-chunk warning).
- No comments in the touched `src` files: ✅ (grep).
- Browser check by Animator_Cake_Anim (headless Chrome, port 5220, default camera, 1600×900, `?color=pink` and `?color=multi`). The Orca browser is out of scope for this SSH session.
  - Runtime values: `tableTop = 0.5281`, `sectionTop = 1.7628`, **`cutY = 0.8814`** (= `sectionTop × 0.5`; the table floor `0.528 + blade + 0.03` is lower). Knife min Y = 0.882 ✅.
- Acceptance criteria:
  - ✅ Only the part above `cutY` lifts; the bottom stays with a sponge cap, no holes, no z-fighting (`cake-01-pink-held-closeup.png`).
  - ✅ Walls start at `cutY`, none inverted, flush with the cap. ✅ Underside mesh exists and moves with the slice. The default camera looks down, so it is never visible from there (ok by construction, not visually confirmed).
  - ✅ Release at held, 0.5 (mid-cuts), 0.79 (mid-lift), 0.9 (mid-carry), in both modes: section position/quaternion identical, `clippingPlanes ===` the original arrays, static bottom hidden, cap null, walls empty, child counts unchanged. No console errors.
  - ✅ `cutY` equals the formula, with `tableTop ≈ 0.528` read at runtime.
  - ✅ Black/orange unchanged: they use `bottom = 0`, the uv maths is identical, and the min terrain height on every edge is ≥ 0.221, so the clamp never fires. Both looked normal in multi.
  - ✅ Build passes, no console errors, no comments. Dev servers stopped: Programmer 5230 free, Animator 5220 free.
- Screenshots: `cake-01-pink-{idle,cut-start,lift,carry,held,held-closeup,reverse-from-0.79,after-full-reverse}.png`, `cake-01-multi-{cuts,held-full}.png`.

## Deviations / open questions
- **The spatula still clips into the table** (min Y −0.063 at progress ≈ 0.74, `position.y = lift − 0.045`), leaving a gap between the blade and the slice bottom during lift/carry. This is cake-02 (B), not cake-01.
- The knife still reappears on reverse: cake-02 (C).
- Sprinkles whose rest point is below `cutY` (the valley) lift with the slice and float under it (`cake-01-pink-carry.png`). Suggested fix: move them to the static bottom or skip spawning them there. Proposed for cake-03 (sprinkles on the icing) or cake-04 (Animator). The Architect decides.
- The cap's pink rim/swirl reads as a blotchy smear at the default distance. The Animator will tune it in cake-04.
- An empty `{}` Firebase stub crashes single mode (`RemoteControl` calls `listenToData`). For local runs, checkers need a no-op stub.

## Commit
None (the user reviews the working tree first).
