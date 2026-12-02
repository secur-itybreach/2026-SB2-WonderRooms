# Ticket anim-02: placeholder 3D models (3D worker)

Worktree: `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/Animation_Branch/WonderRooms-Template`.
Context: `session-animations.md` (same folder). Don't commit.

## Rules
- **three.js code only**: primitives, `LatheGeometry`, `ExtrudeGeometry`, `TubeGeometry`, `CatmullRomCurve3`,
  `BufferGeometryUtils.mergeGeometries`, `CanvasTexture` for gradients. **No Blender, no Blender MCP, no GLB.**
- Only create files inside `src/anims/<colour>/`. Don't touch `App.js` or anything outside those folders
  (the Programmer is refactoring App.js at the same time).
- Each model is an ES class: `.group` (a `THREE.Group` with its origin as described below), `dispose()`
  that frees every geometry, material and texture. Meshes `castShadow = true`.
- The model only knows how to **pose itself** through the setters below (values 0..1 or radians).
  No timers and no state machines: the Programmer animates it in ticket anim-03.
- No comments in the code. Stylised, readable, low-poly placeholder look, `MeshStandardMaterial`.
- Units are scene units: the mountain is 8.6 wide and about 1.5–2 tall, a section is about 4 × 2.5.

## Models
### `src/anims/red/Ufo.js`
Classic saucer: a flat lathe body, a glass dome and a ring of small emissive lights. About 0.6 wide.
Origin at the saucer centre.
- `.beam`: a downward cone (open ended, additive, transparent, emissive red/green) with its tip at the saucer.
- `setBeam(t)`: 0 = beam hidden, 1 = fully visible.
- `setBeamLength(length)`: the cone reaches `length` units down (scale, not rebuild).
- `setLights(phase)`: chase pattern on the ring lights (phase in radians).

### `src/anims/black/BlackHole.js`
A pure black sphere (event horizon), a flat accretion disc (ring, `CanvasTexture` gradient orange→purple,
additive) and an outer glow (billboard sprite or back-face sphere). About 1.2 wide at size 1.
Origin at the centre.
- `setSize(t)`: 0 = invisible point, 1 = full size.
- `setSpin(angle)`: rotates the disc texture/mesh.

### `src/anims/pink/Knife.js`
A chef's knife: an extruded blade with a bevel and a handle. Blade about 2.6 long. Origin at the **blade
tip**, blade pointing down -Y in its rest pose, so the Programmer can plunge it straight in.

### `src/anims/pink/Cherry.js`
A glossy red sphere with a curved stem (`TubeGeometry`). About 0.35 wide. Origin at the bottom of the sphere.

### `src/anims/pink/CakeLayers.js`
The inside of the cake, shown on the cut faces of the lifted slice: horizontal bands of sponge (cream)
and pink icing. `new CakeLayers({ width, height, depth, layers = 4 })` makes a box of stacked slabs
(icing thinner than sponge), with its origin at the bottom centre. `setSize(width, height, depth)` rescales it.

### `src/anims/orange/Monster.js`
A blobby orange monster (squashed sphere body with noise on its vertices), two or three big eyes with
pupils, and 5–7 tentacles (`TubeGeometry` along curves). About 2 wide at rest. Origin at the bottom centre
of the body; it faces +Z.
- `setReveal(t)`: 0 = squashed down and hidden (scale y about 0), 1 = standing.
- `setSpread(t)`: 0 = tentacles curled at the body, 1 = tentacles laid flat on the ground reaching about 2.5
  units out and the body flattened into a puddle, so it can cover a zone.
- `lookAt(x, z)`: pupils turn toward a local point.
- `setWobble(time)`: idle jiggle of the body vertices or scale.

## Preview (dev only)
`src/anims/models-preview.html` + `models-preview.js`: one page that places every model in a row with
OrbitControls and a lil-gui slider per setter, so the user can check them. Vite serves it at
`/src/anims/models-preview.html`. It isn't part of the build.

## Acceptance criteria
- [ ] The 6 model files exist with the API above; `dispose()` frees everything (no leftover geometries
      in `renderer.info.memory` after dispose in the preview).
- [ ] Every setter works live in the preview page with no console errors.
- [ ] `npm run build` passes. No files outside `src/anims/<colour>/` + the preview page.
- [ ] No comments in the code.
