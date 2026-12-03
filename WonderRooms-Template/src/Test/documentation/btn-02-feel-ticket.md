# btn-02 — Feel pass (Animator)

Read `btn-00-brief.md` and the btn-01 report first. **No browser, no screenshots** — the user checks visually.

From the code and the GLB sizes, review and tune: press depth along the axis (the disc must not go through the far side of the table edge or leave a gap; reason from the bounding boxes, `Table_Red_02.glb` included), damping, glow intensity, hover lightening, and that the press direction really is inwards for all six buttons (check the sign logic against the positions in the brief). Keep values as named constants at the top of `TableButton.js`, no comments.

End your report `btn-02-feel-report.md` with a **checklist for the user** (what to click and what to look at in `/?color=multi`), and list every value you picked without seeing it, so the user can ask for changes.
