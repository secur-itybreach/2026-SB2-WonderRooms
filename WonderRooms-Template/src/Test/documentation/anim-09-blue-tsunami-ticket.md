# anim-09: blue tsunami

Ticket from the user, passed on by the coordinating session ("2026-sb2-wonderrooms-90"). Work in the main checkout (`main`, `WonderRooms-Template/`), with the same constraints as anim-08.

## Goal
Turn BLUE into a tsunami that hits the mountain.

1. **Water look.** Change the water's texture and material so it fits the scene's existing visual universe instead of looking generic. Study the current look before choosing:
   - the mountain section materials (`MountainModel`, `getSectionMaterials`)
   - `FloorTexture` / `Floor`
   - the colour theme in `SceneConfig`
   - the lighting in `Lights.js`
   - the style of the other animations' models

   Match their palette, shading style and level of stylisation.
2. **Water displaces the terrain.** The water deforms the blue section's topology, like an ocean modifier applied to the section:
   - It displaces the section's actual surface, either as vertex displacement on the section geometry or in its material through `onBeforeCompile`.
   - It must follow the terrain and stay inside the blue section.
   - Its edges blend into the neighbouring sections without cracks.
3. **Tsunami and destruction.** A real wave builds up, rolls in and hits the mountain:
   - It has a clear crest, a rising wall of water and a front that breaks over the section.
   - Visible destruction follows on the blue section: terrain torn up and pushed or broken, debris, spray or foam, and anything else that fits the universe.
   - The whale can stay if it still fits. Drop it or rework it if it fights the tsunami read, and say which.

## Kept from anim-08 and Session 2
- **Release:** it reverses everything back to the exact untouched section (geometry, materials, positions). This includes a mid-way release and 3 clicks in 0.6 s. If vertices are displaced in place, the original buffers must be restored exactly.
- **Section-agnostic:**
  - Placement comes only from `getSectionBounds` / `getTerrainBounds` / `heightAt` / `getSectionEdges`.
  - Run a swap test (blue ↔ another colour), then revert `Stations.js` byte-identical.
- **Code structure:**
  - Use the `Motion.js` easings and `Timeline`, only the capped `delta`, and the AnimColor shape.
  - `dispose()` frees everything the effect adds.
- **Rules:**
  - Models and effects are built in three.js code only. No GLB and no new dependencies.
  - No comments in `src/*.js` and `src/anims/**`.
  - Do not touch `package.json`, `public/` or `src/Test/` code.
  - Firebase stays lazy.
- **Performance:** all six effects running at once must not drop frames. Report the CPU timings and draw calls as before.
- **Commits and files:**
  - Do not commit. The anim-08 work is still uncommitted in the same tree.
  - Keep changes to the blue files plus anything shared that is needed, and list every file touched.
- **Dev servers:** before reporting, stop every dev server you started and confirm its port is free.

## Deliverables
- This ticket and `anim-09-blue-tsunami-report.md`, in the same format as the anim-08 report.
- A report back to the coordinating session covering:
  - the chosen look and why (which existing materials or colours it borrows from)
  - how the displacement and the destruction work
  - durations and easings
  - checks and their results
  - `git diff --stat` for the blue changes
  - anything still open
