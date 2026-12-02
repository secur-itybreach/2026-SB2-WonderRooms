import * as THREE from "three";
import BlackHole from "./BlackHole.js";
import TerrainShards from "./TerrainShards.js";
import TerrainWall from "../shared/TerrainWall.js";

const DURATION = 5;
const OPEN_END = 0.2;
const PULL_START = 0.13;
const CLOSE_START = 0.78;
const SHARD_STAGGER = 0.48;
const SHARD_TRAVEL = 0.30;
const DISSOLVE_DURATION = 0.035;
const SHARD_COUNT = 180;
const MASK_SIZE = 512;
const UP = new THREE.Vector3(0, 1, 0);
const { clamp, lerp, smoothstep } = THREE.MathUtils;

export default class AnimBlack {
  constructor({ mountain, sectionId }) {
    this.mountain = mountain;
    this.sectionId = sectionId;
    this.active = false;
    this.disposed = false;
    this.progress = 0;
    this.maskProgress = { value: 0 };
    this.shardTransform = new THREE.Object3D();

    mountain.ready.then(() => {
      if (this.disposed) return;
      const bounds = mountain.getSectionBounds(sectionId);
      const section = mountain.getSectionGroup(sectionId);
      if (!bounds || !section) return;
      const { xMin, xMax, zMin, zMax } = bounds;
      this.size = Math.min(xMax - xMin, zMax - zMin);
      if (this.size <= 0) return;
      this.bounds = bounds;
      this.section = section;

      let peak = 0;
      for (let row = 0; row <= 32; row++) {
        for (let column = 0; column <= 32; column++) {
          peak = Math.max(peak, mountain.heightAt(lerp(xMin, xMax, column / 32), lerp(zMin, zMax, row / 32)));
        }
      }
      this.hole = new BlackHole();
      this.hole.group.position.set((xMin + xMax) / 2, peak + this.size * 0.48, (zMin + zMax) / 2);
      this.hole.group.scale.setScalar(this.size * 0.7);
      this.hole.setSize(0);
      mountain.group.add(this.hole.group);
      this.prepareTerrain();
    });
  }

  setActive(active) {
    if (this.active === active) return;
    this.active = active;
  }

  update(delta, elapsed = delta) {
    if (!this.hole || this.progress === Number(this.active)) return;
    this.progress = clamp(this.progress + (this.active ? 1 : -1) * elapsed / DURATION, 0, 1);
    const opening = smoothstep(this.progress, 0, OPEN_END);
    const closing = smoothstep(this.progress, CLOSE_START, 1);
    this.hole.setSize(opening * (1 - closing));
    this.hole.setSpin(smoothstep(this.progress, 0, 1) * DURATION * 3.8);

    this.setTerrainDissolving(this.progress > this.firstDeparture);
    if (this.dissolving) this.moveShards();
  }

