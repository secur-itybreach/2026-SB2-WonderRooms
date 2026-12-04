# full-02 — Button feel on the new table buttons

## What was built
Only `src/TableButton.js` changed. `Stations.js`, `TableModel.js`, the API, and the station mapping are the same as before.

- **Press depth from the holder geometry.** After `table.ready`, each button looks through every `ButtonHolder*` part. It does this in table-group space. A holder matches when its bounds contain the disc centre on the two axes the button doesn't press along. If several match, the button takes the closest one. The exposed lip is the distance from the disc's outer face to the holder's outer face along the press axis. The press depth is **65 %** of that lip (`PRESS_EXPOSURE_RATIO = 0.65`), the middle of the 60–70 % range in the ticket.
- **Fallback:** if no holder matches or the lip comes out ≤ 0, the depth is **20 % of the disc thickness** (`FALLBACK_PRESS_RATIO = 0.2`). That is about 65 % of the roughly 30 % that sticks out today, so the fallback keeps a lip too.
- **Glow on baked buttons.** The lit material now carries the baked `map` itself, so the first frame isn't blank before the table assigns it. It also uses `emissive = white` with `emissiveMap = map`. The glow therefore brightens the bake in its own colours instead of covering it with a flat station colour. `update()` keeps `emissiveMap` synced to `map`, so the `?uvdebug` grid/baked toggle still works with the glow.
- **Glow strength.** Baked buttons are capped at `BAKED_GLOW_INTENSITY = 0.8` instead of 1.4. The emissive is now the bake, not a flat colour, and 1.4 over a lit bake would wash it out. In unlit mode the colour becomes ×1.8 instead of ×2.4, for the same reason. The fallback buttons (WhiteButton, with no texture) keep the old behaviour: emissive is the station colour at 1.4.
- **Hover on baked buttons:** the colour multiplier is ×1.15 (`BAKED_HOVER_GAIN`). It was ×1.08, which is hard to see on a dark bake. Untextured buttons keep `offsetHSL(+0.08)`.
- **Roughness** now uses `table.roughness`, which defaults to 0.75, instead of a separate 0.6. A button at rest now looks the same as the table's own material for that mesh.

## Measured values (GLB space, from accessor bounds)
| Button | Axis | Disc outer face | Holder outer face | Lip | Press (65 %) | Old press (35 % thickness) |
| --- | --- | --- | --- | --- | --- | --- |
| Orange/Red/Green | x | 5.78 | 5.62 | 0.16 | ≈ 0.10 | ≈ 0.21 (went past the holder) |
| Blue/Pink/White | z | −5.07 | −4.86 / −4.85 | ≈ 0.21 | ≈ 0.14 | ≈ 0.22 (went past the holder) |

When pressed, about 0.06–0.07 of each disc stays visible.

## Checks run
- `npm run build` passes. The only warning is the existing chunk-size one.
- I printed the button and holder bounds with a read-only Node script that parses the GLB JSON; the script was in the scratchpad and was then deleted. Each disc's centre falls inside exactly one holder's bounds on the two non-press axes.
- I reviewed the diff: there are no comments, and `git diff --check` is clean. I started no dev server, and port 5220 is free.
- No visual check was done, per the brief.

## Judgement calls / for the user's visual check
- The values 0.65, 0.8 glow, and ×1.15 hover were picked without seeing them. Tune them in the constants at the top of `TableButton.js`.
- WhiteButton has no texture and uses the dark fallback `#14161b`, so its glow (emissive = that colour) is still almost invisible, as before. A white-ish glow colour for the black station would fix that, but it would mean changing the station colour or adding a parameter. I left it alone.
- In `?uvdebug` grid mode the grid counts as a map. WhiteButton therefore uses the "baked" glow and hover path while the grid is shown, which is fine for a debug view.

## Commit
Working tree only. Nothing was committed.

## Manager review (Manager_Table)
- I ran `npm run build` again: ✅ it passes. Only `TableButton.js` changed for this ticket, and it has no comments.
- The press depth comes from the geometry: for each button, the code finds the holder that contains it on the two other axes and presses 65 % of the part of the disc that sticks out. If no holder is found, it presses 20 % of the disc thickness. All bounds are measured in table-group space, the same as full-01.
- Minor: the lit material's `emissiveMap` keeps the baked map in `?uvdebug` grid mode, so the glow shows the baked texture over the grid. This only affects the debug view and is acceptable.
