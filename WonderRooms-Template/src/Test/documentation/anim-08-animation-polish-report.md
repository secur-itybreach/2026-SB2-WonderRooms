# anim-08: animation polish pass

Worked by the Animator (Claude Opus) in the main checkout on `main`. Changes: 13 files (+559 / −165) and two new files, `src/anims/shared/Motion.js` (67 lines) and `src/anims/green/Pollen.js` (60 lines).

## What was built

### Shared
- **`src/anims/shared/Motion.js`** (new) provides:
  - Easings: `segment`, `easeInQuad`, `easeOutQuad`, `easeInCubic`, `easeOutCubic`, `easeInOutCubic`, `easeInOutSine`, `smootherstep`, `easeOutBack`, `easeInBack` and `bump`.
  - `bounces(t, count, decay, settle)`: a gravity drop with bounces that get smaller, then a jiggle that ends at exactly 0.
  - `Timeline`: a 0..1 progress value driven only by `delta`. Its velocity is damped toward ±1/duration (response 7/s), so reversing mid-way turns smoothly instead of flipping. It snaps to exactly 0 or 1, then stops. `hold()` pauses it smoothly.
- **Frame timing:**
  - `Stage.start` now passes one value, the capped `delta` (clamped to 0..0.05 s).
  - `Stations.update` and `App.js` forward only `delta`.
  - The uncapped `elapsed` added in anim-04…07 is gone, which fixes black jumping forward after the browser tab was hidden.
  - Red and orange no longer read `performance.now()`.
  - Every animation now runs on the capped `delta`.

### Red (`AnimRed`, `Ufo`): 5 s in, 3.6 s out
- **Arrival:** the UFOs arrive one after another (0.06 apart). They warp in with a scale pop (`easeOutBack` 2.2), approach with a soft overshoot (`easeOutBack` 0.9) and descend with `easeOutCubic`.
- **Banking:** each UFO tilts into its direction of travel (damped, at most 0.4 rad). The beam is counter-rotated so it stays vertical.
- **Orbit and beams:** the orbit speeds up as the UFOs arrive instead of starting at full speed. Each beam flickers on 2–3 times, then its width pulses.
- **New details:**
  - Two scan rings per UFO pulse outward and follow the ground.
  - `Ufo` gains an underside glow ring and a blinking antenna (`setGlow`).
- **Contours:**
  - The sweep uses `easeInOutSine` and has a bright scan line at its front.
  - Contour intensity pulses slowly.
- **Fixed, cut-wall bleed:**
  - The contour lines are now masked using the surface's face normal (computed from screen derivatives); faces with |n.y| < 0.08–0.2 get none.
  - Near-vertical faces, such as the cut wall and the outer skirt, no longer show lines; slopes keep them.

### Black (`AnimBlack`, `BlackHole`): 5.5 s in, 4.2 s out
- **The hole:**
  - It opens with an overshoot (`easeOutBack` 1.8). It closes by swelling, then imploding (`easeInBack` 2.4), with a flash of glow.
  - Its size pulses slowly and its axis slowly wobbles (precession).
  - Its spin builds up from `delta` and is faster while it swallows, instead of rewinding.
- **The shards:**
  - They start as full-size columns, so the switch from terrain to shards is seamless instead of growing from 0.
  - They peel into chips while their top stays fixed (`easeOutCubic`), lift (`easeOutCubic`), then fall into the hole (`easeInCubic`).
  - They spiral faster as they get closer (`easeInQuad`, 0.9–1.5 turns per shard).
  - They tumble only once they are thin, stretch toward the pull and shrink at the end.
  - They now cast shadows.
- **New:** a dust swirl of 110 streaks in accretion colours spirals into the disc. It is drawn as one `InstancedMesh`.
- **Fixed, older bug:** the section's outer cliff wall dissolved in vertical stripes because the dissolve noise used only x/z. It now includes height and dissolves as an even speckle.
- **Glow:** the glow plane is hollow in the centre and drawn without a depth test. Before, the terrain clipped it into a hard rectangle.

### Orange (`AnimOrange`, `Monster`): 5.5 s in, 4.2 s out
- **Peek:** the monster peeks out with a damped squash-and-stretch wobble.
- **Hops:** it makes three hops toward the centre. Each hop starts with a crouch (anticipation), leans in the air and squashes on landing. The crouches leading into and out of the hops are continuous.
- **Fixed, pop at the cliff edge:**
  - The hop arcs now go between precomputed landing heights, with clearance set per hop.
  - The old slide followed `heightAt` up the cliff edge and jumped 0.84 units in one frame; the most it now moves is 0.095 per frame.
- **Tentacles:** they slap down one after another with an overshoot (`Monster.setSpread(t, { stagger, overshoot })`; the defaults are unchanged for the preview). The orange tint uses `easeInOutCubic` and starts after the tentacles.
- **Idle:** the monster breathes, blinks (`Monster.setBlink`), lets its gaze wander while peeking and after landing, and sways its tentacles.

