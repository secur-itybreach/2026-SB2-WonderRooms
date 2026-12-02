# Ticket cake-04: feel and look pass (Animator)

## What was built
Only `src/anims/pink/**` changed (Motion.js, App.js, Stations.js, Button3D.js and the package files are untouched).
- `Icing.js` (rewritten): `new Icing({ sectionTop, bounds, heightAt })` + `setCut({ cutY, center, direction })`.
  - **Thick icing:** a raised lip at the front (bump-mapped relief, thickness 0.03, 2× lip bulge) and a darker band just below the front while pouring.
  - Stronger gloss (roughness 0.16), plus a few longer drips (extra low-frequency noise in the front).
  - **Side drips:** on the outer vertical faces, read from a 256×256 half-float terrain height texture (disposed in `dispose()`). They appear only under iced columns, run 0.08 to ~0.5 below the rim and grow with the pour. Otherwise the cake-03 face-normal mask keeps the sides clean.
  - `uIcingTop = sectionTop + 0.04`, so the pour starts at the peak at once.
  - **Cut seam:** a light sponge-coloured line (slightly emissive) on the outer vertical faces at `cutY`. It grows with the knife (`uCutReach`), stays during insert and fades over the lift (`uCutLine`). It is driven by progress only, so it reverses.
- `CakeCap.js` (rewritten): `CakeCap(bounds, heightAt, cutY, steps)`. A clean cross-section replaces the pink smear: crumb texture with a crisp pink icing rim 0.04 wide along the terrain edge (constant width from the horizontal reach, anti-aliased with `fwidth`). The same material is used on the top cap and the slice underside. A filling line was tried and dropped: on a flat cross-section it read as a stray contour stripe. The walls keep their filling stripes.
- `AnimPink.js`:
  - Wired to the new APIs (`setCut`, `uCutLine`/`uCutReach`). Pour easing is `easeOutQuad`.
  - **Sprinkles only spawn where `heightAt > cutY + SPRINKLE_CLEARANCE (0.03)`** (24 retries), which fixes the sprinkles floating over the valley.
  - `CAP_STEPS` 96 → 160, `TOP_BAND` 0.12 → 0.06. New `horizontalCutOutside`, shared by the knife and the seam.
  - **Unchanged:** `CUT_RATIO 0.36` (cutY 0.6346), `CUT_MARGIN` and the floor clamp, the no-knife return (`KNIFE_RESPONSE 20`).

## Timeline (`DURATION_IN` 12 → 12.6 s, `DURATION_OUT` 7 → 7.5 s)
| Phase | cake-03 (s) | cake-04 (s) |
|---|---|---|
| Icing | 0–1.92 | 0–2.4 |
| Sprinkles | 1.2–3.48 | 2.0–4.2 |
| Cherry | 3.03–4.74 | 3.7–5.4 |
| Vertical cuts | 4.47–7.35 | 5.1–7.9 |
| Horizontal cut | 7.35–8.85 | 7.9–9.5 |
| Insert | 8.85–9.78 | 9.5–10.4 |
| Lift | 9.78–10.86 | 10.4–11.5 |
| Carry | 10.5– | 11.1– |
| Hold | 11.37– | 11.95– |

Reverse order from held: knife gone (p 0.997) → slice set down 0.82 → spatula out / faces gone 0.75 → cherry 0.29 → sprinkles 0.15 → icing 0.

## Checks run
Animator (headless Chrome, port 5220, fixed 1/15 s steps, default camera) and Manager (`npm run build`, review):
- ✅ `?color=pink` and `?color=multi`: nothing goes through the table (tableTop 0.5281). Spatula min Y **0.5581** (unchanged), knife min Y **0.5873**, blade/slice gap min/max −6.7e-10 (= 0).
- ✅ Forward run complete. The held state looks right: iced slice top and sides, crumb cap with pink rim, base with crumb cap and striped walls. Hold-phase min Y 2.09.
- ✅ Releases at p 0.1 (icing), 0.3, 0.5 (cuts), 0.7 (horizontal cut), 0.88 (mid-lift), 0.95 (mid-carry) and from held, plus 10 rapid toggles: 0 knife-on-return violations, 0 jumps, clean end states. Pink idle pixel diff after vs before is 0 px; the 6 patched materials are restored.
- ✅ Multi with black and orange: no interference, pink measurements identical. The multi idle diff showed 71k px inside the orange anim's area, the same pattern as cake-03 (72k/74k, 0 on a rerun). It is not caused by pink: pink-only runs are 0 px.
- ✅ `npm run build` passes (Manager re-run, temporary firebase stub removed). 0 console/page errors. No comments or debug code in `src/anims/pink/**` (grep). Dev server stopped, ports 5210/5220/5230 free, the user's 5250 untouched.
- Incident: during cake-04 the Animator briefly left a green debug colour in `Icing.js`, which showed on the user's live 5250 (it serves this tree). It was removed (file byte-identical to the pre-debug version, confirmed by Manager grep). The rule now: debug visuals only in a scratch copy or behind a URL flag.
- Screenshots: `cake-04-pink-pour-a.png` (pour, thick front, drips), `cake-04-pink-pour-done.png` (side drips), `cake-04-pink-hcut-b.png` (horizontal cut + seam), `cake-04-pink-lift.png`, `cake-04-pink-held.png` (crumb cap with rim), `cake-04-multi-held-full.png`.

## Deviations / open questions
- The cut seam is fine-grained: readable but subtle at the default camera. To make it wider, change the 0.012/0.02 smoothstep and the 0.6 emissive in `Icing.js`.
- Side drips are on the outer faces only (not on the inner cut walls).
- The cap filling line was dropped (see above). The walls keep their filling.
- `Icing` and `CakeCap` constructor signatures changed (internal to the pink anim; no other callers).

## Commit
None (the user reviews the working tree first).

## Follow-up (Architect, user request)
The cut seam line on the horizontal cut was removed: the `uCut*` uniforms, `Icing.setCut`, the seam and emissive shader chunks, and their wiring in `AnimPink.decorate`. The knife motion is unchanged. `npm run build` passes.