  prepareTerrain() {
    const { mountain, sectionId, bounds } = this;
    const heightAt = mountain.heightAt.bind(mountain);
    const materials = mountain.getSectionMaterials(sectionId);
    this.shardMaterial = materials[0].clone();
    this.shardMaterial.clippingPlanes = null;
    const terrain = new TerrainShards({ heightAt, bounds, count: SHARD_COUNT, resolution: 2, material: this.shardMaterial });
    const vertexCount = terrain.shards.reduce((sum, shard) => sum + shard.geometry.attributes.position.count, 0);
    this.batch = new THREE.BatchedMesh(terrain.shards.length, vertexCount, 0, this.shardMaterial);
    this.batch.perObjectFrustumCulled = false;
    this.batch.sortObjects = false;
    this.batch.frustumCulled = false;
    this.batch.receiveShadow = true;
    this.batch.visible = false;
    mountain.group.add(this.batch);

    const pivot = this.hole.group.position;
    const distances = terrain.shards.map(({ position }) => Math.hypot(position.x - pivot.x, position.z - pivot.z));
    const farthest = Math.max(...distances);
    this.fragments = terrain.shards.map((shard, index) => {
      const geometry = this.batch.addGeometry(shard.geometry);
      const instance = this.batch.addInstance(geometry);
      this.batch.setVisibleAt(instance, false);
      const jitter = (Math.sin(index * 12.9898) * 43758.5453) % 1;
      return {
        instance,
        outline: shard.userData.outline,
        rest: shard.position.clone(),
        start: PULL_START + SHARD_STAGGER * clamp(distances[index] / farthest + jitter * 0.07, 0, 1),
        axis: new THREE.Vector3(1, 0.4, index % 2 ? 0.65 : -0.65).normalize(),
      };
    });
    terrain.dispose();
    const departureTimes = this.fragments.map(({ start }) => start);
    this.firstDeparture = Math.min(...departureTimes);
    this.surfaceGone = Math.max(...departureTimes) + DISSOLVE_DURATION;
    this.prepareSurfaceMask(materials);

    this.walls = mountain.getSectionEdges(sectionId).filter(({ neighbourId }) => neighbourId !== null)
      .map(({ neighbourId, from, to, normal }) => {
        const wall = new TerrainWall({
          heightAt,
          from,
          to,
          normal: { x: -normal.x, z: -normal.z },
          material: mountain.getSectionMaterials(neighbourId)[0],
        });
        wall.mesh.position.set(normal.x * 0.001, 0, normal.z * 0.001);
        wall.mesh.visible = false;
        mountain.group.add(wall.mesh);
        mountain.getSectionGroup(neighbourId)?.attach(wall.mesh);
        return wall;
      });
  }

  prepareSurfaceMask(materials) {
    const { xMin, xMax, zMin, zMax } = this.bounds;
    const data = new Float32Array(MASK_SIZE * MASK_SIZE);
    const maskCoordinates = ({ x, z }) => ({
      x: (x - xMin) / (xMax - xMin) * MASK_SIZE,
      z: (z - zMin) / (zMax - zMin) * MASK_SIZE,
    });
    for (const { outline, start } of this.fragments) {
      const polygon = outline.map(maskCoordinates);
      const minX = Math.max(0, Math.floor(Math.min(...polygon.map(({ x }) => x))));
      const maxX = Math.min(MASK_SIZE, Math.ceil(Math.max(...polygon.map(({ x }) => x))));
      const minZ = Math.max(0, Math.floor(Math.min(...polygon.map(({ z }) => z))));
      const maxZ = Math.min(MASK_SIZE, Math.ceil(Math.max(...polygon.map(({ z }) => z))));
      const edges = polygon.map((point, index) => [point, polygon[(index + 1) % polygon.length]]);
      for (let z = minZ; z < maxZ; z++) {
        for (let x = minX; x < maxX; x++) {
          if (edges.every(([a, b]) => (b.x - a.x) * (z + 0.5 - a.z) >= (b.z - a.z) * (x + 0.5 - a.x))) {
            data[z * MASK_SIZE + x] = start;
          }
        }
      }
    }
    this.mask = new THREE.DataTexture(data, MASK_SIZE, MASK_SIZE, THREE.RedFormat, THREE.FloatType);
    this.mask.needsUpdate = true;

    const worldToMountain = this.mountain.group.matrixWorld.clone().invert();
    const maskBounds = new THREE.Vector4(xMin, zMin, 1 / (xMax - xMin), 1 / (zMax - zMin));
    const patch = (shader) => {
      shader.uniforms.maskProgress = this.maskProgress;
      shader.uniforms.terrainMask = { value: this.mask };
      shader.uniforms.maskBounds = { value: maskBounds };
      shader.uniforms.worldToMountain = { value: worldToMountain };
      shader.vertexShader = `
        uniform mat4 worldToMountain;
        varying vec2 terrainPosition;
        ${shader.vertexShader.replace("#include <project_vertex>", `
          #include <project_vertex>
          terrainPosition = (worldToMountain * modelMatrix * vec4(transformed, 1.0)).xz;
        `)}
      `;
      shader.fragmentShader = `
        uniform float maskProgress;
        uniform sampler2D terrainMask;
        uniform vec4 maskBounds;
        varying vec2 terrainPosition;
        ${shader.fragmentShader.replace("#include <clipping_planes_fragment>", `
          #include <clipping_planes_fragment>
          vec2 maskUV = (terrainPosition - maskBounds.xy) * maskBounds.zw;
          float departure = texture2D(terrainMask, maskUV).r;
          float dissolve = smoothstep(0.0, ${DISSOLVE_DURATION}, maskProgress - departure);
          float grain = fract(sin(dot(floor(maskUV * 1024.0), vec2(12.9898, 78.233))) * 43758.5453);
          if (dissolve > grain) discard;
        `)}
      `;
    };

    this.depthMaterial = new THREE.MeshDepthMaterial();
    this.depthMaterial.onBeforeCompile = patch;
    const masked = new Map(materials.map((material) => {
      const clone = material.clone();
      clone.onBeforeCompile = patch;
      return [material, clone];
    }));
    this.maskedMaterials = [...masked.values()];
    this.surfaces = this.section.children.filter(({ isMesh, material }) =>
      isMesh && [material].flat().every((entry) => masked.has(entry)))
      .map((mesh) => ({
        mesh,
        original: mesh.material,
        originalVisibility: mesh.visible,
        originalDepth: mesh.customDepthMaterial,
        masked: Array.isArray(mesh.material) ? mesh.material.map((material) => masked.get(material)) : masked.get(mesh.material),
      }));
  }

