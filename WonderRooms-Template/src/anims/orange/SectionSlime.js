import * as THREE from "three";
import TerrainWall from "../shared/TerrainWall.js";
import { patchSlime } from "./SlimeShading.js";

const SIDE = 0;
const BOTTOM = 1;
const TOP = 2;
const KINDS = { MountainTop: TOP, MountainBottom: BOTTOM, MountainSides: SIDE };
const WALL_INSET = 0.0005;
const WALL_SAMPLES = 96;

const { clamp, lerp } = THREE.MathUtils;

/**
 * Stand-in for a mountain section that can turn into slime and melt into another shape.
 * It is a closed copy of the section (its open sides towards the neighbours get walls) whose
 * vertices each know where they land on `surface`, the pose the monster body takes over from.
 * While shown, the original section is hidden; both look identical until the colour changes.
 */
export default class SectionSlime {
  constructor({ mountain, sectionId, surface, uniforms }) {
    this.section = mountain.getSectionGroup(sectionId);
    const bounds = mountain.getSectionBounds(sectionId);
    const heightAt = mountain.heightAt.bind(mountain);

    const position = [];
    const normal = [];
    const uv = [];
    const kind = [];
    const indices = [];
    const groups = [];
    const remaps = new Map();
    const vector = new THREE.Vector3();
    const addVertex = (x, y, z, nx, ny, nz, u, v, type) => {
      position.push(x, y, z);
      normal.push(nx, ny, nz);
      uv.push(u, v);
      kind.push(type);
      return kind.length - 1;
    };

    this.materials = [];
    for (const mesh of mountain.getSectionMeshes(sectionId)) {
      const { geometry } = mesh;
      const attributes = geometry.attributes;
      let remap = remaps.get(attributes.position);
      if (!remap) {
        remap = new Int32Array(attributes.position.count).fill(-1);
        remaps.set(attributes.position, remap);
      }
      mesh.updateMatrix();
      const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrix);
      const type = KINDS[mesh.material.name] ?? SIDE;
      const start = indices.length;
      for (const source of geometry.index.array) {
        let target = remap[source];
        if (target < 0) {
          const p = vector.fromBufferAttribute(attributes.position, source).applyMatrix4(mesh.matrix);
          const [x, y, z] = p.toArray();
          const n = vector.fromBufferAttribute(attributes.normal, source).applyMatrix3(normalMatrix).normalize();
          target = addVertex(x, y, z, n.x, n.y, n.z, attributes.uv?.getX(source) ?? 0, attributes.uv?.getY(source) ?? 0, type);
          remap[source] = target;
        }
        kind[target] = Math.max(kind[target], type);
        indices.push(target);
      }
      groups.push({ start, count: indices.length - start, material: this.addMaterial(mesh.material, uniforms) });
    }

    const sides = mountain.getSectionMaterials(sectionId).find((material) => material.name === "MountainSides")
      ?? this.materials[0];
    this.wallMaterial = this.addMaterial(sides, uniforms);
    this.wallMaterial.visible = false;
    this.wallMaterial.clippingPlanes = null;
    const wallStart = indices.length;
    for (const { neighbourId, from, to, normal: outward } of mountain.getSectionEdges(sectionId)) {
      if (neighbourId === null) continue;
      const wall = new TerrainWall({ heightAt, from, to, normal: outward, samples: WALL_SAMPLES });
      const attributes = wall.mesh.geometry.attributes;
      const offset = kind.length;
      for (let index = 0; index < attributes.position.count; index++) {
        const y = attributes.position.getY(index);
        addVertex(
          attributes.position.getX(index) - outward.x * WALL_INSET, y, attributes.position.getZ(index) - outward.z * WALL_INSET,
          attributes.normal.getX(index), attributes.normal.getY(index), attributes.normal.getZ(index),
          attributes.uv.getX(index), attributes.uv.getY(index),
          y <= 1e-6 ? BOTTOM : TOP,
        );
      }
      for (const index of wall.mesh.geometry.index.array) indices.push(index + offset);
      wall.dispose();
    }
    groups.push({ start: wallStart, count: indices.length - wallStart, material: this.wallMaterial });

