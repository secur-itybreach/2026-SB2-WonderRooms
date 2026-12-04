import * as THREE from "three";
import { easeOutQuad } from "../shared/Motion.js";

const { smoothstep, clamp, lerp } = THREE.MathUtils;
const RIM = 16;
const SPLASHES = 4;
const SPLASH_LIFE = 1.5;
const SPLASH_DRIFT = new THREE.Vector2(-Math.SQRT1_2, Math.SQRT1_2).multiplyScalar(0.22 / 1.5);

export default class WaterEffect {
  constructor({
    mountain,
    sectionId,
    direction,
    color = "#3a86e8",
    face = 0.08,
    depth = 0.15,
    crest = 0.9,
    crestEnd = 0.25,
    tail = 0.25,
    ripple = 0.015,
  }) {
    this.mountain = mountain;
    this.bounds = mountain.getSectionBounds(sectionId);
    this.origin = mountain.group.getWorldPosition(new THREE.Vector3());
    this.dir = direction.clone().normalize();
    this.side = new THREE.Vector2(-this.dir.y, this.dir.x);
    this.engaged = false;

    const { xMin, xMax, zMin, zMax } = this.bounds;
    const o = this.origin;
    const width = Math.min(xMax - xMin, zMax - zMin);
    this.edge = Math.min(0.22, width * 0.09);

    const ground = (x, z) => (mountain.heightAt(x, z) ?? 0) + o.y;
    this.rim = Array.from({ length: RIM }, (_, i) => {
      const t = i / (RIM - 1);
      const x = lerp(xMin, xMax, t);
      const z = lerp(zMin, zMax, t);
      return new THREE.Vector4(ground(x, zMin), ground(x, zMax), ground(xMin, z), ground(xMax, z));
    });
    let lowest = 0;
    let highest = 0;
    for (let i = 0; i <= 24; i++) {
      for (let j = 0; j <= 24; j++) {
        const x = lerp(xMin, xMax, i / 24);
        const z = lerp(zMin, zMax, j / 24);
        const height = ground(x, z) - this.baseAt(x, z);
        lowest = Math.min(lowest, height);
        highest = Math.max(highest, height);
      }
    }
    this.drainLevel = lowest - ripple - 0.02;
    this.wetTop = highest + 0.2;
    this.fillLevel = depth;
    this.crestEnd = Math.max(crestEnd, depth);
    this.peakTop = Math.max(crest, this.crestEnd);

    const corners = [
      [xMin, zMin],
      [xMax, zMin],
      [xMin, zMax],
      [xMax, zMax],
    ].map(([x, z]) => (x + o.x) * this.dir.x + (z + o.z) * this.dir.y);
    this.near = Math.min(...corners);
    this.far = Math.max(...corners);
    this.frontStart = this.near - 0.65;
    this.frontEnd = this.far + 0.6;

    const hsl = new THREE.Color(color).getHSL({});
    const tone = (saturation, lightness) => new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * saturation), lightness);
    this.uniforms = {
      uTime: { value: 0 },
      uFront: { value: this.frontStart },
      uDir: { value: this.dir.clone() },
      uWaveTop: { value: this.peakTop },
      uFill: { value: this.fillLevel },
      uFace: { value: face },
      uTail: { value: (this.peakTop - this.fillLevel) / (tail * width) },
      uRipple: { value: ripple },
      uBounds: { value: new THREE.Vector4(xMin + o.x, xMax + o.x, zMin + o.z, zMax + o.z) },
      uEdge: { value: this.edge },
      uRim: { value: this.rim },
      uCrestFoam: { value: 1 },
      uWet: { value: this.wetTop },
      uFoam: { value: new THREE.Color().setHSL(hsl.h, 0.35, 0.92) },
      uWater: { value: tone(0.9, 0.44) },
      uWaterDark: { value: tone(0.95, 0.34) },
      uSplash: { value: Array.from({ length: SPLASHES }, () => new THREE.Vector4()) },
    };
    this.splashes = Array.from({ length: SPLASHES }, () => ({ x: 0, z: 0, size: 0, age: SPLASH_LIFE }));

    this.entries = mountain.getSectionMeshes(sectionId).map((mesh) => {
      const originals = mesh.material;
      const list = [originals].flat();
      const clones = list.map((material) => {
        const clone = material.clone();
        clone.customProgramCacheKey = () => "blue-water";
        clone.onBeforeCompile = (shader) => patchSurface(shader, this.uniforms);
        return clone;
      });
      const depth = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        clippingPlanes: list[0].clippingPlanes,
      });
      depth.customProgramCacheKey = () => "blue-water-depth";
      depth.onBeforeCompile = (shader) => patchDepth(shader, this.uniforms);
      return {
        mesh,
        originals,
        list,
        clones,
        patched: Array.isArray(originals) ? clones : clones[0],
        depth,
        depthBefore: mesh.customDepthMaterial,
      };
    });
  }

  frontAt(progress) {
    return lerp(this.frontStart, this.frontEnd, easeOutQuad(progress));
  }

  levelAt(drain) {
    return lerp(this.drainLevel, this.fillLevel, drain);
  }

  topAt(front) {
    return lerp(this.peakTop, this.crestEnd, clamp((front - this.near) / (this.far - this.near), 0, 1));
  }

  inPool(x, z, margin = 0.04) {
    const { xMin, xMax, zMin, zMax } = this.bounds;
    if (Math.min(x - xMin, xMax - x, z - zMin, zMax - z) < this.edge) return false;
    return (this.mountain.heightAt(x, z) ?? Infinity) + this.origin.y < this.baseAt(x, z) + this.uniforms.uFill.value - margin;
  }

  rimAt(t) {
    const f = clamp(t, 0, 1) * (RIM - 1);
    const i = Math.min(Math.floor(f), RIM - 2);
    return new THREE.Vector4().lerpVectors(this.rim[i], this.rim[i + 1], f - i);
  }

  baseAt(x, z) {
    const { xMin, xMax, zMin, zMax } = this.bounds;
    const u = clamp((x - xMin) / (xMax - xMin), 0, 1);
    const v = clamp((z - zMin) / (zMax - zMin), 0, 1);
    const a = this.rimAt(u);
    const b = this.rimAt(v);
    const first = this.rim[0];
    const last = this.rim[RIM - 1];
    const corners = lerp(lerp(first.x, last.x, u), lerp(first.y, last.y, u), v);
    return lerp(a.x, a.y, v) + lerp(b.z, b.w, u) - corners;
  }

  engage(on) {
    if (on === this.engaged) return;
    this.engaged = on;
    for (const entry of this.entries) {
      if (on) {
        entry.clones.forEach((clone, i) => {
          const original = entry.list[i];
          clone.color.copy(original.color);
          if (clone.map !== original.map) {
            clone.map = original.map;
            clone.needsUpdate = true;
          }
        });
        entry.mesh.material = entry.patched;
        entry.mesh.customDepthMaterial = entry.depth;
      } else {
        entry.mesh.material = entry.originals;
        entry.mesh.customDepthMaterial = entry.depthBefore;
      }
    }
  }

  splash(x, z, size) {
    const slot = this.splashes.reduce((a, b) => (b.age > a.age ? b : a));
    Object.assign(slot, { x: x + this.origin.x, z: z + this.origin.z, size, age: 0 });
  }

  updateSplashes(delta) {
    this.splashes.forEach((splash, i) => {
      splash.age = Math.min(splash.age + delta, SPLASH_LIFE);
      splash.x += SPLASH_DRIFT.x * delta;
      splash.z += SPLASH_DRIFT.y * delta;
      const t = splash.age / SPLASH_LIFE;
      const radius = splash.size * (0.26 + 0.8 * easeOutQuad(t));
      this.uniforms.uSplash.value[i].set(splash.x, splash.z, radius, 1 - t * t);
    });
  }

  behind(x, z) {
    const u = this.uniforms;
    const across = x * this.side.x + z * this.side.y;
    const t = u.uTime.value;
    const wobble = 0.12 * Math.sin(across * 2.1 + t * 0.5) + 0.05 * Math.sin(across * 5.3 - t * 0.9);
    return u.uFront.value + wobble - (x * this.dir.x + z * this.dir.y);
  }

  ripple(x, z) {
    const u = this.uniforms;
    const t = u.uTime.value;
    return u.uRipple.value * 0.5 * (Math.sin(x * 5.3 + z * 2.1 + t * 1.6) + Math.sin(-x * 2.7 + z * 4.9 + t * 1.1));
  }

  surfaceAt(x, z) {
    const ground = this.mountain.heightAt(x, z) ?? 0;
    if (!this.engaged) return ground;
    const u = this.uniforms;
    const o = this.origin;
    const { xMin, xMax, zMin, zMax } = this.bounds;
    const taper = smoothstep(Math.min(x - xMin, xMax - x, z - zMin, zMax - z), 0, this.edge);
    const behind = this.behind(x + o.x, z + o.z);
    if (taper <= 0 || behind <= 0) return ground;
    const base = ground + o.y;
    const surface = this.baseAt(x, z);
    const body = surface + u.uFill.value + this.ripple(x + o.x, z + o.z);
    const top = surface + u.uWaveTop.value - Math.max(behind - u.uFace.value, 0) * u.uTail.value;
    const level = lerp(base, Math.max(body, top), smoothstep(behind, 0, u.uFace.value));
    return ground + Math.max(level - base, 0) * taper;
  }

  dispose() {
    this.engage(false);
    for (const entry of this.entries) {
      entry.clones.forEach((clone) => clone.dispose());
      entry.depth.dispose();
    }
    this.entries = [];
  }
}

