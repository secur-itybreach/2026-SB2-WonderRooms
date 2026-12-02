# anim-06: black and pink polish
## What was built
- `AnimPink.js`: the slice now leaves through the outer edge (`neighbourId === null`) whose normal points most toward screen-left (camera `-right` projected on XZ); if none faces left it uses the outer edge facing the camera most. The spatula enters from the opposite side, and the carry distance is shrunk until the projected bounding box corners of the slice stay inside the viewport. Motions use easing curves, phases overlap, and release blends from the current state.
- `AnimBlack.js`: `TerrainShards` with 180 much smaller pieces (low resolution), staggered continuously by distance plus a small random offset, with eased hole open/close, spiral speed and shrink as continuous functions of time, driven by `delta`. `TerrainShards.js` itself was not changed.
## Checks run (Manager, Orca browser, `/?color=multi`)
- Pink: the slice exits toward screen-left and the held slice is fully in view with its cake walls; the knife re-plunges when played backwards on release ✅
- Black: the ground breaks into many small pieces that spiral into the hole, neighbour walls are still solid (no hollow gap), a mid-way release reassembles smoothly with no leftover pieces, and the section looks as originally afterwards ✅
- Swap test (black ↔ pink, reverted, layout confirmed identical): black swallowed the front section with walls on its neighbours; pink on the back-right section was carried out and stayed in view ✅. Marginal: in this swapped layout the carried slice sits within a few pixels of the right edge of the 444 px wide test viewport. A bigger margin is for the user to decide.
- FPS with all six running, measured by me with a `requestAnimationFrame` counter in the Orca browser over four 2.5 s windows after triggering all six: before 120, 120, 119, 120; after 120, 120, 119, 120. The display caps at about 120 fps, so this only shows no drop; it can't show headroom ✅. (The Programmer reported its own numbers in a different unit, 1.03 before and 1.04 after.)
- `npm run build` passes ✅; no console errors or warnings in any of my runs ✅; no comments ✅; `package.json` and `public/` unchanged ✅
- Not measured: whether pieces are many draw calls (no per-draw-call profiling) ⚠️. Smoothness at phase changes was judged from screenshots only, not from frame-by-frame capture ⚠️. Firebase mode not tested ⚠️
## Deviations / open questions
- No `THREE.Points` dust trail was added (the ticket marks it optional).
## Commit
Not committed (pending approval).
