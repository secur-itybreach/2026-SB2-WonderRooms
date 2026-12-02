# merge-01 report: cake animation on top of main's new pink objects

Branch `Cake_Merge_Test`, worktree `~/orca/workspaces/2026-SB2-WonderRooms/Cake_Merge_Test`. Written by `Lead_Merge` (Claude Opus). Conflicts resolved by `Programmer_Merge` (Codex GPT-6-Astra, medium), reviewed and tested by the Lead.
**Nothing staged, committed or pushed.** `AnimPink.js` is still `UU` in the index, as the ticket asked.

## The 5 conflicts in `src/anims/pink/AnimPink.js`
| # | Hunk | Resolution |
|---|---|---|
| 1 | Imports | `CakeCap`, `Candle`, `Icing` (no `Cherry`). `Spatula` is also imported with `{ PLATE_THICKNESS }` (already exported by Nora's `Spatula.js`). |
| 2 | Constants | Cake timeline kept (`DURATION_IN` 12.6, `DURATION_OUT` 7.5, icing/sprinkles/cuts/hcut/insert/lift/carry/hold). `CHERRY_*` renamed to `CANDLE_START/END`. `KNIFE_SIZE = 0.52` kept (uniform knife scale `size * KNIFE_SIZE`). `SPATULA_Y` dropped. New `HCUT_PITCH = 0.02` (see below). |
| 3 | Loading | `Promise.all([mountain.ready, table?.ready, Knife.load(), Spatula.load()])`. `table?.ready` is kept on top of the ticket's list because the cake needs `tableTop`. |
| 4 | Spatula setup | `new Spatula({ bladeWidth: bladeWidth * 0.96, bladeLength, handleWidth })`, `handleWidth = knife.handleWidth * size * KNIFE_SIZE`. Cake's `horizontalCut*` fields, `measureSpatula`, `tableTop` clearance kept. The blade thickness for `spatulaRestY = cutY - thickness` now uses `PLATE_THICKNESS`, because the new spatula's blade group also includes the handle, so its bounding box is not the plate thickness. |
| 5 | Spatula height | `spatula.position.y = this.spatulaRestY + lift`. |

Also, outside the hunks:
- **Candle** replaces the cherry everywhere: setup (rests on the iced top at the centre, child of the section, so it rides with the lifted slice), `decorate` (drop + jiggle), `dispose`. `this.candle.update(delta)` runs every frame, at the top of `update`.
- **Vertical knife**: main's sign flip of `rotation.z` (blade leads) is applied. The knife plunges to `cutY` as in the cake work.
- **Horizontal knife** (`moveHorizontalKnife`), retuned for the new GLB (tip +z, edge −y):
  - `rotation.set(-π/2 + HCUT_PITCH, horizontalCutYaw + π + wobble, -lean)`. The `-lean` cancels the lean that is built into `Knife.js`. The result: blade flat, **tip into the cake** (toward −outward), handle sticking out on the outward side (as in cake-02/04), cutting edge leading the sideways sweep. Checked numerically over 6,404 poses.
  - The Programmer's first version laid the knife parallel to the front face, so the handle swung 5–9 units out sideways. Fixed after review.
  - The new knife's handle is much thicker than the old one: it hangs 0.16 below the blade plane, and flat at `cutY` it went 0.054 **into the table**. `HCUT_PITCH = 0.02` rad pivots the knife about its tip, which stays at `cutY`, so the handle rises. It is the smallest 2-decimal value that clears the table (0.01 fails). Handle min is now 0.594, above `tableTop + CUT_MARGIN` = 0.558. Side effect: where the blade crosses the slice's outer face at full depth, it sits about 0.07 (0.01–0.14 across its thickness) above `cutY`.
- Nora's files (`Knife.js`, `Spatula.js`, `Candle.js`, `Materials.js`) are **not edited**. No new comments in `AnimPink.js`.

## Checks
- ✅ No conflict markers left. `npm run build` passes (only the usual chunk-size warning).
- Automated headless runs (puppeteer + SwiftShader, fixed 1/15 s steps) after the fixes:
  - ✅ `?color=pink` forwards to held, then released: order is knife gone → carried back (0.82) → set down, spatula out, cut faces removed (0.75) → candle gone (0.29) → sprinkles (0.15) → icing (0). End state clean: section at its origin, original clip planes restored, no cap/walls/static copy, icing patch only on the 6 pink materials.
  - ✅ `?color=multi` (black and orange active too): the same order and a clean end state.
  - ✅ Release at 0.1, 0.3, 0.5 (vertical cut), 0.7 (horizontal cut), 0.88 (lift/carry): no knife reappearing or growing on the way back. A visible knife shrinks out in about 3 frames. Every end state is clean. (0.95 not run: the Architect stopped the test matrix, see below.)
  - ✅ Spatula (blade + neck + handle) lowest point 0.5581 = `tableTop` 0.5281 + 0.03 on every frame. It never clips.
  - ✅ Knife lowest point over the table during the horizontal cut: 0.594 (> 0.558).
  - ⚠️ The overall knife min is 0.493, during the **vertical** cut (p ≈ 0.58). The tilted blade's belly goes ~0.14 below `cutY`, but this happens on an interior cut edge inside the cake, not over the table. Before the merge, main plunged the knife to 0, so this is not new.
- Other colours: not tested separately. `App.js`/`Stations.js` merged cleanly, and black/orange ran without errors in the multi pass.

Screenshots (after the fixes): `merge-01-pink-candle.png`, `merge-01-pink-vcut.png`, `merge-01-pink-hcut-b.png`, `merge-01-pink-insert.png`, `merge-01-pink-held.png`, `merge-01-multi-held-full.png`.

## For Phil to check in the browser
Dev server: **http://localhost:5265/?color=pink** and **http://localhost:5265/?color=multi** (Lead's server, still running; port 5250 not touched).
- [ ] **Vertical cut**: the new knife's angle, the blade leading, and the sawing. Is the tilt sign right for you?
- [ ] **Horizontal cut**: tip into the slice from the front-left, handle out, sliding across, then back out. Is the 0.02 pitch visible enough to bother you (blade slightly above the cut line at the slice face)? The alternatives are a thinner/raised handle in `Knife.js` (Nora's file) or lifting the whole knife.
- [ ] **Spatula**: slides in just above the table at the cut height, the handle never sinks into the tray, and it lifts and carries with the slice.
- [ ] **Candle**: lands on the icing at the centre, the flame flickers, it rides with the lifted slice and disappears in reverse.
- [ ] Release at several moments: nothing jumps, and the knife never comes back.
- [ ] Other colours on their own (`?color=black`, `orange`, `green`, …) are unchanged.

## Fix after Phil's review: the river turned black before the lift
- **Seen by Phil:** after the horizontal cut, the river-shaped iced valley at the front of the slice went black for a moment, until the spatula lifted the slice.
- **Cause (from the merge):** Nora's new spatula's handle dips below its blade, so the "stay above `tableTop + CUT_MARGIN`" clearance is already about 0.0019 when the spatula slides in. In `moveSlice`, any nonzero clearance skipped the "slice at rest" branch. That put the cut clipping plane (at `cutY`) on the section materials from `INSERT_START`, while the static bottom half only appears at `LIFT_START`. The valley below `cutY` was clipped away, showing the dark inside.
- **Fix (Lead, one line):** the rest branch is now `if (raise === 0 && carryWindow === 0)`. The slice stays at rest and unclipped until the lift, and the spatula alone takes the 0.0019 clearance, which is invisible. Checked with frames at p = 0.80 / 0.824 / 0.826 / 0.83: the valley stays iced, and the cut switches cleanly at lift start. Build passes.

## Unsure / to decide
- `HCUT_PITCH` is a fixed value tuned for this section's `cutY − tableTop` (0.107). If the mountain or table changes, it may need retuning.
- The small pink icing sliver left at the front edge of the bottom half after the lift was already there in cake-04. It is not from this merge.
- The idle-diff numbers in the harness are noisy because single pink mode starts mid-animation in the headless page. The end-state checks are the reliable ones.
