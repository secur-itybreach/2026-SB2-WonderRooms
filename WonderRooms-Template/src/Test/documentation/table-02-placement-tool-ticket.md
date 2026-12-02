# table-02: table placement tool (`?debugTable=1`)

The ticket comes from the user and is passed on by the Architect. Work in the main checkout (`main`, `WonderRooms-Template/`). **Do not commit or push.**

The user's words: "Check the new debug state "?debugTable=1" I want to create a small tool to be able to place my table perfectly under our mountain and also scale it up or down. Make it easier to move the object around with click and dragging."

## Current state
- `SceneConfig.js` already returns `debugTable`. Keep it.
- `App.js` has an inline `createTableControls()`: a lil-gui with x, y, z and scale number boxes. Move it out (App holds no logic) and replace it with the class below.
- `TableModel` defaults are now `scale = 7.6 / 7770.48 * 1000`, `y = 0.2 * scale` and `rotation = -π/2`. Don't change them; the user tunes them with this tool.
- `Stage` owns `controls` (OrbitControls: zoom only, no rotate or pan), `camera` and `renderer`.

## Goal: `src/TableDebug.js`
In `App.js`, the only addition is:
`const tableDebug = config.debugTable ? new TableDebug({ table, mountain, stage, scene }) : null;`
plus `tableDebug?.dispose()` in the dispose chain. Remove the inline GUI and the `lil-gui` import from App.

1. **Click and drag the table body:**
   - `pointerdown` on the canvas raycasts the scene. If the **first** hit belongs to `table.group`, start dragging.
   - Dragging moves the table on a horizontal plane through the hit point, so the grabbed point stays under the cursor (keep the offset; don't snap the origin to the cursor).
   - **Shift + drag** moves Y only: a vertical plane facing the camera, using only the vertical component.
   - Disable `stage.controls` during a drag and restore it afterwards.
   - Use pointer capture, and set the cursor to `grab` on hover over the table and `grabbing` during a drag.
   - A hit on the mountain or a button never starts a drag. Station buttons must keep working.
2. **Scale with the wheel:** **Alt + wheel** over the table scales it uniformly by about ±1% per notch, with Shift for finer steps.
   - Stop `preventDefault`/`stopImmediatePropagation` so OrbitControls doesn't zoom at the same time. Register the listener in the capture phase, before OrbitControls'.
   - Scale around the table's current origin.
3. **Gizmo:** a `TransformControls` attached to `table.group`, for precise axis moves (pattern: `src/Test/mountain-main.js`).
   - Keys: `G` = translate, `S` = scale, `R` = rotate (Y axis only: `showX = showZ = false`), `H` = hide or show the gizmo.
   - In scale mode, force a **uniform** scale: on `objectChange`, take the axis that changed most and apply it to all three.
   - `dragging-changed` toggles `stage.controls.enabled`.
   - Add the helper to the scene and remove it in `dispose()`.
4. **lil-gui panel "Table placement"**, with `.listen()` so drags update it live:
   - X, Y, Z: step 0.001
   - Scale: uniform, min 0.1, step 0.001
   - Rotation Y: in degrees, step 1
   - "Snap rotation to 90°": a checkbox
   - "Mountain visible": a checkbox that toggles `mountain.group.visible`, to see the opening
   - "Mountain ghost": a checkbox that sets the mountain materials to transparent with opacity 0.35, and restores them exactly when unchecked
   - "Reset to code defaults": restores the values captured at construction
   - "Copy values": copies `{ scale: …, x: …, y: …, z: …, rotation: … }` to the clipboard, rounded to 4 decimals with rotation in radians, ready to paste into `new TableModel({...})` in `App.js`. Also `console.log` it.
   - A one-line hint in the panel: "Drag: move · Shift+drag: height · Alt+wheel: scale · G/S/R/H gizmo".
5. **Persistence:**
   - Save x, y, z, scale and rotation to `localStorage` (key `wonderrooms.tableDebug`) on every change.
   - Restore them when `?debugTable=1` loads, so a Vite reload doesn't lose the placement.
   - Without the flag, nothing is read or applied: the code defaults stay authoritative.
   - "Reset to code defaults" also clears the key.
6. **Clean `dispose()`:** removes listeners, gizmo, helper and GUI, restores the cursor and the mountain material state, and re-enables `stage.controls`.
7. No code comments, and ES-class style like the rest of `src/`.

## Docs
Add a "Placement tool" section to `src/Test/documentation/table-model.md` covering the controls, the copy workflow and the localStorage note.

## Checks (Manager)
- `npm run build` passes.
- Dev server, then `/?color=multi&debugTable=1` in the Orca browser. Check that:
  - dragging the table moves it
  - Shift-drag changes height
  - Alt+wheel scales it while the view does not zoom
  - the gizmo modes work and scale stays uniform
  - the station buttons still toggle
  - "Copy values" logs the object
  - a reload keeps the placement
  - without `debugTable`, no GUI appears and the table is at the code defaults
- Screenshot it to `table-02-placement-tool.png` next to the report.
- Report: `table-02-placement-tool-report.md`.
- **Before reporting, stop every `npm run dev` / Vite server you or the Programmer started and confirm the port is free.**
