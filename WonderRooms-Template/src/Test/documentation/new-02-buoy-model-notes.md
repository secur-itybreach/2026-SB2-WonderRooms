# new-02 — Buoy model: 3D agent notes (2026-12-04)

## Files
- `src/anims/blue/assets/buoy.glb` (new, **35 340 bytes**)
- `src/Test/tools/make-buoy.mjs` (new generator). Regenerate from `WonderRooms-Template/` with `node src/Test/tools/make-buoy.mjs`. No other file touched.

## Structure (as loaded back with `GLTFLoader.parse` in Node)
```
Scene (Group "")
└─ Buoy (Object3D, identity transform)
   ├─ BuoyBody   mat BuoyBody   #d22a2a  rough 0.5 metal 0              170 tris  (skirt, float, red bands, deck)
   ├─ BuoyStripe mat BuoyStripe #f2f2ee  rough 0.5 metal 0               40 tris  (2 white bands)
   ├─ BuoyMast   mat BuoyMast   #3a3d42  rough 0.6 metal 0.3            156 tris  (ballast, 4-leg lattice, platform, lamp post)
   ├─ BuoyTop    mat BuoyTop    #d22a2a  rough 0.5 metal 0               16 tris  (red cone top marker)
   └─ BuoyLamp   mat BuoyLamp   #ff2a1a  emissive #ff2a1a ×1.5, rough 0.3  48 tris  (lamp at the very top)
```
- All `MeshStandardMaterial`, flat colours, no textures, no UVs, no vertex colours (same approach as `bateau.glb`: flat `baseColorFactor`, metal 0, rough 0.5).
- Flat-shaded look baked in the geometry: non-indexed triangles, per-face normals (attributes: `position`, `normal`). 10 facets around the body.
- `BuoyLamp` is its own mesh + material: blink it via `material.emissiveIntensity` (exported through `KHR_materials_emissive_strength`, loads back as 1.5). Clone the material per buoy if the three buoys should blink out of phase.
- `BuoyBody` and `BuoyTop` are separate materials with the same colour.

## Size / pivot
- Y up. Origin = centre of the waterline (y = 0 is where the water surface should sit).
- Bounding box: min `(-0.4755, -0.704, -0.5)`, max `(0.4755, 1.496, 0.5)`; size `0.951 × 2.2 × 1.0` (x is 0.951 because the 10-gon's flats face ±x).
- Width : height = 1 : 2.2.
- **Waterline ratio = 0.32** (0.704 of 2.2 below y = 0, measured from the bottom). For a replacement model, code should compute it as `-bbox.min.y / bboxHeight` rather than hardcode it, which gives the same 0.32 for this GLB.
- Max radius at the waterline (float ring, r = 0.5 between y = -0.10 and +0.10): use ~0.5 × scale as the collision radius for whale/boat avoidance.

## Totals
- **430 triangles**, **35.3 KB**, 5 meshes / 5 materials.

## Checks
- Round-trip `GLTFLoader.parse` in Node: OK (the values above come from it).
- `npm run build`: passes (only the existing >500 kB chunk warning).
- No dev server started; `ss -ltnp | grep 52` shows no Vite server. No commits.
- No visual check done (by the rules). Colours and proportions follow the ticket; the user judges the look.

## Follow-up from the user (2026-12-04), done by the 3D agent outside its scope at the user's direct request
- `src/anims/blue/Buoys.js`: `BUOY_HEIGHT` 0.22 → 0.275 (×1.25). Obstacle radius follows the scaled bbox, so avoidance scales too. GLB unchanged.
- `src/anims/blue/Whale.js`: border escape. New constants `WHALE_BORDER` (0.8 × length, trigger distance to non-swimmable water, probed in 12 directions), `WHALE_CENTER_SPREAD` (1.2 × length, respawn radius around `openWater()`), `WHALE_BORDER_REST` (4 s cooldown). Near the border the whale splashes and dives (target −1.4 × depth, no escape/breach meanwhile); once below −1.25 × depth it is moved to a fitting spot near the centre, clear of buoys and ≥ 1.5 × gap from the boat (farthest from the boat, slight centre bias), heading away from the boat, then resurfaces with the usual splash + blow. If no spot fits it surfaces in place and retries after 1 s. `hide()`/`appear()` reset the state; no new geometry/material.
- `npm run build` passes.
