# btn-01 — GLB station buttons (Programmer)

Read `btn-00-brief.md` first.

1. New class `src/TableButton.js` (replaces `Button3D.js`): loads one `Button_<Name>.glb`, gives it a `MeshStandardMaterial` (colour from the station config, emissive = same colour, intensity 0, roughness ≈ 0.6), castShadow/receiveShadow. It exposes the same API as `Button3D` (see brief). Its `object` (the GLB scene) is added to a parent group passed in.
2. Press axis: from the mesh bounding box in the GLB scene's space, take the thinnest axis; the inward sign points towards the parent group's origin. Rest position = the GLB scene's loaded position; pressed = rest + inward × depth, depth = 0.6 × thickness. Damp like `Button3D.update` (same rates: 30 for position, 12 for glow).
3. `Stations.js`: take `table` in the constructor, create a `TableButton` per config with the mapped GLB name, add it to `table.group`. Keep `side`/`row` and `sectionBounds()` unchanged. `update`/`dispose` as today.
4. `App.js`: pass `table` to `Stations`; remove `ButtonModels`. Delete `Button3D.js` and `ButtonModels.js`.
5. Check: `npm run build` passes; grep shows no remaining imports of the deleted files; `LocalSync`/`StationSync` still work against the API (read them). No browser.

Report: `btn-01-glb-buttons-report.md`.
