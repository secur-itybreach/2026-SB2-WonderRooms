# table-02 report: table placement tool (`?debugTable=1`)

Status: **done, all checks pass.** Nothing committed.

## Files
- `src/TableDebug.js`: new ES class.
- `src/App.js`:
  - adds the import plus `config.debugTable ? new TableDebug({ table, mountain, stage, scene }) : null`
  - adds `tableDebug?.dispose()` to the dispose chain
  - the inline `createTableControls` and the `lil-gui` import are gone
- `table-model.md`: new "Placement tool" section.
- `TableModel` defaults and `SceneConfig.debugTable` are untouched.

## Review against the ticket
| Goal | State |
|---|---|
| 1 Drag | ✅ Capture-phase `pointerdown`, first visible, unclipped hit must belong to `table.group`. Horizontal plane through the hit point, offset kept. Shift uses a vertical plane facing the camera, Y only. Orbit is disabled during the drag and restored after. Pointer capture is used. Cursor grab/grabbing is set through a data attribute with CSS. |
| 2 Alt+wheel | ✅ Capture phase, `preventDefault` + `stopImmediatePropagation`. Step 1.01 per notch, 1.002 with Shift. Floor 0.1. Scales around the origin. |
| 3 Gizmo | ✅ TransformControls, G/S/R/H. Rotate mode shows Y only. Scale mode forces uniform scale from the axis that changed most. `dragging-changed` toggles orbit. The helper is added and removed. |
| 4 GUI | ✅ All controls with `.listen()`. Rotation is in degrees. Snap 90° also sets the gizmo snap. Ghost stores and restores `transparent` and `opacity` exactly. Reset, Copy (clipboard, falls back to `prompt`, plus `console.log`) and the hint line are all present. |
| 5 Persistence | ✅ Key `wonderrooms.tableDebug`, saved on every change and restored only with the flag. Reset clears it. |
| 6 dispose | ✅ Removes listeners, keydown handler, pointer capture, cursor and style, gizmo and helper, GUI. Restores ghost materials and mountain visibility, and sets `controls.enabled = true`. |
| 7 Style | ✅ No comments, ES class. |

## Checks
- `npm run build`: ✅ passes. Only the known warnings: missing `Table_Baked.png` at runtime, and the chunk size warning.
- Dev server on port 5190 (`--bypass-lock`, because the pre-existing 5173–5175 servers hold the lock), tested in the Orca browser at `/?color=multi&debugTable=1`:

| Check | Result |
|---|---|
| Drag the table (real mouse) | ✅ x 0 → 0.650, z 0 → −2.619, y unchanged. Cursor grab → grabbing → grab. localStorage written. |
| Shift-drag (synthetic PointerEvents through `eval`, because Orca can't hold modifiers; `setPointerCapture` stubbed only in the test page) | ✅ y 0.196 → 2.322, x and z unchanged even with sideways mouse movement |
| Alt+wheel (synthetic WheelEvent) | ✅ scale ×1.010 per notch, ×1.002 with Shift, `defaultPrevented` true |
| Gizmo scale (real mouse drag on the X cube in S mode) | ✅ scale 1.0017 → 1.5292, visually uniform. H hides the gizmo, G/R switch modes. |
| Drag on the mountain, away from the gizmo | ✅ no grab cursor, table did not move |
| Station button (pink, real click) | ✅ the button pressed and its mountain animation started |
| Mountain ghost | ✅ mountain translucent, table interior visible. Unchecked again afterwards. |
| Copy values | ✅ logs `{ scale: 1.5292, x: 0.6500, y: 2.3221, z: -2.6194, rotation: -1.5708 }` |
| Reload | ✅ placement restored from localStorage |
| Reset | ✅ values back to code defaults (scale 0.9781, y 0.1956, rotation −1.5708), key cleared |
| Without `debugTable` | ✅ no `.lil-gui`, table at code defaults even with a planted localStorage key |

- Screenshot: `table-02-placement-tool.png` (next to this report).

## Notes
- **GUI lag:** while the Orca tab was in the background, the `.listen()` number boxes refreshed late, because requestAnimationFrame is throttled. The underlying values were correct (checked via localStorage and Copy). Expect no lag in a focused tab.
- **Gizmo vs table drag:** a drag starting on a gizmo handle moves through the gizmo, which takes priority over the table drag (this is intended). Its centre sits over the mountain, so the user should press H if the gizmo is in the way.
- **Console:** not read. Orca's browser console is unavailable from this SSH host.
- **Cleanup:** I removed the test localStorage key and closed the tab. The 5190 server is stopped and the port is confirmed free. The 5173–5175 servers predate this work and were left untouched.
- **Staged renames:** the working tree shows staged renames (`src/Test/Textures/Images-Textures/*` → `src/3D_Models/Textures/*`) and changes to `MountainModel.js` and `SceneConfig.js`. They were not made by this ticket's Programmer run, so I left them alone.
