# Phase btn-02 — Button feel pass (Animator_Buttons)

## What was built
- `src/TableButton.js`: magic numbers moved to named constants at the top (no comments). Press depth ratio changed from 0.6 to **0.35**. Nothing else changed in behaviour.

```js
const PRESS_DEPTH_RATIO = 0.35;
const POSITION_DAMP = 30;
const GLOW_INTENSITY = 1.4;
const GLOW_DAMP = 12;
const HOVER_LIGHTNESS = 0.08;
const ROUGHNESS = 0.6;
const MOMENTARY_RELEASE_MS = 120;
```

## How it works — measurements and reasoning
I read the bounds from the GLB data (node transforms + POSITION accessors) and the `Table_Red_02.glb` vertices near each button. Everything is in table/Blender units before the table group's uniform scale, so the ratios stay the same at any scale.

| Button | Thin axis / thickness | Table face | Disc's outer face | Visible part outside the table | Old press (0.6) | New press (0.35) | Still visible when pressed |
|---|---|---|---|---|---|---|---|
| BlackWhite | z / 0.405 | z −5.281 | z −5.493 | 0.212 | 0.243 ❌ sinks in fully | 0.142 | 0.070 |
| Blue | z / 0.405 | z −5.202 | z −5.480 | 0.278 | 0.243 (0.035 left) | 0.142 | 0.136 |
| Pink | z / 0.405 | z −5.211 | z −5.493 | 0.282 | 0.243 (0.039 left) | 0.142 | 0.140 |
| Orange | x / 0.378 | x 6.070 | x 6.294 | 0.224 | 0.227 ❌ sinks in fully | 0.132 | 0.092 |
| Red | x / 0.378 | x 6.072 | x 6.353 | 0.281 | 0.227 (0.054 left) | 0.132 | 0.149 |
| Green | x / 0.378 | x 6.076 | x 6.353 | 0.277 | 0.227 (0.050 left) | 0.132 | 0.145 |

- **Why the old depth was wrong:** each disc is already partly inside the table at rest. Only 0.21–0.28 of it is visible outside. With the old 60 % press, BlackWhite and Orange would disappear completely into the table, and the others would end up as thin slivers.
- **Why 0.35:** with this ratio every disc keeps 0.07–0.15 visible when pressed, which reads as "pushed in". I kept a single ratio of the thickness (as the brief asks) instead of a per-button depth, so BlackWhite is the shallowest one left showing.
- **No pass-through or gap:**
  - The press only moves inwards, into the solid table edge, which is far deeper than 0.14, so a disc can't come out through the far side.
  - Each disc's inner face is already embedded in the table at rest (e.g. BlackWhite: inner face z −5.088, table face −5.281), so there is never a gap.
- **Direction check:** the code uses the button's centre in parent space and its thin axis, then presses towards the origin (the sign is the opposite of `center·axis`). Every press goes inwards:
  - BlackWhite / Blue / Pink: centre z ≈ −5.29, so they press **+z**.
  - Orange / Red / Green: centre x ≈ +6.1–6.16, so they press **−x**.
- **Damping and glow:** I kept these at the old values (position damp 30 ≈ 0.1 s to settle, glow 1.4 with damp 12 ≈ 0.25 s fade), because the brief asks for the same animation as before.
- **Black button glow:** its colour is `#14161b`, so its emissive glow is barely visible. It was the same with the old `Button3D`. I didn't change it.

## Checks run
- `npm run build` ✅ (only the existing >500 kB chunk warning).
- `git diff --check` ✅. There are no comments or leftover number literals for these values in `TableButton.js`.
- No dev server started. `ss -ltnp | grep :52` shows no listener on 5220 ✅.
- No browser, screenshots or commits.

## Values picked without seeing them (ask to change)
| Constant | Value | Effect |
|---|---|---|
| `PRESS_DEPTH_RATIO` | 0.35 (was 0.6) | Higher = deeper press. Above about 0.52, BlackWhite disappears into the table, and above about 0.59, Orange does too. |
| `POSITION_DAMP` | 30 | Speed of the press and release. Lower = softer and slower. |
| `GLOW_INTENSITY` | 1.4 | Brightness of the active glow. |
| `GLOW_DAMP` | 12 | Speed of the glow fade in and out. |
| `HOVER_LIGHTNESS` | 0.08 | How much lighter a button gets on hover (HSL lightness). |
| `ROUGHNESS` | 0.6 | Material roughness. The old procedural buttons used 0.8. |
| `MOMENTARY_RELEASE_MS` | 120 | Only used for momentary buttons. All stations use toggle mode. |

## Deviations / open questions
- The press depth is 35 % of the thickness instead of the brief's ≈ 60 %. 60 % would push the button fully into the table for BlackWhite and Orange (see the table above).
- The black button's glow is almost invisible. If you want it to show, a separate emissive colour for black is an option.

## User checklist (`/?color=multi`)
1. Hover over each of the 6 buttons. The cursor becomes a pointer and the button gets slightly lighter. Moving off restores both.
2. Click **BlackWhite, Blue, Pink** (the back side of the table). Each disc moves **into** the table and still shows a visible lip. It glows, and its animation starts.
3. Click **Orange, Red, Green** (the front side of the table). Same as step 2: each moves into the table, stays visible, glows, and its animation starts.
4. Click each one again. It comes back out to its rest position, the glow fades, and the animation stops.
5. Press on a button, drag off it, then release. Nothing should toggle.
6. Check the depth and look: is the press deep enough? Is the glow too strong or too weak? Is the hover visible? Give me new values from the table above if any of them is off.
7. Check the speed: the press should snap in about 0.1 s and the glow should fade in about 0.25 s.

## Commit
None. These are working-tree changes for review.

btn-02 done

## Manager review (Manager_Buttons)
- Diff: constants only at the top of `TableButton.js`, no comments. ✅ Build re-run by Manager ✅.
- Deviation accepted, but flagged to the Architect and user: `PRESS_DEPTH_RATIO` is 0.35, not ≈0.6. The measured visible part of each disc (0.21–0.28) means 0.6 would sink BlackWhite and Orange fully into the table.
- Dev server left running for the user on 5210.
