# Full_Table — session and merge (2026-12-04)

The Architect ran this session. It covers the table texture investigation, the new all-in-one table export, the Full_Table team, and the merge back into `main`.

## 1. Why the old baked table was wrong (`RedTableFinal.glb`)
- The old GLB held two meshes. `Cube.002` / `Table.003` had `TEXCOORD_0` (tiling UVs, −1.8…2.9) and `TEXCOORD_1` (bake UVs, 0…1). `Cube.058` / `ReflectivePannels.003` had **only `TEXCOORD_0`**.
- `TableModel` read the bake through uv channel 1. So the reflective panels had no bake UVs and sampled garbage.
- The baked PNGs (`Image_textures/Final/TableRelitFinal*.png`) also looked broken when opened. They showed blocky hexagon artefacts, large black and empty areas, and red only in one corner. That points to a Blender bake problem: low samples, or the wrong active UV map.
- To diagnose this, a `?uvdebug` URL flag was added to `TableModel.js`. It shows a menu that switches the table between a random-colour numbered UV grid and the baked textures, with a lighting on/off checkbox.

## 2. Export convention agreed with the user
One GLB, with every piece kept as a separate object. Each object is named exactly like its baked PNG, and each uses a single UV map that holds the bake. Names avoid `.001` suffixes. Each object has one material.

## 3. New table: `FullRedTableFinal.glb`
- It has 32 meshes and only `TEXCOORD_0`, so every texture uses channel 0. The pieces are `RedTable`, `Corner1-3`, `DiagonalPannel1-4`, `LED_PLATE`, `LED_PLATE-2/-3/-4`, `ButtonHolder1-6`, `Screw1-8`, and `Blue/Green/Orange/Pink/Red/WhiteButton`.
- `TableModel` collects `Image_textures/Table/**/*.png` with `import.meta.glob`. It matches each file by its **normalised name** (lower-case, `a-z0-9` only), so `LED__PLATE4.png` matches `LED_PLATE-4`.
- A piece with no PNG gets the fallback colour `#14161b` and one console warning. The user then added `Corners/Corner1-3.png` and `Buttons/WhiteButton.png`, so every piece is now textured.
- The buttons now come from the table GLB (`table.getPart(name)`) instead of `3D_Models/Buttons/Button_*.glb`. Station mapping: orange, red, green, blue and pink use the button of the same colour; black uses `WhiteButton`.
- Button feel (full-02):
  - The press depth is 65 % of the part of the disc that sticks out of its `ButtonHolder`, measured from the geometry. If no holder is found, it falls back to 20 % of the disc thickness.
  - The baked glow is 0.8, using the map as `emissiveMap`. In unlit mode it brightens the colour ×1.8.
  - Hover multiplies the colour by 1.15.
- Placement: the old table node had a 1.094 scale and the new `RedTable` has none, so the table looks about 10 % smaller with the old `App.js` values. The user tunes it with `?debugTable=1`. A scale of about 1.15–1.16 should restore the old size.

## 4. Team and flow
See `full-team.md`, `full-00-brief.md`, the tickets, and the reports `full-01-table-textures-report.md` and `full-02-button-feel-report.md`. The Architect is Opus. Manager_Table is Sonnet, Programmer_Table is Codex, and Animator_Table is Opus. Tickets ran strictly in order, and the Architect approved each one. No agent did any visual checks; the user checked on port 5210 over Tailscale.

## 5. Merge
- `Full_Table` was branched from `main` at `cc5d650`. The user's uncommitted work from the main checkout was copied in: lighting toggle `?lighting=0/1`, Final mountain textures, button lit/unlit, small anim changes, and a RectArea fill light in `Lights.js`.
- In the meantime `origin/main` moved to `e0ae796` with commits by Alex and Nora: pink cake texture, orange/red/black anims, post-processing and lensing. `origin/main` was merged into `Full_Table`. Conflicts were resolved in favour of keeping both sides, and the build was rerun.
- `main` was then fast-forwarded to the merge and pushed. The `Full_Table` branch was pushed too.
- The old main checkout's uncommitted changes were identical to what was copied into the branch. They were stashed (`git stash list`), not deleted, before the fast-forward.
