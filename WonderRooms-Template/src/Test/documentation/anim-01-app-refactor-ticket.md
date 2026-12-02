# Ticket anim-01: App.js refactor, multi mode, comment removal (Programmer)

Worktree: `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/Animation_Branch/WonderRooms-Template`.
Context: `session-animations.md` (same folder). Don't commit.

## Goal
`App.js` only **assembles** the scene: it creates objects, wires them together and runs the loop.
It holds no parameters (numbers, colours, configs) and no logic (no geometry building, no URL parsing,
no Firebase command handling). Behaviour in normal mode must stay **exactly** the same.

## Files (in `src/`, next to `App.js`)
| File | Takes over from App.js |
|---|---|
| `SceneConfig.js` | `readUrlParams`: the themes table, `?color` (random fallback + `replaceState`), `?name`. Exposes `{ sceneId, userName, theme, isMulti }`. `?color=multi` is a valid value: `isMulti = true`, neutral theme (grey background `#c9c9c9`, floor `#7a7a7a`), and **no** random replacement |
| `Stations.js` | the station configs (id, colour, side, row, `Anim`) and the button layout (`rowsZ`, `buttonX`, size). Builds the `Button3D`s and the per-colour `Anim`s, and gives `update(delta)` / `dispose()`. `sectionBounds()` returns the 2 × 3 section bounds (the current `rowBounds` code) |
| `Floor.js` | `createFloor` (rounded extruded slab + `FloorTexture`). `.mesh`, `.size`, `.thickness`, `dispose()` |
| `Lights.js` | `createLights`. `.group`, `dispose()` |
| `Stage.js` | renderer (incl. `localClippingEnabled`, shadows, tone mapping), orthographic camera, OrbitControls, `resize()`, the background colour on `scene`/`html`/`body`. `render(scene)`, `dispose()` |
| `StationSync.js` | `handleButtonClick` + `handleRemoteUpdate` (Firebase via `RemoteControl`), unchanged behaviour |
| `LocalSync.js` | same interface as `StationSync`, used when `isMulti`: a click toggles `station.playing` and calls the anims locally. **No `RemoteControl` is created, nothing is sent** |
| `MountainModel.js` | gets the defaults `file = "moutain-test.glb"`, `width = 8.6`, `rotation = -Math.PI / 2`, so App only passes `sections` |

You can rename or merge these if it reads better, but App.js must end up roughly like this:
`config → stage → floor → lights → stations → mountain → anims → sync → loop`, about 40–60 lines,
with no numeric literals or colours.

## Comments
Remove **all** comments in `src/*.js` and `src/anims/**/*.js`. Don't add any. Leave `src/Test/` untouched.
If a comment explained something non-obvious, rename the variable or function so the code says it
instead (for example `const BOUNDARY_INSET = 0.4`).

## Acceptance criteria
- [ ] `App.js` holds no parameter literals, no geometry, no URL or Firebase logic.
- [ ] `?color=red` (and the other colours) behave exactly as before: same layout, colours and Firebase sync.
- [ ] No `?color` → a random colour is written to the URL, as before.
- [ ] `?color=multi`: neutral background; clicking any button toggles that colour's animation on its
      section (green and blue show their full effects); no Firebase write (check the network tab /
      no `RemoteControl` import executed in that path).
- [ ] `grep -rnE '//|/\*' src/*.js src/anims` finds no comments (URLs inside strings are fine).
- [ ] `npm run build` passes, and `npm run dev` + `/?color=multi` shows no console errors.
- [ ] `src/Test/`, `package.json` and `public/` are unchanged.

## Out of scope
New animations (red, black, pink, orange stay on `AnimColor` for now). 3D models (the 3D worker's ticket anim-02).
