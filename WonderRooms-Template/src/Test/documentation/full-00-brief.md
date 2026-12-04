# Full_Table — brief (2026-12-04)

Worktree: `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/Full_Table` (branch `Full_Table`, from main `cc5d650` + the user's uncommitted main work copied in). App: `WonderRooms-Template/`.

## Goal
Replace the table with the user's new all-in-one export `src/3D_Models/NewLighting/FullRedTableFinal.glb` (table, panels, screws, LED plates, button holders **and the six buttons**) and give every piece its own baked texture from `src/3D_Models/NewLighting/Image_textures/Table/**`.

## Facts (measured by the Architect)
- 32 mesh nodes, one primitive each, **no materials, no images**, and **only `TEXCOORD_0`** on every mesh. So every bake reads uv channel **0** (not 1 like today's `TableModel`).
- Node names (exact): `RedTable`, `Corner1-3`, `DiagonalPannel1-4`, `LED_PLATE`, `LED_PLATE-2`, `LED_PLATE-3`, `LED_PLATE-4`, `ButtonHolder1-6`, `Screw1-8`, `BlueButton`, `GreenButton`, `OrangeButton`, `PinkButton`, `RedButton`, `WhiteButton`. Empty nodes without a mesh (`Cylinder.028`, `ReflectivePannels.001/.004`, `Table.007/.008`) are ignored.
- Textures are PNGs whose file name = node name, spread over sub-folders (`Buttons/`, `ButtonHolder/`, `DiagonalPanels/`, `Screws/`, `TopPannels/`, plus `RedTable.png` at the root). Match **by normalised name** (lower-case, keep only `a-z0-9`), because `TopPannels/LED__PLATE4.png` must match node `LED_PLATE-4`. Find them with Vite `import.meta.glob(".../Table/**/*.png", { eager: true, query: "?url", import: "default" })` so new files are picked up without code changes.
- **No texture exists for** `Corner1`, `Corner2`, `Corner3` and `WhiteButton`. Those get a plain fallback material (keep the colour a named constant) and **one** `console.warn` listing all untextured meshes. Do not invent mappings.
- Textures: `colorSpace = SRGBColorSpace`, `flipY = false`, `channel = 0`, anisotropy 8. One material per texture (cached by texture).
- The GLB is in the same Blender space as the old separate button GLBs (`src/3D_Models/Buttons/Button_*.glb`): BlueButton/PinkButton/WhiteButton are thin along **z** at z ≈ −4.3…−4.97, Green/Orange/Red are thin along **x** at x ≈ 5.11…5.71. The old table node had a 1.094 node scale; the new `RedTable` has none. Keep the `TableModel` placement values in `App.js` unchanged; the user will check the placement visually (the `?debugTable=1` tool exists if it needs adjusting).

## User decisions / Architect decisions
- **Lit / unlit stays as it is today** (`?lighting=0` → `MeshBasicMaterial`, toneMapped false, no shadows; default → `MeshStandardMaterial`, roughness option, shadows on). `TableModel.setLit()` keeps working.
- **Buttons come from the table GLB now**, not from `Button_<Name>.glb`. Station → node: orange → `OrangeButton`, red → `RedButton`, green → `GreenButton`, black → `WhiteButton`, blue → `BlueButton`, pink → `PinkButton`. `TableButton` gets its mesh from the loaded table (e.g. `await table.ready` then `table.getPart(name)`), uses that mesh's baked map in its own material, and keeps **the same behaviour**: toggle, press along the thin axis towards the table centre (derived from the bounding box, no hardcoded per-button numbers), damped glow, hover colour, pointer cursor, click = pointerdown+pointerup on the same button, the same `EventTarget` API (`"button-click"` `{ button, mode, active }`, `.mode`, `.active`, `.update()`, `.dispose()`). Raycast against that mesh only; not clickable before the table is loaded.
- Ownership: `TableModel` owns and disposes all geometries and its materials; `TableButton` disposes only its own material. Nothing is disposed twice.
- `Stations.sectionBounds()` returns exactly the same bounds as today.
- The `?uvdebug` menu in `TableModel.js` (Architect's debug tool, URL flag only) must keep working for the new model: menu toggles every table piece between "random UV grid" and its baked texture, plus the lighting checkbox. The uv-channel select can go (everything is channel 0). Buttons should follow the toggle too if it stays simple; otherwise say so in the report.
- The old `Button_*.glb` loading code goes; **do not delete any asset files** (GLBs/PNGs stay on disk). The old `Image_textures/Button/` path is no longer used.
- Update `src/Test/documentation/table-model.md` to describe the new file, the name→texture rule and the fallback.

## Rules (everyone)
- **No visual checks by agents.** No headless browser, no puppeteer, no screenshots, no Orca browser. The user does every visual check. Your checks are: `npm run build` passes, and a code review of the diff. If you can't decide something visually, pick a sensible value, say so in your report, and move on.
- **Never commit, push, stash, merge or checkout.** The user reviews the working tree.
- Ports: Manager `--port 5210`, Animator `--port 5220`, Programmer `--port 5230`. Never touch 5250 or any server you didn't start. Normally you don't need a dev server at all. **Before reporting done, stop any `npm run dev` / Vite server you started and confirm the port is free** (`ss -ltnp | grep 52`). Exception: at the very end, the Manager leaves one server on 5210 for the user, started with `npm run dev -- --port 5210 --host`.
- ES classes, **no code comments** in `src/*.js` and `src/anims/**` (remove the comments in the current debug code too). `App.js` holds no logic.
- Don't touch `src/anims/**` or `MountainModel.js`.
- `config/firebaseConfig.js` is present (copied, gitignored). Don't edit it or commit it.
- Report template: `00-plan.md` ("Phase report template"); name it `full-0N-…-report.md`.

## Team
See `full-team.md`.
