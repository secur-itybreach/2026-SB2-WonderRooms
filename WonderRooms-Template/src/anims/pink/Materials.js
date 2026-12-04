import * as THREE from "three";

// Matériaux du couteau et de la spatule, refaits d'après les nodes Blender.

// --- MÉTAL (Principled BSDF : Metallic 1, Roughness 0.5, Base Color gris clair) ---
const METAL_COLOR = 0xf2f4f8;
const METAL_ROUGHNESS = 0.5;
const METAL_REFLECTION = 2.13;
const METAL_LIGHT_SIZE = 92;
const METAL_CONTRAST = 1.74;

// --- NOIR (Principled BSDF : Metallic 0, Roughness 0.4 + Noise Texture → Bump) ---
const BLACK_COLOR = 0x0a0a0a;
const BLACK_ROUGHNESS = 0.4;
const NOISE_SCALE = 5; // Noise Texture : Scale
const NOISE_DETAIL = 13.6; // Noise Texture : Detail (nombre d'octaves - 1)
const NOISE_ROUGHNESS = 0.5; // Noise Texture : Roughness
const NOISE_LACUNARITY = 2; // Noise Texture : Lacunarity
const BUMP_STRENGTH = 0.225; // Bump : Strength
const BUMP_DISTANCE = 2.601; // Bump : Distance
const MAX_OCTAVES = 6; // au-delà, les détails sont plus petits qu'un pixel

// Un métal à 100 % ne montre que ce qu'il reflète. La scène n'a pas d'environnement,
// donc on lui donne un petit "studio" à refléter (seulement pour ces matériaux).
let studio;
function studioEnvironment() {
  if (studio) return studio;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  drawStudio(canvas);
  studio = new THREE.CanvasTexture(canvas);
  studio.mapping = THREE.EquirectangularReflectionMapping;
  studio.colorSpace = THREE.SRGBColorSpace;
  return studio;
}

function drawStudio(canvas) {
  const context = canvas.getContext("2d");
  const sky = context.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, "#ffffff");
  sky.addColorStop(0.4, "#b4b9c0");
  sky.addColorStop(0.5, "#3c4046");
  sky.addColorStop(1, "#08090b");
  context.fillStyle = sky;
  context.fillRect(0, 0, canvas.width, canvas.height);
  // deux grandes lumières douces, comme des softbox
  for (const x of [0.2, 0.65]) {
    const light = context.createRadialGradient(x * canvas.width, 70, 0, x * canvas.width, 70, METAL_LIGHT_SIZE);
    light.addColorStop(0, "rgba(255,255,255,1)");
    light.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = light;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (METAL_CONTRAST === 1) return;
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = pixels;
  for (let index = 0; index < data.length; index += 4) {
    for (let channel = 0; channel < 3; channel++) {
      data[index + channel] = Math.min(255, Math.max(0, (data[index + channel] - 128) * METAL_CONTRAST + 128));
    }
  }
  context.putImageData(pixels, 0, 0);
}

export function metalMaterial() {
  return new THREE.MeshStandardMaterial({
    color: METAL_COLOR,
    metalness: 1,
    roughness: METAL_ROUGHNESS,
    envMap: studioEnvironment(),
    envMapIntensity: METAL_REFLECTION,
  });
}

// "bounds" = boîte de l'objet (comme les coordonnées "Generated" de Blender, de 0 à 1 sur l'objet)
export function blackMaterial(bounds) {
  const material = new THREE.MeshStandardMaterial({
    color: BLACK_COLOR,
    metalness: 0,
    roughness: BLACK_ROUGHNESS,
  });
  const uniforms = {
    grainMin: { value: new THREE.Vector3() },
    grainSize: { value: new THREE.Vector3(1, 1, 1) },
  };
  material.userData.grain = uniforms;
  if (bounds) setGrainBounds(material, bounds);
  const octaves = Math.min(Math.floor(NOISE_DETAIL) + 1, MAX_OCTAVES);

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGrainPosition;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGrainPosition = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vGrainPosition;
        uniform vec3 grainMin;
        uniform vec3 grainSize;

        float grainHash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        // bruit lisse de -1 à 1
        float grainNoise(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(grainHash(i), grainHash(i + vec3(1, 0, 0)), f.x),
                         mix(grainHash(i + vec3(0, 1, 0)), grainHash(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(grainHash(i + vec3(0, 0, 1)), grainHash(i + vec3(1, 0, 1)), f.x),
                         mix(grainHash(i + vec3(0, 1, 1)), grainHash(i + vec3(1, 1, 1)), f.x), f.y), f.z) * 2.0 - 1.0;
        }
        // Noise Texture fBM normalisé (0 → 1)
        float grainFbm(vec3 p) {
          float value = 0.0;
          float amplitude = 1.0;
          float total = 0.0;
          for (int octave = 0; octave < ${octaves}; octave++) {
            value += grainNoise(p) * amplitude;
            total += amplitude;
            amplitude *= ${NOISE_ROUGHNESS.toFixed(3)};
            p *= ${NOISE_LACUNARITY.toFixed(3)};
          }
          return 0.5 + 0.5 * value / total;
        }
        // Bump : penche la normale selon la pente du relief
        vec3 grainBump(vec3 surfacePosition, vec3 surfaceNormal, vec2 slope, float faceDirection) {
          vec3 sigmaX = normalize(dFdx(surfacePosition));
          vec3 sigmaY = normalize(dFdy(surfacePosition));
          vec3 r1 = cross(sigmaY, surfaceNormal);
          vec3 r2 = cross(surfaceNormal, sigmaX);
          float determinant = dot(sigmaX, r1) * faceDirection;
          vec3 gradient = sign(determinant) * (slope.x * r1 + slope.y * r2);
          return normalize(abs(determinant) * surfaceNormal - gradient);
        }`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        {
          vec3 generated = (vGrainPosition - grainMin) / grainSize;
          float height = grainFbm(generated * ${NOISE_SCALE.toFixed(3)}) * ${(BUMP_DISTANCE * BUMP_STRENGTH).toFixed(4)};
          vec2 slope = vec2(dFdx(height), dFdy(height));
          normal = grainBump(-vViewPosition, normal, slope, faceDirection);
        }`,
      );
  };
  material.customProgramCacheKey = () => `pink-black-grain-${octaves}`;
  return material;
}

// à rappeler si la géométrie change de taille
export function setGrainBounds(material, box) {
  const grain = material.userData.grain;
  if (!grain) return;
  grain.grainMin.value.copy(box.min);
  box.getSize(grain.grainSize.value).max(new THREE.Vector3(1e-6, 1e-6, 1e-6));
}
