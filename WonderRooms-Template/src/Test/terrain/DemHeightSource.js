import { fromArrayBuffer } from "geotiff";
import HeightField from "./HeightField.js";

export default class DemHeightSource {
  async load(url, { maxSize = 1000 } = {}) {
    if (!(maxSize >= 2)) {
      throw new RangeError("DEM maxSize must be at least 2");
    }

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`DEM request failed (HTTP ${response.status})`);
    }

    const tiff = await fromArrayBuffer(await response.arrayBuffer());
    const image = await tiff.getImage();
    const sourceCols = image.getWidth();
    const sourceRows = image.getHeight();
    const scale = Math.min(1, Math.floor(maxSize) / Math.max(sourceCols, sourceRows));
    const cols = Math.max(Math.min(2, sourceCols), Math.round(sourceCols * scale));
    const rows = Math.max(Math.min(2, sourceRows), Math.round(sourceRows * scale));
    const options = { samples: [0], interleave: true };
    if (scale < 1) {
      Object.assign(options, { width: cols, height: rows, resampleMethod: "bilinear" });
    }

    // Keep the TIFF's north-to-south row order.
    const data = new Float32Array(await image.readRasters(options));
    const noDataValue = image.getGDALNoData();
    const noData = noDataValue === null ? null : Math.fround(noDataValue);
    let min = Infinity;
    for (const elevation of data) {
      if (Number.isFinite(elevation) && elevation !== noData) {
        min = Math.min(min, elevation);
      }
    }
    if (min === Infinity) {
      throw new Error("DEM contains no valid elevations");
    }
    for (let i = 0; i < data.length; i++) {
      if (!Number.isFinite(data[i]) || data[i] === noData) {
        data[i] = min;
      }
    }

    const [originX, originY] = image.getOrigin();
    const resolution = Math.abs(image.getResolution()[0]);
    const cellSize = cols === sourceCols ? resolution : resolution * (sourceCols - 1) / (cols - 1);
    const heightField = new HeightField({ cols, rows, cellSize, data });
    heightField.geo = { epsg: 2056, originX, originY, resolution, sourceCols, sourceRows };
    return heightField;
  }
}
