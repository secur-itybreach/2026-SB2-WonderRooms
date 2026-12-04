# full-02 — Button feel on the new table buttons (Animator)

Read `full-00-brief.md` and `full-01-table-textures-report.md` first. Code only, no visual checks.

## Context
The buttons are now the meshes inside `FullRedTableFinal.glb`, sitting in their `ButtonHolder` pieces. Measured in GLB space: Green/Orange/Red discs span x ≈ 5.11…5.71 (thickness ≈ 0.59) while their holders end at x ≈ 5.55, so only ≈ 0.16 (≈ 27 %) of the disc sticks out. Blue/Pink/White discs span z ≈ −4.97…−4.33 (≈ 0.64) with holders starting at z ≈ −4.76, so ≈ 0.21 (≈ 33 %) sticks out. Today `PRESS_DEPTH_RATIO` is 0.35.

## Do
- Make sure the press never pushes a disc fully inside its holder: keep a visible lip (e.g. press ≈ 60–70 % of the part that sticks out). Prefer deriving it from the holder/disc geometry over a magic number; if you keep a constant, justify it in the report.
- Check hover/glow still read well with the baked map (white base colour × map): glow and hover values are yours to tune, keep the same behaviour (damped glow while active, slightly lighter on hover).
- Don't change the button API, the station mapping or anything outside `TableButton.js` (and `Stations.js` only if strictly needed).

## Done when
- `npm run build` passes; report `full-02-button-feel-report.md` with the values chosen and why.
- Your dev server (if any) is stopped and its port free.
