# anim-10: blue water revisit

Worked by the Animator (Claude Opus) in the main checkout on `main`. Only blue files changed. Nothing is committed.

**Since anim-09:**
- **Restored:** `src/anims/blue/Whale.js`, from the anim-08 version (`7750b72` plus the damping tweak) with one addition, a `surfaceAt` option.
- **Rewritten:**
  - `src/anims/blue/AnimBlue.js` (172 lines)
  - `src/anims/blue/WaterEffect.js` (414 lines)
- **Unchanged:** `src/anims/blue/Spray.js`, now used at a smaller scale (at most 140 drops).
- **Deleted:** `src/anims/blue/Debris.js` (follow-up below).
- **Docs:**
  - added: this report and `anim-10-blue-water-revisit-ticket.md`
  - edited: a superseded line at the top of `anim-09-blue-tsunami-report.md`

**`git diff --stat` against `7750b72` for blue:**
- `AnimBlue.js`: 182 lines changed
- `WaterEffect.js`: 516 lines changed
- `Whale.js`: 17 lines changed (the anim-08 damping tweak and `surfaceAt`)
- `Spray.js`: new and untracked (66 lines)

No shared file was changed. `Stations.js` was edited only for the swap test and then restored byte-identical.

## What was built

### Timing: same as the original
- A single `Timeline` runs 3 s in and 2.4 s out (response 7), as in anim-08.
- The front travels from 0.65 before the section to 1.6 × wave width past it, as in `7750b72`. The surge is `easeOutQuad(progress)`.
- **Wave:** height 0.45 and width 0.9, with the original crest profile.
  - The height eases to 0.35 × while releasing (damp rate 4), as in the original.
  - Releasing walks the front back out of the section.
- The 8 s story, the tall wall, the curl, the flood surge and the backwash are gone.

### Water lands and stays on the section
- **How it is built:**
  - A patched clone of each section material is swapped in only while the water is out: progress above 0.
  - At rest, the original materials and `customDepthMaterial` are back. The geometry is never written.
- **The water surface:**
  - It is computed on a coarse triangle lattice, cell = width / 15. That is about 0.17 for blue, giving a 23 × 16 grid.
  - The ground height at each corner is baked once into a small float texture and read with `texelFetch`.
  - Each corner carries, behind the front:
    - the water layer: max(0.07, flood level − ground). The flood level is the section's 30th height percentile, so the low ground becomes a flat lake.
    - a small animated ripple (±0.026, different for each corner)
    - the travelling crest
  - Inside each lattice triangle the surface is linear. So the water is made of large flat triangles that tilt as the ripples move: genuinely low-poly.
- **Confined to the section:**
  - Each vertex is raised to the water surface. Only upward-facing vertices are affected.
  - That raise is multiplied by a taper that reaches 0 at the section bounds (`edge` = 0.22).
  - The water therefore ends in a short shore inside the section, the seam vertices are not displaced, and there are no cracks or spill.
- **Stays until release:** after the front passes, the layer covers the whole section for as long as the button is held. It recedes the way it came over 2.4 s on release.

### Low-poly look
- **Faceted shading:** flat normals from screen derivatives on the water only.
- **Colour:** 3 flat depth bands (light, mid, deep), from the station colour's HSL (L 0.45 / 0.30 / 0.17).
- **Shallow water** (under about 0.035) lets the baked map show through, tinted blue, so the bake still reads at the shore and on rises.
- **Foam** is crisp and thresholded, broken by a fine grain:
  - a thin shoreline
  - the very top of the crest
  - a ring on the shallow torn rim after the impact
- The ground just ahead of the front is darkened as damp, as in the original.

### Damage only around the impact zone
This works like green's parking crush, as a single local impact.
- **Where:**
  - The impact point is the section centre, moved 10 % of the width toward the terrain centre and clamped inside the section.
  - It is placed from `getSectionBounds` and `getTerrainBounds` only.
  - The impact fires when the front reaches it, at about 1 s (progress 0.29).
- **The crater:**
  - It has a radius of 0.16 × width (0.4) and a jagged edge of 9 sectors.
  - The bowl is dug 0.3 × the radius and fills with deeper water, so it reads as a darker hole.
  - A broken rim is raised 0.32 × the radius so it pokes out of the water. It uses the baked map darkened to 68 %.
  - It punches in with `easeOutBack` over 0.45 s.
- **The burst:**
  - 110 spray drops fly up from the impact circle.
  - All of it stays inside the section.
- **Heal:** on release, the crater heals (`smootherstep`) as the front recedes past the impact. If you press again after that, it strikes again.
- **Removed from anim-09:**
  - the section-wide Voronoi tear
  - all the rocks and pines (the 12-rock burst was removed in the follow-up)
  - the 520-drop crest and break spray

### Whale: back
- `Whale.js` is the anim-08 version. It loads `public/whale.glb`, with arcs, splashes and blowhole spray.
- It has one addition, the `surfaceAt` option. `AnimBlue` passes the CPU mirror of the water surface, so the whale's arc, its splash rings and its spray landing all follow the water rather than the bare ground. Below the surface, the opaque water hides it.
- It starts swimming once the water is fully in (progress 1), as before.

## Checks run

**Animator** (headless Chrome with SwiftShader, on a scratch Vite server on port 5231):
- The server used a scratch config that injected a probe module only.
- The animations were stepped at a fixed 1/60 s.

