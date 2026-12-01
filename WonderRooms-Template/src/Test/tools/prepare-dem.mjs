import { stat, writeFile } from "node:fs/promises";
import { fromFile, writeArrayBuffer } from "geotiff";

async function prepareDem() {
  const [input, output, option, cellArgument, ...flags] = process.argv.slice(2);
  const cell = Number(cellArgument);
  const nodataZero = flags[0] === "--nodata-zero";
  if (!input || !output || option !== "--cell" || !Number.isFinite(cell) || cell <= 0
    || flags.length !== Number(nodataZero)) {
    throw new Error("Usage: node src/Test/tools/prepare-dem.mjs <input.tif> <output.tif> --cell 2 [--nodata-zero]");
  }

  const inputStat = await stat(input);
  const outputStat = await stat(output).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (outputStat?.ino === inputStat.ino && outputStat.dev === inputStat.dev) {
    throw new Error("Input and output must be different files");
  }

  const source = await fromFile(input);
  let data, cols, rows, origin, filled;
  try {
    const image = await source.getImage();
    const [sourceRes, sourceResY] = image.getResolution();
    const k = cell / sourceRes;
    const width = image.getWidth();
    const height = image.getHeight();
    if (sourceRes !== Math.abs(sourceResY) || !Number.isInteger(k) || k < 1) {
      throw new Error(`Cell size ${cell} m must be an integer multiple of the square source pixel size (${sourceRes} m)`);
    }
    if (width % k !== 0 || height % k !== 0) {
      throw new Error(`Source dimensions ${width}×${height} must both be divisible by block size ${k}`);
    }

    origin = image.getOrigin();
    cols = width / k;
    rows = height / k;
    data = new Float32Array(cols * rows);
    filled = 0;
    let validMin = Infinity;
    const tag = image.getGDALNoData();
    const noData = image.getSampleFormat() === 3 && image.getBitsPerSample() === 32
      ? Math.fround(tag ?? NaN)
      : tag;

    // Read up to 64 output rows at a time, keeping each window block-aligned.
    for (let start = 0; start < rows; start += 64) {
      const end = Math.min(start + 64, rows);
      const pixels = await image.readRasters({
        window: [0, start * k, width, end * k],
        samples: [0],
        interleave: true,
      });
      for (let row = start; row < end; row++) {
        const rowOffset = (row - start) * k * width;
        for (let col = 0; col < cols; col++) {
          let sum = 0;
          let count = 0;
          for (let y = 0; y < k; y++) {
            const offset = rowOffset + y * width + col * k;
            for (let x = 0; x < k; x++) {
              const value = pixels[offset + x];
              if (nodataZero && (!Number.isFinite(value) || value <= 0 || value === noData)) continue;
              sum += value;
              count++;
              if (value < validMin) validMin = value;
            }
          }
          if (count === 0) filled++;
          data[row * cols + col] = count === 0 ? NaN : sum / count;
        }
      }
    }
    if (filled > 0) {
      if (!Number.isFinite(validMin)) throw new Error("Source contains no valid elevations");
      for (let i = 0; i < data.length; i++) {
        if (Number.isNaN(data[i])) data[i] = validMin;
      }
    }
  } finally {
    await source.close();
  }

  const [east, north, elevation] = origin;
  await writeFile(output, new Uint8Array(writeArrayBuffer(data, {
    width: cols,
    height: rows,
    ModelPixelScale: [cell, cell, 0],
    ModelTiepoint: [0, 0, 0, east, north, elevation],
    ProjectedCSTypeGeoKey: 2056,
    GTModelTypeGeoKey: 1,
    GTRasterTypeGeoKey: 1,
    SampleFormat: [3],
    BitsPerSample: [32],
  })));

  let min = Infinity;
  let max = -Infinity;
  const written = await fromFile(output);
  try {
    const image = await written.getImage();
    if (image.getWidth() !== cols || image.getHeight() !== rows) {
      throw new Error("GeoTIFF dimensions changed on readback");
    }
    for (let row = 0; row < rows; row += 64) {
      const pixels = await image.readRasters({
        window: [0, row, cols, Math.min(row + 64, rows)],
        samples: [0],
        interleave: true,
      });
      if (!(pixels instanceof Float32Array)) throw new Error("GeoTIFF did not read back as Float32");
      for (let i = 0; i < pixels.length; i++) {
        const value = pixels[i];
        if (!Object.is(value, data[row * cols + i])) {
          throw new Error(`GeoTIFF value mismatch at pixel ${row * cols + i}`);
        }
        if (Number.isFinite(value)) {
          min = Math.min(min, value);
          max = Math.max(max, value);
        }
      }
    }
  } finally {
    await written.close();
  }
  const range = min === Infinity ? "no finite elevations" : `${min.toFixed(3)}–${max.toFixed(3)} m`;
  console.log(`${cols}×${rows} | ${cell} m | origin E ${east} / N ${north} | min/max ${range} | filled blocks ${filled}`);
}

prepareDem().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