    const { target, targetNormal } = mapOntoSurface({ position, kind, bounds, surface, heightAt });

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geometry.setAttribute("slimeTarget", new THREE.BufferAttribute(target, 3));
    geometry.setAttribute("slimeTargetNormal", new THREE.BufferAttribute(targetNormal, 3));
    geometry.setIndex(new THREE.BufferAttribute(kind.length > 65535 ? Uint32Array.from(indices) : Uint16Array.from(indices), 1));
    groups.forEach(({ start, count }, materialIndex) => geometry.addGroup(start, count, materialIndex));

    this.depthMaterial = patchSlime(new THREE.MeshDepthMaterial(), uniforms, { deform: true, depthOnly: true });
    this.mesh = new THREE.Mesh(geometry, groups.map(({ material }) => material));
    this.mesh.name = "SectionSlime";
    this.mesh.customDepthMaterial = this.depthMaterial;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
    mountain.group.add(this.mesh);

    // Depth pre-pass: once see-through, only the outer skin gets blended, not the folds behind it.
    const skin = () => patchSlime(
      new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, clippingPlanes: this.materials[0].clippingPlanes }),
      uniforms,
      { deform: true, depthOnly: true },
    );
    this.skinMaterial = skin();
    this.wallSkinMaterial = skin();
    this.wallSkinMaterial.visible = false;
    this.wallSkinMaterial.clippingPlanes = null;
    this.skin = new THREE.Mesh(geometry, groups.map(({ material }) =>
      (material === this.wallMaterial ? this.wallSkinMaterial : this.skinMaterial)));
    this.skin.name = "SectionSlimeDepth";
    this.skin.frustumCulled = false;
    this.skin.renderOrder = 1;
    this.mesh.add(this.skin);
  }

  addMaterial(source, uniforms) {
    const material = patchSlime(source.clone(), uniforms, { deform: true, fade: true, translucent: true });
    material.transparent = true;
    this.materials.push(material);
    return material;
  }

  /** What stands on the section: "original" mountain, its "slime" stand-in, or nothing ("none"). */
  show(state) {
    this.mesh.visible = state === "slime";
    if (this.section) this.section.visible = state === "original";
  }

  /** Walls that close the section towards its neighbours (hidden there until the shape moves). */
  setWalls(visible) {
    this.wallMaterial.visible = visible;
    this.wallSkinMaterial.visible = visible;
  }

  dispose() {
    this.show("original");
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.depthMaterial.dispose();
    this.skinMaterial.dispose();
    this.wallSkinMaterial.dispose();
  }
}

/**
 * Each section vertex keeps its place relative to the section box: its horizontal position is
 * remapped from the section bounds to the body footprint, and its height from "ground → terrain"
 * to "body bottom → body top" in the same column.
 */
