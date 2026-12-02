import * as THREE from "three";

const { smoothstep, clamp } = THREE.MathUtils;

export default class WaterEffect {
  constructor({
    mountain,
    sectionId,
    direction,
    color = "#3a86e8",
    waveHeight = 0.45,
    waveWidth = 0.9,
    layer = 0.07,
    ripple = 0.026,
    flood = 0.3,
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
    this.width = width;
    this.edge = Math.min(0.22, width * 0.09);
    this.cell = width / 15;
    this.columns = Math.ceil((xMax - xMin) / this.cell) + 1;
    this.rows = Math.ceil((zMax - zMin) / this.cell) + 1;
    this.ground = new Float32Array(this.columns * this.rows);
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.columns; i++) {
        const x = Math.min(xMin + i * this.cell, xMax);
        const z = Math.min(zMin + j * this.cell, zMax);
        this.ground[j * this.columns + i] = (mountain.heightAt(x, z) ?? 0) + o.y;
      }
    }
    this.groundTexture = new THREE.DataTexture(this.ground, this.columns, this.rows, THREE.RedFormat, THREE.FloatType);
    this.groundTexture.magFilter = THREE.NearestFilter;
    this.groundTexture.minFilter = THREE.NearestFilter;
    this.groundTexture.needsUpdate = true;

    const heights = [];
    for (let i = 0; i <= 24; i++) {
      for (let j = 0; j <= 24; j++) {
        heights.push(mountain.heightAt(THREE.MathUtils.lerp(xMin, xMax, i / 24), THREE.MathUtils.lerp(zMin, zMax, j / 24)) ?? 0);
      }
    }
    heights.sort((a, b) => a - b);
    const floodLevel = heights[Math.floor(flood * (heights.length - 1))] + o.y;

    const corners = [
      [xMin, zMin],
      [xMax, zMin],
      [xMin, zMax],
      [xMax, zMax],
    ].map(([x, z]) => (x + o.x) * this.dir.x + (z + o.z) * this.dir.y);
    this.frontStart = Math.min(...corners) - 0.65;
    this.frontEnd = Math.max(...corners) + waveWidth * 1.6;
    this.waveHeight = waveHeight;

