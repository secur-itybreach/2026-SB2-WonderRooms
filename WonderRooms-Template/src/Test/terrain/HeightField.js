export default class HeightField {
  constructor({ cols, rows, cellSize, data }) {
    this.cols = cols;
    this.rows = rows;
    this.cellSize = cellSize;
    this.data = data;

    let min = Infinity;
    let max = -Infinity;
    for (const height of data) {
      min = Math.min(min, height);
      max = Math.max(max, height);
    }
    this.min = min;
    this.max = max;
  }

  get widthMeters() {
    return (this.cols - 1) * this.cellSize;
  }

  get depthMeters() {
    return (this.rows - 1) * this.cellSize;
  }

  sample(u, v) {
    u = Math.max(0, Math.min(1, u));
    v = Math.max(0, Math.min(1, v));
    const col = u * (this.cols - 1);
    const row = v * (this.rows - 1);
    const col0 = Math.floor(col);
    const row0 = Math.floor(row);
    if (col === col0 && row === row0) {
      return this.data[row0 * this.cols + col0];
    }
    const col1 = Math.min(col0 + 1, this.cols - 1);
    const row1 = Math.min(row0 + 1, this.rows - 1);
    const tx = col - col0;
    const ty = row - row0;
    const top = this.data[row0 * this.cols + col0] * (1 - tx)
      + this.data[row0 * this.cols + col1] * tx;
    const bottom = this.data[row1 * this.cols + col0] * (1 - tx)
      + this.data[row1 * this.cols + col1] * tx;
    return top * (1 - ty) + bottom * ty;
  }
}
