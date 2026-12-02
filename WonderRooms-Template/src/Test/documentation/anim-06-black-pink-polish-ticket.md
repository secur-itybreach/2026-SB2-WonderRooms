# Ticket anim-06: black and pink polish (Programmer)

Worktree: `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/Animation_Branch/WonderRooms-Template`.
Read `session-animations.md` first (section-agnostic rule, swap test, release = reverse). Don't commit.
User feedback after anim-05 (2026-12-01).

## pink: carry the slice out through its other face (to the screen-left)
- Today the slice leaves outward from the terrain centre, which goes **right** on screen and partly out of
  view. Instead it leaves through the section's outer edge (`neighbourId === null`) whose `normal` points
  most toward **screen-left**. Screen-left = the camera's `-right` vector projected on XZ
  (`camera.matrixWorld` column 0). If no outer edge faces left at all, use the outer edge facing the camera most.
- The spatula enters from the opposite side and slides under, then carries the slice out through that edge.
  The distance only needs to clear the terrain edge, plus a lift. The whole slice and the spatula blade must
  stay **inside the viewport at the default zoom**: check by projecting the slice's bounding box corners with
  the camera and shrink the carry if any corner falls outside.

## black: smaller chunks, like particles
- `TerrainShards` with **many more, much smaller pieces**: about 150–250 (`count`), `resolution` 2–3 so each
  piece stays cheap. Tune it until it reads as the ground dissolving into particles, not as a few blocks.
- Optionally add a fine dust trail (a `THREE.Points` stream following the spiral) for the particle feel.
- Stagger them continuously (by distance from the hole plus a small random offset), not in visible waves.
- Performance: at least the same FPS as before with all six effects running. If the draw calls hurt, merge
  the shards into one geometry, animated per shard (ask the Manager before changing `TerrainShards`; it then
  goes to the 3D worker).

## Smoother (black and pink)
- Every motion eases in and out (`smoothstep` / ease curves); no linear starts or stops and no popping.
- Phases overlap slightly instead of starting one after another.
- Spiral speed and shrink are continuous functions of time; the hole grows and shrinks smoothly.
- Frame-rate independent (driven by `delta`), and releasing mid-way blends from the current state with no jump.

## Acceptance criteria (Manager, `/?color=multi`)
- [ ] Pink slice exits toward the screen-left and stays fully in view, spatula included; swap test included.
- [ ] Black reads as particles; no hollow gaps (walls still there); release reassembles exactly.
- [ ] No visible jumps at phase changes or on mid-way release, for both.
- [ ] FPS with all six running is no worse than before (note both numbers in the report).
- [ ] Swap test (black ↔ pink, revert); `npm run build` passes; no console errors; no comments.

Report: `anim-06-black-pink-polish-report.md`.