  setTerrainDissolving(dissolving) {
    if (Boolean(this.dissolving) === dissolving) return;
    this.dissolving = dissolving;
    this.batch.visible = dissolving;
    for (const { mesh, masked, original, originalDepth, originalVisibility } of this.surfaces) {
      mesh.material = dissolving ? masked : original;
      mesh.customDepthMaterial = dissolving ? this.depthMaterial : originalDepth;
      mesh.visible = originalVisibility;
    }
    for (const wall of this.walls) wall.mesh.visible = dissolving;
  }

  moveShards() {
    this.maskProgress.value = this.progress;
    for (const { mesh, originalVisibility } of this.surfaces) {
      mesh.visible = originalVisibility && this.progress < this.surfaceGone;
    }
    const pivot = this.hole.group.position;
    const transform = this.shardTransform;
    for (const { instance, rest, axis, start } of this.fragments) {
      const time = clamp((this.progress - start) / SHARD_TRAVEL, 0, 1);
      const visible = time > 0 && time < 1;
      this.batch.setVisibleAt(instance, visible);
      if (!visible) continue;

      const pull = smoothstep(time, 0.12, 1);
      const lift = smoothstep(time, 0, 0.42);
      const spiral = smoothstep(time, 0.08, 1);
      transform.position.copy(rest).sub(pivot).applyAxisAngle(UP, spiral * Math.PI * 2)
        .multiplyScalar(1 - pull).add(pivot);
      transform.position.y += this.size * 0.31 * lift * (1 - pull);
      transform.quaternion.setFromAxisAngle(axis, lift * 2.4 + spiral * 3.2);
      const scale = smoothstep(time, 0, 0.12) * (1 - smoothstep(time, 0.15, 1));
      transform.scale.set(scale, scale * 0.25, scale);
      transform.updateMatrix();
      this.batch.setMatrixAt(instance, transform.matrix);
    }
    this.batch.visible = this.progress < PULL_START + SHARD_STAGGER + SHARD_TRAVEL;
  }

  dispose() {
    this.disposed = true;
    this.setTerrainDissolving(false);
    this.hole?.dispose();
    this.hole = null;
    if (!this.batch) return;
    for (const wall of this.walls) wall.dispose();
    for (const material of this.maskedMaterials) material.dispose();
    this.depthMaterial.dispose();
    this.mask.dispose();
    this.batch.removeFromParent();
    this.batch.dispose();
    this.shardMaterial.dispose();
  }
}
