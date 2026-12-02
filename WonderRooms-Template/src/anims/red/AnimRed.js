import * as THREE from "three";
import Ufo from "./Ufo.js";

const UFO_COUNT = 3;
const DURATION = 5;
const ARRIVAL_END = 0.35;
const BEAM_END = 0.5;
const ORBIT_RADIUS_RATIO = 0.35;
const ORBIT_SPEED = 1.25;
const CLEARANCE = 0.8;
const BOB_HEIGHT = 0.12;
const BOB_SPEED = 2.5;
const LIGHT_SPEED = 9;
const UFO_SIZE_RATIO = 0.35;
const BEAM_EMISSIVE_INTENSITY = 0.7;
const EMITTER_OFFSET = 0.08;
const MIN_BEAM_LENGTH = 0.001;
const HEIGHT_SAMPLE_STEP = 0.02;
const CONTOUR_SPACING = 0.18;
const CONTOUR_HALF_WIDTH = 0.065;
const CONTOUR_GLOW_WIDTH = 0.14;
const SWEEP_FEATHER = 0.08;

const { clamp, lerp, smoothstep } = THREE.MathUtils;

export default class AnimRed {
  constructor({ mountain, sectionId }) {
    this.mountain = mountain;
    this.active = false;
    this.disposed = false;
    this.progress = 0;
    this.elapsed = 0;
    this.lastUpdate = performance.now();
    this.ufos = [];
    this.restoreMaterials = [];
    this.scan = {
      redScanStrength: { value: 0 },
      redScanSweep: { value: 0 },
      redScanMin: { value: 0 },
      redScanWidth: { value: 1 },
    };

    mountain.ready.then(() => {
      if (this.disposed) return;
      const bounds = mountain.getSectionBounds(sectionId);
      const terrain = mountain.getTerrainBounds();
      const width = bounds.xMax - bounds.xMin;
      const depth = bounds.zMax - bounds.zMin;
      if (width <= 0 || depth <= 0) return;

      this.centerX = (bounds.xMin + bounds.xMax) / 2;
      this.centerZ = (bounds.zMin + bounds.zMax) / 2;
      this.radiusX = width * ORBIT_RADIUS_RATIO;
      this.radiusZ = depth * ORBIT_RADIUS_RATIO;
      this.ufoScale = Math.min(width, depth) * UFO_SIZE_RATIO;
      this.altitude = sectionPeak(mountain, bounds) + CLEARANCE;
      this.entryOffset = [
        { distance: this.centerX - terrain.xMin, x: -1, z: 0 },
        { distance: terrain.xMax - this.centerX, x: 1, z: 0 },
        { distance: this.centerZ - terrain.zMin, x: 0, z: -1 },
        { distance: terrain.zMax - this.centerZ, x: 0, z: 1 },
      ].sort((a, b) => a.distance - b.distance)[0];

      this.lastUpdate = performance.now();
      const origin = mountain.group.getWorldPosition(new THREE.Vector3());
      this.scan.redScanMin.value = bounds.xMin + origin.x;
      this.scan.redScanWidth.value = width;
      for (const material of new Set(mountain.getSectionMaterials(sectionId))) {
        this.restoreMaterials.push(applyContours(material, this.scan));
      }

      for (let index = 0; index < UFO_COUNT; index++) {
        const ufo = new Ufo();
        ufo.beamMaterial.blending = THREE.NormalBlending;
        ufo.beamMaterial.emissiveIntensity = BEAM_EMISSIVE_INTENSITY;
        ufo.beamMaterial.toneMapped = false;
        ufo.group.scale.setScalar(this.ufoScale);
        ufo.group.visible = false;
        mountain.group.add(ufo.group);
        this.ufos.push(ufo);
      }
    });
  }

  setActive(active) {
    if (this.active === active) return;
    this.active = active;
    this.lastUpdate = performance.now();
  }

