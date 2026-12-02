# Ticket anim-08: animation polish pass (Animator)

Checkout: `/home/philippe/Documents/Projects/Ecal/Second-Year/01/Semaine-Bloc/2026-SB2-WonderRooms/WonderRooms-Template`, branch `main`, on top of `7750b72` (Full color animations v_1).
Sent on 2026-12-02 by the Claude session that coordinates the team, at the user's request: "better speed curves, more detailed, smoother and better looking overall". The brief below is the text sent to the Animator, unchanged.

---

You are the Animator on the WonderRooms team. Task: polish all six colour animations: better easing and speed curves, smoother motion, more detail, better looking overall.

Where: this checkout, branch main, folder WonderRooms-Template/. The animations are src/anims/<colour>/Anim<Colour>.js (red, black, orange, pink, green, blue) plus their models in the same folders and src/anims/shared/. Frame timing is in src/Stage.js and src/Stations.js. Context: the vault notes "/home/philippe/Documents/Obsidian Vault/projects/WonderRooms/2026-12-01 Session 2 - Animation branch, seven tickets.md" and the tickets/reports in WonderRooms-Template/src/Test/documentation/anim-0*.md. Read the six Anim files fully before you change anything.

What to improve (your judgement, per colour):
- Easing: replace linear or abrupt progress with proper curves (ease-in-out, anticipation, overshoot/settle, springs where they fit). Stagger elements so things do not all start and stop on the same frame. Keep durations readable for an installation: not sluggish, not jumpy.
- Smoothness: no pops, no snapping between phases, continuous velocity across phase boundaries, frame-rate independent (delta-based), and reversal mid-way must look smooth too.
- Detail: secondary motion (bob, wobble, follow-through, small particles, light/emissive pulses) where it adds something. Models may gain detail, built in three.js code only.
- Fix along the way: black's progress uses the uncapped elapsed from Stage.start, so it jumps after the browser tab was hidden. Make every animation use capped delta. Red's contour lines bleed onto the section's cut side wall: fix if you can.

Hard constraints (from the user's earlier decisions):
- Every effect still reverses back to the untouched section on release, including when released mid-way or toggled rapidly (3 clicks in 0.6 s must end in the right state).
- Animations stay section-agnostic: placement only from getSectionBounds / getTerrainBounds / heightAt / getSectionEdges, so swapping colours (side/row in Stations.js) stays a config-only change. Run a swap test (e.g. black <-> pink), then revert Stations.js exactly.
- Keep the AnimColor shape: constructor, setActive, update(delta), dispose. dispose() must free every geometry, material and texture you add.
- No comments in src/*.js or src/anims/** (grep -rnE '//|/\*' src/*.js src/anims must stay empty).
- No new dependencies, no GLB/Blender, do not touch package.json, public/ or src/Test/ code. Firebase must stay a separate lazy chunk (StationSync-*.js) so ?color=multi loads none.
- Do not commit, push or merge. Leave everything in the working tree.
- Keep performance: all six running at once must not drop frames.

How to check:
- npm run build passes.
- Dev server, open /?color=multi, toggle each colour, release mid-way and fully, all six at once; no console errors. Watch the motion over time, not just still screenshots (e.g. several screenshots per second, or a frame-time log of the eased values).
- /src/anims/models-preview.html still works if you change models.

Report back when done: send a message to the Claude session "2026-sb2-wonderrooms-90" (SendMessage) with, per colour: what you changed and why, durations/easings used, the checks you ran with their results, git diff --stat, and anything you left open or are unsure of. If you need a decision from the user, ask there instead of guessing.

---

Added afterwards at the user's request (2026-12-02): every agent stops each `npm run dev` / Vite server it started before it reports. The Animator stopped its server on port 5199 after this ticket.

Report: `anim-08-animation-polish-report.md`.
