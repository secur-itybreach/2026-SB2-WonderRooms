# new-01 — Red UFOs: zap moves + stronger scan emission (Animator_Red)
## What was built
- `src/anims/red/AnimRed.js` — zap/glide classification, zap motion (windup/dash/brake), streak trail, new 7-point choreography, emission constants (beam, rings, terrain shader).
- `src/anims/red/Ufo.js` — optional `beamOpacity` constructor param (default 0.55, so other users are unchanged).
## How it works
- `isZap(from,to)`: horizontal distance > `ZAP_DISTANCE` (0.4) × red-zone diagonal → zap, else Catmull-Rom glide. Glide curves next to a zap don't aim at the far point (no big loop).
- Zap: `ZAP_WINDUP` 0.14 s (dip/squash/lean back, lights flare) → `ZAP_DASH` 0.2 s straight line, accelerating → `ZAP_BRAKE` 0.36 s overshoot (`ZAP_OVERSHOOT`) + settle; lean via `ZAP_LEAN`/`ZAP_KICK`, clamped by `BANK_LIMIT`.
- Terrain: `pathLift` samples 32 points along the straight dash (was 24) → altitude above the highest ground + margin.
- Streak: one shared open-cone geometry, one additive material per UFO (`toneMapped:false`); tail lags the head (`STREAK_FOLLOW`, max `STREAK_MAX`), fades in `STREAK_FADE` after the dash.
- Rhythm: first step lasts `ENTRY_HOLD + SCAN_TIME` (entry unchanged); then each step = `MOVE_TIME` 1.6 + `SCAN_TIME` 2.6 s; zap steps scan longer. 7 points, `SECOND_UFO_OFFSET` 4 (odd-count rule kept, French comment updated); points chosen offline so a dashing UFO never passes through the other.
- Emission: beam 0xff2414 ×1.6, opacity 0.65; rings [1,0.08,0.04]×2.2, opacity 0.7; terrain lines [1,0.04,0.02]×1.8, halo 0.45, front [1,0.22,0.12]×2.4. All named constants.
## Checks run
- Diff scope: only `red/AnimRed.js`, `red/Ufo.js` ✅
- Reset: `streakLevel`/`streak.visible` reset; tail re-snapped to head when idle ✅
- Dispose: streak meshes removed, materials + shared geometry disposed ✅
- Named constants at top, French comments kept/updated ✅. No stray files ✅
- `npm run build` (Manager): passes (existing >500 kB warning only) ✅
- No dev server on 52xx ✅. No commits ✅. No visual check (per rules).
## Deviations / open questions
- Unverified visually: streak size/length, emission intensities, timings. ACES tone mapping on the terrain compresses the >1 line values (agent's note).
- Separation check assumed a roughly square red zone; user should watch for close passes.
- User checklist `/?color=red`: entry unchanged; long moves zap with red streak + hard brake, short moves glide; no dash through the other UFO or the mountain, no vertical pop; lean strong but sane; beam/rings/lines brighter saturated red, lines crisp; toggle off/on clean, no leftover streak.
## Commit
- (after approval)
