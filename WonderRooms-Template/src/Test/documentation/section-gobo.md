# SectionGobo — laser grid projected on the mountain

File: `src/SectionGobo.js` · created in `src/App.js` right after `MountainModel`.

## What it does
A harsh spotlight (penumbra 0, no decay) placed straight above the mountain projects
`src/gobos/mountain-section-grid-wireframe.png` onto the terrain, drawing the borders of
the six coloured sections like a laser.

## How the alignment works
- The gobo PNG covers exactly the terrain footprint seen from above (top = -Z, right = +X).
  Its lines sit at x = 0, z = -2 and z = 0.5, the same cuts as `Stations.sectionBounds()`.
- After `mountain.ready`, the light reads `mountain.heightGrid.bounds` and centres itself on the terrain.
- The light points straight down and the section cuts are vertical planes, so the lines follow the real borders even on steep slopes.
- `shadow.camera.up = (0, 0, -1)` orients the image so its top faces -Z.

## No light circle
In three.js, a spotlight map only masks the light inside its projection rectangle, and
the cone has to be wider than that rectangle to reach the terrain corners. To keep any
plain light from showing around the grid, the PNG is drawn into the centre of a 4096² black canvas
that covers the whole cone (`focus = 1`, `aspect = 1`). Everywhere the cone reaches goes
through the gobo, so only the grid lines are lit. Intensity stays at 0 until the image and
the mountain have loaded.

## Options
```js
new SectionGobo({ mountain, color: "#7dff9a", intensity: 6, height: 14 });
```
| option | default | role |
| --- | --- | --- |
| `color` | `#7dff9a` | laser colour |
| `intensity` | `6` | brightness of the lines |
| `height` | `14` | light height above the floor (higher = more parallel projection) |

## Notes
- `castShadow` must be `true` because three.js only applies `SpotLight.map` when the light casts shadows.
  This adds a faint extra shadow seen from above.
- The light only fits the image to the terrain; it doesn't redraw the grid. If the section
  bounds in `Stations.js` change, re-export the gobo PNG/SVG to match.
- To make the lines thicker or remove the outer border, edit the gobo image rather than the code.
