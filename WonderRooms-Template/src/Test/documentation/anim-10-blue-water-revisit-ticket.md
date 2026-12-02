# anim-10: blue water revisit

Ticket from the user, passed on by the coordinating session ("2026-sb2-wonderrooms-90"). The anim-09 tsunami was not what the user had in mind, so blue goes back toward the original. Same checkout (`main`, `WonderRooms-Template/`) and constraints as anim-09.

The user's words: "We wanted to be the same length and speed as the old version. Just revisit the texture of the water to make it look more low poly-ish. But the water should land and stay on its coloured section. With the whale swimming in it. The damage would just be made around its zone kind of like the parking animation."

## Goal
1. **Timing:** same length and speed as the old blue (`7750b72`, `WaterEffect.js`):
   - 3 s in, 2.4 s out
   - the same wave height and width, and the same front travel
   - anim-08's smoothing (`Timeline`, `easeOutQuad` surge) is allowed on top
   - drop the 8 s story, the tall wall and the long backwash
2. **The whale is back:** restore `Whale.js` (the `7750b72` version plus the anim-08 damping tweak) and have it swim in the water as before. `public/whale.glb` is requested again.
3. **The water lands and stays on its coloured section:**
   - It arrives, settles and covers the blue section for as long as the effect is active.
   - It is confined to the section bounds, with no spill onto the neighbours.
   - It drains on release.
4. **Low-poly water look:**
   - faceted, flat-shaded triangles (for example flat normals from screen derivatives, or a quantised displacement grid)
   - a few flat colour bands and simple crisp foam
   - the palette still comes from the station colour
5. **Damage only around its zone, like green's parking:**
   - No section-wide Voronoi tearing.
   - Use a localised impact like green's `GroundEffect` / `DustBurst` / `Vegetation.blast`: a modest crushed or eroded zone where the water lands or along its edge, plus a small burst of debris and spray there. Keep it small and readable.
   - Remove the anim-09 parts that go beyond that. `Debris` and `Spray` may be reused at a smaller scale or deleted.

## Kept
- **Release:** an exact restore, including a mid-way release and 3 clicks in 0.6 s.
- **Placement:** section-agnostic, plus a swap test with `Stations.js` restored byte-identical.
- **Code structure:** the AnimColor shape and a full `dispose()`.
- **Rules:**
  - no comments and no new dependencies
  - `MountainModel.js` untouched. It now carries the baked texture maps, so the water should keep the baked map underneath where it is shallow.
  - `package.json`, `public/` and `src/Test/` code untouched
- **Performance:** with all six effects running.

## Deliverables
- This ticket and `anim-10-blue-water-revisit-report.md`.
- One line at the top of `anim-09-blue-tsunami-report.md` saying it was superseded by anim-10 at the user's request. anim-09's docs stay in place.
- Before reporting, stop every dev server and browser started and confirm the ports are free.
- A report back to the coordinating session with the same structure as before, plus the files changed, added and deleted since anim-09.
