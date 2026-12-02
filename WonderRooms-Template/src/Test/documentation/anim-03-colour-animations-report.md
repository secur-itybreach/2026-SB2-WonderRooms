# anim-03: red, black, orange and pink animations
## What was built
- `Stations.createAnims` passes `camera`; `MountainModel.getSectionGroup(id)` added.
- `src/anims/red/AnimRed.js`, `black/AnimBlack.js`, `orange/AnimOrange.js`, `pink/AnimPink.js` replace the `AnimColor` re-exports. Each uses a progress value 0 to 1 (up while active, down on release), named constants, and positions itself from `getSectionBounds`, `getTerrainBounds`, `heightAt`.
## How it works
Colour by colour: the Programmer implemented one, verified it in the Orca browser, I reviewed it in `/?color=multi` (button clicks, screenshots across the timeline, console, release), ran the swap test, then released the next colour.
## Checks run
Per colour, all in `/?color=multi` in the Orca browser. The swap test edited `Stations.js` side/row temporarily and was reverted (layout confirmed identical to the original).
### red
- 3 UFOs fly in from the nearest terrain edge, circle above the section, beams reach the terrain, red/green contour lines are swept across the section. Release clears the lines and UFOs leave ✅
- Review found two problems on the first pass (contours invisible, beams washed white on the light background). Fixed by the Programmer (time-based sweep, higher contrast, green beams) and rechecked ✅
- Swap test (red ↔ black, reverted): UFOs, beams and contours all moved to the new section, release clean ✅. Contour lines also show on the cut side wall (cosmetic).
### black
- Hole opens above the section, the section is sucked in with a twist and vanishes, the hole closes. Release brings the section back to its original look; no console errors ✅
- Swap test (black ↔ pink, reverted): the hole opened over the new (front) section and swallowed it, release clean ✅
### orange
- The monster peeks from behind the mountain relative to the camera, slides over the section, spreads, and the section colour blends to orange. Release retreats and restores the colour ✅
- Swap test (orange ↔ pink, reverted): the hidden spot is recomputed (still behind the mountain from the camera) and the monster covers the new front section ✅
### pink
- Knife plunges along the inner edges, the slice lifts and tilts, CakeLayers (sponge and pink icing) shows on the cut sides, the cherry drops and bounces. Release (after the full duration) returns to the untouched section, no leftover layers ✅ (an earlier screenshot taken mid-release showed layers still sinking)
- Swap test (pink ↔ black, reverted): works in the back-right section too ✅. Observation: where the terrain is lower than its mean height, the flat pink icing top of the CakeLayers shows through. It is a consequence of the ticket's layer height (lift + mean), acceptable for a placeholder.
### Overall
- `npm run build` passes ✅; no console errors (only Vite debug lines) ✅; no comments in `src/*.js` and `src/anims/**` ✅
- `package.json`, `public/`, `src/Test/` (apart from tickets and reports) unchanged ✅
- Normal mode with Firebase: not tested (not possible here) ⚠️
- All six running together at once, and the quick double toggle, were verified by the Programmer for each colour; I tested one colour at a time ⚠️
## Deviations / open questions
- Correction (Architect): `getSectionMaterials` already existed before this session. The only interface addition is `getSectionGroup`.
- Black and pink move the section while its materials' clipping planes follow, which was needed to keep the crop box correct.
## Commit
Not committed (pending approval).
