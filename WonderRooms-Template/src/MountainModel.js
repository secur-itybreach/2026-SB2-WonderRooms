import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const bakedTextures = {
  MountainTop: new URL("./3D_Models/NewLighting/Image_textures/Final/MountainRelitFinal.png", import.meta.url).href,
  MountainSides: new URL("./3D_Models/NewLighting/Image_textures/Final/MountainRelitSideFinal.png", import.meta.url).href,
};

export default class MountainModel {
  constructor({
    file = "moutain-test.glb",
    width = 8.6,
    x = 0,
    z = 0,
    rotation = -Math.PI / 2,
    sections = [],
    textures = bakedTextures,
    lit = true,
  } = {}) {
    this.group = new THREE.Group();
    this.group.position.set(x, 0, z);
    this.disposed = false;
    this.ready = new Promise((resolve) => (this.resolveReady = resolve));

    this.sections = new Map(
      sections.map((bounds) => [bounds.id, { bounds, model: null, materials: [], color: null }]),
    );

    this.textures = [];
    Promise.all([new GLTFLoader().loadAsync(file), loadTextures(textures)]).then(([gltf, maps]) => {
      this.textures = Object.values(maps);
      if (this.disposed) {
        this.textures.forEach((texture) => texture.dispose());
        return;
      }
      const model = gltf.scene;
      model.rotation.y = rotation;

      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const scale = width / Math.max(size.x, size.z);
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

      model.updateMatrixWorld(true);
      this.group.updateMatrixWorld(true);
      // GLB file coordinates → this.group local coordinates.
      this.sourceMatrix = model.matrixWorld.clone();

      const meshes = [];
      model.traverse((child) => {
        if (child.isMesh) meshes.push(child);
      });
      applyTextures(meshes, maps, lit);
      this.heightGrid = buildHeightGrid(meshes, 192);

      if (this.sections.size === 0) {
        this.group.add(model);
        this.resolveReady();
        return;
      }

      const sectionList = [...this.sections.values()];
      const pieces = meshes.map((mesh) =>
        splitGeometry(mesh.geometry, mesh.matrixWorld, sectionList.map((section) => section.bounds)),
      );
      sectionList.forEach((section, i) => {
        this.createSection(section, meshes.map((mesh, m) => ({ mesh, geometry: pieces[m][i] })));
      });
      this.resolveReady();
    });
  }

  createSection(section, pieces) {
    const group = new THREE.Group();
    const planes = this.createClippingPlanes(section.bounds);

    for (const { mesh, geometry } of pieces) {
      if (!geometry) continue;
      const materials = [mesh.material].flat().map((material) => {
        const copy = material.clone();
        copy.clippingPlanes = planes;
        copy.clipShadows = true;
        copy.userData.baseColor = copy.color.clone();
        section.materials.push(copy);
        return copy;
      });
      const piece = new THREE.Mesh(geometry, Array.isArray(mesh.material) ? materials : materials[0]);
      piece.applyMatrix4(mesh.matrixWorld);
      piece.castShadow = true;
      piece.receiveShadow = true;
      group.add(piece);
    }

    section.model = group;
    this.group.add(group);
    this.applyColor(section);
  }

  createClippingPlanes({ xMin, xMax, zMin, zMax }) {
    const origin = this.group.getWorldPosition(new THREE.Vector3());
    const planes = [];
    const add = (nx, nz, constant) => {
      if (Number.isFinite(constant)) planes.push(new THREE.Plane(new THREE.Vector3(nx, 0, nz), constant));
    };
    add(1, 0, -((xMin ?? -Infinity) + origin.x));
    add(-1, 0, (xMax ?? Infinity) + origin.x);
    add(0, 1, -((zMin ?? -Infinity) + origin.z));
    add(0, -1, (zMax ?? Infinity) + origin.z);
    return planes;
  }

  heightAt(x, z) {
    const grid = this.heightGrid;
    if (!grid) return null;
    const { n, heights } = grid;
    const fx = THREE.MathUtils.clamp((x - grid.xMin) / grid.cellX - 0.5, 0, n - 1);
    const fz = THREE.MathUtils.clamp((z - grid.zMin) / grid.cellZ - 0.5, 0, n - 1);
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const x1 = Math.min(x0 + 1, n - 1);
    const z1 = Math.min(z0 + 1, n - 1);
    const tx = fx - x0;
    const tz = fz - z0;
    const top = THREE.MathUtils.lerp(heights[z0 * n + x0], heights[z0 * n + x1], tx);
    const bottom = THREE.MathUtils.lerp(heights[z1 * n + x0], heights[z1 * n + x1], tx);
    return THREE.MathUtils.lerp(top, bottom, tz);
  }

