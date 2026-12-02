# Ticket anim-03: red, black, orange and pink animations (Programmer)

Worktree: `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/Animation_Branch/WonderRooms-Template`.
Read `session-animations.md` first (rules, **Section-agnostic animations**, **Swap test**, naming). Don't commit.

Implement in this order, one colour at a time: **red → black → orange → pink**. The Manager reviews each
colour in `/?color=multi` before you start the next. Use the 3D worker's models as they are. If a model
needs a new setter, ask the Manager (it goes to the 3D worker); don't edit the model files yourself.

## Shared contract
- Files: `src/anims/<colour>/Anim<Colour>.js` (they currently re-export `AnimColor`; replace them).
  Same shape as `AnimGreen`: `constructor({ scene, mountain, sectionId, color, theme, camera })`,
  `setActive(active)`, `update(delta)`, `dispose()`. Wait for `mountain.ready` before touching sections.
- **Interface additions (approved by the Architect):**
  - `Stations.createAnims` also passes `camera` (needed for "behind the mountain").
  - `MountainModel.getSectionGroup(id)` returns the section's `THREE.Group` (`section.model`), or `null` before `ready`.
- Timings and distances are named constants at the top of each file. No comments.
- Everything is placed and sized from `mountain.getSectionBounds(sectionId)`, `mountain.getTerrainBounds()`
  and `mountain.heightAt(x, z)`. No hard-coded coordinates.
- **Release = reverse.** When `setActive(false)` comes, the effect plays back to the untouched section.
  Re-activating mid-way picks up from the current state. Drive each one with a progress value
  (0 → 1 while active, back to 0 while inactive), like `AnimGreen`'s `growth`.
- All four must run **at the same time** in multi mode without interfering (each only touches its own
  section's group and materials).
- `dispose()` frees everything it created and restores any material it patched.

## red: UFO topo scan
- 3 `Ufo`s fly in from outside the terrain and circle above the section (radius about 0.35 × the section
  size, height = the section's max terrain height + 0.8, with a slight bob and different phases).
- Beams on: `setBeamLength` = distance down to `heightAt` under each UFO, `setLights` chases.
- **The scan:** the section's materials get topographic **contour lines** (thin glowing red/green bands every
  N units of height, via `onBeforeCompile` on the section materials with a uniform for strength and a sweep
  position), revealed by a sweep that moves across the section. Release: the lines fade, the beams go off
  and the UFOs fly away.

## black: black hole
- A `BlackHole` opens above the section centre (`setSize` 0 → 1, spinning).
- The **whole section group** (`getSectionGroup`) is sucked in: it scales toward the hole's position
  (pivot = hole), twisting around Y, and shrinks to 0. Then the hole closes.
- Release: the hole reopens, spits the chunk back out to its exact original transform, and closes.
  The section must end exactly as before (position, scale and rotation restored).

## orange: hidden monster
- **Hidden spot:** the point just beyond the terrain edge, on the far side of the mountain from the
  camera, along the line from the camera through the section centre (projected on XZ). In the current
  layout that's behind the back-left corner. Computed, never hard-coded.
- Timeline: peeks up from behind (`setReveal`), `lookAt` the section, slides over to the section centre
  following `heightAt`, then `setSpread` 0 → 1 so it covers the zone. Meanwhile the section's materials
  blend toward the monster's orange. `setWobble` runs all the time it's visible.
- Release: un-spread, slide back, sink out of sight, and the section colour returns.

## pink: cake slice
The pink section **is** the slice (user decision).
- A `Knife` comes down from above and plunges along the section's inner edges (the boundaries that touch
  other sections), one cut per edge, then pulls out.
- The section group lifts (about 0.8) and tilts slightly. Under it, a `CakeLayers` sized to the section
  footprint (height = lift + the section's mean height) rises with it so the cut sides show sponge and pink icing.
- A `Cherry` drops onto the section's highest point and settles with a small bounce.
- Release: the cherry pops off, the slice lowers back into place, the layers sink, and the knife leaves.

## Acceptance criteria (checked per colour by the Manager)
- [ ] In `/?color=multi` each button plays its animation on its own section; all six can run together.
- [ ] Release reverses the effect to an untouched section; toggling quickly mid-way doesn't glitch.
- [ ] **Swap test** passes (black ↔ pink `side`/`row`, then revert); results in the report.
- [ ] Normal mode (`?color=<colour>`) still runs these anims from Firebase as before.
- [ ] No console errors; `npm run build` passes; no comments; `dispose()` cleans up.
- [ ] Only `src/anims/{red,black,orange,pink}/`, `Stations.js` (`camera`) and `MountainModel.js`
      (`getSectionGroup`) change.

Report: `anim-03-colour-animations-report.md`, with one section per colour.