- **Release, exact restore** (materials, depth material, matrices, geometry and position checksum, section material versions, scene object count and screenshot hash):
  - full run, then release: equal, pixel-identical ✅
  - release at progress 0.5: equal, pixel-identical ✅
  - off-on-off within 0.6 s: equal, pixel-identical ✅
  - on-off-on within 0.6 s: carries on, reaches progress 1, and the whale swims ✅
- **Swap test (blue ↔ orange):**
  - The water, the impact and the whale followed into the back-corner peak section and stayed inside its bounds.
  - All three restore checks passed there too ✅
  - The water takes the station colour of the slot it runs in, so it was orange there.
  - `Stations.js` was restored from a byte copy, and its sha256 is unchanged (`ffd85517…`) ✅
- **Performance (CPU only, all six running):**

  | phase | median | p95 | max |
  |---|---|---|---|
  | ramp | 1.6 ms | 4.1 ms | 6.7 ms |
  | held | 1.3 ms | 2.3 ms | 2.4 ms |
  | release | 1.1 ms | 3.8 ms | 5.2 ms |

  - **Blue's own share:** p95 0.3 ms, max 1.7 ms (the frame of the burst).
  - **Draw calls:** 49 at rest, 228 with all six running (anim-09 had 229–232).
  - The GPU was not measured, because only SwiftShader is available ⚠️
- **Dispose:**
  - `renderer.info.memory` showed 29 geometries and 7 textures before (the 7th is blue's ground lattice texture).
  - After a full run plus disposing all six, it showed 25 and 6. That is the same end state as anim-08 and anim-09 ✅
- **Requests:** multi mode requests no Firebase or `StationSync` file. `whale.glb` is requested again. No console errors ✅
- **Build:** `vite build` passes, and Firebase is only in `StationSync-*.js` ✅
- **Comments:** `grep -rnE '//|/\*' src/*.js src/anims` is empty ✅
- **Untouched files:** `MountainModel.js`, `package.json`, `public/` and `src/Test/` code are unchanged ✅
- **Dev server:** the scratch Vite server (5231) and headless Chrome (9341) were stopped, and both ports are confirmed free ✅

## Open items
1. **Steep sections:** on a steep section, such as the peak corner in the swap test, the 0.07 layer drapes the slope like a skin, because the water must cover the section. Only the low ground becomes a flat lake.
2. **Station colour:** the palette follows the station colour. Hard-coding blue for `AnimBlue` is a one-line change if the user wants blue water in any slot.
3. **Wave direction:** it is still from the section centre toward the terrain centre, as in the original. The wave moves away from the camera in the default layout.
4. **Real GPU cost unproven:** the cost on a real GPU has not been measured. The vertex shader reads 3 lattice corners from a texture per vertex, which is much lighter than anim-09's Voronoi.

## Follow-up (user feedback)
1. **Water showing before the wave:**
   - **Symptom:** patchy water appeared all over the section before the wave reached it.
   - **Cause:** the coarse lattice's ground plane sits above the real terrain in hollows, so those hollows counted as under water.
   - **Fix:** the depth is now gated by the amount of water interpolated at that point, in both the shader and the CPU mirror. Ahead of the front the section is untouched.
2. **Debris removed:** `Debris.js` is deleted. The impact keeps the crater, the foam ring and the 110-drop spray.

Re-checked after the follow-up:
- exact restore (full run, mid-way release, off-on-off) passes, pixel-identical
- all six running: held median 1.3 ms, 228 draw calls
- memory: 29 / 7 before, 25 / 6 after dispose
- no errors, no Firebase requests, `whale.glb` requested
- the build passes and the comment grep is empty
- ports 5231 and 9341 are free

## Follow-up 2 (user feedback): damage zone removed
- **Removed at the user's request ("we can remove it for now"):**
  - the crater, the raised rim, the foam ring and the impact spray burst
  - the crater code in `WaterEffect.js` (uniforms, shader and CPU mirror)
  - the impact logic in `AnimBlue.js`
- **`Spray.js` deleted:** nothing else used it.
- **Blue is now** the low-poly water (3 s in / 2.4 s out) plus the whale. The files are `AnimBlue.js` (87 lines), `WaterEffect.js` and `Whale.js`.
- **The sections above** that describe the impact, debris and spray are superseded by this follow-up.

Re-checked:
- **Exact restore:** full run, mid-way release and off-on-off within 0.6 s all pass, pixel-identical. On-off-on reaches progress 1 and the whale swims.
- **All six running (SwiftShader, CPU):**

  | phase | median | p95 | max |
  |---|---|---|---|
  | ramp | 1.7 ms | 3.8 ms | 15.2 ms (one spike) |
  | held | 2.4 ms | 2.7 ms | 3.8 ms |
  | release | 1.0 ms | 4.0 ms | 8.7 ms |

  - The run was noisier than the last one, but blue's own share is p95 0.4 ms and max 2.1 ms.
  - Draw calls: 228–229.
- **Memory:** 28 geometries / 7 textures before, 25 / 6 after dispose.
- **Requests and console:** no errors and no Firebase requests; `whale.glb` is requested.
- **Build and comments:** the build passes and the comment grep is empty.
- **Ports:** 5231 and 9341 are free.

## Commit
Not committed; the user commits and pushes.
