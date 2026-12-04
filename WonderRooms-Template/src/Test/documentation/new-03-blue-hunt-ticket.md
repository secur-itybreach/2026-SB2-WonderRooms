# new-03 — Blue: whale flees, boat hunts, buoys (Animator_Blue)

Read `new-00-brief.md` first. Files: `src/anims/blue/**` (new files allowed, e.g. `Buoys.js`, a small shared steering helper inside `blue/`). Uses `src/anims/blue/assets/buoy.glb` from new-02 (read `new-02-buoy-model-report.md` for the waterline ratio).

## Today (read the code)
`AnimBlue` fills the section with water (`WaterEffect`: `inPool`, `surfaceAt`, `bounds`, `dir/side`, drain/sink). `Whale` only does breach arcs on precomputed flat paths (`findPaths`), with splashes and blowhole spray, pausing 1.5–3.5 s between arcs. `Boat` rides the wave in, then roams a loop path or heads for the whale when it surfaces (`whale.surfacing`), slows near it; it sinks on drain.

## Keep
The water fill/drain, the boat's wave ride entrance and sinking on drain, the whale's splash and spray visuals, all reset/dispose behaviour.

## Change 1 — whale swims and flees
- The whale is now **visible and swimming most of the time**, at / just under the surface (body follows `surfaceAt`, slight pitch with waves and a tail-driven body wiggle/roll), **faster than today**, and **flees the boat**: steer away from the boat, sharp turns when it's close, bursts of speed, slides along the shoreline instead of getting stuck (stay inside `inPool` with a margin for its length).
- **Breaches now and then** (e.g. every 6–10 s, or as an escape move when the boat gets very close): reuse the arc + splash + spray code, oriented along its current heading, only where the arc fits in the water. A short dive under the boat as an escape is welcome too.
- Whale appears when the water is full like today, and leaves/hides cleanly on drain.

## Change 2 — boat hunts
- The boat chases the whale **closely but never catches it**: pursue with interception (aim at the whale's predicted position), accelerate when it has a line, cut corners, slow for sharp turns. Faster/more agile than today (tune `speed`, `turnRate`).
- It must **never overlap the whale**: keep a minimum gap (≈ boat length); when it gets that close, the whale escapes (burst/turn/dive) and the boat overshoots or swerves. Endless loop of near-misses.
- Keep the wave-ride intro and the sink on drain.

## Change 3 — 3 buoys
- 3 buoys from `buoy.glb` (load once, clone), **scaled from the bounding box** (one named constant for the height in project units, start around 0.35× the boat length) so a replacement model drops in. Placed at fixed well-spread spots inside the pool (pick them from the water area, away from the shore by a margin, not on the boat's wave-ride lane), deterministic per session.
- **Float**: sit at the waterline (use the ratio from the new-02 report as a constant), follow `surfaceAt` with bob and tilt from the surface slope (like `Boat.place`), small lazy spin/sway. Appear when the water reaches them (rise/pop in), and sink/disappear on drain like the boat. If the model has a `BuoyLamp` material, blink it slowly.
- **No clipping**: the whale and the boat treat each buoy as a circular obstacle (radius from the buoy's bbox + their own half-width + margin) and steer around them smoothly (avoidance force / look-ahead), never passing through. Bumping them is not wanted; a tiny wake wobble when something passes close is a nice touch but optional.

## Done when
- `npm run build` passes; code review of your diff; everything disposed; toggle off/on works in code; no dev server left (`ss -ltnp | grep 52`).
- Report to the Manager: what changed, the constants to tune, what the user should look at on `/?color=blue`.
- No screenshots/headless browsers. No commits.