function patchSurface(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${SHARED}`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_MAIN}`);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${VARYINGS}\n${FRAGMENT_PARS}`)
    .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${FRAGMENT_MAIN}`);
}

function patchDepth(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${SHARED}`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_MAIN}`);
}

const VARYINGS = `
varying vec3 vSeaPos;
varying float vSeaDepth;
varying float vSeaCrest;
varying float vSeaDamp;
varying float vSeaOpen;
`;

const SHARED = `
${VARYINGS}
#define SEA_RIM ${RIM}
uniform float uTime;
uniform float uFront;
uniform vec2 uDir;
uniform float uWaveTop;
uniform float uFill;
uniform float uFace;
uniform float uTail;
uniform float uRipple;
uniform vec4 uBounds;
uniform float uEdge;
uniform float uWet;
uniform vec4 uRim[SEA_RIM];

vec4 seaRim(float t) {
  float f = clamp(t, 0.0, 1.0) * float(SEA_RIM - 1);
  int i = int(min(floor(f), float(SEA_RIM - 2)));
  return mix(uRim[i], uRim[i + 1], f - float(i));
}

float seaBase(vec2 xz) {
  vec2 uv = clamp((xz - uBounds.xz) / (uBounds.yw - uBounds.xz), 0.0, 1.0);
  vec4 a = seaRim(uv.x);
  vec4 b = seaRim(uv.y);
  vec4 first = uRim[0];
  vec4 last = uRim[SEA_RIM - 1];
  float corners = mix(mix(first.x, last.x, uv.x), mix(first.y, last.y, uv.x), uv.y);
  return mix(a.x, a.y, uv.y) + mix(b.z, b.w, uv.x) - corners;
}

float seaBehind(vec2 xz) {
  float across = dot(xz, vec2(-uDir.y, uDir.x));
  float wobble = 0.12 * sin(across * 2.1 + uTime * 0.5) + 0.05 * sin(across * 5.3 - uTime * 0.9);
  return uFront + wobble - dot(xz, uDir);
}

float seaRipple(vec2 xz) {
  return uRipple * 0.5 * (sin(dot(xz, vec2(5.3, 2.1)) + uTime * 1.6) + sin(dot(xz, vec2(-2.7, 4.9)) + uTime * 1.1));
}

vec3 seaLevel(vec2 xz, float ground, float behind) {
  if (behind <= 0.0) return vec3(ground, 0.0, 0.0);
  float surface = seaBase(xz);
  float body = surface + uFill + seaRipple(xz);
  float top = surface + uWaveTop - max(behind - uFace, 0.0) * uTail;
  float rise = smoothstep(0.0, uFace, behind);
  float wall = clamp((top - body) / 0.1, 0.0, 1.0);
  float crest = smoothstep(0.75, 1.0, rise) * (1.0 - smoothstep(uFace, uFace * 3.0, behind)) * wall;
  float open = (1.0 - wall) * smoothstep(0.9, 1.0, rise);
  return vec3(mix(ground, max(body, top), rise), crest, open);
}
`;

