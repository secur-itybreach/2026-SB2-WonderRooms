import * as THREE from "three";

// Modifie le sol de la section verte de la montagne (ses matériaux, via onBeforeCompile) :
// - de l'herbe gagne la roche pendant que `growth` va de 0 à 1, en suivant un front
//   irrégulier (`growAt`), seulement sur les pentes douces ;
// - la dalle du parking écrase le terrain : sous la dalle, le sol est plaqué contre son
//   dessous ; autour, il remonte en cuvette jusqu'au terrain intact. La terre tassée devient
//   brune.
// La même déformation est appliquée à l'ombre de la section (matériau de profondeur) et
// recalculée en JS (`heightAt`) pour poser végétation et débris sur le sol écrasé.
export default class GroundEffect {
  constructor({
    mountain,
    sectionId,
    falloff = 0.25, // largeur du bord arrondi de la cuvette, en unités de la scène
    slope = 2.2, // pente des bords de la cuvette au-delà de `falloff`
    edge = 0.2, // l'écrasement s'annule sur cette distance avant les bords de la section
  }) {
    this.mountain = mountain;
    this.falloff = falloff;
    this.slope = slope;
    this.edge = edge;
    // Les calculs JS sont en coordonnées locales du groupe de la montagne, ceux des
    // shaders en coordonnées monde : `origin` (position du groupe) fait le lien.
    this.origin = mountain.group.getWorldPosition(new THREE.Vector3());
    this.bounds = mountain.getSectionBounds(sectionId);
    // Dalle en coordonnées locales : centre, orientation, demi-dimensions, hauteur du dessous
    // et force de l'écrasement (0 = terrain intact, 1 = écrasé ; < 0 = rebond au-dessus).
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

    // Sans ce matériau, l'ombre du relief d'origine resterait là où le terrain est écrasé.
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

  // `slab` : { x, z, cos, sin, halfX, halfZ } en coordonnées locales ; `bottom` : hauteur
  // (locale) du dessous de la dalle ; `strength` : force de l'écrasement.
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

  // Moment de la croissance (0 à 1) où l'herbe arrive en (x, z) : quelques sinus croisés
  // donnent un front irrégulier. Même formule que greenGrowAt() dans le shader.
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

  // Hauteur du sol écrasé en (x, z), coordonnées locales ; `null` avant le chargement.
  heightAt(x, z) {
    const y = this.mountain.heightAt(x, z);
    if (y === null || this.crush.strength === 0) return y;
    return this.crushHeight(x, z, y);
  }

  // Les fonctions suivantes reproduisent celles du shader (SHARED_PARS), en local.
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
    // Les matériaux de la section appartiennent à la montagne, qui les libère elle-même.
  }
}

// Distance signée d'un point (x, z) au rectangle de la dalle (< 0 : dessous).
export function slabDistance(slab, x, z) {
  const dx = x - slab.x;
  const dz = z - slab.z;
  // Dans le repère de la dalle (inverse de sa rotation autour de Y).
  const qx = Math.abs(slab.cos * dx - slab.sin * dz) - slab.halfX;
  const qz = Math.abs(slab.sin * dx + slab.cos * dz) - slab.halfZ;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
}

// Arrondi du pli entre le terrain intact et le terrain plaqué contre la dalle.
const SMOOTH = 0.03;

