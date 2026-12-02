# anim-05: black and pink rework
## What was built
- `MountainModel.getSectionEdges(id)`: the section's straight edges clipped to the terrain, `[{ neighbourId | null, from, to, normal }]` with `normal` pointing out of the section.
- `src/anims/black/AnimBlack.js`: hides the real section and swaps in `TerrainShards` (material cloned from the section), adds `TerrainWall`s facing back into the black zone in each neighbour's material, breaks the shards off in a staggered order, lifts, tumbles and spirals them into the hole, then closes it. Release reverses and restores the real section.
- `src/anims/pink/AnimPink.js`: sprinkles rain, the cherry drops on the section centre, the knife cuts every edge with a neighbour, cake walls (`TerrainWall` with `topBand: 0.12` and the `[sponge, icing]` array) appear on the slice and on the neighbours' faces, the spatula slides under the slice and carries it outward past the terrain edge and holds it. Release plays it all backwards. The old `CakeLayers` box is no longer used by `AnimPink`. Walls are disposed through `material[0].userData.dispose()`.
## How it works
Everything is derived from `getSectionBounds`, `getSectionEdges` and `heightAt`, so swapping `side`/`row` is config-only.
## Checks run (Manager, Orca browser, `/?color=multi`)
- Black: the section breaks into shards that spiral into the hole while the neighbours show solid walls in their own colour (no hollow gap), then the hole closes. Release brings it all back; section looks as originally ✅
- Pink: sprinkles and a centred cherry, then the knife cuts, cake layers with a pink icing strip show on the slice and on the neighbours' faces, the spatula carries the slice aside outward past the edge. Release returns to the untouched section ✅
- All six at once (red, black, orange, pink, green, blue): no interference, all effects visible together ✅
- Quick toggles: black and pink on then off 2.5 s later, and on/on/off sequences over rapid clicks: both end restored with no leftovers; also three clicks in 0.6 s ended in the expected state ✅
- Swap test (black ↔ pink side/row, reverted, layout confirmed identical): black broke up and swallowed the front section with walls on its neighbours; pink decorated, cut and carried the back-right slice outward ✅ The carried slice is partly outside the viewport at the default zoom (the user may want a wider camera or a shorter carry distance).
- `npm run build` passes ✅; no console errors or warnings in any run ✅; no comments ✅; `package.json` and `public/` unchanged ✅
- Normal mode with Firebase and `dispose()` leak counts: not tested by me ⚠️
## Deviations / open questions
- The spatula is mostly hidden under the slice at the default view; the handle can leave the viewport during the carry.
## Commit
Not committed (pending approval).
