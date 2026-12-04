# TableModel — the mountain table

`src/App.js` adds the group from `src/TableModel.js` to the scene as the mountain's floor.
The default model is `src/3D_Models/NewLighting/FullRedTableFinal.glb`. It includes the table,
panels, LED plates, button holders, screws and six station buttons.

## Options

| Option | Default | Role |
| --- | --- | --- |
| `file` | `./3D_Models/NewLighting/FullRedTableFinal.glb` | Table GLB |
| `lit` | `true` | Scene lighting and shadows. Use `?lighting=0` for the unlit bake. |
| `roughness` | `0.75` | Roughness for lit table materials |
| `scale` | `7.6 / 7770.48 * 1000` | Uniform group scale |
| `x`, `z` | `0` | Horizontal offsets |
| `y` | `0.2 * scale` | Vertical offset |
| `rotation` | `-Math.PI / 2` | Y rotation in radians |

`src/App.js` supplies the scene's placement values. After `await table.ready`,
`table.getPart(name)` returns the mesh for that exact node name, or `null`.

## Baked textures

Vite discovers PNGs recursively under `src/3D_Models/NewLighting/Image_textures/Table/`.
Matching ignores case and keeps only the letters `a–z` and digits `0–9` in each mesh name
and PNG basename. For example, `TopPannels/LED__PLATE4.png` matches `LED_PLATE-4`.

Each baked map uses `TEXCOORD_0`, sRGB color, `flipY = false`, and anisotropy 8.
Meshes without a usable map use a solid fallback color and appear in one console warning.
The current export has four untextured meshes, `Corner1`, `Corner2`, `Corner3`, and `WhiteButton`.

Station buttons use the meshes from the table and share their maps with the table materials.
The black station uses `WhiteButton`. Add `?uvdebug` to switch all parts between a random
UV grid and their baked appearance and to toggle lighting.

## Placement tool

Open the scene with `?debugTable=1` (or `?color=multi&debugTable=1` for local multi-colour mode).

- Drag an exposed part of the table to move it horizontally. Hold Shift when starting the drag to adjust height.
- Alt-scroll over the table to scale it around its origin. Add Shift for finer steps.
- Use G to translate, S to scale uniformly, R to rotate around Y, and H to hide or show the gizmo.
- The Table placement panel shows live X, Y, Z, scale and Y rotation in degrees. Enable 90° snapping for quarter turns. Use Mountain visible and Mountain ghost to inspect the opening.

Click **Copy values** to copy the placement and print it in the browser console. Paste the object into `new TableModel({...})` in `src/App.js`. The copied values are rounded to four decimals and use radians for rotation.

The tool saves placement on this browser and origin under the localStorage key `wonderrooms.tableDebug`. Reloading with the debug flag restores it. Opening the scene without the flag uses the code defaults. **Reset to code defaults** restores the constructor values and clears the saved placement.
