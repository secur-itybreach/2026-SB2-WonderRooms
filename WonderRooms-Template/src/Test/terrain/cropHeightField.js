import HeightField from "./HeightField.js";

function cropRange(min, max, size, cellSize, count) {
  const first = Math.max(0, Math.min(count - 2, Math.floor((min + size / 2) / cellSize)));
  const last = Math.max(first + 1, Math.min(count - 1, Math.ceil((max + size / 2) / cellSize)));
  return [first, last];
}

export default function cropHeightField(heightField, { minX, maxX, minZ, maxZ }) {
  const { cellSize, widthMeters, depthMeters, geo } = heightField;
  const [col0, col1] = cropRange(minX, maxX, widthMeters, cellSize, heightField.cols);
  const [row0, row1] = cropRange(minZ, maxZ, depthMeters, cellSize, heightField.rows);
  const cols = col1 - col0 + 1;
  const rows = row1 - row0 + 1;
  const data = new Float32Array(cols * rows);
  for (let row = 0; row < rows; row++) {
    const offset = (row0 + row) * heightField.cols + col0;
    data.set(heightField.data.subarray(offset, offset + cols), row * cols);
  }

  const cropped = new HeightField({ cols, rows, cellSize, data });
  if (geo) {
    cropped.geo = {
      ...geo,
      originX: geo.originX + col0 * cellSize,
      originY: geo.originY - row0 * cellSize,
    };
  }
  return cropped;
}
