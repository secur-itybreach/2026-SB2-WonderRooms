# anim-07: spatula enters from the exit side
## What was built
- `src/anims/pink/AnimPink.js` only: the spatula now appears outside the slice's exit edge (the outer edge chosen in anim-06), slides in flat under the slice blade first, lifts it and pulls back out the way it came, carrying the slice through the same edge to the held position. Release reverses the whole path. Easing, overlap and mid-way release blending are kept.
## Checks run (Manager, Orca browser, `/?color=multi`)
- Default layout: the blade arrives from outside the lower-left edge (the screen-left side), slides under the slice, and the slice leaves through that side; no crossing over or through the mountain ✅
- Held position: the slice and the blade are fully in view; only the thin handle trails towards the left ✅
- Mid-way release then re-trigger (click, +3 s release, +1 s trigger again): no jump, and a full release returns to the untouched section ✅
- Swap test (black ↔ pink, reverted, layout confirmed identical): pink now sits back-right. With no left-facing outer edge it uses the camera-facing fallback: the spatula enters from the right, the slice leaves on the right and stays in view ✅. Marginal: the slice and the spatula handle sit at the right edge of the 444 px test viewport, and the handle touches it (the blade stays inside). Same margin point as in anim-06.
- `npm run build` passes ✅; no console errors or warnings ✅; no comments ✅; `package.json` and `public/` unchanged ✅
- Firebase mode not tested ⚠️
## Deviations / open questions
- None beyond the right-edge margin in the swapped layout.
## Commit
Not committed (pending approval).
