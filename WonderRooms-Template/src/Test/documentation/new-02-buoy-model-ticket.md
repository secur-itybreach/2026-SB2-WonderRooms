# new-02 — Buoy model (3D agent)

Read `new-00-brief.md` first. Output: `src/anims/blue/assets/buoy.glb` + generator `src/Test/tools/make-buoy.mjs` (so it can be regenerated). Nothing else.

## What
A **classic navigation buoy**, low-poly / faceted in the spirit of the boat (`src/anims/blue/assets/bateau.glb`; inspect its materials/vertex colours with a small node script to match the style, don't render it). It is used 3× in the water section; the user may later replace it with a Blender model, so keep it a clean, normal GLB.
- Body: a floating can/cone hull with **red and white horizontal stripes**, a short mast/lattice on top, and a small **top marker** (e.g. a red cone or can). Optionally a tiny lamp at the top as its own material named `BuoyLamp` (emissive red) so the animation can blink it.
- Proportions: roughly 1 : 2.2 (width : total height). The underwater part is a short skirt/counterweight.
- Pivot / axes: **Y up**, origin at the centre of the **waterline** (y = 0 where the water surface should sit, ~30–35 % of the total height from the bottom). Real-world-ish size doesn't matter (code normalises by bounding box), but write the waterline height ratio in the report.
- Materials: `MeshStandardMaterial`s with flat colours (red ~#d22a2a, white ~#f2f2ee, dark grey metal), flat shading looks (split normals), sensible roughness. One mesh per material is fine, named `BuoyBody`, `BuoyStripe`, `BuoyMast`, `BuoyTop`, `BuoyLamp`. Keep it light (< 3k triangles, < 100 KB).
- Build with three.js in Node (`three` is already a dependency; `GLTFExporter` with `binary: true`; you may need small polyfills such as `FileReader`/`Blob` in Node, keep them inside the script). Run it with `node src/Test/tools/make-buoy.mjs` from `WonderRooms-Template/`.

## Checks (no visual checks)
- Load the GLB back with `GLTFLoader.parse` in Node and print: node/mesh/material names, bounding box, triangle count, file size. Put that in your report.
- `npm run build` passes. No dev server left. No commits.
- Tell the Manager when done.