const VERTEX_MAIN = `
vSeaPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vSeaDepth = 0.0;
vSeaCrest = 0.0;
vSeaDamp = 0.0;
vSeaOpen = 0.0;
{
  vec2 seaXz = vSeaPos.xz;
  vec2 seaInside = min(seaXz - uBounds.xz, uBounds.yw - seaXz);
  float seaTaper = smoothstep(0.0, uEdge, min(seaInside.x, seaInside.y));
  float seaUp = smoothstep(-0.5, 0.0, normalize(mat3(modelMatrix) * normal).y);
  float seaWeight = seaTaper * seaUp;
  if (seaWeight > 0.0) {
    float behind = seaBehind(seaXz);
    vec3 sea = seaLevel(seaXz, vSeaPos.y, behind);
    float depth = max(sea.x - vSeaPos.y, 0.0) * seaWeight;
    transformed += inverse(mat3(modelMatrix)) * vec3(0.0, depth, 0.0);
    vSeaDepth = depth;
    vSeaCrest = sea.y * seaWeight;
    float seaDry = smoothstep(0.0, 0.03, vSeaPos.y - seaBase(seaXz) - uWet);
    vSeaDamp = smoothstep(-0.35, 0.0, behind) * seaWeight * (1.0 - seaDry);
    vSeaOpen = sea.z * smoothstep(0.5, 1.0, seaTaper);
  }
}
`;