// Commun aux shaders : front de l'herbe et forme de l'écrasement (coordonnées monde).
const SHARED_PARS = /* glsl */ `
uniform float uGrowth;
uniform float uCrushStrength;
uniform float uCrushBottom;
uniform vec2 uCrushCenter;
uniform vec2 uCrushRot; // cos, sin de l'orientation de la dalle
uniform vec2 uCrushHalf;
uniform float uCrushFalloff;
uniform float uCrushSlope;
uniform float uCrushEdge;
uniform vec4 uCrushBounds; // xMin, xMax, zMin, zMax de la section

float greenGrowAt(vec2 p) {
  float n = 0.5
    + 0.22 * sin(1.7 * p.x + 0.6 * p.y + 1.3)
    + 0.16 * sin(-0.9 * p.x + 2.3 * p.y + 4.1)
    + 0.12 * sin(3.1 * p.x + 2.7 * p.y + 0.7);
  return 0.02 + 0.48 * clamp(n, 0.0, 1.0);
}

// Distance signée au rectangle de la dalle, dans le plan horizontal (< 0 : dessous).
float crushBox(vec2 xz) {
  vec2 p = xz - uCrushCenter;
  p = vec2(uCrushRot.x * p.x - uCrushRot.y * p.y, uCrushRot.y * p.x + uCrushRot.x * p.y);
  vec2 q = abs(p) - uCrushHalf;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}

// Hauteur maximale laissée par la dalle : son dessous, puis une cuvette qui remonte.
float crushCap(vec2 xz) {
  float d = max(crushBox(xz), 0.0);
  float f = uCrushFalloff;
  float rise = d < f ? 0.5 * d * d / f : d - 0.5 * f;
  return uCrushBottom + uCrushSlope * rise;
}

// L'écrasement s'annule au bord de la section (pas de marche avec les voisines).
float crushTaper(vec2 xz) {
  vec2 inside = min(xz - uCrushBounds.xz, uCrushBounds.yw - xz);
  return smoothstep(0.0, uCrushEdge, min(inside.x, inside.y));
}

// x : hauteur après écrasement ; y : part du sol plaqué contre la dalle (pour la normale).
vec2 crushTerrain(vec3 world) {
  float cap = crushCap(world.xz);
  float k = ${SMOOTH.toFixed(3)};
  float h = clamp(0.5 + 0.5 * (cap - world.y) / k, 0.0, 1.0);
  float pressed = mix(cap, world.y, h) - k * h * (1.0 - h);
  float w = uCrushStrength * crushTaper(world.xz);
  return vec2(mix(world.y, pressed, w), (1.0 - h) * w);
}
`;

const VERTEX_PARS = /* glsl */ `
varying vec3 vGreenPos;
varying vec3 vGreenNormal;
varying float vGreenPressed;
`;

// Calcule l'écrasement avant que la normale soit utilisée : là où le sol est plaqué contre
// la cuvette, il prend la normale de la cuvette.
const VERTEX_CRUSH = /* glsl */ `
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

// Déplace le sommet (en y monde, ramené dans le repère de l'objet).
const VERTEX_LIFT = /* glsl */ `
transformed += inverse(mat3(modelMatrix)) * vec3(0.0, greenLift, 0.0);
`;

const VERTEX_MAIN = /* glsl */ `
vGreenPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vGreenPressed = -greenLift;
`;

const DEPTH_LIFT = /* glsl */ `
{
  vec3 greenWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  float greenLift = crushTerrain(greenWorld).x - greenWorld.y;
  transformed += inverse(mat3(modelMatrix)) * vec3(0.0, greenLift, 0.0);
}
`;

const FRAGMENT_PARS = /* glsl */ `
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

const FRAGMENT_MAIN = /* glsl */ `
{
  // Herbe : arrive quand la croissance dépasse greenGrowAt, seulement sur les pentes douces.
  // L'orientation réelle de la face (après écrasement) évite de verdir une falaise enfoncée.
  float growAt = greenGrowAt(vGreenPos.xz);
  vec3 faceNormal = normalize(cross(dFdx(vGreenPos), dFdy(vGreenPos)));
  float upward = min(normalize(vGreenNormal).y, abs(faceNormal.y));
  float grass = smoothstep(growAt, growAt + 0.12, uGrowth) * smoothstep(0.55, 0.78, upward);
  // Prairie tachetée : grandes taches claires et sombres, puis petites touffes.
  float shade = greenNoise(vGreenPos.xz * 5.0) * 0.65 + greenNoise(vGreenPos.xz * 26.0) * 0.35;
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(uGrassDark, uGrassLight, shade), grass);

  // Terre tassée là où la dalle a enfoncé le sol.
  float pressed = smoothstep(0.0, 0.05, vGreenPressed);
  float clods = greenNoise(vGreenPos.xz * 40.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDirt * (0.8 + 0.4 * clods), pressed * 0.85);
}
`;
