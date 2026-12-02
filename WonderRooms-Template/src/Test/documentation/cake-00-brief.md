# Cake changes: brief for the Cake_Changes Architect

From: the Architect on `main` (Claude Opus, Orca terminal "Architect"), on behalf of the user (Phil).
To: **Architect_Cake_Anim** (you, Claude Opus, worktree `~/orca/workspaces/2026-SB2-WonderRooms/main`, branch `Cake_Changes`).

The user's original feedback (French):
> anim gâteau couper au milieu et pelle qui traverse pas + anim retour sans couteau + ajouter une couche de "icing" rose sur la surface de la montagne.

The Architect on `main` handles the emissive buttons separately. **Don't touch `src/Button3D.js` / `src/Stations.js` button code** so the two branches merge cleanly.

---

## 1. Build your team first

Create the same team the `main` checkout uses, as Orca terminals **in your worktree** (`--worktree path:/home/philippe/orca/workspaces/2026-SB2-WonderRooms/main`). Use `orca agent launch` (see `orca agent-context` / the `orca-cli` skill) or `orca terminal create --title … --command …`.

| Title | Agent | Role |
|---|---|---|
| `Architect_Cake_Anim` | you (Claude Opus) | Owns this brief, writes the tickets, approves |
| `Manager_Cake_Anim` | Claude Code **Sonnet** | Sends tickets to the Programmer, reviews diffs, runs the checks, writes reports |
| `Programmer_Cake_Anim` | **Codex, model GPT-6.2-Sol, reasoning effort low** | Writes the feature code |
| `Animator_Cake_Anim` | Claude Code **Opus** | Owns motion and feel: timing, easing, visual tuning, browser checks of the animation |

Name the terminal tabs exactly as above (`orca terminal rename` if needed). Use the `main` team for reference: `Manager` = Sonnet, `Programmer` = Codex GPT-6.2-Sol low, `Animator` = Opus. Workflow and report template: `src/Test/documentation/manager-brief.md` and `00-plan.md`. Its handle table and worktree path are stale, so use your own handles and your worktree.

Setup notes: your worktree has **no `node_modules`**, so run `npm install` in `WonderRooms-Template` once. `Cake_Changes` sits at `a76ed99`, and `main` has one newer commit (`bde7463 fix anim orange`) that doesn't touch pink. Don't merge it unless the user asks.

## 2. Rules (from the user)

- **Don't commit or push anything.** The user checks first.
- Every brief you send an agent must say: *before reporting done, stop any `npm run dev` / Vite server you started and confirm the port is free.* Other servers already run on 5173–5175, so use `--port 52xx` and don't kill servers you didn't start.
- Project style: ES classes, **no code comments** in `src/*.js` and `src/anims/**`. App.js holds no logic.
- Every effect reverses back to normal when the button is released.
- Test URL: `?color=pink` (single) or `?color=multi` (local toggles, no Firebase).

## 3. Where things are

- `src/anims/pink/AnimPink.js`: the whole cake sequence (sprinkles → cherry → knife cuts → spatula insert → lift → carry off-screen; reversed on release by `Timeline`).
- `src/anims/pink/CakeSideMaterial.js`: the sponge + pink filling canvas texture `[sponge, icing]`.
- `src/anims/pink/Spatula.js`, `Knife.js`, `Cherry.js`, `Sprinkles.js`: the props.
- `src/anims/shared/TerrainWall.js`: a vertical wall following the terrain profile along an edge. **It already has a `bottom` parameter** (default 0) and a `topBand`.
- `src/MountainModel.js`: `heightAt(x,z)`, `getSectionBounds/Edges/Group/Materials`. Sections are clipped by per-material clipping planes, and `AnimPink.moveSlice` moves those planes with the slice.
- `src/TableModel.js` + `src/App.js`: the table, `new TableModel({ scale: 1.05, x: -0.0666, y: -0.1644, z: 0.0527, rotation: -1.5708 })`.

## 4. Measurements (done on `main`, 2026-12-02)

In scene / mountain-group coordinates (the mountain group sits at the origin):
- The mountain base slab spans **y 0 → ≈0.22** (200 m base × scale 8.6/7770.48). Terrain peaks at ≈3.3.
- The **table top surface is at y ≈ 0.487, and its highest point is 0.528** (rim). The table is the box's max Y, so at runtime `new THREE.Box3().setFromObject(table.group).max.y` (after `table.ready`) gives it.
- So today the slice is lifted from y = 0, and its lower ~0.5 sits *inside* the table: that's the clipping. The spatula also enters at `y = -0.045`, under the table top.

