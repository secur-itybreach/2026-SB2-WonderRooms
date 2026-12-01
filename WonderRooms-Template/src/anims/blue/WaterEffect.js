import * as THREE from "three";

// Transforme la surface d'un MeshStandardMaterial en eau animée : ondulations qui coulent
// dans le sens de la pente, surface brillante qui reflète le ciel, reflets lumineux.
// L'eau arrive comme un tsunami : un mur d'eau écumant entre par le côté extérieur de la
// section et la traverse ; à la vidange, l'eau se retire par où elle est venue.
export default class WaterEffect {
  constructor(
    material,
    {
      bounds, // { xMin, xMax, zMin, zMax } de la section, en coordonnées monde
      direction, // THREE.Vector2 : sens de déplacement de la vague (x, z)
      durationIn = 3, // traversée du tsunami, en secondes
      durationOut = 2.4, // retrait de l'eau, en secondes
      waveHeight = 0.45, // hauteur du mur d'eau
      waveWidth = 0.9, // longueur de la vague derrière le front
      background = "#e69a96", // fond de la scène, reflété (éclairci) à l'horizon de l'eau
    },
  ) {
    this.durationIn = durationIn;
    this.durationOut = durationOut;
    this.waveHeight = waveHeight;
    this.progress = 0; // 0 = sec, 1 = recouvert
    this.active = false;

    // Positions du front le long de `direction` : il part juste avant le bord extérieur
    // (marge pour la roche mouillée et le front irrégulier) et finit après le bord
    // intérieur, quand la traîne de la vague est retombée.
    const corners = [
      [bounds.xMin, bounds.zMin],
      [bounds.xMax, bounds.zMin],
      [bounds.xMin, bounds.zMax],
      [bounds.xMax, bounds.zMax],
    ].map(([x, z]) => x * direction.x + z * direction.y);
    this.frontStart = Math.min(...corners) - 0.65;
    this.frontEnd = Math.max(...corners) + waveWidth * 1.6;

    this.uniforms = {
      uTime: { value: 0 },
      uWaveDir: { value: direction.clone().normalize() },
      uFront: { value: this.frontStart },
      uWaveHeight: { value: waveHeight },
      uWaveWidth: { value: waveWidth },
      uBounds: { value: new THREE.Vector4(bounds.xMin, bounds.xMax, bounds.zMin, bounds.zMax) },
      uDeep: { value: new THREE.Color("#0d4a7c") },
      uShallow: { value: new THREE.Color("#38b4dc") },
      uSkyTop: { value: new THREE.Color("#eef8ff") },
      uSkyHorizon: { value: new THREE.Color(background).lerp(new THREE.Color("#ffffff"), 0.35) },
    };

    material.customProgramCacheKey = () => "mountain-water";
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${SHARED_PARS}\n${VERTEX_PARS}`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_LIFT}`)
        .replace("#include <project_vertex>", `#include <project_vertex>\n${VERTEX_MAIN}`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${SHARED_PARS}\n${FRAGMENT_PARS}`)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${FRAGMENT_MAIN}`);
    };
    material.needsUpdate = true;
  }

  update(delta) {
    this.uniforms.uTime.value += delta;
    // Le front avance à vitesse constante (comme une vraie vague) dans un sens ou l'autre.
    const step = delta / (this.active ? this.durationIn : this.durationOut);
    this.progress = THREE.MathUtils.clamp(this.progress + (this.active ? step : -step), 0, 1);
    this.uniforms.uFront.value = THREE.MathUtils.lerp(this.frontStart, this.frontEnd, this.progress);
    // Grand mur d'eau à l'arrivée, simple bourrelet quand l'eau se retire.
    const height = this.active ? this.waveHeight : this.waveHeight * 0.35;
    this.uniforms.uWaveHeight.value = THREE.MathUtils.damp(this.uniforms.uWaveHeight.value, height, 4, delta);
  }
}

// Commun aux deux shaders : bruit et forme de la vague (le vertex shader soulève la
// surface, le fragment shader en déduit la zone mouillée, l'écume et l'éclairage).
const SHARED_PARS = /* glsl */ `
uniform float uTime;
uniform vec2 uWaveDir;
uniform float uFront;
uniform float uWaveHeight;
uniform float uWaveWidth;
uniform vec4 uBounds; // xMin, xMax, zMin, zMax

float waterHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float waterNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(waterHash(i), waterHash(i + vec2(1.0, 0.0)), u.x),
    mix(waterHash(i + vec2(0.0, 1.0)), waterHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

// Distance derrière le front de la vague (> 0 : déjà sous l'eau). Le front ondule.
float waveBehind(vec2 xz) {
  vec2 side = vec2(-uWaveDir.y, uWaveDir.x);
  float along = dot(xz, uWaveDir);
  float across = dot(xz, side);
  float wobble = (waterNoise(vec2(across * 2.2, uTime * 0.4)) - 0.5) * 0.35
    + (waterNoise(vec2(across * 7.0, uTime * 0.9)) - 0.5) * 0.1;
  return uFront + wobble - along;
}

// Soulèvement de la surface : mur d'eau raide juste derrière le front, qui retombe en
// arrière, et s'aplatit près des bords de la section (pas de marche avec les voisines).
float waveLift(vec2 xz) {
  float u = waveBehind(xz) / uWaveWidth;
  if (u <= 0.0) return 0.0;
  float shape = smoothstep(0.0, 0.12, u) * exp(-2.2 * max(u - 0.12, 0.0));
  vec2 inside = min(xz - uBounds.xz, uBounds.yw - xz);
  float taper = smoothstep(0.0, 0.5, min(inside.x, inside.y));
  return uWaveHeight * shape * taper;
}
`;

