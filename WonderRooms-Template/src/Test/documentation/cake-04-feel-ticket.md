# Ticket cake-04: feel and look pass (Animator)

Read `cake-00-brief.md`, `cake-team.md` and the cake-01/02/03 reports first. Don't commit. No code comments.
You own motion and feel. You may edit `src/anims/pink/**` and `src/anims/shared/Motion.js` (backward compatible only).
Check in a real browser (Orca browser, see the `orca-cli` skill) on `--port 5220`; screenshots go in
`src/Test/documentation/cake-04-*.png`.

## 1. Polish the horizontal cut
cake-02 adds the knife's horizontal cut at `cutY` (user request). Make it read clearly from the default camera: gesture, timing,
sawing, and the visible cut line/gap. Keep the knife hidden on the way back (cake-02 rule).

## 2. Tune
- Icing pour: speed, easing, drip front shape and gloss. Should read as thick icing, not paint.
- Cap look (top of the bottom half and underside of the slice): reads as a cake cross-section from the default camera.
- Timeline windows and `DURATION_IN/OUT` so the full sequence flows: icing → sprinkles → cherry → cuts (+ horizontal cut) →
  spatula in → lift → carry. Reverse (`DURATION_OUT`) feels deliberate, not rushed.
- `CUT_RATIO`: the user asked for a lower cut (cake-02 sets 0.36, table constraint wins). Confirm visually; only go lower than the table constraint never.

## 3. Full visual pass (report each with ✅/❌ and a screenshot where useful)
- [ ] `/?color=pink` and `/?color=multi`, default camera: nothing clips through the table at any moment (spatula, slice, knife).
- [ ] Forward run complete, held state (hover) looks right.
- [ ] Release at: during icing, during cuts, mid-lift, mid-carry, held. Knife never on the way back. Clean end state.
- [ ] Multi: pink together with black and orange running; no interference.
- [ ] `npm run build` passes; no console errors; no comments; **your dev server stopped and port 5220 free**.

Report: `cake-04-feel-report.md`.
