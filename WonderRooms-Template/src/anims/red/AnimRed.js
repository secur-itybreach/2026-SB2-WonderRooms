import * as THREE from "three";
import Ufo from "./Ufo.js";
import {
  Timeline,
  bump,
  easeInOutSine,
  easeOutBack,
  easeOutCubic,
  segment,
} from "../shared/Motion.js";

const UFO_COUNT = 3;
const DURATION_IN = 5;
const DURATION_OUT = 3.6;
const ARRIVAL_END = 0.36;
const ARRIVAL_STAGGER = 0.06;
const BEAM_START = 0.32;
const BEAM_END = 0.5;
const BEAM_STAGGER = 0.04;
const SWEEP_START = 0.48;
const ORBIT_RADIUS_RATIO = 0.35;
const ORBIT_SPEED = 1.1;
const CLEARANCE = 0.8;
const DESCENT_RATIO = 1.1;
const BOB_HEIGHT = 0.12;
const BOB_SPEED = 2.5;
const LIGHT_SPEED = 9;
const BANK = 0.11;
const BANK_LIMIT = 0.4;
const BANK_RESPONSE = 6;
const UFO_SIZE_RATIO = 0.35;
const BEAM_EMISSIVE_INTENSITY = 0.7;
const BEAM_RADIUS = 0.35;
const EMITTER_OFFSET = 0.08;
const MIN_BEAM_LENGTH = 0.001;
const HEIGHT_SAMPLE_STEP = 0.02;
const RING_COUNT = 2;
const RING_SPEED = 0.9;
const RING_LIFT = 0.012;
const CONTOUR_SPACING = 0.18;
const CONTOUR_HALF_WIDTH = 0.065;
const CONTOUR_GLOW_WIDTH = 0.14;
const SWEEP_FEATHER = 0.08;

const { clamp, damp, lerp } = THREE.MathUtils;

export default class AnimRed {
  constructor({ mountain, sectionId }) {
    this.mountain = mountain;
    this.active = false;
    this.disposed = false;
    this.timeline = new Timeline({
      durationIn: DURATION_IN,
      durationOut: DURATION_OUT,
    });
    this.time = 0;
    this.orbit = 0;
    this.ufos = [];
    this.rings = [];
    this.restoreMaterials = [];
    this.scan = {
      redScanStrength: { value: 0 },
      redScanSweep: { value: 0 },
      redScanFront: { value: 0 },
      redScanTime: { value: 0 },
      redScanMin: { value: 0 },
      redScanWidth: { value: 1 },
    };

    mountain.ready.then(() => {
      if (this.disposed) return;
      const bounds = mountain.getSectionBounds(sectionId);
      const terrain = mountain.getTerrainBounds();
      if (!bounds || !terrain) return;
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
      this.entryDistance =
        this.entryOffset.distance +
        Math.max(this.radiusX, this.radiusZ) +
        this.ufoScale;

      const origin = mountain.group.getWorldPosition(new THREE.Vector3());
      this.scan.redScanMin.value = bounds.xMin + origin.x;
      this.scan.redScanWidth.value = width;
      for (const material of new Set(mountain.getSectionMaterials(sectionId))) {
        this.restoreMaterials.push(applyContours(material, this.scan));
      }

      this.ringGeometry = new THREE.RingGeometry(0.9, 1, 48, 1).rotateX(
        -Math.PI / 2,
      );
      this.ringBase = this.ringGeometry.attributes.position.array.slice();
      for (let index = 0; index < UFO_COUNT; index++) {
        const ufo = new Ufo({ beamColor: 0xcf0000 });
        ufo.beamMaterial.blending = THREE.NormalBlending;
        ufo.beamMaterial.emissiveIntensity = BEAM_EMISSIVE_INTENSITY;
        ufo.beamMaterial.toneMapped = false;
        ufo.group.scale.setScalar(this.ufoScale);
        ufo.group.visible = false;
        mountain.group.add(ufo.group);
        this.ufos.push({
          ufo,
          bank: new THREE.Vector2(),
          previous: new THREE.Vector3(),
          placed: false,
        });

        for (let ring = 0; ring < RING_COUNT; ring++) {
          const geometry = this.ringGeometry.clone();
          const material = new THREE.MeshBasicMaterial({
            color: 0x7dff9a,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            toneMapped: false,
          });
          const mesh = new THREE.Mesh(geometry, material);
          mesh.visible = false;
          mesh.renderOrder = 2;
          mountain.group.add(mesh);
          this.rings.push({ mesh, owner: index, offset: ring / RING_COUNT });
        }
      }
    });
  }

