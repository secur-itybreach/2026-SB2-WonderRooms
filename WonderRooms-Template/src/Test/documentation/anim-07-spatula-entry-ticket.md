# Ticket anim-07: spatula enters from the exit side (Programmer)

Worktree: `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/Animation_Branch/WonderRooms-Template`.
Read `session-animations.md` first. Don't commit. User feedback after anim-06 (2026-12-01).

## Change (`src/anims/pink/AnimPink.js` only)
The spatula now **comes in from the same side the slice leaves through**: the outer edge chosen in anim-06,
which faces screen-left. Not from the opposite side.
1. The spatula appears from outside that edge, from the off-screen/left part of the view, and slides in flat
   under the slice, blade first, pointing into the section.
2. It lifts the slice and pulls back out the way it came, carrying the slice through the same edge to the
   held position. Keep anim-06's in-viewport check.
3. Release: exactly reversed (it carries the slice back in, slides out from under it the same way, and leaves).
Keep anim-06's easing, overlap and mid-way release blending.

## Acceptance criteria (Manager, `/?color=multi`)
- [ ] The spatula enters and leaves on the slice's exit side, with no crossing over or through the mountain.
- [ ] The slice and the spatula blade stay in view while held; there are no jumps, including on a mid-way release.
- [ ] Swap test (black ↔ pink, revert); `npm run build` passes; no console errors; no comments.

Report: `anim-07-spatula-entry-report.md`.
