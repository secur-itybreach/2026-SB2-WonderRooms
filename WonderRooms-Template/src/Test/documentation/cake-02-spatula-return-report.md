# Ticket cake-02: lower cut, horizontal knife cut, spatula at the cut, return without the knife

## What was built
- `src/anims/pink/AnimPink.js` (only file changed in this ticket):
  - `CUT_RATIO = 0.36`.
  - Timeline in seconds over `DURATION_IN = 10.5` (`DURATION_OUT = 7`). New window `HCUT_START = CUTS_END` → `HCUT_END = 7.35 s`; insert, lift and carry shifted after it so their speed is unchanged.
  - `moveKnife(delta)` now has two parts, `moveVerticalKnife` (the old cuts, plunging to `cutY`) and new `moveHorizontalKnife` (blade flat, enters at `cutY` from the `outward` side, saws across, comes back out).
  - Release: a damped `knifeVisibility` (`KNIFE_RESPONSE = 20`) shrinks a visible knife away, and it is never re-shown while `!active`. Re-press: `knifeResume` blends from the frozen pose into the timeline pose.
  - Spatula: `spatulaRestY = cutY - blade.max.y` (blade top at `cutY`); `position.y = spatulaRestY + lift` replaces `lift - 0.045`.
  - Floor clamp: `measureSpatula()` (per-mesh bounding boxes in mountain space, no allocation). If min Y < `tableTop + CUT_MARGIN`, the spatula and the slice offset are both raised by the difference.
  - The cut is removed only at `progress <= INSERT_START`, so it persists until the spatula is out.

## How it works
- `cutY = max(sectionTop × 0.36, tableTop + blade + 0.03)`.
- Because the clamp is computed each frame from the pose, it is continuous and symmetric in both directions.
- Released mid-cut: the knife shrinks from its current scale. Once hidden it stays hidden for the whole reverse.

## Checks run
- `npm run build` (temporary no-op firebase stub, removed): ✅. No comments or `console.log` in `src/anims/pink/*`: ✅.
- Programmer: Chrome check, min spatula Y 0.5581 vs tableTop 0.5281. Dev log removed, port 5230 free.
- Animator_Cake_Anim browser check (headless Chrome, port 5220, 1600×900, frame-exact fixed 1/15 s steps, `?color=pink` and `?color=multi` with black+orange playing, identical numbers):
  - ✅ `cutY` = **0.6346** (tableTop 0.5281, spatulaRestY 0.5746). The bottom half is clearly lower than in cake-01 (0.881).
  - ✅ Vertical cuts, then a flat horizontal cut from the exit side at `cutY`. Knife min Y = 0.587 > 0.528.
  - ✅ Spatula (blade, neck, handle) min Y = **0.5581 = tableTop + 0.03**, at p = 0.796 (lift start, `LIFT_LEAN`), where the clamp engages. Same across insert, lift, carry, hold sway (min 2.09 during hold) and all mid-way releases.
  - ✅ Blade top vs slice bottom gap = 0 (< 1e-9) on every frame lift → held → back. No interpenetration; only the handle shows.
  - ✅ Released at held, 0.42 (vertical cut), 0.645 (horizontal cut), 0.85 (lift) and 0.93 (carry): the knife never reappears or grows. A visible knife shrinks out in 3 frames (≈0.2 s). Order: carried back → set down → spatula out (0.69) → faces/cap removed → cherry (0.14) → sprinkles (0). End state clean: original clip arrays, no cap/walls/static copy, section at its origin.
  - ✅ Re-press: at 0.9 (carry) the step after the re-press (0.26) is smaller than before (0.67). In the horizontal-cut window with the knife hidden, it fades in at its timeline pose. Re-press during the shrink (0.62 horizontal, 0.36 vertical): the largest step equals the normal sawing step, so no jump.
  - ✅ No app console errors. Dev servers stopped (5220, 5230 free). The user's 5250 was untouched.
- Screenshots: `cake-02-pink-{vertical-cut,hcut-enter,hcut-out,spatula-insert,lift-start,lift,held,rev-set-down,rev-no-knife,repress-shrink-0.62}.png`, `cake-02-multi-{hcut-enter,held-full}.png`.
- Approved live by the user (Architect, port 5250).

## Deviations / open questions (cake-04, Animator)
- During the horizontal cut the blade is almost entirely inside the cake, so the cut doesn't read well. The Animator will add a growing dark line at `cutY` and maybe angle the blade.
- The cap's pink swirl still reads as a smear.
- Sprinkles floating over the valley are much smaller with the lower cut. The Animator will re-check them in cake-04.
- The knife fades in (`knifeVisibility` 0 → 1, ≈0.1 s) on top of its own appear animation. Not noticeable.

## Commit
None (the user reviews the working tree first).
