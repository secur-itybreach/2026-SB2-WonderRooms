# merge-01: cake animation on top of main's new pink objects

Worktree: `~/orca/workspaces/2026-SB2-WonderRooms/Cake_Merge_Test`, on branch `Cake_Merge_Test`. This is a **throwaway test branch** made from `main` (`51afec5`).
Written by the Architect on `main` (Claude Opus), for the user (Phil).

## Team
| Title | Agent | Role |
|---|---|---|
| `Lead_Merge` | Claude Opus | Owns this ticket: briefs the Programmer, reviews, tests in the browser, retunes feel, writes the report |
| `Programmer_Merge` | Codex GPT-6-Astra, medium | Resolves the conflicts and makes the code changes the Lead asks for |

Only one of you edits `AnimPink.js` at a time. The Programmer resolves first, then the Lead reviews and asks for fixes (or makes small tuning edits once the Programmer is idle).

## Situation
- `main` has Nora's new pink objects (commits `f53114a`, `4ea11a2`): `Knife.js` and `Spatula.js` now load `asset/knife.glb` / `asset/spatule.glb` (static `Knife.load()` / `Spatula.load()` must resolve before `new`). `Candle.js` + `asset/candle.glb` replace the cherry, and `Materials.js` holds the shared materials.
- The cake team's uncommitted work from `Cake_Changes` (`~/orca/workspaces/2026-SB2-WonderRooms/main`) is applied on top with `git apply --3way`: half cut at `cutY`, `CakeCap.js`, `Icing.js`, horizontal knife cut, spatula above the table, return without the knife. Its tickets/reports are `cake-0*.md` in this folder. Read `cake-00-brief.md` and the `cake-0*-report.md` files for the intent.
- Everything merged cleanly **except `src/anims/pink/AnimPink.js`: 5 conflict hunks** (`<<<<<<< ours` = main/Nora, `>>>>>>> theirs` = cake).

## Resolve: keep the cake logic, bring in main's changes
1. Imports: `Candle` instead of `Cherry`.
2. Constants: `CANDLE_START/END` instead of `CHERRY_*`. Keep `KNIFE_SIZE` (uniform knife scale `this.size * KNIFE_SIZE`). **Drop `SPATULA_Y`**: the cake's cut-height-based spatula rest height replaces it (Nora's value sits at the mountain base, which clips into the table, the exact bug the cake work fixed).
3. Loading: wait on `Promise.all([mountain.ready, Knife.load(), Spatula.load()])`.
4. Spatula: `new Spatula({ bladeWidth, bladeLength, handleWidth })` with `handleWidth = this.knife.handleWidth * this.size * KNIFE_SIZE`. Keep the cake's runtime measuring of the spatula (`measureSpatula`, clearance above `tableTop`).
5. Candle replaces the cherry everywhere (setup, `decorate`, `dispose`), plus `this.candle.update(delta)` every frame so the flame flickers. Check that the candle still rides with the lifted slice and sits on the icing.
6. Knife tilt: main flipped the sign of `rotation.z` for the vertical cut (the blade leads). Apply that to the cake's vertical knife. **Re-check the horizontal cut pose** (`moveHorizontalKnife`), which was tuned on the old knife's axes; the new GLB's tip is +z and its edge −y.
7. Remove every `<<<<<<<`, `=======` and `>>>>>>>` marker, then `git add` nothing (leave the index as it is).

## Rules
- **No commits, no pushes, no merges into other branches.** The user reviews first.
- Don't edit Nora's files (`Knife.js`, `Spatula.js`, `Candle.js`, `Materials.js`) unless the Lead finds it unavoidable; if so, say why in the report.
- No new code comments in `AnimPink.js` (project rule). Nora's comments in her own files stay.
- Every effect reverses on release, and the knife doesn't appear on the way back.
- Setup: run `npm install` in `WonderRooms-Template`. `config/firebaseConfig.js` is already copied in (gitignored).
- Dev server: use a port in 5260–5269 (`npx vite --port 526x --strictPort`). Other servers on 5173–5175 and 5250 aren't yours, so don't kill them. **Before reporting done, stop every dev server you started and confirm the port is free.**

## Done means
- No conflict markers, and `npm run build` passes.
- In the browser, `?color=pink` and `?color=multi`, forwards and in reverse: the icing pours, sprinkles fall, the candle lands and flickers, the vertical and horizontal knife cuts look right with the new knife, the new spatula slides in above the table and never clips, the slice lifts and carries away, and everything reverses without the knife. Other colours still work.
- A report, `merge-01-cake-on-main-report.md`, in this folder: what was resolved and how, the checks with ✅/❌, a few screenshots (`merge-01-*.png`), and anything the user should decide.
