import * as THREE from "three";

export default class GroundEffect {
  constructor({
    mountain,
    sectionId,
    falloff = 0.25,
    slope = 2.2,
    edge = 0.2,
  }) {
    this.mountain = mountain;
    this.falloff = falloff;
    this.slope = slope;
    this.edge = edge;
    this.origin = mountain.group.getWorldPosition(new THREE.Vector3());
    this.bounds = mountain.getSectionBounds(sectionId);
    this.crush = { x: 0, z: 0, cos: 1, sin: 0, halfX: 0, halfZ: 0, bottom: 0, strength: 0 };

    const { xMin, xMax, zMin, zMax } = this.bounds;
    const o = this.origin;
    this.uniforms = {
      uGrowth: { value: 0 },
      uCrushStrength: { value: 0 },
      uCrushBottom: { value: 0 },
      uCrushCenter: { value: new THREE.Vector2() },
      uCrushRot: { value: new THREE.Vector2(1, 0) },
      uCrushHalf: { value: new THREE.Vector2() },
      uCrushFalloff: { value: falloff },
      uCrushSlope: { value: slope },
      uCrushEdge: { value: edge },
      uCrushBounds: { value: new THREE.Vector4(xMin + o.x, xMax + o.x, zMin + o.z, zMax + o.z) },
      uGrassDark: { value: new THREE.Color("#3d7a37") },
      uGrassLight: { value: new THREE.Color("#93c25a") },
      uDirt: { value: new THREE.Color("#6e5236") },
    };

    for (const material of mountain.getSectionMaterials(sectionId)) {
      material.customProgramCacheKey = () => "mountain-green";
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, this.uniforms);
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", `#include <common>\n${SHARED_PARS}\n${VERTEX_PARS}`)
          .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\n${VERTEX_CRUSH}`)
          .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_LIFT}`)
          .replace("#include <project_vertex>", `#include <project_vertex>\n${VERTEX_MAIN}`);
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", `#include <common>\n${SHARED_PARS}\n${FRAGMENT_PARS}`)
          .replace("#include <color_fragment>", `#include <color_fragment>\n${FRAGMENT_MAIN}`);
      };
      material.needsUpdate = true;
    }

    this.depthMaterial = new THREE.MeshDepthMaterial();
    this.depthMaterial.customProgramCacheKey = () => "mountain-green-depth";
    this.depthMaterial.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${SHARED_PARS}`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>\n${DEPTH_LIFT}`);
    };
    this.meshes = mountain.getSectionMeshes(sectionId);
    for (const mesh of this.meshes) mesh.customDepthMaterial = this.depthMaterial;
  }

  setGrowth(growth) {
    this.uniforms.uGrowth.value = growth;
  }

  setCrush(slab, bottom, strength) {
    const c = this.crush;
    Object.assign(c, {
      x: slab.x,
      z: slab.z,
      cos: slab.cos,
      sin: slab.sin,
      halfX: slab.halfX,
      halfZ: slab.halfZ,
      bottom,
      strength,
    });
    const u = this.uniforms;
    u.uCrushCenter.value.set(c.x + this.origin.x, c.z + this.origin.z);
    u.uCrushRot.value.set(c.cos, c.sin);
    u.uCrushHalf.value.set(c.halfX, c.halfZ);
    u.uCrushBottom.value = bottom + this.origin.y;
    u.uCrushStrength.value = strength;
  }

  growAt(x, z) {
    const px = x + this.origin.x;
    const pz = z + this.origin.z;
    const n =
      0.5 +
      0.22 * Math.sin(1.7 * px + 0.6 * pz + 1.3) +
      0.16 * Math.sin(-0.9 * px + 2.3 * pz + 4.1) +
      0.12 * Math.sin(3.1 * px + 2.7 * pz + 0.7);
    return 0.02 + 0.48 * THREE.MathUtils.clamp(n, 0, 1);
  }

  heightAt(x, z) {
    const y = this.mountain.heightAt(x, z);
    if (y === null || this.crush.strength === 0) return y;
    return this.crushHeight(x, z, y);
  }

  crushHeight(x, z, y) {
    const cap = this.capAt(x, z);
    const k = SMOOTH;
    const h = THREE.MathUtils.clamp(0.5 + (0.5 * (cap - y)) / k, 0, 1);
    const pressed = THREE.MathUtils.lerp(cap, y, h) - k * h * (1 - h);
    return THREE.MathUtils.lerp(y, pressed, this.crush.strength * this.taperAt(x, z));
  }

  capAt(x, z) {
    const d = Math.max(slabDistance(this.crush, x, z), 0);
    const f = this.falloff;
    const rise = d < f ? (0.5 * d * d) / f : d - 0.5 * f;
    return this.crush.bottom + this.slope * rise;
  }

  taperAt(x, z) {
    const { xMin, xMax, zMin, zMax } = this.bounds;
    const inside = Math.min(x - xMin, xMax - x, z - zMin, zMax - z);
    return THREE.MathUtils.smoothstep(inside, 0, this.edge);
  }

  dispose() {
    for (const mesh of this.meshes) {
      if (mesh.customDepthMaterial === this.depthMaterial) mesh.customDepthMaterial = undefined;
    }
    this.depthMaterial.dispose();
  }
}

