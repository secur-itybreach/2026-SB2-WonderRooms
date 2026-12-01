# Phase 1 — HeightField + ProceduralHeightSource

## What was built
All paths are under `src/Test/terrain/`.
- `HeightField.js`: default-export class; row-major meter grid with min/max and bilinear sampling.
- `ProceduralHeightSource.js`: default-export class; `generate(params)` returns a `HeightField`.

## How it works
- **API:** matches the plan. `generate` is an instance method (`new ProceduralHeightSource().generate({...})`).
- **Sampling:** `u` runs along cols, `v` along rows; `(0,0)` is `data[0]`. `u,v` are clamped to [0,1].
- **Noise:** mulberry32 seeds `SimplexNoise({ random })` and two sample offsets. Base frequency is 3
  across the longer side, so changing `cellSize` rescales the terrain without changing its shape.
- **Blend:** per octave, `fBm*(1-ridged) + ridge²*ridged`, normalised by the summed amplitudes.
- **Falloff:** `1 - falloff*r²`, with `r` the normalised radius clamped to 1 (elliptical on non-square grids).
- **Defaults:** seed 1, 257×257, cellSize 20 m (5120 m tile), octaves 5, lacunarity 2, gain 0.5,
  ridged 0.5, peakHeight 1800, falloff 0.85.
- Parameters are documented in comments but not validated; the GUI has to keep them in range.

## Checks run
Throwaway node script (scratchpad, not committed), rerun after the fix: 0 failures.
- ✅ Same seed gives identical data (two instances, 129×65); another seed differs.
- ✅ `min`/`max` equal a brute-force scan.
- ✅ `sample()` equals grid values exactly at all four corners; hand-made 3×2 grid interpolates correctly.
- ✅ Finite values for falloff 0 and 1, ridged 0 and 1, octaves 1 and 16, gain 0.
- ✅ Both modules import in plain node; a 513×513 grid generates in about 58 ms.
- ✅ `npm run build` passes. Nothing imports the new files yet, so the build does not exercise them.

Review fix applied: `sample(-1e-12, …)` returned NaN; `u,v` are now clamped.

## Deviations / open questions
- **`peakHeight` is a scale, not the summit height.** With `peakHeight` 1800, the actual max over seeds
  1, 2, 3, 42, 99 and ridged 0 / 0.5 / 1 ranged from 1216 m to 1730 m. Option: normalise so `max`
  equals `peakHeight` (an exact summit height). Your call; left as is.
- `falloff` 0.85 still leaves the edges at 15 % of the local noise height; only `falloff` 1 reaches 0.
- `sample()` keeps a redundant early return for exact grid points (harmless).
- `documentation/supervisor-brief.md` is untracked and sits inside `src/Test/`, so the phase commit
  (`git add WonderRooms-Template/src/Test`) will include it unless you say otherwise.

## Commit
`7c16fd4` (pushed to `Mountain_Test`; includes `supervisor-brief.md`).
