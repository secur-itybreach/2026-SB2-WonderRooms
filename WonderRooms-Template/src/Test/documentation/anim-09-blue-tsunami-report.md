# anim-09: blue tsunami

> **Superseded by anim-10** (`anim-10-blue-water-revisit-*.md`) at the user's request: blue went back to the original timing with the whale, low-poly water and a local impact.

Worked by the Animator (Claude Opus) in the main checkout on `main`. Only blue files changed: 5 files (+774 / −516).
- **Rewritten:** `src/anims/blue/AnimBlue.js` (342 lines) and `src/anims/blue/WaterEffect.js` (252 lines).
- **New:** `src/anims/blue/Debris.js` (178 lines) and `src/anims/blue/Spray.js` (66 lines).
- **Deleted:** `src/anims/blue/Whale.js`.

No shared file was changed. `Stations.js` was edited only for the swap test and then restored byte-identical.

## What was built

### Look: wax water in the blue hue
- **Studied first.** While this ticket ran, the coordinating session added the user's baked maps (`Mountain_Texture_top.png`, `Mountain_Wax_Sides.png`) to `MountainModel`. These maps define the scene's look:
  - It is a single-hue matte wax or clay.
  - The occlusion is baked into dark crevices.
  - Nothing is glossy.

  The rest of the scene matches that look:
  - The floor is matte (roughness 0.95) with a warm grain from `FloorTexture`.
  - The lights are soft (a warm and cool hemisphere light plus a soft sun) with ACES tone mapping.
  - The models are flat-shaded low-poly shapes (the vegetation, the UFO and so on).
- **The water borrows that language:**
  - It is a single hue with flat, posterised depth bands (4 steps) and no sky reflection or fresnel. The surface is semi-matte (roughness 0.42, foam 0.9).
  - Its normals come from the displaced surface (screen derivatives), so the water is shaded like a sculpted wax surface.
  - The foam is crisp and thresholded, broken by a grain that echoes the `FloorTexture` speckle.
- **Palette:**
  - The palette comes from the station colour that `Stations` passes to the effect (`#3a86e8`), not from a hard-coded blue. It is split into light (L 0.66), mid (L 0.48) and deep (L 0.2), with a pale blue-white foam (L 0.92).
  - Because it comes from the station colour, the effect keeps blue when it is swapped into another section.
  - The tones land close to the blue theme (floor `#3d6cb3`, background `#b8d0ee`).
- **Torn ground:**
  - Torn ground is the section's own baked map darkened to 30 %, the same way the bake darkens its crevices.
  - The debris rocks use the section's baked map on flat-shaded dodecahedrons, so they look like pieces of the same mountain.
  - The uprooted pines reuse the `Vegetation` pine recipe and colours.

### Displacement: a vertex modifier, the geometry is never written
- **Why a vertex modifier.**
  - `splitGeometry` makes every section share the same position buffer.
  - Writing to it would move the neighbouring sections too.
  - So the displacement runs in the vertex shader, on a **patched clone** of each section material (`onBeforeCompile`), together with a matching `MeshDepthMaterial`, so the shadows follow the wave.
- **When the clones are in use.**
  - The clones and the depth material are put on the section meshes only while the effect is engaged.
  - At rest, the original material objects and `customDepthMaterial` are back.
  - The geometry buffers are never touched.
- **What gets displaced.** Each vertex, in world space:
  - **Water height:** depth = max(wave profile, flood level − ground), but only behind the front. The wave profile is a steep face 0.07 wide, then an exponential tail plus the water body.
  - **Curl:** a forward lip near the crest makes the wall lean over its toe.
  - **Ripples:** small ripples on the wet surface.
  - **Torn cells:** described under Destruction below.
- **Confined to the section.**
  - The full displacement is multiplied by a taper that reaches 0 at the section bounds (`uEdge` = min(0.3, 12 % of the width)).
  - The vertices on the seam and outside it are not displaced, so the section meets its neighbours with no cracks. The clipping planes still cut at the seam.
  - Faces pointing down (the bottom) are excluded.
  - The outer skirt sits on the bounds, where the taper is 0.
- **Warm-up.** The patched program and the debris and spray programs compile during the first two frames after load, while every uniform is 0, so the first press does not stall.

### Tsunami: 8 s story, 0.8 s in / 3.6 s drain
Two `Timeline`s drive the effect:
- **`story`** (8 s, response 4) is the tsunami itself:
  - While pressed, it runs forward.
  - On release, it slows to a stop with `hold()`.
- **`level`** (0.8 s in, 3.6 s out, response 5) sets the amount through `smootherstep`.
  - On release, the water drains, the ground heals and the debris sinks.
  - Pressing again during the drain continues the story from where it stopped, with no pop.
  - When `level` settles at 0, the story resets to 0.