  update(delta) {
    const now = performance.now();
    const timelineDelta = Math.max(delta, (now - this.lastUpdate) / 1000);
    this.lastUpdate = now;
    if (this.ufos.length === 0 || (!this.active && this.progress === 0)) return;

    const direction = this.active ? 1 : -1;
    this.progress = clamp(this.progress + direction * timelineDelta / DURATION, 0, 1);
    this.elapsed += delta;
    const arrival = smoothstep(this.progress, 0, ARRIVAL_END);
    const beam = smoothstep(this.progress, ARRIVAL_END, BEAM_END);
    const sweep = smoothstep(this.progress, BEAM_END, 1);
    this.scan.redScanStrength.value = sweep;
    this.scan.redScanSweep.value = lerp(-SWEEP_FEATHER, 1 + SWEEP_FEATHER, sweep);

    const { distance, x: entryX, z: entryZ } = this.entryOffset;
    const travel = (1 - arrival) * (distance + Math.max(this.radiusX, this.radiusZ) + this.ufoScale);
    this.ufos.forEach((ufo, index) => {
      const phase = index * Math.PI * 2 / UFO_COUNT;
      const angle = this.elapsed * ORBIT_SPEED + phase;
      const x = this.centerX + Math.cos(angle) * this.radiusX + entryX * travel;
      const z = this.centerZ + Math.sin(angle) * this.radiusZ + entryZ * travel;
      const y = this.altitude + Math.sin(this.elapsed * BOB_SPEED + phase) * BOB_HEIGHT;
      ufo.group.position.set(x, y, z);
      ufo.group.visible = this.progress > 0;
      ufo.setBeam(beam);
      if (beam > 0) {
        const height = this.mountain.heightAt(x, z);
        ufo.setBeamLength(Math.max(MIN_BEAM_LENGTH, (y - height) / this.ufoScale - EMITTER_OFFSET));
      }
      ufo.setLights(this.elapsed * LIGHT_SPEED + phase);
    });
  }

  dispose() {
    this.disposed = true;
    for (const ufo of this.ufos) ufo.dispose();
    for (const restore of this.restoreMaterials) restore();
    this.ufos.length = 0;
    this.restoreMaterials.length = 0;
  }
}

function sectionPeak(mountain, { xMin, xMax, zMin, zMax }) {
  const columns = Math.ceil((xMax - xMin) / HEIGHT_SAMPLE_STEP);
  const rows = Math.ceil((zMax - zMin) / HEIGHT_SAMPLE_STEP);
  let peak = -Infinity;
  for (let row = 0; row <= rows; row++) {
    const z = lerp(zMin, zMax, row / rows);
    for (let column = 0; column <= columns; column++) {
      const x = lerp(xMin, xMax, column / columns);
      peak = Math.max(peak, mountain.heightAt(x, z));
    }
  }
  return peak;
}

function applyContours(material, uniforms) {
  const previousCompile = material.onBeforeCompile;
  const previousCacheKey = material.customProgramCacheKey();
  const compileDescriptor = Object.getOwnPropertyDescriptor(material, "onBeforeCompile");
  const cacheKeyDescriptor = Object.getOwnPropertyDescriptor(material, "customProgramCacheKey");

  material.onBeforeCompile = function (shader, renderer) {
    previousCompile.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `
      varying vec2 redScanPosition;
      ${shader.vertexShader.replace(
        "#include <project_vertex>",
        `redScanPosition = (modelMatrix * vec4(transformed, 1.0)).xy;
         #include <project_vertex>`,
      )}
    `;
    shader.fragmentShader = `
      varying vec2 redScanPosition;
      uniform float redScanStrength;
      uniform float redScanSweep;
      uniform float redScanMin;
      uniform float redScanWidth;
      ${shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `float scanX = (redScanPosition.x - redScanMin) / redScanWidth;
         float reveal = 1.0 - smoothstep(redScanSweep - ${SWEEP_FEATHER}, redScanSweep, scanX);
         float level = redScanPosition.y / ${CONTOUR_SPACING};
         float distanceToLine = abs(fract(level + 0.5) - 0.5);
         float edge = min(fwidth(level), ${CONTOUR_HALF_WIDTH});
         float line = 1.0 - smoothstep(${CONTOUR_HALF_WIDTH}, ${CONTOUR_HALF_WIDTH} + edge + 0.001, distanceToLine);
         vec3 glow = mix(vec3(1.0, 0.04, 0.06), vec3(0.08, 1.0, 0.20), mod(floor(level + 0.5), 2.0));
         float halo = 1.0 - smoothstep(0.0, ${CONTOUR_GLOW_WIDTH}, distanceToLine);
         float scanAmount = reveal * redScanStrength;
         outgoingLight = mix(outgoingLight, glow, line * scanAmount);
         outgoingLight += glow * halo * scanAmount * 0.25;
         #include <opaque_fragment>`,
      )}
    `;
  };
  material.customProgramCacheKey = () => `${previousCacheKey}|red-topographic-scan`;
  material.needsUpdate = true;

  return () => {
    if (compileDescriptor) Object.defineProperty(material, "onBeforeCompile", compileDescriptor);
    else delete material.onBeforeCompile;
    if (cacheKeyDescriptor) Object.defineProperty(material, "customProgramCacheKey", cacheKeyDescriptor);
    else delete material.customProgramCacheKey;
    material.needsUpdate = true;
  };
}
