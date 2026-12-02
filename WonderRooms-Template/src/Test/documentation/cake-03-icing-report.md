# Ticket cake-03: animated pink icing on the terrain

## What was built
- `src/anims/pink/Icing.js` (new): class `Icing(sectionTop)` holding one shared uniform set (`uIcing`, `uIcingTop = sectionTop + 0.2`, `uIcingBottom = 0.16`, `uIcingColor #ff8fc2`, `uIcingRoughness 0.3`). `patch(material, rest)` wraps `onBeforeCompile` (chaining the previous one), adds a per-material `uRest`, and sets `customProgramCacheKey` to `…|pink-icing`. `dispose()` restores the original hooks.
- `src/anims/pink/AnimPink.js`:
  - Timeline (`DURATION_IN = 12`, in seconds): icing 0–1.92 (`easeInOutSine`), sprinkles 1.20–3.48, cherry 3.03–4.74, vertical cuts 4.47–7.35, horizontal cut 7.35–8.85, insert 8.85–9.78, lift 9.78–10.86, carry 10.50–12, held sway from 11.37 (`HOLD_START`, was the literal 0.94).
  - `setupCut` patches each section material **once** (a `Map` keyed by material). A material shared by meshes with different rest matrices is cloned for those meshes (`materialOverrides`, restored and freed in `dispose`). The static-bottom clones are patched explicitly. `clipSets` is built from the same material set.

## How it works
- Vertex: rest-frame position `vIcingPosition = uRest * transformed` (mountain-group space), so the icing stays on the terrain when the slice moves.
- Fragment (after `roughnessmap_fragment`): `front = mix(top, bottom, uIcing) − drips·uIcing`, where drips is a two-octave value noise on x/z.
- Iced where `y > front`, with an edge of ±0.008. Weighted by `smoothstep(0.05, 0.5, |faceNormal.y|)`, using the **geometric face normal** from `dFdx/dFdy`. Diffuse is mixed to the icing colour and roughness lowered.
- `uIcing = 0` skips the branch, so the scene renders pixel-identical to the original.

## Checks run
- `npm run build` (temporary no-op firebase stub, removed): ✅. No comments or `console.log` in `src/anims/pink/*`: ✅.
- Animator_Cake_Anim browser check (headless Chrome, port 5220, frame-exact 1/15 s steps, `?color=pink` and `?color=multi` with black+orange playing, pixel diffs of idle frames):
  - ✅ (after fix) The icing starts on the high ground and descends with a soft wavy edge, glossy, `#ff8fc2`, pink section only. **First pass ❌:** the outer vertical faces turned pink (the +z skirt reuses up-facing top-edge vertex normals, and a `run` term put a 25% wash on +x). **Fix:** face normal from `dFdx/dFdy`, the `run` term removed, `uRestNormal`/`vIcingNormal` removed. Re-check with black/green test colours at `uIcing = 1`: skirt, +x side and slab identical to `uIcing = 0`, tops fully iced. No faceting, speckles or holes in 2× DPR close-ups.
  - ✅ Stays on the lifted slice and the static bottom (`uRest` works), with no seam at the cut beyond the cap's pink rim.
  - ✅ Sprinkles land on the icing; cherry as before.
  - ✅ Release at mid-pour 0.08, mid-sprinkles 0.2, mid-carry 0.93 and held: the icing is always last (sprinkles 0.094, cherry 0.245, faces 0.73, then `uIcing` → 0 at p = 0). End states clean. The knife never appears on the return.
  - ✅ 10 fast toggles: clean, `uIcing = 0`. 6 patched materials (3 section + 3 static bottom), 0 outside pink. Idle after vs before: **0 px** changed. One first-load capture showed a 72k px diff that did not reproduce in 2 reruns, probably an asset still loading.
  - ✅ Other sections unaffected.
  - ✅ cake-01/02 intact: cutY 0.6346, spatula min 0.5581 (= tableTop + 0.03), knife min 0.587, blade/slice gap 0.
  - ✅ No app console errors. Dev servers stopped (5220, 5230 free). The user's 5250 was untouched.
- Manager review fix: the first version patched per mesh, so a shared material could have been wrapped twice (duplicate GLSL declarations) with the wrong `uRest`. It was fixed to patch once per material. The current GLB has 3 pink meshes with distinct materials and identical rest matrices.
- Screenshots: `cake-03-pink-{idle-before,pour-start,pour-mid,pour-late,pour-done,cherry,lift,carry,held,rev-icing-receding,rev-icing-top,release-0.08,A-idle-after,sides-test-green,sides-test-black}.png`, `cake-03-multi-held-full.png`, `cake-03-recheck-{pink,multi}-*.png`.

## Deviations / open questions (cake-04, Animator)
- No drips run down the vertical sides: the `run` term was removed because the shader has no per-column top-edge height. The Animator can add real side drips in cake-04 if wanted.
- The pour reads as a descending contour line rather than poured icing. The Animator plans thickness, drip feel and stronger gloss.
- The cap swirl is still a smear (cake-04).

## Commit
None (the user reviews the working tree first).
