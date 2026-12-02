# Ticket anim-04: walls, shards, spatula, sprinkles (3D worker)

Worktree: `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/Animation_Branch/WonderRooms-Template`.
Read `session-animations.md` first. Same rules as anim-02: three.js code only, no GLB, no Blender, no comments,
classes with `.group` (or `.mesh`) and `dispose()`, no timers or state machines. Don't commit.

## Why (user feedback 2026-12-01)
- The mountain is an open shell: we **don't** use the solid fill. When a section moves away, its neighbours'
  cut faces look hollow. They need solid walls that follow the terrain profile.
- The black hole must break its chunk into pieces, not suck up one rigid block.
- The cake gets sprinkles, a cherry in the middle and a spatula that carries the slice aside. The cut faces
  (on the slice and on its neighbours) show cake layers and filling.

## Files
### `src/anims/shared/TerrainWall.js`
A vertical ribbon under the terrain along one straight edge.
`new TerrainWall({ heightAt, from: {x, z}, to: {x, z}, normal: {x, z}, samples = 64, bottom = 0, material })`
- Top vertices at `heightAt(x, z)` along the segment, bottom vertices at `bottom`. The face points along `normal`.
- UVs: u along the edge (0..1), **v = world height / max height of the wall**, so a material can band by height.
- `.mesh`, `setMaterial(material)`, `dispose()` (frees its geometry only; the material belongs to the caller).

### `src/anims/black/TerrainShards.js`
Breaks a terrain area into solid chunks that exactly cover it.
`new TerrainShards({ heightAt, bounds: {xMin, xMax, zMin, zMax}, count = 24, seed = 1, resolution = 6, material })`
- Jittered Voronoi-like cells (or jittered grid cells cut by random lines) clipped to `bounds`. Each shard is a
  **closed** prism: a top surface sampled from `heightAt` (`resolution` samples across), side walls and a flat
  bottom at y = 0.
- Each shard is its own `Mesh` with its **origin at its centroid** (so it can tumble), in `.shards`, all inside `.group`.
- Together the shards line up with the terrain surface they replace (no visible jump when swapped in).
- `setMaterial(material)`, `dispose()`.

### `src/anims/pink/CakeSideMaterial.js`
`createCakeSideMaterial()` returns a `MeshStandardMaterial` with horizontal bands by UV v: cream sponge,
thin pink icing/filling lines, a thicker pink icing band at the top (v near 1). Use a `CanvasTexture`.
Designed for `TerrainWall`'s UVs. `dispose` frees the texture through `material.userData.dispose()`.

### `src/anims/pink/Spatula.js`
A cake server: a flat, slightly tapered blade with a thin rim and an angled handle.
`new Spatula({ bladeWidth = 1.6, bladeLength = 2.2 })`. The blade lies flat in XZ, pointing +Z, origin at the
blade centre underside, handle going back along -Z and up. `setSize(width, length)` rescales the blade.

### `src/anims/pink/Sprinkles.js`
`new Sprinkles({ count = 160, colors })`: one `InstancedMesh` of small rounded capsules in 5–6 bright colours.
- `setInstance(i, { x, y, z, yaw, pitch, scale })` and `commit()` (sets `instanceMatrix.needsUpdate`).
- `.mesh`, `dispose()`.

## Preview
Add each new model to `src/anims/models-preview.html` / `.js`. For the wall and the shards, use a sample
`heightAt` (for example a sine bump), with a lil-gui seed/count for the shards. Show a `TerrainWall` with
`createCakeSideMaterial()`.

## Acceptance criteria
- [ ] The five files exist with the API above, previewed live with no console errors.
- [ ] The shards cover their bounds with no gaps or overlaps; each is closed; origins at the centroids.
- [ ] `TerrainWall`'s top follows `heightAt` exactly, and the cake bands read correctly on it.
- [ ] `npm run build` passes; no comments; only `src/anims/shared/`, `black/`, `pink/` and the preview change.
