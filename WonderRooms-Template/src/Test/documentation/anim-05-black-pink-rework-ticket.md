# Ticket anim-05: black and pink rework (Programmer, after anim-04 is approved)

Worktree: `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/Animation_Branch/WonderRooms-Template`.
Read `session-animations.md` first (section-agnostic rule, swap test, release = reverse). Use anim-04's models
as they are; request any setter change through the Manager. Don't commit.

## Interface addition (approved by the Architect)
`MountainModel.getSectionEdges(id)` returns the section's straight edges, clipped to the terrain:
`[{ neighbourId | null, from: {x, z}, to: {x, z}, normal: {x, z} }]`. `normal` points out of the section
(toward the neighbour); `neighbourId` is `null` on the terrain's outer border. Computed from the section
bounds only, so a colour swap changes it automatically.

## black
- On start, hide the real section group and swap in `TerrainShards` over the same bounds, using a clone of the
  section's current material. The swap must be invisible.
- **Neighbour walls:** for every edge with a `neighbourId`, add a `TerrainWall` facing back into the black zone
  (`normal` reversed), using **that neighbour's section material**, so its tint follows. The walls are there
  as soon as the first shard leaves.
- The shards break off in a staggered order (closest to the hole first), lift, tumble, spiral into the hole,
  stretch and shrink, then disappear. When the last one is gone, the hole closes.
- Release: the hole reopens, the shards fly back out in reverse order and settle exactly into place. Then the
  real section is shown again, and the shards and walls are removed.

## pink (decorate, then cut: user decision)
1. Sprinkles rain onto the pink section and settle on its surface (`heightAt`, random yaw).
2. The cherry drops onto the **middle** of the section (bounds centre, on `heightAt`), with a small bounce.
3. The knife cuts along every edge with a `neighbourId`.
4. The slice gets cake walls on its own cut edges (`TerrainWall` + `createCakeSideMaterial()`, children of the
   section group so they move with it). The neighbours get cake walls on their faces of those edges, facing
   back into the pink zone.
5. The `Spatula` (sized to the section) slides in from the section's outer side, under the slice. It lifts the
   slice, with its sprinkles and cherry, and carries it **to the side**: outward from the terrain centre,
   past the terrain edge, raised so it's clear of the slab. It holds it there.
- Drop the old `CakeLayers` box (the walls replace it). Release plays everything backwards: slice back, spatula
  out, walls removed, cherry and sprinkles lift off.

## Acceptance criteria (per colour, Manager in `/?color=multi`)
- [ ] Black: the chunk visibly breaks into pieces; no hollow gap at any point, because the neighbours show solid
      walls in their own colour; release reassembles exactly.
- [ ] Pink: sprinkles plus a centred cherry, then the cut, then the spatula carries the slice aside; cake layers
      show on the slice's sides and on the neighbours' faces; release is clean.
- [ ] **Swap test** for both (black ↔ pink, then revert).
- [ ] All six running together, plus a quick double toggle: checked by the **Manager** this time.
- [ ] `npm run build` passes; no console errors; no comments; `dispose()` cleans up (shards, walls, materials).

Report: `anim-05-black-pink-rework-report.md`.