function mapOntoSurface({ position, kind, bounds, surface, heightAt }) {
  const top = new TopLookup(surface);
  const closest = new ClosestLookup(surface);
  const { min, max } = top.box;
  const count = kind.length;
  const target = new Float32Array(count * 3);
  const targetNormal = new Float32Array(count * 3);

  const columnKey = (x, z) => `${Math.round(x * 1e5)},${Math.round(z * 1e5)}`;
  const columns = new Map();
  for (let index = 0; index < count; index++) {
    if (kind[index] !== TOP) continue;
    const key = columnKey(position[index * 3], position[index * 3 + 2]);
    columns.set(key, Math.max(columns.get(key) ?? -Infinity, position[index * 3 + 1]));
  }

  const hit = { y: 0, normal: new THREE.Vector3() };
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();
  for (let index = 0; index < count; index++) {
    const x = position[index * 3];
    const y = position[index * 3 + 1];
    const z = position[index * 3 + 2];
    const u = clamp((x - bounds.xMin) / (bounds.xMax - bounds.xMin), 0, 1);
    const w = clamp((z - bounds.zMin) / (bounds.zMax - bounds.zMin), 0, 1);
    point.set(lerp(min.x, max.x, u), 0, lerp(min.z, max.z, w));
    top.at(point.x, point.z, hit, closest);

    if (kind[index] === TOP) {
      point.y = hit.y;
      normal.copy(hit.normal);
    } else if (kind[index] === BOTTOM) {
      point.y = min.y;
      normal.set(0, -1, 0);
    } else {
      const column = columns.get(columnKey(x, z)) ?? heightAt(x, z);
      point.y = lerp(min.y, hit.y, clamp(y / Math.max(column, 1e-6), 0, 1));
      closest.find(point, normal, point);
    }
    point.toArray(target, index * 3);
    normal.toArray(targetNormal, index * 3);
  }
  return { target, targetNormal };
}

class TopLookup {
  constructor({ position, normal, index }, cells = 48) {
    this.position = position;
    this.normal = normal;
    this.index = index;
    this.box = new THREE.Box3().setFromArray(position);
    this.cells = cells;
    this.bins = Array.from({ length: cells * cells }, () => []);
    const { min, max } = this.box;
    this.cellX = (max.x - min.x) / cells;
    this.cellZ = (max.z - min.z) / cells;
    for (let face = 0; face < index.length; face += 3) {
      const [a, b, c] = [index[face] * 3, index[face + 1] * 3, index[face + 2] * 3];
      const up = (position[b + 2] - position[a + 2]) * (position[c] - position[a])
        - (position[b] - position[a]) * (position[c + 2] - position[a + 2]);
      if (up <= 1e-9) continue;
      const x0 = this.column(Math.min(position[a], position[b], position[c]));
      const x1 = this.column(Math.max(position[a], position[b], position[c]));
      const z0 = this.row(Math.min(position[a + 2], position[b + 2], position[c + 2]));
      const z1 = this.row(Math.max(position[a + 2], position[b + 2], position[c + 2]));
      for (let row = z0; row <= z1; row++) {
        for (let column = x0; column <= x1; column++) this.bins[row * cells + column].push(face);
      }
    }
  }

  column(x) {
    return clamp(Math.floor((x - this.box.min.x) / this.cellX), 0, this.cells - 1);
  }

  row(z) {
    return clamp(Math.floor((z - this.box.min.z) / this.cellZ), 0, this.cells - 1);
  }

  /** Highest upward-facing point of the surface above (x, z). */
  at(x, z, hit, fallback) {
    const { position, normal, index } = this;
    let found = false;
    for (const face of this.bins[this.row(z) * this.cells + this.column(x)]) {
      const [a, b, c] = [index[face] * 3, index[face + 1] * 3, index[face + 2] * 3];
      const denominator = (position[b + 2] - position[c + 2]) * (position[a] - position[c])
        + (position[c] - position[b]) * (position[a + 2] - position[c + 2]);
      const l1 = ((position[b + 2] - position[c + 2]) * (x - position[c]) + (position[c] - position[b]) * (z - position[c + 2])) / denominator;
      const l2 = ((position[c + 2] - position[a + 2]) * (x - position[c]) + (position[a] - position[c]) * (z - position[c + 2])) / denominator;
      const l3 = 1 - l1 - l2;
      if (l1 < -1e-5 || l2 < -1e-5 || l3 < -1e-5) continue;
      const y = l1 * position[a + 1] + l2 * position[b + 1] + l3 * position[c + 1];
      if (found && y <= hit.y) continue;
      found = true;
      hit.y = y;
      hit.normal.set(
        l1 * normal[a] + l2 * normal[b] + l3 * normal[c],
        l1 * normal[a + 1] + l2 * normal[b + 1] + l3 * normal[c + 1],
        l1 * normal[a + 2] + l2 * normal[b + 2] + l3 * normal[c + 2],
      ).normalize();
    }
    if (!found) {
      const point = new THREE.Vector3(x, this.box.max.y, z);
      fallback.find(point, hit.normal, point);
      hit.y = point.y;
    }
  }
}

