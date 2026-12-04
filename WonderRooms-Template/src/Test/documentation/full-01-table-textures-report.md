# Phase 1 — Full table textures and integrated buttons

## What was built

- `src/TableModel.js` loads `FullRedTableFinal.glb`, matches per-mesh bakes, and manages the materials, textures, geometries and UV debug controls.
- `src/TableButton.js` animates and raycasts the mesh supplied by the table, with button-owned glow and hover materials.
- `src/Stations.js` binds the six stations to their GLB node names. The black station uses `WhiteButton`. Section bounds stay the same.
- `src/Test/documentation/table-model.md` documents the export, texture lookup, fallback and debug controls.

## How it works

After `table.ready`, `getPart(name)` retrieves the mesh by its exact GLB node name. Bakes use UV channel 0. The table caches a lit and unlit material pair per texture. Buttons share the maps and follow both UV debug controls. Disposing a button restores its mesh's rest position and table material and releases the button materials.

### Texture mapping

Paths are relative to `src/3D_Models/NewLighting/Image_textures/Table/`. Numbered ranges map by matching number.

| PNG path | Mesh |
| --- | --- |
| `RedTable.png` | `RedTable` |
| `ButtonHolder/ButtonHolder{1–6}.png` | `ButtonHolder1` through `ButtonHolder6` |
| `Buttons/BlueButton.png` | `BlueButton` |
| `Buttons/GreenButton.png` | `GreenButton` |
| `Buttons/OrangeButton.png` | `OrangeButton` |
| `Buttons/PinkButton.png` | `PinkButton` |
| `Buttons/RedButton.png` | `RedButton` |
| `DiagonalPanels/DiagonalPannel{1–4}.png` | `DiagonalPannel1` through `DiagonalPannel4` |
| `Screws/Screw{1–8}.png` | `Screw1` through `Screw8` |
| `TopPannels/LED_PLATE.png` | `LED_PLATE` |
| `TopPannels/LED_PLATE-2.png` | `LED_PLATE-2` |
| `TopPannels/LED_PLATE-3.png` | `LED_PLATE-3` |
| `TopPannels/LED__PLATE4.png` | `LED_PLATE-4` |

The fallback applies to `Corner1`, `Corner2`, `Corner3`, and `WhiteButton`. A single warning lists them.

## Checks run

- `npm run build` passed with Vite's chunk-size warning.
- A Node check with GLTFLoader matched all 28 PNGs to distinct mesh nodes and verified that all 32 mesh nodes have UV channel 0.
- Diff review and `git diff --check` passed. Port 5230 had no listener and no dev server was started.

## Judgement calls and open questions

- The plain fallback uses the black station's base color, `#14161b`.
- The press direction points from the button's bounds toward the table-group origin on the thinnest axis. The export's tabletop bounds are centered on that origin horizontally. Press depth remains 35% of that axis's thickness.
- Placement and appearance await the user's visual check.

## Commit

The changes are in the working tree for review.

## Manager review (Manager_Table)

- Ran `npm run build` again: ✅ it passes. The only warning is the chunk size, which was already there. No 52xx dev ports are listening.
- Reviewed `TableModel.js`, `TableButton.js` and `Stations.js`. No comments, and `import.meta.glob` uses normalised names. A cached lit/unlit pair is made per map, and one `console.warn` lists the untextured meshes. `getPart` and `setPartMaterials` hand buttons their own material overrides, and these follow the grid/baked toggle and `setLit`. Disposal never happens twice: a button disposes only its 2 materials and restores the table's material. The table disposes geometries, its own materials and the maps. Raycasts hit only the mesh, and nothing can be clicked before `ready`.
- The press offset is converted from table-group space into the mesh parent's space, so it is correct even if the GLB has parent transforms. Unlit glow brightens the colour (×(1+glow)), because `MeshBasicMaterial` has no emissive.
- The diffs in `App.js`, `MountainModel.js`, `SceneConfig.js` and `anims/**` are the user's own uncommitted work from before this ticket, not the Programmer's.
- Minor: when you hover over an untextured `WhiteButton` (base colour #14161b), it gets a little lighter through `offsetHSL`, as before.
