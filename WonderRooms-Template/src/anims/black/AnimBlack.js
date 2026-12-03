import * as THREE from "three";
import GUI from "three/addons/libs/lil-gui.module.min.js";
import BlackHole from "./BlackHole.js";
import TerrainShards from "./TerrainShards.js";
import TerrainWall from "../shared/TerrainWall.js";
import { createLens, removeLens } from "../../Lensing.js";
import { Timeline, bump, easeInCubic, easeInOutSine, easeInQuad, easeOutBack, easeOutCubic, segment } from "../shared/Motion.js";

const DURATION_IN = 5.5;
const DURATION_OUT = 4.2;
const OPEN_END = 0.18;
const PULL_START = 0.13;
const CLOSE_START = 0.8;
const SHARD_STAGGER = 0.46;
const SHARD_TRAVEL = 0.3;
const DISSOLVE_DURATION = 0.035;
const SHARD_COUNT = 180;
const CHIP_THICKNESS = 0.24;
const MASK_SIZE = 512;
const SPIN_SPEED = 2.2;
const SPIN_BOOST = 5;
const DUST_COUNT = 110;
const DUST_COLORS = [0xffffff, 0x000000, 0xd9d9d9, 0x111111, 0xffffff, 0x000000];
const HOLE_HEIGHT = 0;
const HEIGHT_STORAGE_KEY = "blackHoleHeight";
const DUST_SCALE = 3.65;
const DUST_SCALE_STORAGE_KEY = "blackHoleDustScale";
const HORIZON_RADIUS = 0.28;
const LENS_STRENGTH = 1.2;
const LENS_REACH = 4;
const LENS_SWIRL = 0.6;
const LENS_FADE = 0.06;
const CALM_SPIN = 0.24;
const CALM_DUST = 0.16;
const CALM_RING = 0.76;
const CALM_SPEED = 3.3;
const CALM_HALO_SIZE = 1;
const CALM_HALO_STRENGTH = 0.3;
const CALM_STORAGE_KEY = "blackHoleCalm";
const LENS_STORAGE_KEY = "blackHoleLens";
const UP = new THREE.Vector3(0, 1, 0);
const { clamp, lerp } = THREE.MathUtils;

