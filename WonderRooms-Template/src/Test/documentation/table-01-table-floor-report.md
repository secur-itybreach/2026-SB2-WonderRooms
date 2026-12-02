# table-01 report: the Table GLB becomes the floor

Status: **code done, but BLOCKED on the asset.** `src/3D_Models/Table.glb` is truncated, so `Table-baked.glb` could not be generated.

## Blocker
- The GLB header declares 174,746,280 bytes, but the file on disk is 137,232,384 bytes (mtime 13:22). The Manager verified this independently with `struct.unpack` on the header.
- The BIN chunk is cut off, so the `Table.002` buffers are not fully available.
- The Programmer's first run gave an 86,716-byte output that GLTFLoader rejected. It was deleted, and the script now throws `Table.glb is truncated: expected X bytes, found Y. Re-export it from Blender.`
- **Action for the user:** re-export or re-copy `Table.glb` (the copy was probably interrupted), then run `node scripts/slim-table.mjs` from `WonderRooms-Template/`.

## Criteria
| # | Item | State |
|---|---|---|
| 1 | `scripts/slim-table.mjs`: keeps the `Table.001` subtree, drops images/textures/samplers, rebuilds BIN with 4-byte alignment, no new deps | ✅ code. Verified by the Programmer on a synthetic 5-primitive fixture with `TEXCOORD_1`, which loaded with `uv1`. ⛔ not run on the real file (truncated). Output size: n/a |
| 2 | `src/TableModel.js`: options `file, texture, uvChannel=1, scale=8.6/7770.48*1000, x, y=0.2*scale, z, rotation=-π/2`; one `Group`; scene added unchanged | ✅ |
| 2 | Baked texture: SRGB, `flipY=false`, `channel=uvChannel`, anisotropy 8, one shared `MeshBasicMaterial`, originals disposed | ✅ |
| 2 | Missing PNG: keeps the GLB materials and warns once with the path | ✅ (`console.warn` in the TextureLoader catch) |
| 2 | `ready`, `disposed` guard, `dispose()` | ✅ same pattern as MountainModel |
| 2 | `Textures/.gitkeep`, no PNG | ✅ |
| 2 | No code comments | ✅ |
| 3 | `App.js`: Floor → TableModel, `thickness: 0.26` passed to Stations, `table.dispose()` in the chain; Floor.js and FloorTexture.js left on disk | ✅ |
| 4 | `.gitignore`: `/src/3D_Models/Table.glb` | ✅ |
| 5 | `table-model.md` docs | ✅ present |

## Checks
- `npm run build`: ✅ passes. The `new URL(...)` for the missing GLB and PNG only produces warnings, so no switch to `public/` was needed. Remaining warning: chunk > 500 kB (pre-existing).
- `npm run dev` + curl: the Programmer reports 200 for `/src/TableModel.js` and the GLB URL while the invalid output existed. The server was stopped and port 5187 is confirmed free.
- Visual check / screenshot: ⛔ not possible without valid geometry.
- Bounds (world space):
  - Table, from accessor min/max in the export JSON metadata: x −5.809..5.845, y −1.019..0.951, z −6.692..6.727. So the top is y ≈ 0.951.
  - Mountain, measured: x −3.582..3.582, y 0..3.308, z −4.300..4.300.
- Stations buttons (x = ±5.6, y ≈ 0): they fall inside the table's overall bounds, so they are **likely buried or intersecting** the table body. I can't confirm this until the geometry loads. Reported, not fixed.
- SectionGobo, shadows, colour animations: not assessable yet. Note that `MeshBasicMaterial` will not receive shadows; that is expected with baked lighting.

## Review notes
- If the GLB itself fails to load, `ready` rejects with an unhandled rejection in the console, but the rest of the app keeps running. This is acceptable as is; tell me if you want a catch.
- Dev servers on 5173–5175 were already running before this ticket (started 07:38–08:31), so they were left alone.
- Nothing committed or pushed.

## Rerun (Table_01.glb)
The user exported a clean file, `src/3D_Models/Table_01.glb` (406,736 bytes). The Architect pointed the `TableModel` default `file` at it. `slim-table.mjs` was not run (not needed).

- **GLTFLoader (node):** loads, 1 primitive, `uv1` present.
- **`npm run build`:** ✅ passes. Only warnings: the missing `Table_Baked.png` (resolved at runtime) and the pre-existing chunk size warning.
- **Dev server (port 5190):** `/`, `/src/TableModel.js` and `/src/3D_Models/Table_01.glb` all returned 200. The server was stopped and port 5190 is confirmed free. The servers on 5173–5175 predate this ticket and were not touched.
- **Screenshot `/?color=multi`:** `table-01-rerun.png` (next to this report). The table renders with its GLB materials and the mountain sits inside the table opening, centred.
- **Console:** ⚠️ not verified. Orca's `browser exec` (console) is unavailable from this SSH host ("desktop_browser_bridge_not_forwarded"). The page rendered fully, with no sign of a load failure. The user should confirm in DevTools that the only message is the missing-texture warning.

### World bounds (scale 1.10674, y 0.2213, rotation −π/2)
| | x | y | z |
|---|---|---|---|
| Table | −5.809 .. 5.845 | −1.019 .. 0.951 | −6.692 .. 6.727 |
| Mountain | −3.582 .. 3.582 | 0 .. 3.308 | −4.300 .. 4.300 |

Raycast probes straight down:
- Inner floor of the opening: **y = 0.369** (x 0..3.6 along x; z 0..4.6 along z).
- Rim: **y = 0.773** (x ≥ 4.3, z ≥ 5).
- So the mountain base (y = 0) sits **0.369 below the opening floor**. The bottom 0.37 of the mountain's side walls is hidden inside the table. In the screenshot this reads as the mountain set into the table, which looks intentional, but it does not match Blender exactly. Check that the Blender mountain base −0.2 → +0.2·scale derivation is what the user intends.

### Stations buttons (x = ±5.6, z ∈ {−2.75, 0, 2.75}, y −0.26..0)
- These positions fall inside the table footprint (x ±5.8), below the top (0.951) and above the bottom (−1.019).
- Downward rays at x = ±5.6, z = 0 hit nothing, so the buttons sit in a hollow side bay, not inside solid geometry.
- **+x side:** the buttons are visible, sticking out of the open side panel (pink, blue, black in the screenshot), but they are partly enclosed by the table frame.
- **−x side:** the buttons are not visible from the default camera. They are hidden behind the closed side panel, so **effectively buried visually**.
- Reported, not fixed (moving the buttons is out of scope).

### Other
- SectionGobo laser lines and the multi colour animation render on the mountain as before.
- The table uses its GLB materials until `Textures/Table_Baked.png` is added. Shadows on the table can't be judged until the baked `MeshBasicMaterial` is active.
- No commits.
