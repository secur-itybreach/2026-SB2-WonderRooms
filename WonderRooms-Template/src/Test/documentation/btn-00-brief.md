# Buttons_Replacement — brief (2026-12-03)

Worktree: `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/Buttons_Replacement` (branch `Buttons_Replacement`, from main `15e6ae0`). App: `WonderRooms-Template/`.

## Goal
Replace the procedural station buttons (`src/Button3D.js`, rounded boxes placed by `src/Stations.js`) with the user's Blender buttons in `src/3D_Models/Buttons/Button_<Name>.glb`, keeping all the current button logic and the same animation.

## Facts (measured by the Architect)
- The GLBs were exported in the **same Blender space as the table**. `src/ButtonModels.js` (added on main) loads them with plain placeholder colours and is added to `table.group` in `App.js`; that puts them in the right place. Do not move them: their own transform is the placement.
- Each GLB is one upright disc (cylinder) standing on a side of the table. In the GLB's local space:
  - BlackWhite / Blue / Pink: thin along **z** (disc faces ±z), at z ≈ −4.8.
  - Green / Red / Orange: thin along **x** (disc faces ±x), at x ≈ +5.5.
- So "pressing" = moving the disc **along its thin axis, towards the table centre** (inwards), not down in y. Derive the axis and the sign from each mesh's bounding box (smallest extent = axis; sign = towards the table group's origin). Don't hardcode per-button numbers.
- Mapping station id → GLB: black → BlackWhite, blue → Blue, pink → Pink, orange → Orange, red → Red, green → Green.
- Placeholder colours stay as now (the user will add baked image textures later, so keep the material setup simple to swap for a `map` later).

## User decisions
- **Sections stay as they are.** `Stations.sectionBounds()` must return exactly the same bounds as today (keep the `side`/`row` config fields for that), even though Orange/Red/Green now sit on the front of the table.
- **Same animation as today**, adapted to the axis: toggle mode, press depth ≈ 60 % of the button thickness (along the thin axis), colour emissive glow while active (damped), slightly lighter colour on hover, pointer cursor on hover, click = pointerdown+pointerup on the same button.
- Keep the button API that `LocalSync.js` / `StationSync.js` use: `EventTarget`, `"button-click"` event with `{ button, mode, active }`, `.mode`, `.active`, `.update()`, `.dispose()`.
- Hit test: raycast against the loaded GLB meshes (recursive). Before the GLB is loaded, the button is simply not clickable.
- When done, `Button3D.js` and `ButtonModels.js` are no longer used: delete them and their imports. `App.js` stays wiring only (pass `table` to `Stations` so it can add the buttons to `table.group`).

## Rules (everyone)
- **No visual checks by agents.** No headless browser, no puppeteer, no screenshots, no Orca browser. The user does every visual check. Your checks are: `npm run build` passes, and a code review of the diff. If you can't decide something visually, pick a sensible value, say so in your report, and move on.
- **Never commit, push, stash, merge or checkout.** The user reviews the working tree.
- Ports: Manager `--port 5210`, Animator `--port 5220`, Programmer `--port 5230`. Never touch 5250 (the user's server) or any server you didn't start. Normally you don't need a dev server at all. **Before reporting done, stop any `npm run dev` / Vite server you started and confirm the port is free** (`ss -ltnp | grep 52`). Exception: at the very end, the Manager leaves one server on 5210 for the user.
- ES classes, **no code comments** in `src/*.js` and `src/anims/**`. App.js holds no logic.
- Don't touch `src/anims/**`, `MountainModel.js`, `TableModel.js`.
- `config/firebaseConfig.js` is present (copied, gitignored). Don't edit it or commit it.
- Report template: `00-plan.md` ("Phase report template"); name it `btn-0N-…-report.md`.

## Team
See `btn-team.md`.
