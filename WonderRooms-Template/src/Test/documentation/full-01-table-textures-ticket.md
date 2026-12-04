# full-01 — FullRedTableFinal + per-piece textures + buttons from the table (Programmer)

Read `full-00-brief.md` first; everything in "Facts" and "decisions" is binding.

## Do
1. `src/TableModel.js`
   - Default file → `./3D_Models/NewLighting/FullRedTableFinal.glb`. Drop the single `texture` / `uvChannel` options.
   - Build the normalised-name → url map with `import.meta.glob` over `./3D_Models/NewLighting/Image_textures/Table/**/*.png`.
   - For each mesh: matching texture → cached lit/unlit material pair for that texture; no match → fallback material pair + collected into one `console.warn`.
   - Keep `ready`, `group`, `setLit(lit)`, `dispose()`. Add `getPart(name)` returning the mesh with that node name (or null).
   - Keep the `?uvdebug` menu working as the brief says (grid ↔ baked for all parts, lighting checkbox), no comments.
2. `src/TableButton.js` + `src/Stations.js`
   - Stations passes `table` and the node name (`OrangeButton` … `WhiteButton`, see brief) to each `TableButton`.
   - `TableButton` waits for `table.ready`, takes the part, builds its own lit/unlit material from that part's map (same glow/hover logic as now), computes the press axis/direction from the mesh's bounding box in the table group's space, and moves the mesh itself between rest and pressed positions. No more `Button_*.glb` / `Image_textures/Button/` loading.
   - Same public API; `dispose()` removes listeners and disposes only its own material.
3. `src/Test/documentation/table-model.md`: update to the new file and rules.

## Done when
- `npm run build` passes; diff reviewed; no comments in `src/*.js`; no files outside the scope above changed (except the doc).
- Report `full-01-table-textures-report.md` lists: which meshes got which texture, the untextured list, any judgement call.
- Your dev server (if any) is stopped and its port free.
