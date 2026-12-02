import * as THREE from "three";

function createRandom(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function createSeeds({ xMin, xMax, zMin, zMax }, count, random) {
  const width = xMax - xMin;
  const depth = zMax - zMin;
  const columns = Math.max(1, Math.round(Math.sqrt((count * width) / depth)));
  const rows = Math.max(1, Math.ceil(count / columns));
  const cells = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      cells.push({
        x: xMin + ((column + 0.15 + random() * 0.7) / columns) * width,
        z: zMin + ((row + 0.15 + random() * 0.7) / rows) * depth,
      });
    }
  }
  for (let index = cells.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [cells[index], cells[other]] = [cells[other], cells[index]];
  }
  return cells.slice(0, count);
}

function clipPolygon(polygon, seed, other) {
  const dx = other.x - seed.x;
  const dz = other.z - seed.z;
  const mx = (seed.x + other.x) / 2;
  const mz = (seed.z + other.z) / 2;
  const side = (point) => (point.x - mx) * dx + (point.z - mz) * dz;
  const result = [];
  for (let index = 0; index < polygon.length; index++) {
    const current = polygon[index];
    const next = polygon[(index + 1) % polygon.length];
    const a = side(current);
    const b = side(next);
    if (a <= 0) result.push(current);
    if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
      const t = a / (a - b);
      result.push({ x: current.x + (next.x - current.x) * t, z: current.z + (next.z - current.z) * t });
    }
  }
  return result;
}

function polygonCentroid(polygon) {
  let area = 0;
  let cx = 0;
  let cz = 0;
  for (let index = 0; index < polygon.length; index++) {
    const a = polygon[index];
    const b = polygon[(index + 1) % polygon.length];
    const cross = a.x * b.z - b.x * a.z;
    area += cross;
    cx += (a.x + b.x) * cross;
    cz += (a.z + b.z) * cross;
  }
  area /= 2;
  return { x: cx / (6 * area), z: cz / (6 * area), area: Math.abs(area) };
}

class ShardBuilder {
  constructor(heightAt, bounds) {
    this.heightAt = heightAt;
    this.bounds = bounds;
    this.positions = [];
    this.normals = [];
    this.uvs = [];
  }

  surfaceNormal(x, z) {
    const step = 0.01;
    const dx = this.heightAt(x + step, z) - this.heightAt(x - step, z);
    const dz = this.heightAt(x, z + step) - this.heightAt(x, z - step);
    return new THREE.Vector3(-dx, 2 * step, -dz).normalize();
  }

  topUv(x, z) {
    const { xMin, xMax, zMin, zMax } = this.bounds;
    return [(x - xMin) / (xMax - xMin), 1 - (z - zMin) / (zMax - zMin)];
  }

  pushTriangle(vertices, vertexNormals, vertexUvs, want) {
    const [a, b, c] = vertices;
    const face = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    const order = face.dot(want) < 0 ? [0, 2, 1] : [0, 1, 2];
    for (const index of order) {
      this.positions.push(vertices[index].x, vertices[index].y, vertices[index].z);
      this.normals.push(vertexNormals[index].x, vertexNormals[index].y, vertexNormals[index].z);
      this.uvs.push(...vertexUvs[index]);
    }
  }

  topVertex(x, z) {
    return new THREE.Vector3(x, this.heightAt(x, z), z);
  }

  addSurface(polygon, center, resolution, top) {
    const want = new THREE.Vector3(0, top ? 1 : -1, 0);
    const down = [want, want, want];
    for (let edge = 0; edge < polygon.length; edge++) {
      const a = polygon[edge];
      const b = polygon[(edge + 1) % polygon.length];
      const point = (i, j) => {
        const u = i / resolution;
        const v = j / resolution;
        return {
          x: center.x + (a.x - center.x) * u + (b.x - a.x) * v,
          z: center.z + (a.z - center.z) * u + (b.z - a.z) * v,
        };
      };
      for (let i = 0; i < resolution; i++) {
        for (let j = 0; j <= i; j++) {
          const triangles = [[point(i, j), point(i + 1, j), point(i + 1, j + 1)]];
          if (j < i) triangles.push([point(i, j), point(i + 1, j + 1), point(i, j + 1)]);
          for (const corners of triangles) {
            this.pushTriangle(
              corners.map(({ x, z }) => (top ? this.topVertex(x, z) : new THREE.Vector3(x, 0, z))),
              top ? corners.map(({ x, z }) => this.surfaceNormal(x, z)) : down,
              corners.map(({ x, z }) => this.topUv(x, z)),
              want,
            );
          }
        }
      }
    }
  }

