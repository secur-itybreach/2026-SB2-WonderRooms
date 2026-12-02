# anim-01: App.js refactor, multi mode, comment removal
## What was built
- `App.js` (52 lines): assembles `config -> stage -> floor -> lights -> stations -> mountain -> anims -> sync -> loop`. No literals, geometry, URL or Firebase logic. `App.create()` picks the sync class (async so Firebase is only imported outside multi).
- `SceneConfig.js`: `readUrlParams()` returns `{ sceneId, userName, theme, isMulti }`. `?color=multi` gives the neutral theme and no random replacement.
- `Stations.js`: station configs, button layout, `Button3D`s, per-colour `Anim`s, `sectionBounds()`, `update`, `dispose`.
- `Floor.js`, `Lights.js`, `Stage.js`: floor slab, lights, renderer/camera/controls/resize/background and loop.
- `StationSync.js`: Firebase button click and remote update handling, unchanged behaviour.
- `LocalSync.js`: multi mode. A click toggles `station.playing` and the anim locally. No `RemoteControl`.
- `MountainModel.js`: defaults for file, width and rotation; App only passes `sections`.
- `main.js`: uses `App.create()`.
- Comments removed from `src/*.js` and `src/anims/**` (also `Button3D`, `FloorTexture`, `RemoteControl`, green and blue files).
## How it works
Multi mode imports `StationSync` (and so `RemoteControl`/Firebase) lazily and only in the non-multi branch, so nothing is sent or even loaded in `?color=multi`.
## Checks run
- `npm run build`: passes ✅
- Dev server (an existing Vite on :5173 was reused, left running): `/`, `/?color=red`, `/?color=multi` and all new modules return 200 ✅
- `grep -rnE '//|/\*' src/*.js src/anims`: no comments ✅ (excluding the 3D worker's `models-preview.js`, which is also comment-free)
- `src/Test/`, `package.json`, `public/` unchanged ✅
- `App.js` has no parameter literals, geometry or URL/Firebase logic ✅
- Programmer reports a browser check of the red theme, random-colour URL fallback and multi toggling (green/blue effects). I did not verify visually. Live Firebase writes untested by anyone ⚠️
## Deviations / open questions
- Other files had comments stripped (`Button3D`, `FloorTexture`, `RemoteControl`), consistent with the `src/*.js` scope.
- `StationSync` keeps its old `console.log("Button clicked")`.
## Commit
Not committed (pending approval).

## Fixes after review
- `Floor.js` and `Lights.js` are now classes (`export default class Floor` / `Lights`, with `.mesh` / `.group`, `.thickness`, `dispose()`). `App.js` uses `new Floor({...})` and `new Lights()`.
- `LocalSync` sets `station.playing = event.detail.active` instead of toggling its own flag, so the button state and the animation can't drift.
- Re-run: `npm run build` passes ✅, comment grep on `src/*.js src/anims` is empty ✅, `/?color=multi` returns 200 ✅.