const VERTEX_PARS = /* glsl */ `
varying vec3 vWaterPos;
varying vec3 vWaterNormal;
`;

// Soulève les sommets pris dans la vague (en y monde, ramené dans le repère de l'objet).
const VERTEX_LIFT = /* glsl */ `
{
  vec3 liftWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  float lift = waveLift(liftWorld.xz);
  transformed += inverse(mat3(modelMatrix)) * vec3(0.0, lift, 0.0);
}
`;

const VERTEX_MAIN = /* glsl */ `
vWaterPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWaterNormal = normalize(mat3(modelMatrix) * objectNormal);
`;

const FRAGMENT_PARS = /* glsl */ `
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
varying vec3 vWaterPos;
varying vec3 vWaterNormal;

float waterRipples(vec2 p) {
  return waterNoise(p) * 0.6 + waterNoise(p * 2.3 + 7.1) * 0.4;
}

// Ondulations qui glissent le long de la pente (flow map à deux phases : chaque phase
// se réinitialise pendant que l'autre est visible, pour éviter que le motif s'étire).
float waterHeight(vec2 p, vec2 flow) {
  float t = uTime * 0.5;
  float phase0 = fract(t);
  float phase1 = fract(t + 0.5);
  vec2 drift = vec2(uTime * 0.12, uTime * 0.07);
  float h0 = waterRipples(p - flow * phase0 + drift);
  float h1 = waterRipples(p - flow * phase1 + drift + vec2(3.7, 1.3));
  return mix(h0, h1, abs(1.0 - 2.0 * phase0));
}
`;

const FRAGMENT_MAIN = /* glsl */ `
{
  float behind = waveBehind(vWaterPos.xz);
  float wet = smoothstep(-0.02, 0.02, behind);

  // Roche mouillée juste devant le front (là où l'eau vient de se retirer).
  float damp = smoothstep(-0.35, 0.0, behind) * (1.0 - wet);
  diffuseColor.rgb *= 1.0 - 0.35 * damp;

  if (wet > 0.001) {
    vec3 geoNormal = normalize(vWaterNormal);
    vec2 p = vWaterPos.xz * 7.0;
    // La composante horizontale de la normale pointe vers le bas de la pente.
    vec2 flow = geoNormal.xz * 2.5;
    float h = waterHeight(p, flow);
    float e = 0.05;
    vec2 grad = vec2(
      waterHeight(p + vec2(e, 0.0), flow) - h,
      waterHeight(p + vec2(0.0, e), flow) - h
    ) / e;

    // Pente du mur d'eau, pour que la vague soit éclairée comme un relief.
    float lift = waveLift(vWaterPos.xz);
    float eps = 0.02;
    vec2 liftGrad = vec2(
      waveLift(vWaterPos.xz + vec2(eps, 0.0)) - lift,
      waveLift(vWaterPos.xz + vec2(0.0, eps)) - lift
    ) / eps;

    vec3 waterNormal = normalize(
      geoNormal - vec3(liftGrad.x, 0.0, liftGrad.y) - 0.22 * vec3(grad.x, 0.0, grad.y)
    );
    vec3 waterNormalView = normalize((viewMatrix * vec4(waterNormal, 0.0)).xyz);
    normal = normalize(mix(normal, waterNormalView, wet));

    vec3 viewDir = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
    float fresnel = pow(1.0 - saturate(dot(waterNormalView, viewDir)), 3.0);

    // Couleur : bleu profond dans les creux des vagues, turquoise sur les crêtes,
    // avec un peu de la roche qui transparaît et des lignes de lumière (caustiques).
    vec3 water = mix(uDeep, uShallow, saturate(h * 1.3 - 0.15));
    float caustic = pow(1.0 - abs(waterNoise(p * 0.9 - uTime * 0.35) * 2.0 - 1.0), 12.0);
    water += uShallow * caustic * 0.25;
    water = mix(water, diffuseColor.rgb * uShallow * 1.6, 0.18);

    // Écume : sur la crête du tsunami (en morceaux qui bougent) et le long du front.
    float u = behind / uWaveWidth;
    float crest = smoothstep(0.05, 0.4, lift / max(uWaveHeight, 1e-4)) * (1.0 - smoothstep(0.1, 0.55, u));
    float bubbles = waterNoise(vWaterPos.xz * 22.0 + vec2(uTime * 1.3, -uTime * 0.7));
    float shore = smoothstep(0.08, 0.0, behind);
    float foam = saturate(max(crest * (0.5 + 0.9 * bubbles), shore * 0.8));
    water = mix(water, vec3(0.94, 0.98, 1.0), foam);

    diffuseColor.rgb = mix(diffuseColor.rgb, water, wet);
    roughnessFactor = mix(roughnessFactor, mix(0.1, 0.6, foam), wet);

    // Reflet du ciel, plus fort aux angles rasants (moins sur l'écume).
    vec3 reflected = (vec4(reflect(-viewDir, waterNormalView), 0.0) * viewMatrix).xyz;
    vec3 sky = mix(uSkyHorizon, uSkyTop, smoothstep(-0.1, 0.8, reflected.y));
    totalEmissiveRadiance += sky * (0.12 + 0.7 * fresnel) * wet * (1.0 - 0.6 * foam);
  }
}
`;
