# new-03 — Blue: whale flees, boat hunts, buoys (Animator_Blue)
## What was built
- `blue/Whale.js` (rewritten) — swims at the surface continuously, flees the boat (wander + shore + buoy avoidance); escapes by burst+sharp turn, dive or breach; breaches every 6–10 s along its heading where the arc fits; reuses arc/splash/spray; dives out and hides on drain. `findPaths` removed.
- `blue/Boat.js` — intercept pursuit (lead), boost on clear line, slows for sharp turns, swerves inside 1.6× gap, hard minimum gap 1.15× boat length, 1.8 s rest + wide swing after a near-miss, avoids buoys/shore, rejects wave-ride lanes crossing a buoy. speed 0.14→0.3, turnRate 0.3→1.3. Wave-ride intro and sink unchanged.
- `blue/Buoys.js` (new) — 3 clones of `buoy.glb`, scaled from bbox (`BUOY_HEIGHT` 0.22), waterline `-bbox.min.y/height` (fallback `BUOY_WATERLINE` 0.32), radius from bbox, deterministic farthest-point spots ≥ `BUOY_SHORE_GAP` 0.3 from shore; pop-in, bob/tilt/spin on `surfaceAt`, wobble when passed close, per-buoy lamp blink out of phase, sink on drain.
- `blue/Steer.js` (new) — shore/obstacle/push-out helpers.
- `blue/AnimBlue.js` — wires buoys/whale/boat, disposes buoys.
## Checks run
- Scope: only `src/anims/blue/**` ✅. No stray files, no debug logs ✅
- Dispose: Buoys traverses geometries/materials/textures (incl. cloned lamp materials) and removes its group; whale/boat unchanged pattern ✅. GLB load guarded by `disposed` ✅
- Named constants (`WHALE_*`, `BOAT_*`, `BUOY_*`) with short French comments ✅
- Agent Node logic sim (12 × 3 min, fake elliptic pools): no NaN, whale–boat never under the gap, no buoy penetration, whale never out of water, drain/refill OK ✅
- `npm run build` (Manager): passes, existing chunk warning only ✅. No dev server ✅. No commits ✅. No visual check.
## Deviations / open questions
- Whale model is wide (~0.57): in a small pool it may stay near the middle.
- Cornered whale steers to the mean of the wet area: fine for convex pools, could point at land for a U-shaped pool.
- Unverified visually: chase rhythm, breach height (`WHALE_BREACH_PEAK` 0.3), buoy size/waterline (`BUOY_HEIGHT`).
## Commit
- (after approval)

# new-03b — Path rework (user feedback, 2026-12-04)
## What was built
- NEW `blue/WhalePath.js` — closed smooth loop built once (8 spokes, random reach `PATH_WANDER` 0.5–1, centripetal Catmull-Rom), shrinks until fully wet with `PATH_MARGIN` 0.55× whale length; `pointAt/tangentAt/closest/distanceTo`. Pure math, nothing to dispose.
- `Whale.js` — rewritten around the path at `WHALE_SPEED` 0.42; flee/escape logic removed. Breaches every 6–10 s along the path curve. Border rule per path sample: dives if shore within `WHALE_SHORE_NEAR` 0.75× length and heading·outward > `WHALE_SHORE_FACING` 0.6; parallel stays up. Also dives under the boat when it's ahead (`WHALE_UNDER_BOAT` 1.3× gap, cone `WHALE_UNDER_CONE` 0.7), dives ≥ `WHALE_DIVE_MIN` 1.2 s.
- `Buoys.js` — spots chosen after load; each > buoy radius + 0.5× whale length + `BUOY_PATH_GAP` 0.06 from every path sample; fewer buoys if no room.
- `Boat.js` — `BOAT_SIZE` 0.7; follows the path at `BOAT_PATH_SPEED` 0.3 (< whale), looks `BOAT_LOOK` 1.5× length ahead; roams at `BOAT_ROAM_SPEED` 0.26 while the whale is submerged, steers back to the nearest path point on resurface. Wave-ride intro and sink unchanged.
- `AnimBlue.js` — builds the route and passes it to whale, buoys and boat; `sectionId` no longer passed to Whale (unused).
## Checks run
- Scope `blue/**` only ✅. No dead code left (old chase/lead/rest, `turnToward`, `findPaths` gone) ✅. No debug ✅
- `npm run build` (Manager) ✅. No agent dev server; 5210 (Manager, for the user) still up ✅. No commits ✅
- Agent Node sim: no NaN, gap holds, buoy–path 0.43–0.48 (> 0.41 needed), no buoy clipping, whale under 11–25 % of the time (42 % in a small pool).
## Open questions
- The agent says someone had added a `nearBorder`/`resurfaceNearCenter` version of Whale.js in the meantime, and the rewrite replaced it. If that was the user's or Architect's edit, check it isn't lost work.
- Small pools: path hugs the shore → frequent dives, fewer buoys.
- Buoys load async: a wave-ride starting before the GLB loads can't check its lane against them.