  setActive(active) {
    this.active = active;
  }

  update(delta) {
    if (this.ufos.length === 0) return;
    const { timeline } = this;
    const moving = timeline.update(this.active, delta);
    if (!moving && timeline.value === 0) return;
    const progress = timeline.value;

    this.time += delta;
    const sweep = easeInOutSine(segment(progress, SWEEP_START, 1));
    this.scan.redScanStrength.value = sweep;
    this.scan.redScanSweep.value = lerp(
      -SWEEP_FEATHER,
      1 + SWEEP_FEATHER,
      sweep,
    );
    this.scan.redScanFront.value = bump(sweep);
    this.scan.redScanTime.value = this.time;

    const settled = easeInOutSine(segment(progress, 0, ARRIVAL_END));
    this.orbit += delta * ORBIT_SPEED * settled;
    const { x: entryX, z: entryZ } = this.entryOffset;
    const lightPhase = this.time * LIGHT_SPEED;

    this.ufos.forEach((entry, index) => {
      const { ufo, bank, previous } = entry;
      const phase = (index * Math.PI * 2) / UFO_COUNT;
      const start = index * ARRIVAL_STAGGER;
      const arrival = segment(
        progress,
        start,
        ARRIVAL_END - (UFO_COUNT - 1 - index) * 0.02 + start * 0.3,
      );
      const approach = easeOutBack(arrival, 0.9);
      const descent = easeOutCubic(arrival);
      const travel = (1 - approach) * this.entryDistance;
      const angle = this.orbit + phase;
      const x = this.centerX + Math.cos(angle) * this.radiusX + entryX * travel;
      const z = this.centerZ + Math.sin(angle) * this.radiusZ + entryZ * travel;
      const hover =
        Math.sin(this.time * BOB_SPEED + phase) * BOB_HEIGHT * descent;
      const y =
        this.altitude + (1 - descent) * this.ufoScale * DESCENT_RATIO + hover;

      const group = ufo.group;
      group.visible = progress > 0 && arrival > 0;
      group.position.set(x, y, z);
      group.scale.setScalar(
        this.ufoScale *
          Math.max(easeOutBack(segment(arrival, 0, 0.3), 2.2), 0.001),
      );
      if (entry.placed && delta > 0) {
        const vx = (x - previous.x) / delta;
        const vz = (z - previous.z) / delta;
        bank.x = damp(
          bank.x,
          clamp(vz * BANK, -BANK_LIMIT, BANK_LIMIT),
          BANK_RESPONSE,
          delta,
        );
        bank.y = damp(
          bank.y,
          clamp(-vx * BANK, -BANK_LIMIT, BANK_LIMIT),
          BANK_RESPONSE,
          delta,
        );
      }
      previous.set(x, y, z);
      entry.placed = group.visible;
      if (!group.visible) bank.set(0, 0);
      group.rotation.set(bank.x, 0, bank.y);

      const beamWindow = segment(
        progress,
        BEAM_START + index * BEAM_STAGGER,
        BEAM_END + index * BEAM_STAGGER,
      );
      const flicker = 0.45 + 0.55 * Math.cos(beamWindow * Math.PI * 5) ** 2;
      const beam = easeOutCubic(beamWindow) * (beamWindow < 1 ? flicker : 1);
      ufo.setBeam(beam);
      ufo.setGlow(easeOutCubic(segment(arrival, 0.5, 1)) * (0.6 + 0.4 * beam));
      ufo.setLights(lightPhase + phase);
      ufo.beam.quaternion.copy(group.quaternion).invert();
      entry.beam = beam;
      entry.ground = this.mountain.heightAt(x, z);
      entry.beamLength = 0;
      if (beam > 0) {
        entry.beamLength = Math.max(
          MIN_BEAM_LENGTH,
          (y - entry.ground) / this.ufoScale - EMITTER_OFFSET,
        );
        ufo.setBeamLength(entry.beamLength);
        const breathe = 1 + 0.07 * Math.sin(this.time * 6.5 + phase);
        ufo.beam.scale.x *= breathe;
        ufo.beam.scale.z *= breathe;
      }
    });

    this.updateRings();
  }

