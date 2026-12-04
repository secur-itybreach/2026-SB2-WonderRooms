# new-01 — Red UFOs: zap moves + stronger scan emission (Animator_Red)

Read `new-00-brief.md` first. Files: `src/anims/red/AnimRed.js`, `src/anims/red/Ufo.js` only.

## Today (read the code)
Two UFOs follow a fixed 5-point Catmull-Rom loop (`CHOREOGRAPHY`), half a cycle apart: `MOVE_TIME` 2.5 s gliding, `SCAN_TIME` 2.5 s scanning (beam cone, ground rings, contour-line circle in the terrain shader via `applyContours`). Arrival from the nearest terrain edge is driven by `timeline` (`ARRIVAL_*`, `DESCENT_RATIO`, scale pop).

## Keep
- The **entry animation exactly as is** (arrival path, timing, scale pop, descent, beam gating `BEAM_START/END`) and the departure.
- Hover bob, sway, banking (clamp it so a zap doesn't produce a crazy tilt; a short strong lean into the dash and a kick-back on the brake is good), terrain clearance (`groundUnder`, `MIN_CLEARANCE`), section margins, two-UFO separation, the spot/contour system.

## Change 1 — zap moves
- Each move between two scan points is classified by its horizontal distance: above a named threshold (e.g. `ZAP_DISTANCE` as a share of the red zone's diagonal, start around 0.4) it **zaps**, otherwise it **glides** like today.
- Zap shape: hover finishes → tiny anticipation (≈0.1–0.15 s: slight dip/squash or lean back, lights flare) → **dash ~0.15–0.25 s** on a near-straight line → **hard brake** with a small overshoot and settle (≈0.3–0.4 s) into the hover → scan. It must read as travelling, just extremely fast.
- **Streak**: a short light trail behind the UFO during the dash (e.g. a few fading ghost copies, or a stretched additive quad/cone along the velocity, in the beam red). It fades within ~0.2 s after the brake. Whatever you build: created once, reused, disposed in `dispose()`.
- Terrain: the dash must never cut through the mountain. Pick the dash altitude from the highest ground along the segment (sample like `pathLift` does) + margin; the per-frame `groundUnder` clamp must not cause a visible pop at dash speed.
- Rhythm: UFOs still **hover and take time to scan** (a scan stays ≥ ~2.5 s). Since zaps are short, the cycle gets shorter or the hover/scan longer: your call, keep both UFOs out of phase (one scanning while the other moves is nice but not required) and make sure they never dash through each other (separation must hold during a dash, or offset their altitudes during dashes).
- If the current 5 points don't give enough long moves, you may change `CHOREOGRAPHY` so there's a mix (mostly long "side to side" zaps, some short glides). Keep `SECOND_UFO_OFFSET` logic coherent with the point count (the comment explains the odd-count rule).

## Change 2 — scan emission
User: "brighter but the red also more saturated, a stronger emission source", so it contrasts on the mountain. Apply to the **beam cone** (`beamColor` 0xffcfcf today is pale: move to a saturated, bright red, raise `BEAM_EMISSIVE_INTENSITY`/opacity sensibly), the **rings** (0xff7d7d), and the **terrain shader** (`glow` vec3, `halo` amount, the front colour `vec3(1.0, 0.75, 0.75)`). No bloom exists, so use HDR-ish values >1 where `toneMapped` is false, and keep the line readable (not a pink smear). Put the colours/intensities in named constants.

## Done when
- `npm run build` passes; code review of your own diff; no dev server left (`ss -ltnp | grep 52`).
- Tell the Manager (terminal handle in `new-team.md`, or reply in your terminal if the Manager messages you) with: what changed, the constants to tune and their meaning, and what the user should look at on `/?color=red`.
- No screenshots/headless browsers. No commits.
