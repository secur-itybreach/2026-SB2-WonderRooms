# Phase 1 — GLB station buttons

## What was built

- `src/TableButton.js` loads the Blender button scenes, handles input, animates presses and glow, and disposes each model.
- `src/Stations.js` maps the six stations to their GLBs, attaches them to the table group through `TableButton`, and sets the shared canvas cursor when any button is hovered.
- `src/App.js` passes the table to `Stations`. The former `Button3D.js` and `ButtonModels.js` modules were removed.

## How it works

Each model keeps its exported rest position. The button measures its mesh bounds in GLB scene space, selects the thinnest axis, and presses toward the table group's origin by 60% of its thickness. Position and glow use damping rates of 30 and 12. The placeholder material uses the existing station config colour as specified in the ticket, with roughness 0.6.

Recursive raycasting starts once the model loads. A click requires a primary pointer down and up on the same button. `TableButton` retains the `button-click` event payload `{ button, mode, active }`, writable `active`, and the `update()` and `dispose()` methods. The station `side` and `row` values and `sectionBounds()` are unchanged.

## Checks run

- `npm run build` passed and emitted all six button GLBs. Vite warned that the main bundle exceeds 500 kB after minification.
- `git diff --check` passed. A source search found no references to the removed modules in JavaScript or HTML.
- Reviewed `LocalSync.js` and `StationSync.js` against the new button API.
- A Node smoke check parsed all six GLBs with Three.js and verified the derived press direction, toggle event payload, and disposal. BlackWhite, Blue, and Pink move along positive Z by 0.2433 table-local units. Orange, Red, and Green move along negative X by 0.2269.
- Port 5230 had no listener. No dev server was started.

## Deviations / open questions

Browser and visual checks were left to the user per the brief.

## Commit

Working-tree changes are ready for review. No commit was created.

## Manager review (Manager_Buttons)
- Diff reviewed: `TableButton.js` new, `Stations.js` / `App.js` wiring only, `Button3D.js` + `ButtonModels.js` deleted, no remaining imports, no code comments, `src/anims/**` / `TableModel.js` / `MountainModel.js` untouched. ✅
- `npm run build` re-run by Manager: ✅ (only the existing >500 kB chunk warning).
- Press axis/sign: derived from the bounds (no per-button numbers); BlackWhite/Blue/Pink at z≈−4.8 press +z, Orange/Red/Green at x≈+5.5 press −x → all inwards. ✅
- API kept (`EventTarget`, `button-click {button, mode, active}`, `.mode`, `.active`, `update()`, `dispose()`); not clickable before load. ✅ `sectionBounds()` and `side`/`row` unchanged. ✅
- Small change: the hover cursor moved from each button to `Stations.update()` (one shared cursor, so buttons don't overwrite each other). `update()` now returns `hovered`. Fine.
- Colours: uses the station config colours (as the ticket says), not the old `ButtonModels` placeholder colours.
- No dev servers running on 52xx.
