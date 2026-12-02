# TableModel — the mountain table

`src/App.js` adds the group from `src/TableModel.js` to the scene as the mountain's floor.

## How the alignment works

- MountainModel fits the original 7770.48-unit mountain width to 8.6 scene units.
  Blender uses the same mountain at scale 0.001, so the matching table scale is
  `8.6 / 7770.48 * 1000`. The GLB also retains the table node's own scale.
- The Blender mountain base sits at y = −0.2. The default table offset is
  `0.2 * scale`, which aligns that level with the app mountain's base at y = 0.
- The table and mountain both rotate by −π/2 around Y.

## Options

| Option | Default | Role |
| --- | --- | --- |
| `file` | `src/3D_Models/Table-baked.glb` | Table GLB |
| `texture` | `src/3D_Models/Textures/Metal_Table_Combined_Texture.png` | Baked colour atlas |
| `uvChannel` | `1` | Bake UV set, exported as `TEXCOORD_1` and loaded as `uv1` |
| `scale` | `8.6 / 7770.48 * 1000` | Uniform group scale |
| `x`, `z` | `0` | Horizontal offsets |
| `y` | `0.2 * scale` | Vertical offset |
| `rotation` | `-Math.PI / 2` | Y rotation in radians |

## Baked texture

Place the PNG at `src/3D_Models/Textures/Metal_Table_Combined_Texture.png`. The model uses one
shared unlit material with the atlas. If the PNG fails to load, the model keeps
its GLB materials and logs the expected URL once.

## Refresh the GLB

Save the new Blender export as `src/3D_Models/Table.glb` and run the script from
`WonderRooms-Template`.

```sh
node scripts/slim-table.mjs
```

The script extracts the `Table.001` subtree and writes `src/3D_Models/Table-baked.glb`.
The original export is ignored by Git.

## Placement tool

Open the scene with `?debugTable=1` (or `?color=multi&debugTable=1` for local multi-colour mode).

- Drag an exposed part of the table to move it horizontally. Hold Shift when starting the drag to adjust height.
- Alt-scroll over the table to scale it around its origin. Add Shift for finer steps.
- Use G to translate, S to scale uniformly, R to rotate around Y, and H to hide or show the gizmo.
- The Table placement panel shows live X, Y, Z, scale and Y rotation in degrees. Enable 90° snapping for quarter turns. Use Mountain visible and Mountain ghost to inspect the opening.

Click **Copy values** to copy the placement and print it in the browser console. Paste the object into `new TableModel({...})` in `src/App.js`. The copied values are rounded to four decimals and use radians for rotation.

The tool saves placement on this browser and origin under the localStorage key `wonderrooms.tableDebug`. Reloading with the debug flag restores it. Opening the scene without the flag uses the code defaults. **Reset to code defaults** restores the constructor values and clears the saved placement.