class ClosestLookup {
  constructor({ position, normal, index }, cells = 12) {
    this.position = position;
    this.normal = normal;
    this.index = index;
    this.box = new THREE.Box3().setFromArray(position).expandByScalar(1e-4);
    this.cells = cells;
    this.size = this.box.getSize(new THREE.Vector3()).divideScalar(cells);
    this.bins = Array.from({ length: cells ** 3 }, () => []);
    this.triangle = new THREE.Triangle();
    this.closest = new THREE.Vector3();
    this.bary = new THREE.Vector3();
    const low = new THREE.Vector3();
    const high = new THREE.Vector3();
    const corner = new THREE.Vector3();
    for (let face = 0; face < index.length; face += 3) {
      low.set(Infinity, Infinity, Infinity);
      high.set(-Infinity, -Infinity, -Infinity);
      for (let k = 0; k < 3; k++) {
        corner.fromArray(position, index[face + k] * 3);
        low.min(corner);
        high.max(corner);
      }
      const [x0, y0, z0] = this.cell(low);
      const [x1, y1, z1] = this.cell(high);
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          for (let z = z0; z <= z1; z++) this.bins[(x * cells + y) * cells + z].push(face);
        }
      }
    }
  }

  cell(point) {
    const { min } = this.box;
    return [
      clamp(Math.floor((point.x - min.x) / this.size.x), 0, this.cells - 1),
      clamp(Math.floor((point.y - min.y) / this.size.y), 0, this.cells - 1),
      clamp(Math.floor((point.z - min.z) / this.size.z), 0, this.cells - 1),
    ];
  }

  /** Interpolated normal (and optionally position) of the closest surface point. */
  find(point, outNormal, outPoint) {
    const { position, normal, index, triangle, closest, bary, cells } = this;
    const [cx, cy, cz] = this.cell(point);
    const step = Math.min(this.size.x, this.size.y, this.size.z);
    let best = Infinity;
    let bestFace = -1;
    const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let ring = 0; ring < cells; ring++) {
      for (let x = cx - ring; x <= cx + ring; x++) {
        for (let y = cy - ring; y <= cy + ring; y++) {
          for (let z = cz - ring; z <= cz + ring; z++) {
            if (Math.max(Math.abs(x - cx), Math.abs(y - cy), Math.abs(z - cz)) !== ring) continue;
            if (x < 0 || y < 0 || z < 0 || x >= cells || y >= cells || z >= cells) continue;
            for (const face of this.bins[(x * cells + y) * cells + z]) {
              corners.forEach((corner, k) => corner.fromArray(position, index[face + k] * 3));
              triangle.set(...corners);
              triangle.closestPointToPoint(point, closest);
              const distance = closest.distanceTo(point);
              if (distance < best) {
                best = distance;
                bestFace = face;
              }
            }
          }
        }
      }
      if (bestFace >= 0 && best <= ring * step) break;
    }
    corners.forEach((corner, k) => corner.fromArray(position, index[bestFace + k] * 3));
    triangle.set(...corners);
    triangle.closestPointToPoint(point, closest);
    triangle.getBarycoord(closest, bary);
    if (outPoint) outPoint.copy(closest);
    const [a, b, c] = [index[bestFace] * 3, index[bestFace + 1] * 3, index[bestFace + 2] * 3];
    outNormal.set(
      bary.x * normal[a] + bary.y * normal[b] + bary.z * normal[c],
      bary.x * normal[a + 1] + bary.y * normal[b + 1] + bary.z * normal[c + 1],
      bary.x * normal[a + 2] + bary.y * normal[b + 2] + bary.z * normal[c + 2],
    ).normalize();
  }
}