  getSectionBounds(id) {
    const section = this.sections.get(id);
    const terrain = this.heightGrid?.bounds;
    if (!section || !terrain) return null;
    const { xMin, xMax, zMin, zMax } = section.bounds;
    return {
      xMin: Math.max(xMin ?? -Infinity, terrain.xMin),
      xMax: Math.min(xMax ?? Infinity, terrain.xMax),
      zMin: Math.max(zMin ?? -Infinity, terrain.zMin),
      zMax: Math.min(zMax ?? Infinity, terrain.zMax),
    };
  }

  getTerrainBounds() {
    return this.heightGrid?.bounds ?? null;
  }

  getSectionEdges(id) {
    const bounds = this.getSectionBounds(id);
    if (!bounds || bounds.xMin >= bounds.xMax || bounds.zMin >= bounds.zMax) return [];

    const neighbours = [...this.sections.keys()]
      .filter((key) => key !== id)
      .map((key) => ({ id: key, bounds: this.getSectionBounds(key) }));
    const edges = [];
    for (const [axis, along] of [["x", "z"], ["z", "x"]]) {
      for (const [side, opposite, direction] of [["Min", "Max", -1], ["Max", "Min", 1]]) {
        const fixed = bounds[axis + side];
        const start = bounds[along + "Min"];
        const end = bounds[along + "Max"];
        const normal = { [axis]: direction, [along]: 0 };
        const add = (from, to, neighbourId = null) => edges.push({
          neighbourId,
          from: { [axis]: fixed, [along]: from },
          to: { [axis]: fixed, [along]: to },
          normal,
        });

        const overlaps = neighbours
          .filter(({ bounds: other }) => other[axis + opposite] === fixed &&
            other[axis + "Min"] < other[axis + "Max"])
          .map(({ id, bounds: other }) => ({
            id,
            start: Math.max(start, other[along + "Min"]),
            end: Math.min(end, other[along + "Max"]),
          }))
          .filter((overlap) => overlap.start < overlap.end)
          .sort((a, b) => a.start - b.start);
        let cursor = start;
        for (const overlap of overlaps) {
          if (overlap.start > cursor) add(cursor, overlap.start);
          if (overlap.end > cursor) add(Math.max(cursor, overlap.start), overlap.end, overlap.id);
          cursor = Math.max(cursor, overlap.end);
        }
        if (cursor < end) add(cursor, end);
      }
    }
    return edges;
  }

  getSectionGroup(id) {
    return this.sections.get(id)?.model ?? null;
  }

  getSectionMaterials(id) {
    return this.sections.get(id)?.materials ?? [];
  }

  getSectionMeshes(id) {
    const meshes = [];
    this.getSectionGroup(id)?.traverse((child) => {
      if (child.isMesh) meshes.push(child);
    });
    return meshes;
  }

  setSectionColor(id, color) {
    const section = this.sections.get(id);
    if (!section) return;
    section.color = color;
    this.applyColor(section);
  }

  applyColor(section) {
    for (const material of section.materials) {
      if (section.color) material.color.set(section.color);
      else material.color.copy(material.userData.baseColor);
    }
  }

  dispose() {
    this.disposed = true;
    const resources = new Set();
    this.group.traverse((child) => {
      if (!child.isMesh) return;
      resources.add(child.geometry);
      [child.material].flat().forEach((material) => resources.add(material));
    });
    for (const resource of resources) resource.dispose();
    this.textures.forEach((texture) => texture.dispose());
    this.group.removeFromParent();
  }
}

