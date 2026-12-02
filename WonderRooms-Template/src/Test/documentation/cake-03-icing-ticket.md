# Ticket cake-03: animated pink icing on the terrain (Programmer)

Read `cake-00-brief.md` (5.D), `cake-team.md` and the cake-01/02 reports first. Don't commit. No code comments.
Files: `src/anims/pink/AnimPink.js`, new `src/anims/pink/Icing.js` (the shader patch), `CakeSideMaterial.js` if colours are shared.

## What
When pink plays, the first beat is **pink icing poured from the peak**, flowing **down** the terrain of the pink section with a soft,
wavy drip front, glossy. Then the sprinkles fall on it. It reverses (flows back up and vanishes) on release.

## How
1. `Icing.js` exports a class (or function) that patches a `MeshStandardMaterial` with `onBeforeCompile` and shares one uniform set:
   - `uIcing` (0→1 progress), `uIcingTop` (= `sectionTop` + a little), `uIcingBottom` (where the flow stops: the terrain foot,
     ≈ the base slab top 0.22, or lower so it reaches the edge; pick what looks right), `uIcingColor` (`#ff8fc2`, same as `CakeIcing`),
     `uIcingRoughness` (≈0.3), `uRest` (matrix: the mesh's rest world matrix in mountain-group space).
   - Vertex: pass the **rest-frame** position (`uRest * vec4(position, 1)`) and normal to the fragment, so the icing stays glued to
     the terrain when the slice moves (the slice's `modelMatrix` changes, the rest frame doesn't).
   - Fragment: front height `front = mix(uIcingTop, uIcingBottom, uIcing)` plus value noise on x/z (wavy drip edge, a few drips
     longer than others); iced where `restY > front`, with a soft edge (smoothstep a few mm). Mix `diffuseColor` to the icing colour
     and lower `roughness` there. Fade it on steep/downward faces (`normal.y` small) so the vertical sides of the base slab
     don't turn fully pink; drips may run a little down them.
   - Set `customProgramCacheKey` so the patched program doesn't collide with unpatched materials.
2. Apply it to **all** pink-section materials (`mountain.getSectionMaterials("pink")`) **and** to the static bottom-half materials
   from cake-01 (cloning loses `onBeforeCompile`, so patch the clones explicitly). Same uniforms object everywhere.
   Section clipping planes and the cut plane must keep working (they do if you only add chunks).
3. Timeline: icing is the first beat. Add `ICING_START = 0` / `ICING_END ≈ 0.16` and shift sprinkles to start ≈0.10 (overlap),
   keeping the rest of the windows' order. Raise `DURATION_IN` by ≈1.5 s so the later beats keep their speed. Ease the pour
   (`easeInOutSine` or similar). `uIcing = 0` must leave the materials looking exactly as today.
4. The cake walls' top band (`CakeIcing`) and the cap's icing rim are the same pink, so the cut shows icing on top of sponge.
5. Clean up: restore/unpatch or dispose properly in `dispose()`; no leak when toggling 10 times.

## Acceptance criteria (Manager, `/?color=pink` and `/?color=multi`, default camera)
- [ ] Icing starts at the peak and flows down with a wavy front, glossy, pink `#ff8fc2` family, only on the pink section.
- [ ] It stays glued to the lifted slice and to the static bottom half; no seam at the cut beyond the cap's pink rim.
- [ ] Sprinkles land on icing; cherry on top as before.
- [ ] Release at any time: everything reverses, icing last (flows back up and disappears). Toggle 10× fast: no leftovers.
- [ ] Other sections unaffected. `npm run build` passes; no console errors; no comments; dev server stopped and port free.

Report: `cake-03-icing-report.md`.
