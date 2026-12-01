import { SimplexNoise } from "three/addons/math/SimplexNoise.js";
import HeightField from "./HeightField.js";

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export default class ProceduralHeightSource {
  generate({
    seed = 1,             // Unsigned 32-bit integer.
    cols = 257,           // Positive integer column count.
    rows = 257,           // Positive integer row count.
    cellSize = 20,        // Positive spacing in meters.
    octaves = 5,          // Integer from 1 to 16.
    lacunarity = 2,       // Frequency multiplier from 1 to 4.
    gain = 0.5,           // Amplitude multiplier from 0 to 1.
    ridged = 0.5,         // Blend from 0 (fBm) to 1 (ridged).
    peakHeight = 1800,    // Nonnegative summit elevation in meters, rounded to Float32.
    falloff = 0.85,       // Radial fade from 0 (off) to 1 (zero at the edges).
  } = {}) {
    const rng = mulberry32(seed);
    const simplex = new SimplexNoise({ random: rng });
    const offsetX = rng() * 16;
    const offsetZ = rng() * 16;
    const data = new Float32Array(cols * rows);
    const colSpan = cols - 1;
    const rowSpan = rows - 1;
    const span = Math.max(colSpan, rowSpan, 1);
    let rawMax = 0;

    for (let row = 0; row < rows; row++) {
      const v = rowSpan === 0 ? 0 : 2 * row / rowSpan - 1;
      const z = (row - rowSpan / 2) / span;
      for (let col = 0; col < cols; col++) {
        const u = colSpan === 0 ? 0 : 2 * col / colSpan - 1;
        const x = (col - colSpan / 2) / span;
        let frequency = 3;
        let amplitude = 1;
        let total = 0;
        let weight = 0;

        for (let octave = 0; octave < octaves; octave++) {
          const value = simplex.noise(offsetX + x * frequency, offsetZ + z * frequency);
          const noise = Math.max(-1, Math.min(1, value));
          const smooth = (noise + 1) / 2;
          const ridge = 1 - Math.abs(noise);
          total += (smooth * (1 - ridged) + ridge * ridge * ridged) * amplitude;
          weight += amplitude;
          frequency *= lacunarity;
          amplitude *= gain;
        }

        const radius = Math.min(1, Math.hypot(u, v));
        const fade = 1 - falloff * radius * radius;
        const index = row * cols + col;
        data[index] = (total / weight) * fade;
        rawMax = Math.max(rawMax, data[index]);
      }
    }

    if (peakHeight === 0) {
      data.fill(0);
    } else if (rawMax > 0) {
      for (let i = 0; i < data.length; i++) {
        data[i] = (data[i] / rawMax) * peakHeight;
      }
    }

    return new HeightField({ cols, rows, cellSize, data });
  }
}
