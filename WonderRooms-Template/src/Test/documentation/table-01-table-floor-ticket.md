# table-01: the Table GLB becomes the floor

The ticket comes from the user and is passed on by the Architect. Work in the main checkout (`main`, `WonderRooms-Template/`). **Do not commit or push.**

The user's words: "I added a new glb file called Table. I want you to add it and use it as the "floor" for our mountain. So I want the mountain to sit inside of the table. Have it be a js class. Try to adjust the scale so it fits good I can modify the scale to my liking from there. I have the image texture of this model with everything baked so just call for an image texture and I will add it in later."

## What the Architect found in `src/3D_Models/Table.glb` (137 MB, Blender export)
- Two embedded `metal-normal` PNGs take about 77 MB each. A copy of the mountain (`Mountain` node, scale 0.001) takes 20 MB.
- **`Table.001` (scale 1.0943) → child `Table.002`** is the joined table: one mesh, 5 primitives, about 0.4 MB.
  - It is the only mesh with `TEXCOORD_1`.
  - `TEXCOORD_1` stays inside 0..1 and is the bake atlas. `TEXCOORD_0` goes beyond 0..1.
- The other root nodes are not needed: the `Table` group (the un-joined original), the root `Cylinder.0xx` button caps and rings, `Plane*` (reflectors), `Sphere` and `Mountain`.
- The `Mountain` node in Blender gives the alignment:
  - The app's `public/moutain-test.glb` has the same bounds: x ±3885.24, y -200..2788.84, z ±3236.70.
  - In Blender it sits at scale 0.001, centred at x = z = 0, with its base at y = -0.2.
  - Blender units are 1:1 with the table.
- The file is above GitHub's 100 MB file limit, so it must never be committed.

## Goal
### 1. `scripts/slim-table.mjs` (Node, no new dependencies)
- It reads `src/3D_Models/Table.glb` and writes `src/3D_Models/Table-baked.glb`.
- The output keeps only the `Table.001` subtree, with its scale, the `Table.002` mesh and its 5 primitives.
- It also keeps the materials those primitives use. Strip their texture references and drop every image, texture and sampler.
- It rebuilds the BIN chunk so that only the referenced bufferViews remain, re-indexes everything and keeps 4-byte alignment.
- Run it once. The output should be under 1 MB. Check that `GLTFLoader` (via a node or browser check) loads it with 5 primitives and that `TEXCOORD_1` → `uv1` is present.
- Pattern to follow: `scripts/export-section.mjs`.

### 2. `src/TableModel.js`: an ES class in the style of `MountainModel.js`
```js
new TableModel({
  file = new URL("./3D_Models/Table-baked.glb", import.meta.url).href,
  texture = new URL("./3D_Models/Textures/Table_Baked.png", import.meta.url).href,
  uvChannel = 1,
  scale = 8.6 / 7770.48 * 1000,   // = MountainModel width / Blender mountain width → table matches the mountain exactly
  x = 0, z = 0,
  y = 0.2 * scale,                // Blender mountain base is at -0.2, MountainModel puts its base at y = 0
  rotation = -Math.PI / 2,        // same rotation MountainModel applies
})
```
- `group`: one `THREE.Group` carrying `scale`, `rotation` and `position`. The loaded `gltf.scene` goes in unchanged, so the node's own 1.0943 scale still applies.
- The user's controls are `scale`, `x`, `y`, `z` and `rotation`. Keep the defaults readable at the top of the file. If `y` is not passed, derive it from `scale`.
- **Baked texture:**
  - Load `texture` with `TextureLoader`, using `colorSpace = SRGBColorSpace`, `flipY = false`, `channel = uvChannel` and anisotropy 8.
  - Replace every material on the table with **one shared `MeshBasicMaterial({ map })`**. The lighting is baked, so the scene lights must not light it a second time.
  - **The PNG does not exist yet.** Create the folder `src/3D_Models/Textures/` with a `.gitkeep` and do not add the image.
  - Handle a failed load without breaking the app: keep the GLB's own materials and `console.warn` once with the expected path.
  - Vite must not fail at build time because the file is missing. Verify this with `npm run build`. If `new URL(...)` breaks the build for a missing asset, use a string path under `public/` instead and say so in the report.
- `ready` promise, `disposed` guard, and `dispose()` releasing the geometries, materials and texture, exactly as `MountainModel` does.
- No code comments (team rule). The two comments in the snippet above are only explanations for this ticket.

### 3. `src/App.js`
- Replace `Floor` with `TableModel`: `scene.add(table.group)`, and add `table.dispose()` in the dispose chain.
- `Stations` still needs `thickness`, so pass the old value `0.26` (or expose `thickness` on `TableModel`). Do not change `Stations.js`.
- Leave `Floor.js` and `FloorTexture.js` on disk, unused. The user decides whether to delete them.
- App keeps no logic.

### 4. Root `.gitignore` → add `src/3D_Models/Table.glb`
Do this in `WonderRooms-Template/.gitignore`. Keep `Table-baked.glb` tracked.

### 5. Docs: `src/Test/documentation/table-model.md`
Use the same style as `section-gobo.md`. Cover:
- the options table
- how the default scale and y are derived
- the texture path the user must fill
- `uvChannel`
- how to re-run `slim-table.mjs` after a new Blender export

## Checks (Manager)
- `npm run build` passes.
- The size of `Table-baked.glb` is reported.
- `npm run dev` and `curl` of `/src/TableModel.js` and the GLB URL both return 200.
- A visual check, if the Orca browser is available: screenshot `/?color=multi` and confirm the mountain sits inside the table opening.
  - Report the world-space table bounding box, its top y and the mountain bounding box, so the Architect can confirm the fit numerically.
- **Report, but do not fix:**
  - whether the `Stations` buttons (x = ±5.6, y ≈ 0) end up buried in the table body
  - whether `SectionGobo`, the shadows or any colour animation now looks wrong because the floor changed
- **Before reporting, stop every `npm run dev` / Vite server you started and confirm the port is free.**

## Out of scope
Moving the buttons, re-texturing the mountain, deleting files, and committing.
