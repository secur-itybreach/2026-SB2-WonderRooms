# new-02 — Buoy model (3D agent)
## What was built
- `src/anims/blue/assets/buoy.glb` — classic navigation buoy, 35.3 KB, 430 tris, 5 meshes/materials: `BuoyBody`, `BuoyStripe`, `BuoyMast`, `BuoyTop`, `BuoyLamp`.
- `src/Test/tools/make-buoy.mjs` — Node generator (three + GLTFExporter, FileReader polyfill inside the script). Regenerate: `node src/Test/tools/make-buoy.mjs` from `WonderRooms-Template/`.
## How it works
- Y up, origin at waterline centre. BBox min (-0.4755, -0.704, -0.5), max (0.4755, 1.496, 0.5) → 0.951 × 2.2 × 1.0.
- **Waterline ratio 0.32** (share of height below y=0). Code should compute `-bbox.min.y / height` so a replacement model works.
- Collision radius ≈ 0.5 × scale (float ring at waterline).
- Flat shading baked (non-indexed, per-face normals), flat colours, no textures (same approach as `bateau.glb`).
- `BuoyLamp` emissive #ff2a1a ×1.5 (KHR_materials_emissive_strength); clone material per buoy for out-of-phase blinking.
## Checks run
- Round-trip `GLTFLoader.parse` in Node (agent): names/bbox/tris as above ✅
- Diff scope: only the two new files (+ agent notes file in documentation) ✅ No edits to tracked files ✅
- `npm run build` (Manager): passes, only the existing >500 kB chunk warning ✅
- No dev server on 52xx ✅. No commits ✅. No visual check (per rules).
## Deviations / open questions
- Agent also wrote `new-02-buoy-model-notes.md` (detail notes, requested by the Architect's launch prompt). Kept.
- Look/proportions unverified visually: user to judge once Blue places the buoys.
## Commit
- (after approval)