const FRAGMENT_PARS = `
#define SEA_SPLASHES ${SPLASHES}
uniform float uTime;
uniform vec4 uSplash[SEA_SPLASHES];
uniform vec3 uFoam;
uniform vec3 uWater;
uniform vec3 uWaterDark;
uniform float uCrestFoam;

vec2 seaGradient(vec2 cell) {
  float angle = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453) * 6.2831853;
  return vec2(cos(angle), sin(angle));
}

float seaNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(seaGradient(cell), f);
  float b = dot(seaGradient(cell + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(seaGradient(cell + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(seaGradient(cell + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

vec2 seaWarp(vec2 q, float scale, float t) {
  return vec2(seaNoise(q * scale + vec2(t * 0.13, 0.0)), seaNoise(q * scale + vec2(5.2, -t * 0.11)));
}

float seaBlobs(vec2 q, float t) {
  vec2 p = q * vec2(1.5, 5.0) + vec2(t * 0.22, 0.0) + 0.7 * seaWarp(q, 1.3, t);
  return smoothstep(0.13, 0.23, seaNoise(p));
}

float seaSplash(vec2 xz, vec2 q, float t) {
  vec2 wobble = seaWarp(q, 2.4, t * 2.0);
  float foam = 0.0;
  for (int i = 0; i < SEA_SPLASHES; i++) {
    vec4 splash = uSplash[i];
    if (splash.w <= 0.0) continue;
    float edge = splash.z * (1.0 + 0.3 * wobble.x);
    float ring = max(0.0, 1.0 - abs(length(xz - splash.xy) - edge) / (splash.z * 0.3));
    foam = max(foam, ring * (splash.w + 0.5 * wobble.y));
  }
  return foam;
}

vec3 seaWater(vec2 q, float t, float pattern) {
  vec3 water = uWater * (1.0 + 0.07 * pattern * seaNoise(q * 2.7 + vec2(t * 0.06, -t * 0.04)));
  return mix(water, uWaterDark, seaBlobs(q, t) * 0.7 * pattern);
}
`;

const FRAGMENT_MAIN = `
{
  float seaWet = smoothstep(0.002, 0.012, vSeaDepth);
  vec3 seaFacet = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  normal = normalize(mix(normal, seaFacet, seaWet));
  diffuseColor.rgb *= 1.0 - 0.3 * vSeaDamp * (1.0 - seaWet);

  vec2 seaTop = vec2(dot(vSeaPos.xz, vec2(0.7071, -0.7071)), dot(vSeaPos.xz, vec2(0.7071, 0.7071)));
  float shore = 1.0 - smoothstep(0.006, 0.02, vSeaDepth);
  float crest = smoothstep(0.35, 0.8, vSeaCrest) * uCrestFoam;
  float splash = seaSplash(vSeaPos.xz, seaTop, uTime);
  float foam = smoothstep(0.4, 0.65, max(max(shore, crest), splash));
  vec3 water = mix(seaWater(seaTop, uTime, clamp(vSeaOpen, 0.0, 1.0)), uFoam, foam);

  diffuseColor.rgb = mix(diffuseColor.rgb, water, seaWet);
  roughnessFactor = mix(roughnessFactor, mix(0.5, 0.9, foam), seaWet);
  metalnessFactor = mix(metalnessFactor, 0.0, seaWet);
}
`;
