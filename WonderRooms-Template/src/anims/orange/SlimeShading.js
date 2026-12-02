import * as THREE from "three";

// Shared look of the orange slime, used by the melting section and by the monster body so that
// both are pixel-identical at the moment one replaces the other.
const GRAIN_DENSITY = 70;
const GRAIN_STRENGTH = 0.4;
const SPECK_RATE = 0.035;
const SPECK_STRENGTH = 0.55;
const ROUGHNESS = 0.3;
const RIM = 0.5;
const FRONT_FEATHER = 0.08;
const FRONT_GLOW = 0.45;

export function createSlimeUniforms() {
  return {
    slimeColor: { value: new THREE.Color(0xe77700) },
    slimeFront: { value: -1 },
    slimePeak: { value: 1 },
    slimeMorph: { value: 0 },
    slimeBulge: { value: 0 },
    slimeTime: { value: 0 },
    slimeClear: { value: 0 },
    slimeCenterAlpha: { value: 0.6 },
  };
}

const COMMON = /* glsl */ `
  uniform vec3 slimeColor;
  varying vec3 slimeWorld;
  float slimeHash(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  vec3 slimeAlbedo(vec3 world) {
    vec3 grid = world * ${GRAIN_DENSITY.toFixed(1)};
    vec3 cell = floor(grid);
    float detail = 1.0 - smoothstep(0.7, 1.6, length(fwidth(grid)));
    float grain = slimeHash(cell) - 0.5;
    float speck = step(${(1 - SPECK_RATE).toFixed(3)}, slimeHash(cell + 71.0));
    vec3 color = slimeColor * (1.0 + ${GRAIN_STRENGTH.toFixed(2)} * grain * detail);
    return mix(color, vec3(1.0, 0.93, 0.82), speck * detail * ${SPECK_STRENGTH.toFixed(2)});
  }
`;

const DEFORM = /* glsl */ `
  attribute vec3 slimeTarget;
  attribute vec3 slimeTargetNormal;
  uniform float slimeMorph;
  uniform float slimeBulge;
  uniform float slimeTime;
`;

const DEFORM_POSITION = /* glsl */ `
  vec3 slimeDirection = normalize(mix(normal, slimeTargetNormal, slimeMorph));
  float slimeWave = sin(dot(position, vec3(6.1, 4.3, 5.7)) + slimeTime * 2.4)
    + 0.5 * sin(dot(position, vec3(-9.7, 7.9, 3.1)) - slimeTime * 3.3);
  transformed = mix(position, slimeTarget, slimeMorph) + slimeDirection * slimeWave * slimeBulge;
`;

/**
 * Patches a MeshStandardMaterial (or a MeshDepthMaterial with `depthOnly`) with the slime look.
 *  - `deform`: geometry carries `slimeTarget` / `slimeTargetNormal` and melts towards them.
 *  - `sweep`: the slime spreads from the peak down, driven by `slimeFront` (section only).
 *  - `translucent`: opacity follows `slimeClear` (body only).
 */
export function patchSlime(material, uniforms, { deform = false, sweep = false, translucent = false, depthOnly = false } = {}) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    let vertex = shader.vertexShader;
    if (deform) {
      vertex = vertex.replace("#include <begin_vertex>", `#include <begin_vertex>\n${DEFORM_POSITION}`);
      if (!depthOnly) {
        vertex = vertex.replace(
          "#include <beginnormal_vertex>",
          "#include <beginnormal_vertex>\nobjectNormal = normalize(mix(objectNormal, slimeTargetNormal, slimeMorph));",
        );
      }
    }
    if (depthOnly) {
      shader.vertexShader = `${DEFORM}\n${vertex}`;
      return;
    }
    vertex = vertex.replace(
      "#include <project_vertex>",
      `#include <project_vertex>\nslimeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;${sweep ? "\nslimeHeight = position.y;" : ""}`,
    );
    shader.vertexShader = `varying vec3 slimeWorld;\n${sweep ? "varying float slimeHeight;\n" : ""}${deform ? DEFORM : ""}\n${vertex}`;

    const amount = sweep
      ? `
        float slimeDepth = 1.0 - slimeHeight / slimePeak
          + 0.07 * sin(slimeWorld.x * 8.0 + 1.3) * sin(slimeWorld.z * 7.0 + 0.4)
          + 0.03 * sin(slimeWorld.x * 23.0 - slimeWorld.z * 19.0);
        float slimeAmount = 1.0 - smoothstep(slimeFront - ${FRONT_FEATHER}, slimeFront, slimeDepth);
        float slimeEdge = slimeAmount * (1.0 - slimeAmount) * 4.0;`
      : "float slimeAmount = 1.0;\nfloat slimeEdge = 0.0;";
    const alpha = translucent
      ? "diffuseColor.a = mix(1.0, mix(slimeCenterAlpha, 1.0, pow(1.0 - slimeFacing, 2.0)), slimeClear);"
      : "";
    shader.fragmentShader = `
      ${COMMON}
      ${sweep ? "uniform float slimeFront;\nuniform float slimePeak;\nvarying float slimeHeight;" : ""}
      ${translucent ? "uniform float slimeClear;\nuniform float slimeCenterAlpha;" : ""}
      ${shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          ${amount}
          diffuseColor.rgb = mix(diffuseColor.rgb, slimeAlbedo(slimeWorld), slimeAmount);`,
        )
        .replace(
          "#include <metalnessmap_fragment>",
          `#include <metalnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, ${ROUGHNESS}, slimeAmount);
          metalnessFactor = mix(metalnessFactor, 0.0, slimeAmount);`,
        )
        .replace(
          "#include <opaque_fragment>",
          `vec3 slimeView = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
          float slimeFacing = clamp(dot(normal, slimeView), 0.0, 1.0);
          outgoingLight += slimeColor * pow(1.0 - slimeFacing, 2.5) * ${RIM} * slimeAmount;
          outgoingLight += vec3(1.0, 0.78, 0.5) * slimeEdge * ${FRONT_GLOW};
          ${alpha}
          #include <opaque_fragment>`,
        )}
    `;
  };
  const key = `slime-${deform}-${sweep}-${translucent}-${depthOnly}`;
  material.customProgramCacheKey = () => key;
  material.needsUpdate = true;
  return material;
}