export function slabDistance(slab, x, z) {
  const dx = x - slab.x;
  const dz = z - slab.z;
  const qx = Math.abs(slab.cos * dx - slab.sin * dz) - slab.halfX;
  const qz = Math.abs(slab.sin * dx + slab.cos * dz) - slab.halfZ;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
}

const SMOOTH = 0.03;

const SHARED_PARS = `
uniform float uGrowth;
uniform float uCrushStrength;
uniform float uCrushBottom;
uniform vec2 uCrushCenter;
uniform vec2 uCrushRot;
uniform vec2 uCrushHalf;
uniform float uCrushFalloff;
uniform float uCrushSlope;
uniform float uCrushEdge;
uniform vec4 uCrushBounds;

float greenGrowAt(vec2 p) {
  float n = 0.5
    + 0.22 * sin(1.7 * p.x + 0.6 * p.y + 1.3)
    + 0.16 * sin(-0.9 * p.x + 2.3 * p.y + 4.1)
    + 0.12 * sin(3.1 * p.x + 2.7 * p.y + 0.7);
  return 0.02 + 0.48 * clamp(n, 0.0, 1.0);
}

float crushBox(vec2 xz) {
  vec2 p = xz - uCrushCenter;
  p = vec2(uCrushRot.x * p.x - uCrushRot.y * p.y, uCrushRot.y * p.x + uCrushRot.x * p.y);
  vec2 q = abs(p) - uCrushHalf;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}

float crushCap(vec2 xz) {
  float d = max(crushBox(xz), 0.0);
  float f = uCrushFalloff;
  float rise = d < f ? 0.5 * d * d / f : d - 0.5 * f;
  return uCrushBottom + uCrushSlope * rise;
}

float crushTaper(vec2 xz) {
  vec2 inside = min(xz - uCrushBounds.xz, uCrushBounds.yw - xz);
  return smoothstep(0.0, uCrushEdge, min(inside.x, inside.y));
}

vec2 crushTerrain(vec3 world) {
  float cap = crushCap(world.xz);
  float k = ${SMOOTH.toFixed(3)};
  float h = clamp(0.5 + 0.5 * (cap - world.y) / k, 0.0, 1.0);
  float pressed = mix(cap, world.y, h) - k * h * (1.0 - h);
  float w = uCrushStrength * crushTaper(world.xz);
  return vec2(mix(world.y, pressed, w), (1.0 - h) * w);
}
`;

const VERTEX_PARS = `
varying vec3 vGreenPos;
varying vec3 vGreenNormal;
varying float vGreenPressed;
`;

const VERTEX_CRUSH = `
vec3 greenWorld = (modelMatrix * vec4(position, 1.0)).xyz;
vec2 greenCrush = crushTerrain(greenWorld);
float greenLift = greenCrush.x - greenWorld.y;
{
  float e = 0.02;
  vec2 xz = greenWorld.xz;
  vec3 capNormal = normalize(vec3(
    crushCap(xz - vec2(e, 0.0)) - crushCap(xz + vec2(e, 0.0)),
    2.0 * e,
    crushCap(xz - vec2(0.0, e)) - crushCap(xz + vec2(0.0, e))
  ));
  vec3 worldNormal = normalize(mat3(modelMatrix) * objectNormal);
  worldNormal = normalize(mix(worldNormal, capNormal, clamp(greenCrush.y, 0.0, 1.0)));
  objectNormal = inverse(mat3(modelMatrix)) * worldNormal;
  vGreenNormal = worldNormal;
}
`;

const VERTEX_LIFT = `
transformed += inverse(mat3(modelMatrix)) * vec3(0.0, greenLift, 0.0);
`;

const VERTEX_MAIN = `
vGreenPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vGreenPressed = -greenLift;
`;

const DEPTH_LIFT = `
{
  vec3 greenWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  float greenLift = crushTerrain(greenWorld).x - greenWorld.y;
  transformed += inverse(mat3(modelMatrix)) * vec3(0.0, greenLift, 0.0);
}
`;

const FRAGMENT_PARS = `
uniform vec3 uGrassDark;
uniform vec3 uGrassLight;
uniform vec3 uDirt;
varying vec3 vGreenPos;
varying vec3 vGreenNormal;
varying float vGreenPressed;

float greenHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float greenNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(greenHash(i), greenHash(i + vec2(1.0, 0.0)), u.x),
    mix(greenHash(i + vec2(0.0, 1.0)), greenHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
`;

const FRAGMENT_MAIN = `
{
  float growAt = greenGrowAt(vGreenPos.xz);
  vec3 faceNormal = normalize(cross(dFdx(vGreenPos), dFdy(vGreenPos)));
  float upward = min(normalize(vGreenNormal).y, abs(faceNormal.y));
  float grass = smoothstep(growAt, growAt + 0.12, uGrowth) * smoothstep(0.55, 0.78, upward);
  float shade = greenNoise(vGreenPos.xz * 5.0) * 0.65 + greenNoise(vGreenPos.xz * 26.0) * 0.35;
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(uGrassDark, uGrassLight, shade), grass);

  float pressed = smoothstep(0.0, 0.05, vGreenPressed);
  float clods = greenNoise(vGreenPos.xz * 40.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDirt * (0.8 + 0.4 * clods), pressed * 0.85);
}
`;
