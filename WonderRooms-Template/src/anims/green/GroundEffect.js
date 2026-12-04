import * as THREE from "three";

// nombre d'objets qui peuvent enfoncer le sol en même temps (Flowmart + parking)
export const CRUSH_COUNT = 2;

// couleurs de l'herbe vivante et sèche
const GRASS_DARK = new THREE.Color("#3d7a37");
const GRASS_LIGHT = new THREE.Color("#93c25a");
const DRY_DARK = new THREE.Color("#7a6630");
const DRY_LIGHT = new THREE.Color("#c4a85c");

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
    this.crushes = Array.from({ length: CRUSH_COUNT }, () => ({
      x: 0, z: 0, cos: 1, sin: 0, halfX: 0, halfZ: 0, bottom: 0, strength: 0,
    }));

    const { xMin, xMax, zMin, zMax } = this.bounds;
    const o = this.origin;
    this.uniforms = {
      uGrowth: { value: 0 },
      uCrushStrength: { value: new Array(CRUSH_COUNT).fill(0) },
      uCrushBottom: { value: new Array(CRUSH_COUNT).fill(0) },
      uCrushCenter: { value: Array.from({ length: CRUSH_COUNT }, () => new THREE.Vector2()) },
      uCrushRot: { value: Array.from({ length: CRUSH_COUNT }, () => new THREE.Vector2(1, 0)) },
      uCrushHalf: { value: Array.from({ length: CRUSH_COUNT }, () => new THREE.Vector2()) },
      uCrushFalloff: { value: falloff },
      uCrushSlope: { value: slope },
      uCrushEdge: { value: edge },
      uCrushBounds: { value: new THREE.Vector4(xMin + o.x, xMax + o.x, zMin + o.z, zMax + o.z) },
      uGrassDark: { value: GRASS_DARK.clone() },
      uGrassLight: { value: GRASS_LIGHT.clone() },
      uDirt: { value: new THREE.Color("#6e5236") },
    };

    for (const material of mountain.getSectionMaterials(sectionId)) {
      material.customProgramCacheKey = () => "mountain-green";
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, this.uniforms);
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", `#include <common>\n${SHARED_PARS}\n${VERTEX_PARS}`)
          .replace("#include <beginnormal_vertex>", material.isMeshBasicMaterial
            ? "#include <beginnormal_vertex>"
            : `#include <beginnormal_vertex>\n${VERTEX_CRUSH}`)
          .replace("#include <begin_vertex>", `#include <begin_vertex>\n${material.isMeshBasicMaterial
            ? `vec3 objectNormal = normal;\n${VERTEX_CRUSH}`
            : ""}\n${VERTEX_LIFT}`)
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

  // dead : 0 = herbe verte, 1 = herbe sèche brun-jaune
  setDead(dead) {
    const u = this.uniforms;
    u.uGrassDark.value.copy(GRASS_DARK).lerp(DRY_DARK, dead);
    u.uGrassLight.value.copy(GRASS_LIGHT).lerp(DRY_LIGHT, dead);
  }

  // index : 0 = Flowmart, 1 = parking
  setCrush(index, slab, bottom, strength) {
    const c = this.crushes[index];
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
    u.uCrushCenter.value[index].set(c.x + this.origin.x, c.z + this.origin.z);
    u.uCrushRot.value[index].set(c.cos, c.sin);
    u.uCrushHalf.value[index].set(c.halfX, c.halfZ);
    u.uCrushBottom.value[index] = bottom + this.origin.y;
    u.uCrushStrength.value[index] = strength;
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
    let y = this.mountain.heightAt(x, z);
    if (y === null) return y;
    for (const crush of this.crushes) {
      if (crush.strength !== 0) y = this.crushHeight(crush, x, z, y);
    }
    return y;
  }

  crushHeight(crush, x, z, y) {
    const cap = this.capAt(crush, x, z);
    const k = SMOOTH;
    const h = THREE.MathUtils.clamp(0.5 + (0.5 * (cap - y)) / k, 0, 1);
    const pressed = THREE.MathUtils.lerp(cap, y, h) - k * h * (1 - h);
    return THREE.MathUtils.lerp(y, pressed, crush.strength * this.taperAt(x, z));
  }

  capAt(crush, x, z) {
    const d = Math.max(slabDistance(crush, x, z), 0);
    const f = this.falloff;
    const rise = d < f ? (0.5 * d * d) / f : d - 0.5 * f;
    return crush.bottom + this.slope * rise;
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
#define CRUSH_COUNT ${CRUSH_COUNT}
uniform float uCrushStrength[CRUSH_COUNT];
uniform float uCrushBottom[CRUSH_COUNT];
uniform vec2 uCrushCenter[CRUSH_COUNT];
uniform vec2 uCrushRot[CRUSH_COUNT];
uniform vec2 uCrushHalf[CRUSH_COUNT];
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

float crushBox(vec2 xz, vec2 center, vec2 rot, vec2 halfSize) {
  vec2 p = xz - center;
  p = vec2(rot.x * p.x - rot.y * p.y, rot.y * p.x + rot.x * p.y);
  vec2 q = abs(p) - halfSize;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}

float crushCapOne(vec2 xz, vec2 center, vec2 rot, vec2 halfSize, float bottom) {
  float d = max(crushBox(xz, center, rot, halfSize), 0.0);
  float f = uCrushFalloff;
  float rise = d < f ? 0.5 * d * d / f : d - 0.5 * f;
  return bottom + uCrushSlope * rise;
}

// sol le plus bas imposé par les objets posés (sert à calculer l'inclinaison du sol)
float crushCap(vec2 xz) {
  float cap = 1e5;
  for (int i = 0; i < CRUSH_COUNT; i++) {
    if (uCrushStrength[i] != 0.0) {
      cap = min(cap, crushCapOne(xz, uCrushCenter[i], uCrushRot[i], uCrushHalf[i], uCrushBottom[i]));
    }
  }
  return cap;
}

float crushTaper(vec2 xz) {
  vec2 inside = min(xz - uCrushBounds.xz, uCrushBounds.yw - xz);
  return smoothstep(0.0, uCrushEdge, min(inside.x, inside.y));
}

// enfonce le sol sous chaque objet, l'un après l'autre
vec2 crushTerrain(vec3 world) {
  float k = ${SMOOTH.toFixed(3)};
  float taper = crushTaper(world.xz);
  float y = world.y;
  float weight = 0.0;
  for (int i = 0; i < CRUSH_COUNT; i++) {
    if (uCrushStrength[i] == 0.0) continue;
    float cap = crushCapOne(world.xz, uCrushCenter[i], uCrushRot[i], uCrushHalf[i], uCrushBottom[i]);
    float h = clamp(0.5 + 0.5 * (cap - y) / k, 0.0, 1.0);
    float pressed = mix(cap, y, h) - k * h * (1.0 - h);
    float w = uCrushStrength[i] * taper;
    y = mix(y, pressed, w);
    weight = max(weight, (1.0 - h) * w);
  }
  return vec2(y, weight);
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
