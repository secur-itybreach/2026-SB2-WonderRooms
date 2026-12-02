# Ticket cake-02: lower cut, knife cuts the middle, spatula at the cut, return without the knife (Programmer)

User feedback after seeing cake-01 (2026-12-02): "cut lower; animate the knife cutting the middle section; the spatula must come
from the side at the cut height so it never clips into the table".

Read `cake-00-brief.md` (5.B, 5.C), `cake-team.md` and the cake-01 report first. Don't commit. No code comments.
File: `src/anims/pink/AnimPink.js` (and `Spatula.js` / `Knife.js` only if needed).

## 0. Cut lower
- `CUT_RATIO = 0.36` (was 0.5). With today's numbers (peak 1.763, table 0.528, blade 0.06) that gives `cutY ≈ 0.635`, just above the
  table floor `0.618`. Keep the `max(…)` so the table constraint always wins.

## 1. The knife cuts the middle (horizontal cut)
- After the vertical cuts along the neighbour edges, the knife makes the **horizontal cut at `cutY`**: it turns flat (blade
  horizontal, edge leading into the cake), enters from the slice's exit side (`outward` edge, the same side the spatula will come
  from) at `cutY`, saws across the section (same sawing wobble as the vertical cuts), comes back out the same side and vanishes.
- Give it its own window (`HCUT_START/HCUT_END`) between `CUTS_END` and `INSERT_START`; shift the later windows a bit and raise
  `DURATION_IN` ≈1.5 s so the lift/carry keep their speed.
- Show the cut progressing: a thin dark line / gap at `cutY` that grows with the knife across the section is welcome but optional;
  the Animator polishes the look in cake-04.
- The knife's lowest point stays above `tableTop` during the horizontal cut too (it moves in the cut at `cutY`).

## B. The spatula never goes under the table
1. The spatula comes **from the side, already at the cut height**: it never drops in from above or rises from below; its whole
   approach is horizontal at that height. The blade slides in **in the cut**: the blade's top at `cutY`, underside at `cutY - bladeThickness`
   (so it stays ≥ `tableTop + CUT_MARGIN`). Replace today's `spatula.position.y = lift - 0.045` accordingly.
   It still comes from off-screen, horizontally, along `outward`, as today.
2. The lifted slice rests on the blade: blade top and the slice's bottom (`cutY + lift`) stay together during lift and carry.
3. **Floor clamp.** The lift/carry tilt (`LIFT_LEAN`, `CARRY_LEAN`, hover sway) rotates around `pivot` and can push the blade's back
   edge, the neck or the handle down. Each frame, after the transforms, measure the lowest Y of the spatula
   (`Box3().setFromObject(spatula.group)` in mountain-group space is fine) and, if it is below `tableTop + CUT_MARGIN`,
   raise the spatula **and the slice** by the difference (same offset for both, so they stay together).
   It must be continuous (no pop), in both directions.
4. Check the whole path (insert, lift, carry, hold sway, and reverse) with a dev-only log of the min spatula Y vs `tableTop`;
   remove the log before reporting, and put the measured minimum in the report.

## C. Return animation without the knife
- When the button is released (`this.active === false`), the knife must **never** appear: no backwards cuts.
  On the way back: slice carried back, set down, spatula slides out, faces/caps go away, then cherry and sprinkles reverse.
- Released while the knife is visible (mid-cuts): the knife doesn't pop; it shrinks away quickly (≈0.25 s, a damped 0→1 factor
  on its scale toward `active ? 1 : 0`) and does not come back for the rest of the reverse.
- Pressed again mid-reverse: forward behaviour resumes normally (the knife can reappear if the timeline is in the cut window).
- Anything cake-04 adds to the knife (a horizontal cut) follows the same rule.

## Acceptance criteria (Manager, `/?color=pink` and `/?color=multi`, default camera)
- [ ] `cutY` ≈ 0.635 and the bottom half is visibly lower than in cake-01.
- [ ] The knife makes the vertical cuts, then a horizontal cut at `cutY` from the exit side, never below the table top.
- [ ] No part of the spatula (blade, neck, handle) goes through the table top or rim at any time, including mid-way releases. Report the measured minimum Y.
- [ ] The slice sits on the blade the whole time it is lifted; no gap, no interpenetration visible.
- [ ] Release at full hold and mid-cuts: the knife never appears / shrinks away once; the rest reverses in the order above.
- [ ] Re-press mid-reverse works without jumps.
- [ ] `npm run build` passes; no console errors; no comments; dev server stopped and port free.

Report: `cake-02-spatula-return-report.md`.
