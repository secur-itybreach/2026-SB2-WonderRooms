import * as THREE from "three";

export default class TerrainWall {
  constructor({ heightAt, from, to, normal, samples = 64, bottom = 0, topBand = 0, material }) {
    const steps = Math.max(1, Math.floor(samples));
    const band = Math.max(0, topBand);
    const tops = [];
    for (let index = 0; index <= steps; index++) {
      const t = index / steps;
      const x = from.x + (to.x - from.x) * t;
      const z = from.z + (to.z - from.z) * t;
      tops.push({ x, z, y: Math.max(heightAt(x, z), bottom), t });
    }
    const maxHeight = Math.max(...tops.map((point) => point.y), bottom + 1e-6);

    const length = Math.hypot(normal.x, normal.z) || 1;
    const nx = normal.x / length;
    const nz = normal.z / length;
    const flip = -(to.z - from.z) * nx + (to.x - from.x) * nz < 0;

    const positions = [];
    const normals = [];
    const uvs = [];
    const pushVertex = (x, y, z, u, v) => {
      positions.push(x, y, z);
      normals.push(nx, 0, nz);
      uvs.push(u, v);
      return positions.length / 3 - 1;
    };
    const columns = tops.map((point) => {
      const middle = band > 0 ? Math.max(bottom, point.y - band) : point.y;
      const column = {
        bodyBottom: pushVertex(point.x, bottom, point.z, point.t, 0),
        bodyTop: pushVertex(point.x, middle, point.z, point.t, (middle - bottom) / (maxHeight - bottom)),
      };
      if (band > 0) {
        const span = Math.max(point.y - middle, 1e-6);
        column.bandBottom = pushVertex(point.x, middle, point.z, point.t, 0);
        column.bandTop = pushVertex(point.x, point.y, point.z, point.t, span / band);
      }
      return column;
    });

    const indices = [];
    const strip = (lowKey, highKey) => {
      for (let index = 0; index < steps; index++) {
        const b0 = columns[index][lowKey];
        const t0 = columns[index][highKey];
        const b1 = columns[index + 1][lowKey];
        const t1 = columns[index + 1][highKey];
        if (flip) indices.push(b0, t0, b1, b1, t0, t1);
        else indices.push(b0, b1, t0, b1, t1, t0);
      }
    };

    const geometry = new THREE.BufferGeometry();
    strip("bodyBottom", "bodyTop");
    if (band > 0) {
      const bodyCount = indices.length;
      strip("bandBottom", "bandTop");
      geometry.addGroup(0, bodyCount, 0);
      geometry.addGroup(bodyCount, indices.length - bodyCount, 1);
    }
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();

    this.topBand = band;
    this.maxHeight = maxHeight;
    this.mesh = new THREE.Mesh(geometry);
    this.mesh.name = "TerrainWall";
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.setMaterial(material);
  }

  setMaterial(material) {
    if (!Array.isArray(material)) {
      this.mesh.material = material;
      return;
    }
    this.mesh.material = this.topBand > 0 ? [material[0], material[1] ?? material[0]] : material[0];
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
  }
}