| story | phase | what happens (easings) |
|---|---|---|
| 0–0.12 | swell | the front comes in from the sea side, a 0.23 × peak swell (`easeOutQuad`) |
| 0.12–0.55 | roll-in | the front rolls to 62 % of the section (`easeInOutSine`), the wall rises to peak = 0.38 × section width (`easeInQuad`), and the lip grows (`smootherstep`). The crest throws spray. The flood fills the low ground up to its 35th percentile |
| 0.55–0.75 | break | the front surges past the inner edge (`easeOutCubic`) and the wall collapses (`easeInQuad`, 0.55–0.68). A 190-drop spray burst fires at 0.56, followed by run-up splashes |
| 0.5–0.85 | destruction | the tear ramps up (`smootherstep`) |
| 0.66–0.95 | backwash | the water body drains to 0 and the flood drops to the lowest 3 % (`easeInOutSine`). Churning foam streaks (0.55–0.75 `smootherstep`) |
| held | aftermath | the ground is torn, puddles stay in the hollows with rippling foam, and the floating debris bobs |

### Destruction
- **Torn ground:**
  - A Voronoi cell grid (0.22 × scale) breaks the ground into plates.
  - About 75 % of the cells are pushed downstream, lifted or sunk, and tilted. This is stronger on the mountain side and starts once the front has passed.
  - The faces stretched between cells form torn walls. They take the crevice colour and foam where they are wet.
- **Debris** (`Debris.js`, 2 `InstancedMesh`, deterministic and seeded):
  - **36 rocks.** Each one rises out of the ground when the front reaches it, is carried 6–24 % of the section toward the mountain (`easeOutCubic`), tumbles, rides the water surface, then settles or bobs.
  - **10 uprooted pines.** They come up on the sea side, fall flat, spin and are carried 28–50 %.
  - All travel is clamped inside the section.
- **Spray** (`Spray.js`, 1 `InstancedMesh`, at most 520 flat-shaded drops): crest spray during the roll-in, a burst at the break and splashes at the run-up front. Drops fall under gravity and die when they hit the ground.

### Whale: dropped
- An arcing whale in a calm sea fights the read of a wave that destroys everything.
- It was also the only blue GLB.
- `Whale.js` is deleted. `public/whale.glb` is untouched (rule: don't touch `public/`) and is no longer requested.
- anim-08's small whale damping change goes with it. A copy is kept in the Animator's scratchpad only.

## Checks run

**Animator** (headless Chrome with SwiftShader, on a scratch Vite server on port 5231):
- The server used a scratch config that injected a probe module only, with no source changes.
- The animations were stepped at a fixed 1/60 s.

- **Release, exact restore:**
  - **What was compared:**
    - the material uuids, colours and sides
    - `customDepthMaterial`
    - the mesh matrices
    - the geometry uuids, index counts and a position checksum
    - the section materials' uuid and version
    - the scene object count
    - a screenshot hash
  - **Results:**
    - full run, then release: equal ✅
    - release at story 0.5: equal ✅
    - off-on-off within 0.6 s: equal, pixel-identical screenshot ✅
    - on-off-on: ends at story 1, level 1 ✅
- **Swap test (blue ↔ orange):**
  - The tsunami followed blue into the back corner, around the peak. The wave faces the camera there, and the crest, wall and break read clearly.
  - All the restore checks above also passed in that layout ✅
  - `Stations.js` was restored from a byte copy, and its sha256 is unchanged (`ffd85517…`) ✅
- **Performance (CPU only, all six running):**
  - **Ramp:** median 1.5 ms, p95 4.0 ms, max 8 ms.
  - **Held:** median 1.3 ms, p95 2.6 ms, max 4 ms.
  - **Release:** median 0.9 ms, max 5 ms.
  - **Blue's own share:** max 0.3 ms per frame.
  - **Draw calls:** 49 at rest, 229–232 with all six running (anim-08 had 225).
  - The GPU was not measured, because only SwiftShader is available ⚠️
- **Dispose:** `renderer.info.memory` showed 30 geometries and 6 textures before any animation ran, and 25 and 6 after a full run plus disposing all six. That is the same end state as anim-08 (the baked maps belong to the mountain) ✅
- **Console and Firebase:** no errors. Multi mode requests no Firebase or `StationSync` file and no `whale.glb` ✅
- **Build:** `vite build` passes, and Firebase is only in `StationSync-*.js` ✅
- **Comments:** `grep -rnE '//|/\*' src/*.js src/anims` is empty ✅
- **Untouched files:** `package.json`, `public/` and `src/Test/` code are unchanged ✅
- **Dev server:** the scratch Vite server (port 5231) and headless Chrome (port 9341) were stopped, and both ports are confirmed free ✅

## Open items
1. **Real GPU cost unproven:** the cost on a real GPU has not been measured. The vertex shader runs a 3×3 Voronoi search on the roughly 60–100 k vertices of one section, only while the effect is engaged.
2. **Camera angle:** in the default layout the wave travels away from the camera, from the outer right edge toward the centre. The crest is seen from behind, so the swapped layout reads more dramatically. The direction is fixed, from the section centre to the terrain centre, as before.
3. **Curl overhang:** the overhang is small, and the patched clone is double-sided so faces flipped by the lip do not disappear.
4. **Flood levels:** the flood levels are terrain percentiles, so a very flat section would flood almost completely at the peak.
5. **Durations:** 8 s in and 3.6 s drain are the Animator's judgement.

## Commit
Not committed; the user commits and pushes.
