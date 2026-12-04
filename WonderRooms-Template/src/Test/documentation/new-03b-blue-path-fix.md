# new-03b — Blue rework from user feedback (Animator_Blue)
Scope: `src/anims/blue/**` only. Same rules as new-00 (no visual checks, no commits, no dev server left, keep French comments, named constants, reset + dispose).

## User feedback
The boat is too big, so the whale has no room to swim around. Change the logic as follows:

1. **Whale path first.** At setup (once water bounds are known), generate a **closed, smooth loop path** for the whale that wanders freely around the pool (deterministic per session, kept inside `inPool` with a margin for the whale's length). The whale swims along this path (keep the surface swim, wiggle and roll, and the breaches/splash/spray along its heading where the arc fits).
2. **Buoys after the path.** Place the 3 buoys on spots the path **never touches**: distance to every path sample > buoy radius + whale half-width + margin (and still ≥ shore gap and off the boat's wave-ride lane). If a spot can't be found, use fewer buoys rather than overlapping.
3. **Smaller boat.** Scale the boat down (named constant, e.g. `BOAT_SIZE`; start around 0.7× today) and recompute its gap and collision values from the new size.
4. **Boat follows the same path, a bit slower.** It trails the whale along the path (slower speed constant, e.g. `BOAT_PATH_SPEED` < whale speed), so it never catches it. Keep the wave-ride intro and the sink on drain.
5. **Whale underwater → boat roams free.** While the whale is submerged, the boat leaves the path and wanders (buoy and shore avoidance as now). **When the whale resurfaces, the boat steers back to the nearest path point** (smooth turn, no teleport) and continues following.
6. **Border rule for the whale.** When the whale is close to the shore **and heading toward it** (heading · outward normal above a named threshold), it dives. If it's running **parallel** to the shore, it stays at the surface. Make the distance and angle threshold named constants.

Remove the flee/intercept logic that this replaces (no dead code). Report to the Manager (term_8b84ffb6-ffcc-4b76-a2c3-d56de9e29ff0) with the changed constants and what the user should look at on `/?color=blue`.