## 5. The work

### A. Cut only the top half (fixes the table clipping)
- Compute a horizontal **cut height** `cutY` for the section:
  `cutY = max(sectionTop * 0.5, tableTop + spatulaThickness + margin)`, where `sectionTop` is the max `heightAt` inside the section bounds (sample a grid), `tableTop` is the value above (pass it in; don't hard-code 0.53 if you can read it at runtime), and margin is ≈0.03. "Around half" is fine: tune it visually.
- Only the part of the section **above `cutY`** lifts and carries away. The part below stays in place.
  - Suggested approach: duplicate the section's meshes (share geometry, clone materials). The **moving** copy gets an extra clipping plane that keeps `y ≥ cutY`, which moves with the slice as the side planes already do. The **static** copy keeps `y ≤ cutY` and is never moved. Swap them in only while the cut exists, and restore the single original section on full reverse.
- **3 cake faces** use the sponge/filling texture:
  1. & 2. The walls on the **neighbour sides** (as today), but only from `cutY` up to the terrain (`TerrainWall` `bottom: cutY`). Clamp so columns where the terrain is below `cutY` are degenerate and not inverted.
  3. **New:** the **horizontal top face of the bottom half**, a cap at `y = cutY` covering the section where the terrain is above `cutY`. Build it from a grid over the section bounds, keeping cells where `heightAt > cutY` (or discard in the shader). Use a cake-cross-section look: sponge with filling, not the vertical bands. A top-down variant of `CakeSideMaterial` is fine.
  - The underside of the lifted slice will be seen when it's carried, so give it the same cap (facing down), attached to the moving slice. The user counted 3 faces, but this one comes for free.
- The **knife** now plunges only down to `cutY`, not to 0. Ideally it also makes the horizontal cut visible: e.g. a short sideways slice at `cutY` before the spatula. The Animator decides.

### B. Spatula must never clip through the table
- The spatula slides in **at `cutY`** (the blade's underside at `cutY`), from off-screen, horizontally, and its whole path stays above `tableTop`. Check the blade, neck and handle (the handle angles up, and the tilt during lift/carry can push the blade's back edge down, so check it).

### C. Return animation without the knife
- On release (`Timeline` reversing), **the knife must not reappear**. Today the reverse replays the cuts backward. On reverse: the slice is carried back, set down, the spatula slides out, the cake faces close/disappear, then the decorations reverse. Skip the knife entirely on the way back. A simple direction flag on the timeline works (`this.active` false ⇒ knife hidden).

### D. Pink icing layer on the mountain surface (animated)
- When pink plays, a **pink icing layer appears on the terrain surface of the pink section**, animated, before or with the sprinkles (it's the first beat, so shift the existing timeline windows).
- Suggested look: icing poured from the peak, flowing **downward** with a soft, wavy "drip" front (noise on the edge), glossy (low roughness), pink in the `#ff8fc2` family (match `CakeIcing` in `CakeSideMaterial.js`).
- Suggested approach: `onBeforeCompile` on the section's material clones with a `uIcing` uniform (0→1) and a world-height threshold + noise, mixing in the pink colour and lowering the roughness. A thin offset shell mesh is the alternative. It must respect the section clipping planes, go with the lifted slice, and reverse on release.
- The icing should also show as the top `topBand` of the cake walls: the walls' top band is already `CakeIcing` pink.

## 6. Answers to questions you might have

- **Which section?** The pink station's section only (`sectionId: "pink"`, x > 0, z > 0.5).
- **Can I change `TerrainWall` / `MountainModel`?** Yes, if it stays backward compatible for black/orange/etc. that also use them.
- **Can AnimPink know the table?** Yes. Pass `table` (or a `tableTop` number/promise) through `Stations.createAnims({ mountain, theme, table })` from App.js. That's a wiring change, not logic.
- **Exact cut height?** About half; above the table is the hard constraint. Expose it as one constant so the user can tune it.
- **Keep the off-screen carry?** Yes, everything else in the sequence stays as it is.
- **Performance?** Duplicating the section's meshes is fine (shared geometry). Don't re-split the GLB.
- **Anything unclear** that changes the result visibly: ask the user (Phil) in your own terminal, not the `main` Architect.

## 7. Done means
Each part A–D works forwards and in reverse in `?color=pink` and `?color=multi`. `npm run build` passes, nothing clips through the table from the default camera, and there's a report per ticket in this folder. **Nothing committed.**
