# NewAnim — brief (2026-12-04)

Worktree: `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/NewAnim` (branch `NewAnim`, from main `c221122`). App: `WonderRooms-Template/`.
`config/firebaseConfig.js` was copied in (gitignored); `npm install` is done.

## Goal
Rework two section animations from the user's notes:
- **Red (UFOs)** `src/anims/red/**`: zap between far scan points, lighter/stronger scan emission. Ticket `new-01-red-ufo-ticket.md`.
- **Blue (water)** `src/anims/blue/**`: whale flees, boat hunts it, 3 floating buoys, nothing clips through anything. Ticket `new-03-blue-hunt-ticket.md`.
- **Buoy model** (3D agent) `src/anims/blue/assets/buoy.glb`. Ticket `new-02-buoy-model-ticket.md`. Blue work starts only once this GLB exists.

## User's notes (verbatim intent)
UFOs: keep the entry animation as is. When they move a long distance they **zap** there: really fast, as if teleporting from side to side. They still hover and take time to scan; once the scan is done they zap to the next side. Make the scan emission lighter while keeping the colour, so it contrasts more on the mountain.
Water: make the whale and boat more dynamic. The whale swims around faster trying to escape the boat; the boat hunts the whale. Add a couple of buoys floating on the water. The whale and the boat must not collide with / clip through them.

## User decisions (2026-12-04)
- Zap = **very fast dash + streak**: crosses in ~0.15–0.25 s with a short light trail/stretch (still readable as travel), hard brake into the hover, then scan.
- **Long moves zap, short moves glide** (today's smooth curve). One named distance threshold decides.
- Scan emission: **brighter and more saturated red, a stronger emission source**. Applies to the beam cone, the rings and the contour lines/front on the mountain. There is no bloom in `PostProcess.js`; get the punch from colour/intensity (toneMapped false, additive where it already is).
- Whale: **swims at/just under the surface continuously, fleeing the boat with sharp turns, plus a breach + spray now and then** (reuse the existing arc/splash/spray code for breaches).
- Boat: **close chase, never catches**: accelerates, cuts corners to intercept; the whale always escapes (burst of speed, sharp turn or a dive). Endless loop of near-misses.
- Buoys: **3 classic navigation buoys** (red/white striped can/cone body, small top marker), bobbing and tilting on the waves. Built from code by the 3D agent; the user may replace `buoy.glb` with their own model later, so the code must normalise the model by its bounding box (no hardcoded model numbers).
- Red and blue are worked on **at the same time** by two Animators.

## Rules (everyone)
- **No visual checks by agents.** No headless browser, no puppeteer, no screenshots, no Orca browser, no rendering the GLB to an image. The user does every visual check. Your checks are `npm run build` and a code review of the diff. If you can't decide something visually, pick a sensible value, expose it as a named constant, say so in the report, and move on.
- **Never commit, push, stash, merge or checkout.** The user reviews the working tree.
- Ports: Manager `5210`, Animator_Red `5220`, Animator_Blue `5230`, 3D `5240`. Never touch `5250` or any server you didn't start. Normally you don't need a dev server at all. **Before reporting done, stop any `npm run dev` / Vite server you started and confirm the port is free** (`ss -ltnp | grep 52`). Exception: at the very end the Manager leaves one server on 5210 for the user: `npm run dev -- --port 5210 --host`, Tailscale URL `http://100.119.164.41:5210/`.
- Scope: Animator_Red edits only `src/anims/red/**`; Animator_Blue only `src/anims/blue/**`; 3D only `src/anims/blue/assets/buoy.glb` and its generator script `src/Test/tools/make-buoy.mjs`. Do not edit `src/anims/shared/**`, `App.js`, `Stations.js` or anything else; if you think you must, ask the Manager first.
- Code style: ES classes, tuning values as named constants at the top of the file. The red/blue files contain French comments written by classmates: **keep them** and keep them accurate if you change what they describe; don't add new comments beyond the same short French style for new tuning constants.
- Everything must still reset cleanly: toggling the section off/on, `dispose()` frees every new geometry/material/texture.
- Views: single section `/?color=red`, `/?color=blue`; everything `/?color=multi`.
- Report template: `00-plan.md` ("Phase report template"); name it `new-0N-…-report.md`.

## Team
See `new-team.md`.