    const hsl = new THREE.Color(color).getHSL({});
    this.uniforms = {
      uTime: { value: 0 },
      uFront: { value: this.frontStart },
      uDir: { value: this.dir.clone() },
      uWaveHeight: { value: waveHeight },
      uWaveWidth: { value: waveWidth },
      uLayer: { value: layer },
      uRipple: { value: ripple },
      uFlood: { value: floodLevel },
      uCell: { value: this.cell },
      uGridOrigin: { value: new THREE.Vector2(xMin + o.x, zMin + o.z) },
      uGridMax: { value: new THREE.Vector2(this.columns - 1, this.rows - 1) },
      uGround: { value: this.groundTexture },
      uBounds: { value: new THREE.Vector4(xMin + o.x, xMax + o.x, zMin + o.z, zMax + o.z) },
      uEdge: { value: this.edge },
      uCrestFoam: { value: 1 },
      uDeep: { value: new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 0.85), 0.17) },
      uMid: { value: new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 0.9), 0.3) },
      uLight: { value: new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 0.95), 0.45) },
      uFoam: { value: new THREE.Color().setHSL(hsl.h, 0.35, 0.92) },
    };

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
    return THREE.MathUtils.lerp(this.frontStart, this.frontEnd, progress);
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

  behind(x, z) {
    const u = this.uniforms;
    const across = x * this.side.x + z * this.side.y;
    const t = u.uTime.value;
    const wobble = 0.12 * Math.sin(across * 2.1 + t * 0.5) + 0.05 * Math.sin(across * 5.3 - t * 0.9);
    return u.uFront.value + wobble - (x * this.dir.x + z * this.dir.y);
  }

  crest(behind) {
    const u = behind / this.uniforms.uWaveWidth.value;
    if (u <= 0) return 0;
    return smoothstep(u, 0, 0.12) * Math.exp(-2.2 * Math.max(u - 0.12, 0));
  }

  corner(i, j) {
    const u = this.uniforms;
    const t = u.uTime.value;
    const x = u.uGridOrigin.value.x + i * this.cell;
    const z = u.uGridOrigin.value.y + j * this.cell;
    const ground = this.ground[clamp(j, 0, this.rows - 1) * this.columns + clamp(i, 0, this.columns - 1)];
    const behind = this.behind(x, z);
    const wet = clamp(behind / this.cell, 0, 1);
    const ripple = u.uRipple.value * (Math.sin(i * 1.9 + j * 0.7 + t * 1.6) + Math.sin(j * 2.3 - i * 1.1 + t * 1.1)) * 0.5;
    const settle = Math.max(u.uLayer.value, u.uFlood.value - ground) + ripple;
    const water = wet * settle + u.uWaveHeight.value * this.crest(behind);
    return [ground + water, water];
  }

  lattice(x, z) {
    const origin = this.uniforms.uGridOrigin.value;
    const qx = (x - origin.x) / this.cell;
    const qz = (z - origin.y) / this.cell;
    const i = Math.floor(qx);
    const j = Math.floor(qz);
    const fx = qx - i;
    const fz = qz - j;
    const blend = (a, b, c, u, v) => [0, 1].map((k) => a[k] + (b[k] - a[k]) * u + (c[k] - a[k]) * v);
    if (fx + fz < 1) return blend(this.corner(i, j), this.corner(i + 1, j), this.corner(i, j + 1), fx, fz);
    return blend(this.corner(i + 1, j + 1), this.corner(i, j + 1), this.corner(i + 1, j), 1 - fx, 1 - fz);
  }

  surfaceAt(x, z) {
    const ground = this.mountain.heightAt(x, z) ?? 0;
    if (!this.engaged) return ground;
    const o = this.origin;
    const { xMin, xMax, zMin, zMax } = this.bounds;
    const taper = smoothstep(Math.min(x - xMin, xMax - x, z - zMin, zMax - z), 0, this.edge);
    if (taper <= 0) return ground;
    const wx = x + o.x;
    const wz = z + o.z;
    const base = ground + o.y;
    const [surface, water] = this.lattice(wx, wz);
    const depth = Math.max(surface - base, 0) * clamp(water / 0.02, 0, 1);
    return base + depth * taper - o.y;
  }

  dispose() {
    this.engage(false);
    for (const entry of this.entries) {
      entry.clones.forEach((clone) => clone.dispose());
      entry.depth.dispose();
    }
    this.entries = [];
    this.groundTexture.dispose();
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
`;

const SHARED = `
${VARYINGS}
uniform float uTime;
uniform float uFront;
uniform vec2 uDir;
uniform float uWaveHeight;
uniform float uWaveWidth;
uniform float uLayer;
uniform float uRipple;
uniform float uFlood;
uniform float uCell;
uniform vec2 uGridOrigin;
uniform vec2 uGridMax;
uniform sampler2D uGround;
uniform vec4 uBounds;
uniform float uEdge;

float seaBehind(vec2 xz) {
  float across = dot(xz, vec2(-uDir.y, uDir.x));
  float wobble = 0.12 * sin(across * 2.1 + uTime * 0.5) + 0.05 * sin(across * 5.3 - uTime * 0.9);
  return uFront + wobble - dot(xz, uDir);
}

float seaCrest(float behind) {
  float u = behind / uWaveWidth;
  if (u <= 0.0) return 0.0;
  return smoothstep(0.0, 0.12, u) * exp(-2.2 * max(u - 0.12, 0.0));
}

vec2 seaCorner(vec2 id) {
  vec2 p = uGridOrigin + id * uCell;
  float ground = texelFetch(uGround, ivec2(clamp(id, vec2(0.0), uGridMax)), 0).r;
  float behind = seaBehind(p);
  float wet = clamp(behind / uCell, 0.0, 1.0);
  float ripple = uRipple * (sin(id.x * 1.9 + id.y * 0.7 + uTime * 1.6) + sin(id.y * 2.3 - id.x * 1.1 + uTime * 1.1)) * 0.5;
  float settle = max(uLayer, uFlood - ground) + ripple;
  float water = wet * settle + uWaveHeight * seaCrest(behind);
  return vec2(ground + water, water);
}

vec2 seaSurface(vec2 xz) {
  vec2 q = (xz - uGridOrigin) / uCell;
  vec2 i = floor(q);
  vec2 f = q - i;
  if (f.x + f.y < 1.0) {
    vec2 a = seaCorner(i);
    return a + (seaCorner(i + vec2(1.0, 0.0)) - a) * f.x + (seaCorner(i + vec2(0.0, 1.0)) - a) * f.y;
  }
  vec2 a = seaCorner(i + vec2(1.0, 1.0));
  return a + (seaCorner(i + vec2(0.0, 1.0)) - a) * (1.0 - f.x) + (seaCorner(i + vec2(1.0, 0.0)) - a) * (1.0 - f.y);
}

`;

const VERTEX_MAIN = `
vSeaPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vSeaDepth = 0.0;
vSeaCrest = 0.0;
vSeaDamp = 0.0;
{
  vec2 seaXz = vSeaPos.xz;
  vec2 seaInside = min(seaXz - uBounds.xz, uBounds.yw - seaXz);
  float seaTaper = smoothstep(0.0, uEdge, min(seaInside.x, seaInside.y));
  float seaUp = smoothstep(-0.5, 0.0, normalize(mat3(modelMatrix) * normal).y);
  float seaWeight = seaTaper * seaUp;
  if (seaWeight > 0.0) {
    float ground = vSeaPos.y;
    vec2 sea = seaSurface(seaXz);
    float depth = max(sea.x - ground, 0.0) * clamp(sea.y / 0.02, 0.0, 1.0) * seaWeight;
    float behind = seaBehind(seaXz);
    transformed += inverse(mat3(modelMatrix)) * vec3(0.0, depth, 0.0);
    vSeaDepth = depth;
    vSeaCrest = seaCrest(behind) * seaWeight;
    vSeaDamp = smoothstep(-0.35, 0.0, behind) * seaWeight;
  }
}
`;

const FRAGMENT_PARS = `
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uLight;
uniform vec3 uFoam;
uniform float uCrestFoam;

float seaHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float seaNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(seaHash(i), seaHash(i + vec2(1.0, 0.0)), u.x),
    mix(seaHash(i + vec2(0.0, 1.0)), seaHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
`;

const FRAGMENT_MAIN = `
{
  float seaWet = smoothstep(0.002, 0.006, vSeaDepth);
  diffuseColor.rgb *= 1.0 - 0.3 * vSeaDamp * (1.0 - seaWet);
  if (seaWet > 0.0) {
    vec3 seaFlat = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
    normal = normalize(mix(normal, seaFlat, seaWet));
    float band = floor(clamp(vSeaDepth / 0.22, 0.0, 1.0) * 3.0 + 0.5) / 3.0;
    vec3 water = mix(uLight, uMid, smoothstep(0.0, 0.67, band));
    water = mix(water, uDeep, smoothstep(0.67, 1.0, band));
    float clear = 1.0 - smoothstep(0.008, 0.035, vSeaDepth);
    water = mix(water, diffuseColor.rgb * uLight * 1.6, clear * 0.55);

    float grain = seaNoise(vSeaPos.xz * 55.0);
    float n = seaNoise(vSeaPos.xz * 8.0 + vec2(uTime * 0.4, -uTime * 0.25));
    float shore = 1.0 - smoothstep(0.004, 0.01 + 0.008 * n, vSeaDepth);
    float crest = smoothstep(0.88, 0.98, vSeaCrest) * uCrestFoam;
    float foam = step(0.5, max(shore, crest) + (grain - 0.5) * 0.4 + (n - 0.5) * 0.2);

    water = mix(water, uFoam, foam);
    diffuseColor.rgb = mix(diffuseColor.rgb, water, seaWet);
    roughnessFactor = mix(roughnessFactor, mix(0.38, 0.9, foam), seaWet);
    metalnessFactor = mix(metalnessFactor, 0.0, seaWet);
  }
}
`;
