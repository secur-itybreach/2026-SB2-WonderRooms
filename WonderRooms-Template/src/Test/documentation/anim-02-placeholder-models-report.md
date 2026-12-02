# anim-02: placeholder 3D models
## What was built
- `src/anims/red/Ufo.js`: lathe saucer, dome, ring of emissive lights, `.beam` cone. `setBeam`, `setBeamLength`, `setLights`.
- `src/anims/black/BlackHole.js`: black sphere, additive accretion disc (CanvasTexture), camera-facing glow plane. `setSize`, `setSpin`.
- `src/anims/pink/Knife.js`: extruded bevelled blade and handle, origin at the tip, pointing -Y.
- `src/anims/pink/Cherry.js`: glossy sphere with a tube stem, origin at the sphere bottom.
- `src/anims/pink/CakeLayers.js`: stacked sponge and icing slabs. `{ width, height, depth, layers }`, `setSize`.
- `src/anims/orange/Monster.js`: noisy squashed body, eyes with pupils, tentacles. `setReveal`, `setSpread`, `lookAt`, `setWobble`.
- `src/anims/models-preview.html` and `models-preview.js`: dev-only page with OrbitControls and a lil-gui slider per setter.
## How it works
Each model is a class with `.group` and `dispose()`, with no timers or state. The worker deviated in two places: the BlackHole glow is a camera-facing plane, not a `Sprite`, because sprites share one geometry and that would break the dispose check. The UFO beam and the glow don't cast shadows. `Monster.setSpread` rewrites existing buffers, so it is safe to call every frame.
## Checks run
- `npm run build`: passes ✅
- Dev server (existing Vite on :5173): the preview page, preview script and all 6 model modules return 200 ✅
- No comments in the new files ✅
- Only `src/anims/<colour>/` and the preview page were added ✅ (`.gitignore` was already modified, not by this ticket)
- All 6 models expose the specified API ✅
- Setters live in the preview with no console errors, and no leftover geometries after dispose: not verified by me. The worker reports it checked this ⚠️ (needs a visual check by the user)
## Deviations / open questions
- Glow plane instead of Sprite, and no shadows on see-through effects (see above).
- Visual quality of the placeholders is for the user to judge on `/src/anims/models-preview.html`.
## Commit
Not committed (pending approval).