### Pink (`AnimPink`): 9 s in, 6 s out
- **Sprinkles:** they fall with gravity (`easeInQuad`), tumble as they fall and bounce once when they land.
- **Cherry:** it appears with `easeOutBack` 1.3 and drops using `bounces()` (2 bounces, decay 0.34). It squashes on impact and wobbles until still.
- **Knife:** it pops in, winds up before each plunge and stabs (`easeInCubic`). It saws along the cut (back and forth with a small bounce) with the blade tilting, then withdraws (`easeOutCubic`).
- **Spatula:** it slides in with `easeOutCubic`.
- **Lift:** it starts from zero speed at the ground and overshoots softly at the top. The old `easeOutBack` made the slice slam back into its hole on release.
- **Carry:**
  - It uses `easeInOutCubic`.
  - The slice tilts about its own centre: it leans during the lift, then leans back and forward during the carry. The clipping planes, cake walls and spatula follow that rotation.
  - While held, the slice hovers with a gentle bob and roll.
- **Exact rest state:** the position used to end 4e-16 off, which left the moved clipping planes active; it is now restored exactly.

### Green (`AnimGreen`, new `Pollen`)
- Growth now runs on `Timeline` (6 s to grow, 3 s to wither, response 3), so it starts and stops smoothly.
- During the 1 s delay before withering it slows to a stop (`hold`) instead of freezing abruptly.
- New: about 70 twinkling pollen motes, drawn as one `InstancedMesh`, fade in as the vegetation grows.
- The parking and vegetation logic is unchanged.

### Blue (`WaterEffect`, `Whale`)
- The water front runs on `Timeline` (3 s in, 2.4 s out) and arrives as a surge (`easeOutQuad`).
- The whale's 2.5× speed-up as it leaves is damped (rate 3) instead of snapping.

## Checks run

**Animator** (headless Chrome on the dev server, `/?color=multi`; it injected a probe route only, with no source changes):

- **Motion:**
  - The render loop was stopped and the animations stepped at a fixed 1/60 s.
  - Every frame logged the eased values (positions, scales, progress), with contact sheets at many timestamps per colour.
  - At reversals, progress accelerates by at most 6–10/s².
  - The remaining spikes are intentional: the pops that scale from 0, the hop landings and the end of the implosion ✅
- **Rapid clicks:** 3 clicks in 0.6 s with all six colours running at once. On-off-on ends at 1 for every colour, and off-on-off ends at 0 for every colour ✅
- **Release, full and mid-way:** each colour returns exactly to its starting state ✅
  - red: the UFOs are hidden and the scan is off
  - black: the original materials are back, and the walls and the batch are hidden
  - pink: the position, rotation (quaternion) and original clipping planes are back
  - orange: the monster is hidden and the colours equal the originals
  - green: growth is 0
  - blue: progress is 0
- **Swap test (black ↔ pink):** both effects followed their colour into the other section and restored afterwards. `Stations.js` was reverted and is byte-identical (same sha256 before and after) ✅
- **Dispose:**
  - In `/?color=multi`, `renderer.info.memory` showed 28 geometries and 4 textures before any animation ran, and 25 and 4 after a full run plus disposing all six.
  - On `models-preview.html`, "dispose all" returns to the same 2 / 3 baseline as the original models ✅
- **Performance (CPU only):** with all six running, the CPU update takes a median of 2.3 ms while ramping and 1.1 ms while held, with 225 draw calls. The GPU could not be measured because headless Chrome here only has SwiftShader ⚠️
- **Console and Firebase:** no console errors. Multi mode requests no `StationSync` or Firebase file ✅
- **Build:** `npm run build` passes, and Firebase code is only in `StationSync-Dv5ijysD.js` ✅
- **Comments:** `grep -rnE '//|/\*' src/*.js src/anims` is empty ✅
- **Preview page:** `models-preview.html` works. Its only console error is the browser's `favicon.ico` 404, which was there before ✅
- **Untouched files:** `package.json`, `public/` and `src/Test/` code are unchanged ✅
- **Dev server:** the Vite server on port 5199 was stopped after the checks, and the port is confirmed free ✅

**Re-checked by the coordinating session:**
- the file list and `git diff --stat`
- `npm run build` passes
- the comment grep is empty
- no `elapsed` is left in `src/*.js` or `src/anims`

## Open items
1. **Real GPU frame rate unproven:** no dropped frames has not been shown on real hardware, because only CPU time was measured.
2. **Green, one frame:** when the parking lands, one frame spikes the CPU to about 16–17 ms. The cause is the existing `Vegetation.blast` and the loop that recolours crushed plants, not this pass. At 60 fps that may drop a single frame. It was left as is.
3. **Orange, worst frame:** during the spread the worst frame is about 9 ms. The tentacle `TubeGeometry` is still rebuilt every frame, as before, which likely triggers garbage collection.
4. **Durations:** these are the Animator's judgement: 5–9 s in and 3.6–6 s out. Releases are a little quicker than presses, which keeps toggling snappy.
5. **Still untested:** normal mode with live Firebase. In the swapped layout the pink slice still leaves near the right edge of the screen (backlog from anim-06/07).
6. **Black glow on top:** the glow is drawn without a depth test, so it can show over a peak in front of the hole. It is soft and looks fine in both layouts.

## Commit
Not committed by the agents; the user commits and pushes.