export function splitGeometry(geometry, matrix, boundsList) {
  if (geometry.groups.length > 0) return boundsList.map(() => geometry);
  if (boundsList.length > 32) throw new Error("splitGeometry : 32 sections maximum");

  const position = geometry.attributes.position;
  const vertexCount = position.count;
  const index = geometry.index ? geometry.index.array : null;
  const triangleCount = (index ? index.length : vertexCount) / 3;

  const e = matrix.elements;
  const xs = new Float32Array(vertexCount);
  const zs = new Float32Array(vertexCount);
  for (let v = 0; v < vertexCount; v++) {
    const x = position.getX(v);
    const y = position.getY(v);
    const z = position.getZ(v);
    xs[v] = e[0] * x + e[4] * y + e[8] * z + e[12];
    zs[v] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }

  const bounds = boundsList.map(({ xMin, xMax, zMin, zMax }) => ({
    xMin: xMin ?? -Infinity,
    xMax: xMax ?? Infinity,
    zMin: zMin ?? -Infinity,
    zMax: zMax ?? Infinity,
  }));

  const membership = new Uint32Array(triangleCount);
  const counts = new Array(bounds.length).fill(0);
  for (let t = 0; t < triangleCount; t++) {
    const a = index ? index[t * 3] : t * 3;
    const b = index ? index[t * 3 + 1] : t * 3 + 1;
    const c = index ? index[t * 3 + 2] : t * 3 + 2;
    const minX = Math.min(xs[a], xs[b], xs[c]);
    const maxX = Math.max(xs[a], xs[b], xs[c]);
    const minZ = Math.min(zs[a], zs[b], zs[c]);
    const maxZ = Math.max(zs[a], zs[b], zs[c]);
    let mask = 0;
    for (let s = 0; s < bounds.length; s++) {
      const box = bounds[s];
      if (maxX >= box.xMin && minX <= box.xMax && maxZ >= box.zMin && minZ <= box.zMax) {
        mask |= 1 << s;
        counts[s]++;
      }
    }
    membership[t] = mask;
  }

  const IndexArray = vertexCount > 65535 ? Uint32Array : Uint16Array;
  const indices = counts.map((count) => new IndexArray(count * 3));
  const offsets = new Array(bounds.length).fill(0);
  for (let t = 0; t < triangleCount; t++) {
    const mask = membership[t];
    if (mask === 0) continue;
    for (let s = 0; s < bounds.length; s++) {
      if (!(mask & (1 << s))) continue;
      const target = indices[s];
      const o = offsets[s];
      target[o] = index ? index[t * 3] : t * 3;
      target[o + 1] = index ? index[t * 3 + 1] : t * 3 + 1;
      target[o + 2] = index ? index[t * 3 + 2] : t * 3 + 2;
      offsets[s] = o + 3;
    }
  }

  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  return indices.map((array) => {
    if (array.length === 0) return null;
    const piece = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      piece.setAttribute(name, attribute);
    }
    piece.setIndex(new THREE.BufferAttribute(array, 1));
    piece.boundingSphere = geometry.boundingSphere.clone();
    return piece;
  });
}

async function loadTextures(urls) {
  const loader = new THREE.TextureLoader();
  const entries = await Promise.all(
    Object.entries(urls).map(async ([name, url]) => {
      const texture = await loader.loadAsync(url);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.flipY = false;
      texture.anisotropy = 8;
      return [name, texture];
    }),
  );
  return Object.fromEntries(entries);
}

function applyTextures(meshes, maps, lit) {
  const replacements = new Map();
  const prepare = (material) => {
    const map = maps[material.name];
    if (!lit) {
      if (!replacements.has(material)) {
        const baked = new THREE.MeshBasicMaterial();
        THREE.Material.prototype.copy.call(baked, material);
        baked.toneMapped = false;
        baked.map = map ?? material.map ?? null;
        baked.alphaMap = material.alphaMap ?? null;
        baked.color.copy(material.color);
        if (map) baked.color.set(0xffffff);
        replacements.set(material, baked);
      }
      return replacements.get(material);
    }
    if (map) {
      material.map = map;
      material.color.set(0xffffff);
      material.needsUpdate = true;
    }
    return material;
  };
  for (const mesh of meshes) {
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(prepare) : prepare(mesh.material);
  }
  for (const original of replacements.keys()) original.dispose();
}

function buildHeightGrid(meshes, n) {
  const box = new THREE.Box3();
  for (const mesh of meshes) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    box.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
  }
  const cellX = (box.max.x - box.min.x) / n;
  const cellZ = (box.max.z - box.min.z) / n;
  const heights = new Float32Array(n * n).fill(-Infinity);
  const vertex = new THREE.Vector3();
  for (const mesh of meshes) {
    const position = mesh.geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const ix = Math.min(Math.floor((vertex.x - box.min.x) / cellX), n - 1);
      const iz = Math.min(Math.floor((vertex.z - box.min.z) / cellZ), n - 1);
      const k = iz * n + ix;
      if (vertex.y > heights[k]) heights[k] = vertex.y;
    }
  }
  for (let k = 0; k < heights.length; k++) {
    if (heights[k] === -Infinity) heights[k] = box.min.y;
  }
  return {
    n,
    heights,
    cellX,
    cellZ,
    xMin: box.min.x,
    zMin: box.min.z,
    bounds: { xMin: box.min.x, xMax: box.max.x, zMin: box.min.z, zMax: box.max.z },
  };
}