function hash(index, salt) {
  const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

export default class AnimBlack {
  constructor({ mountain, sectionId }) {
    this.mountain = mountain;
    this.sectionId = sectionId;
    this.active = false;
    this.disposed = false;
    this.timeline = new Timeline({ durationIn: DURATION_IN, durationOut: DURATION_OUT });
    this.progress = 0;
    this.time = 0;
    this.spin = 0;
    this.calm = 0;
    this.calmSettings = { dust: CALM_DUST, spin: CALM_SPIN, ring: CALM_RING, speed: CALM_SPEED, haloSize: CALM_HALO_SIZE, haloStrength: CALM_HALO_STRENGTH, force: false };
    this.maskProgress = { value: 0 };
    this.shardTransform = new THREE.Object3D();
    this.dustTransform = new THREE.Object3D();
    this.dustScale = DUST_SCALE;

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
      this.peak = peak;
      this.height = HOLE_HEIGHT;
      this.hole = new BlackHole();
      this.hole.group.position.set((xMin + xMax) / 2, 0, (zMin + zMax) / 2);
      this.hole.group.scale.setScalar(this.size * 0.7);
      this.hole.setSize(0);
      mountain.group.add(this.hole.group);
      this.lens = createLens();
      this.lensSettings = { strength: LENS_STRENGTH, reach: LENS_REACH, swirl: LENS_SWIRL };
      this.lensScale = new THREE.Vector3();
      this.prepareDust();
      this.setHeight(HOLE_HEIGHT);
      this.prepareTerrain();
      if (new URLSearchParams(window.location.search).get("debugBlackHole") === "1") this.createGui();
    });
  }

  setHeight(height) {
    this.height = height;
    this.hole.group.position.y = this.peak + this.size * height;
    this.dustPivot.position.y = this.hole.group.position.y;
  }

  createGui() {
    try {
      const saved = parseFloat(localStorage.getItem(HEIGHT_STORAGE_KEY));
      if (Number.isFinite(saved)) this.setHeight(saved);
      const savedScale = parseFloat(localStorage.getItem(DUST_SCALE_STORAGE_KEY));
      if (Number.isFinite(savedScale)) this.dustScale = savedScale;
      const savedLens = JSON.parse(localStorage.getItem(LENS_STORAGE_KEY) ?? "null");
      if (savedLens) {
        for (const key of ["strength", "reach", "swirl"]) {
          if (Number.isFinite(savedLens[key])) this.lensSettings[key] = savedLens[key];
        }
      }
    } catch {}
    try {
      const savedCalm = JSON.parse(localStorage.getItem(CALM_STORAGE_KEY) ?? "null");
      if (savedCalm) {
        for (const key of ["dust", "spin", "ring", "speed", "haloSize", "haloStrength"]) {
          if (Number.isFinite(savedCalm[key])) this.calmSettings[key] = savedCalm[key];
        }
      }
    } catch {}
    const saveCalm = () => {
      try {
        const { dust, spin, ring, speed, haloSize, haloStrength } = this.calmSettings;
        localStorage.setItem(CALM_STORAGE_KEY, JSON.stringify({ dust, spin, ring, speed, haloSize, haloStrength }));
      } catch {}
    };
    const saveLens = () => {
      try {
        const { strength, reach, swirl } = this.lensSettings;
        localStorage.setItem(LENS_STORAGE_KEY, JSON.stringify({ strength, reach, swirl }));
      } catch {}
    };
    const settings = {
      height: this.height,
      dustScale: this.dustScale,
      preview: false,
      copy: () => navigator.clipboard?.writeText(
        `hauteur ${this.height.toFixed(3)} / particules ${this.dustScale.toFixed(2)}\n`
        + `const LENS_STRENGTH = ${this.lensSettings.strength.toFixed(2)};\n`
        + `const LENS_REACH = ${this.lensSettings.reach.toFixed(1)};\n`
        + `const LENS_SWIRL = ${this.lensSettings.swirl.toFixed(2)};\n`
        + `const CALM_SPIN = ${this.calmSettings.spin.toFixed(2)};\n`
        + `const CALM_DUST = ${this.calmSettings.dust.toFixed(2)};\n`
        + `const CALM_RING = ${this.calmSettings.ring.toFixed(2)};\n`
        + `const CALM_SPEED = ${this.calmSettings.speed.toFixed(1)};\n`
        + `const CALM_HALO_SIZE = ${this.calmSettings.haloSize.toFixed(2)};\n`
        + `const CALM_HALO_STRENGTH = ${this.calmSettings.haloStrength.toFixed(2)};`,
      ),
    };
    this.gui = new GUI({ title: "Trou noir" });
    this.gui.add(settings, "height", 0, 2, 0.01).name("Hauteur").onChange((height) => {
      this.setHeight(height);
      try {
        localStorage.setItem(HEIGHT_STORAGE_KEY, String(height));
      } catch {}
    });
    this.gui.add(settings, "dustScale", 0.2, 4, 0.05).name("Taille particules").onChange((scale) => {
      this.dustScale = scale;
      try {
        localStorage.setItem(DUST_SCALE_STORAGE_KEY, String(scale));
      } catch {}
    });
    const lensFolder = this.gui.addFolder("Déformation");
    lensFolder.add(this.lensSettings, "strength", 0, 4, 0.01).name("Force").onChange(saveLens);
    lensFolder.add(this.lensSettings, "reach", 1.2, 12, 0.1).name("Portée (× taille du trou)").onChange(saveLens);
    lensFolder.add(this.lensSettings, "swirl", -3, 3, 0.01).name("Tourbillon").onChange(saveLens);
    const calmFolder = this.gui.addFolder("Après aspiration");
    calmFolder.add(this.calmSettings, "force").name("Forcer l'état calme");
    calmFolder.add(this.calmSettings, "dust", 0, 1, 0.01).name("Particules gardées").onChange(saveCalm);
    calmFolder.add(this.calmSettings, "spin", 0, 1, 0.01).name("Vitesse de rotation").onChange(saveCalm);
    calmFolder.add(this.calmSettings, "ring", 0.3, 1.2, 0.01).name("Taille de l'anneau").onChange(saveCalm);
    calmFolder.add(this.calmSettings, "haloSize", 0, 1.2, 0.01).name("Taille du halo").onChange(saveCalm);
    calmFolder.add(this.calmSettings, "haloStrength", 0, 1, 0.01).name("Intensité du halo").onChange(saveCalm);
    calmFolder.add(this.calmSettings, "speed", 0.2, 6, 0.1).name("Vitesse de transition").onChange(saveCalm);
    this.gui.add(settings, "preview").name("Activer l'anim").onChange((active) => this.setActive(active));
    this.gui.add(settings, "copy").name("Copier les valeurs");
  }

  setActive(active) {
    this.active = active;
  }

  update(delta) {
    if (!this.hole) return;
    const moving = this.timeline.update(this.active, delta);
    if (!moving && this.timeline.value === 0) return;
    this.progress = this.timeline.value;
    this.time += delta;

    const opening = easeOutBack(segment(this.progress, 0, OPEN_END), 1.8);
    const open = Math.max(opening, 0);
    const feeding = bump(segment(this.progress, PULL_START, CLOSE_START + 0.05));
    const breathe = 1 + 0.035 * Math.sin(this.time * 4.2) * open;
    this.hole.setSize(open * breathe);
    this.hole.group.getWorldPosition(this.lens.position);
    const pulling = this.fragments
      ? segment(this.progress, this.firstDeparture, this.firstDeparture + LENS_FADE)
        * (1 - segment(this.progress, this.lastArrival - LENS_FADE, this.lastArrival))
      : 0;
    const lensAmount = easeInOutSine(pulling);
    this.lens.strength = this.lensSettings.strength * lensAmount;
    this.lens.swirl = this.lensSettings.swirl * lensAmount;
    this.lens.reach = this.lensSettings.reach;
    this.lens.radius = this.hole.body.visible && lensAmount > 0
      ? HORIZON_RADIUS * this.hole.body.getWorldScale(this.lensScale).x
      : 0;
    const swallowed = this.fragments && this.progress >= this.lastArrival;
    const calmSettings = this.calmSettings;
    this.calm = THREE.MathUtils.damp(this.calm, swallowed || calmSettings.force ? 1 : 0, calmSettings.speed, delta);
    const calm = easeInOutSine(this.calm);
    this.hole.setRing(lerp(1, calmSettings.ring, calm));
    this.hole.setDensity(lerp(1, calmSettings.dust, calm));
    this.hole.setHalo(lerp(1, calmSettings.haloSize, calm), lerp(1, calmSettings.haloStrength, calm));
    this.spin += delta * (SPIN_SPEED + SPIN_BOOST * feeding) * lerp(1, calmSettings.spin, calm) * Math.min(open, 1);
    this.hole.setSpin(this.spin);
    this.hole.setGlow(0.75 + 0.35 * feeding + 0.25 * Math.sin(this.time * 6.5) * feeding);
    this.hole.group.rotation.set(0.06 * Math.sin(this.time * 0.8), 0, 0.06 * Math.cos(this.time * 0.65));

    this.setTerrainDissolving(this.progress > this.firstDeparture);
    if (this.dissolving) this.moveShards();
    this.moveDust(delta, Math.min(open, 1) * easeOutCubic(segment(this.progress, OPEN_END * 0.5, PULL_START + 0.1)));
  }

  prepareDust() {
    const geometry = new THREE.OctahedronGeometry(1, 0);
    const material = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.dust = new THREE.InstancedMesh(geometry, material, DUST_COUNT);
    this.dust.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dust.frustumCulled = false;
    this.dust.visible = false;
    const color = new THREE.Color();
    this.dustParticles = Array.from({ length: DUST_COUNT }, (_, index) => {
      this.dust.setColorAt(index, color.set(DUST_COLORS[index % DUST_COLORS.length]));
      return {
        offset: hash(index, 1),
        rate: lerp(0.28, 0.55, hash(index, 2)),
        angle: hash(index, 3) * Math.PI * 2,
        reach: lerp(0.65, 0.95, hash(index, 4)),
        height: (hash(index, 5) - 0.5) * 0.22,
        size: lerp(0.005, 0.011, hash(index, 6)),
        keep: hash(index, 8),
      };
    });
    this.dust.instanceColor.needsUpdate = true;
    this.dustPivot = new THREE.Group();
    this.dustPivot.position.copy(this.hole.group.position);
    this.dustPivot.scale.copy(this.hole.group.scale);
    this.dustPivot.rotation.x = 0.35;
    this.dustPivot.add(this.dust);
    this.mountain.group.add(this.dustPivot);
  }

  moveDust(delta, amount) {
    this.dust.visible = amount > 0.001;
    if (!this.dust.visible) return;
    this.dustPivot.rotation.z = this.hole.group.rotation.z;
    const transform = this.dustTransform;
    this.dustParticles.forEach((particle, index) => {
      const phase = (this.time * particle.rate + particle.offset) % 1;
      const fall = easeInQuad(phase);
      const radius = lerp(particle.reach, 0.3, fall);
      const angle = particle.angle + this.spin * 0.6 + fall * Math.PI * 3;
      transform.position.set(Math.cos(angle) * radius, particle.height * (1 - fall), Math.sin(angle) * radius);
      transform.rotation.set(0, -(angle + Math.PI / 2), 0);
      const density = clamp((lerp(1, this.calmSettings.dust, easeInOutSine(this.calm)) - particle.keep) * 10, 0, 1);
      const scale = particle.size * this.dustScale * amount * density * bump(phase) * lerp(1.3, 0.7, fall);
      transform.scale.set(scale * lerp(2.5, 5, fall), scale * 0.5, scale * 0.5);
      transform.updateMatrix();
      this.dust.setMatrixAt(index, transform.matrix);
    });
    this.dust.instanceMatrix.needsUpdate = true;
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
    this.batch.castShadow = true;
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
      if (!shard.geometry.boundingBox) shard.geometry.computeBoundingBox();
      return {
        instance,
        outline: shard.userData.outline,
        rest: shard.position.clone(),
        half: shard.geometry.boundingBox.max.y,
        start: PULL_START + SHARD_STAGGER * clamp(distances[index] / farthest + hash(index, 7) * 0.07, 0, 1),
        axis: new THREE.Vector3(1, 0.4, index % 2 ? 0.65 : -0.65).normalize(),
        turns: lerp(0.9, 1.5, hash(index, 8)),
        rise: lerp(0.22, 0.4, hash(index, 9)),
        tumble: lerp(3, 6, hash(index, 10)),
      };
    });
    terrain.dispose();
    const departureTimes = this.fragments.map(({ start }) => start);
    this.firstDeparture = Math.min(...departureTimes);
    this.surfaceGone = Math.max(...departureTimes) + DISSOLVE_DURATION;
    this.lastArrival = Math.max(...departureTimes) + SHARD_TRAVEL;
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
        varying vec3 terrainPosition;
        ${shader.vertexShader.replace("#include <project_vertex>", `
          #include <project_vertex>
          terrainPosition = (worldToMountain * modelMatrix * vec4(transformed, 1.0)).xyz;
        `)}
      `;
      shader.fragmentShader = `
        uniform float maskProgress;
        uniform sampler2D terrainMask;
        uniform vec4 maskBounds;
        varying vec3 terrainPosition;
        ${shader.fragmentShader.replace("#include <clipping_planes_fragment>", `
          #include <clipping_planes_fragment>
          vec2 maskUV = (terrainPosition.xz - maskBounds.xy) * maskBounds.zw;
          float departure = texture2D(terrainMask, maskUV).r;
          float dissolve = smoothstep(0.0, ${DISSOLVE_DURATION}, maskProgress - departure);
          float grain = fract(sin(dot(vec3(floor(maskUV * 1024.0), floor(terrainPosition.y * 160.0)), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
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
    for (const { instance, rest, half, axis, start, turns, rise, tumble } of this.fragments) {
      const time = clamp((this.progress - start) / SHARD_TRAVEL, 0, 1);
      const visible = time > 0 && time < 1;
      this.batch.setVisibleAt(instance, visible);
      if (!visible) continue;

      const peel = easeOutCubic(segment(time, 0, 0.18));
      const lift = easeOutCubic(segment(time, 0, 0.45));
      const pull = easeInCubic(segment(time, 0.08, 1));
      const spiral = easeInQuad(time) * turns * Math.PI * 2;
      const thickness = lerp(1, CHIP_THICKNESS, peel);
      transform.position.copy(rest).sub(pivot).applyAxisAngle(UP, spiral).multiplyScalar(1 - pull).add(pivot);
      transform.position.y += half * (1 - thickness) * (1 - pull) + this.size * rise * lift * (1 - pull);
      transform.quaternion.setFromAxisAngle(axis, easeInQuad(segment(time, 0.12, 1)) * tumble);
      const shrink = 1 - easeInCubic(segment(time, 0.5, 1));
      const stretch = 1 + 0.6 * pull * shrink;
      transform.scale.set(shrink * stretch, thickness * shrink, shrink / stretch);
      transform.updateMatrix();
      this.batch.setMatrixAt(instance, transform.matrix);
    }
    this.batch.visible = this.progress < PULL_START + SHARD_STAGGER + SHARD_TRAVEL + 0.08;
  }

  dispose() {
    this.disposed = true;
    this.gui?.destroy();
    if (this.batch) this.setTerrainDissolving(false);
    if (this.lens) removeLens(this.lens);
    this.lens = null;
    this.hole?.dispose();
    this.hole = null;
    if (this.dust) {
      this.dustPivot.removeFromParent();
      this.dust.geometry.dispose();
      this.dust.material.dispose();
      this.dust.dispose();
      this.dust = null;
    }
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