  addSides(polygon, center, resolution) {
    for (let edge = 0; edge < polygon.length; edge++) {
      const a = polygon[edge];
      const b = polygon[(edge + 1) % polygon.length];
      const outward = new THREE.Vector3(b.z - a.z, 0, -(b.x - a.x)).normalize();
      const mid = new THREE.Vector3((a.x + b.x) / 2 - center.x, 0, (a.z + b.z) / 2 - center.z);
      if (outward.dot(mid) < 0) outward.negate();
      const normals = [outward, outward, outward];
      for (let step = 0; step < resolution; step++) {
        const t0 = step / resolution;
        const t1 = (step + 1) / resolution;
        const x0 = a.x + (b.x - a.x) * t0;
        const z0 = a.z + (b.z - a.z) * t0;
        const x1 = a.x + (b.x - a.x) * t1;
        const z1 = a.z + (b.z - a.z) * t1;
        const top0 = this.topVertex(x0, z0);
        const top1 = this.topVertex(x1, z1);
        const bottom0 = new THREE.Vector3(x0, 0, z0);
        const bottom1 = new THREE.Vector3(x1, 0, z1);
        this.pushTriangle([bottom0, bottom1, top1], normals, [[t0, 0], [t1, 0], [t1, top1.y]], outward);
        this.pushTriangle([bottom0, top1, top0], normals, [[t0, 0], [t1, top1.y], [t0, top0.y]], outward);
      }
    }
  }

  build() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    return geometry;
  }
}

export default class TerrainShards {
  constructor({ heightAt, bounds, count = 24, seed = 1, resolution = 6, material }) {
    this.group = new THREE.Group();
    this.group.name = "TerrainShards";
    this.ownsMaterial = !material;
    this.material = material ?? new THREE.MeshStandardMaterial({ color: 0x6b6f62, roughness: 0.95 });
    this.shards = [];

    const random = createRandom(seed);
    const seeds = createSeeds(bounds, Math.max(1, Math.floor(count)), random);
    const rectangle = [
      { x: bounds.xMin, z: bounds.zMin },
      { x: bounds.xMax, z: bounds.zMin },
      { x: bounds.xMax, z: bounds.zMax },
      { x: bounds.xMin, z: bounds.zMax },
    ];
    const steps = Math.max(1, Math.floor(resolution));

    for (const cellSeed of seeds) {
      let polygon = rectangle;
      for (const other of seeds) {
        if (other === cellSeed || polygon.length < 3) continue;
        polygon = clipPolygon(polygon, cellSeed, other);
      }
      if (polygon.length < 3) continue;
      const center = polygonCentroid(polygon);
      if (!(center.area > 1e-9)) continue;

      const builder = new ShardBuilder(heightAt, bounds);
      builder.addSurface(polygon, center, steps, true);
      builder.addSides(polygon, center, steps);
      builder.addSurface(polygon, center, steps, false);
      const geometry = builder.build();
      geometry.computeBoundingBox();
      const centroid = new THREE.Vector3(center.x, (geometry.boundingBox.min.y + geometry.boundingBox.max.y) / 2, center.z);
      geometry.translate(-centroid.x, -centroid.y, -centroid.z);
      geometry.computeBoundingSphere();

      const shard = new THREE.Mesh(geometry, this.material);
      shard.name = "TerrainShard";
      shard.position.copy(centroid);
      shard.userData.restPosition = centroid.clone();
      shard.userData.outline = polygon;
      shard.castShadow = true;
      shard.receiveShadow = true;
      this.shards.push(shard);
      this.group.add(shard);
    }
  }

  setMaterial(material) {
    if (this.ownsMaterial && material !== this.material) this.material.dispose();
    this.ownsMaterial = false;
    this.material = material;
    for (const shard of this.shards) shard.material = material;
  }

  dispose() {
    this.group.removeFromParent();
    for (const shard of this.shards) shard.geometry.dispose();
    if (this.ownsMaterial) this.material.dispose();
    this.shards = [];
  }
}