  updateRings() {
    const base = this.ringBase;
    for (const { mesh, owner, offset } of this.rings) {
      const entry = this.ufos[owner];
      mesh.visible = entry.beam > 0.01 && entry.ufo.group.visible;
      if (!mesh.visible) continue;
      const cycle = (this.time * RING_SPEED + offset + owner * 0.31) % 1;
      const footprint = BEAM_RADIUS * entry.beamLength * this.ufoScale;
      const radius = footprint * lerp(0.25, 1.05, easeOutCubic(cycle));
      const { x, z } = entry.ufo.group.position;
      mesh.position.set(x, 0, z);
      mesh.scale.set(radius, 1, radius);
      mesh.material.opacity = 0.5 * entry.beam * bump(cycle) * (1 - cycle);
      const position = mesh.geometry.attributes.position;
      for (let index = 0; index < position.count; index++) {
        const px = base[index * 3];
        const pz = base[index * 3 + 2];
        position.setY(
          index,
          this.mountain.heightAt(x + px * radius, z + pz * radius) + RING_LIFT,
        );
      }
      position.needsUpdate = true;
      mesh.geometry.computeBoundingSphere();
    }
  }

  dispose() {
    this.disposed = true;
    for (const { ufo } of this.ufos) ufo.dispose();
    for (const { mesh } of this.rings) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.ringGeometry?.dispose();
    for (const restore of this.restoreMaterials) restore();
    this.ufos.length = 0;
    this.rings.length = 0;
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
  const compileDescriptor = Object.getOwnPropertyDescriptor(
    material,
    "onBeforeCompile",
  );
  const cacheKeyDescriptor = Object.getOwnPropertyDescriptor(
    material,
    "customProgramCacheKey",
  );

  material.onBeforeCompile = function (shader, renderer) {
    previousCompile.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `
      varying vec3 redScanPosition;
      ${shader.vertexShader.replace(
        "#include <project_vertex>",
        `redScanPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
         #include <project_vertex>`,
      )}
    `;
    shader.fragmentShader = `
      varying vec3 redScanPosition;
      uniform float redScanStrength;
      uniform float redScanSweep;
      uniform float redScanFront;
      uniform float redScanTime;
      uniform float redScanMin;
      uniform float redScanWidth;
      ${shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `vec3 redFaceNormal = normalize(cross(dFdx(redScanPosition), dFdy(redScanPosition)));
         float upward = smoothstep(0.08, 0.2, abs(redFaceNormal.y));
         float scanX = (redScanPosition.x - redScanMin) / redScanWidth;
         float reveal = 1.0 - smoothstep(redScanSweep - ${SWEEP_FEATHER}, redScanSweep, scanX);
         float level = redScanPosition.y / ${CONTOUR_SPACING};
         float distanceToLine = abs(fract(level + 0.5) - 0.5);
         float edge = min(fwidth(level), ${CONTOUR_HALF_WIDTH});
         float line = 1.0 - smoothstep(${CONTOUR_HALF_WIDTH}, ${CONTOUR_HALF_WIDTH} + edge + 0.001, distanceToLine);
         vec3 glow = vec3(0.08, 1.0, 0.20); // couleur des lignes (rouge, vert, bleu de 0 à 1)
         float halo = 1.0 - smoothstep(0.0, ${CONTOUR_GLOW_WIDTH}, distanceToLine);
         float pulse = 0.8 + 0.2 * sin(floor(level + 0.5) * 1.3 - redScanTime * 3.0);
         float scanAmount = reveal * redScanStrength * upward;
         float front = exp(-pow((scanX - redScanSweep + ${SWEEP_FEATHER * 0.5}) / 0.025, 2.0)) * redScanFront * upward;
         outgoingLight = mix(outgoingLight, glow * pulse, line * scanAmount);
         outgoingLight += glow * halo * scanAmount * 0.25 * pulse;
         outgoingLight = mix(outgoingLight, vec3(0.75, 1.0, 0.8), front * 0.8);
         #include <opaque_fragment>`,
      )}
    `;
  };
  material.customProgramCacheKey = () =>
    `${previousCacheKey}|red-topographic-scan`;
  material.needsUpdate = true;

  return () => {
    if (compileDescriptor)
      Object.defineProperty(material, "onBeforeCompile", compileDescriptor);
    else delete material.onBeforeCompile;
    if (cacheKeyDescriptor)
      Object.defineProperty(
        material,
        "customProgramCacheKey",
        cacheKeyDescriptor,
      );
    else delete material.customProgramCacheKey;
    material.needsUpdate = true;
  };
}
