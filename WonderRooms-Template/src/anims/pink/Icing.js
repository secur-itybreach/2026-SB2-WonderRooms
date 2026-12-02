import { Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat, Vector4 } from "three";

const HEIGHT_SAMPLES = 256;

function heightTexture({ xMin, xMax, zMin, zMax }, heightAt) {
  const data = new Uint16Array(HEIGHT_SAMPLES * HEIGHT_SAMPLES);
  for (let row = 0; row < HEIGHT_SAMPLES; row++) {
    for (let column = 0; column < HEIGHT_SAMPLES; column++) {
      const x = xMin + (xMax - xMin) * column / (HEIGHT_SAMPLES - 1);
      const z = zMin + (zMax - zMin) * row / (HEIGHT_SAMPLES - 1);
      data[row * HEIGHT_SAMPLES + column] = DataUtils.toHalfFloat(heightAt(x, z));
    }
  }
  const texture = new DataTexture(data, HEIGHT_SAMPLES, HEIGHT_SAMPLES, RedFormat, HalfFloatType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export default class Icing {
  constructor({ sectionTop, bounds, heightAt }) {
    const { xMin, xMax, zMin, zMax } = bounds;
    this.heights = heightTexture(bounds, heightAt);
    this.uniforms = {
      uIcing: { value: 0 },
      uIcingTop: { value: sectionTop + 0.04 },
      uIcingBottom: { value: 0.16 },
      uIcingColor: { value: new Color(0xff8fc2) },
      uIcingRoughness: { value: 0.16 },
      uIcingThickness: { value: 0.03 },
      uIcingHeights: { value: this.heights },
      uIcingArea: { value: new Vector4(xMin, zMin, xMax - xMin, zMax - zMin) },
      uIcingTexel: { value: (HEIGHT_SAMPLES - 1) / HEIGHT_SAMPLES },
    };
    this.restore = [];
  }

  patch(material, rest) {
    const onBeforeCompile = material.onBeforeCompile;
    const customProgramCacheKey = material.customProgramCacheKey;
    const cacheKey = customProgramCacheKey.call(material);
    const uniforms = {
      ...this.uniforms,
      uRest: { value: rest },
    };

    material.onBeforeCompile = function (shader, renderer) {
      onBeforeCompile.call(this, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `
          #include <common>
          uniform mat4 uRest;
          varying vec3 vIcingPosition;
        `)
        .replace("#include <project_vertex>", `
          #include <project_vertex>
          vIcingPosition = (uRest * vec4(transformed, 1.0)).xyz;
        `);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `
          #include <common>
          uniform float uIcing;
          uniform float uIcingTop;
          uniform float uIcingBottom;
          uniform vec3 uIcingColor;
          uniform float uIcingRoughness;
          uniform float uIcingThickness;
          uniform sampler2D uIcingHeights;
          uniform vec4 uIcingArea;
          uniform float uIcingTexel;
          varying vec3 vIcingPosition;

          float icingHash(vec2 cell) {
            return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
          }

          float icingNoise(vec2 point) {
            vec2 cell = floor(point);
            vec2 blend = fract(point);
            blend = blend * blend * (3.0 - 2.0 * blend);
            return mix(
              mix(icingHash(cell), icingHash(cell + vec2(1.0, 0.0)), blend.x),
              mix(icingHash(cell + vec2(0.0, 1.0)), icingHash(cell + vec2(1.0, 1.0)), blend.x),
              blend.y
            );
          }

          float icingTerrain(vec2 point) {
            vec2 uv = clamp((point - uIcingArea.xy) / uIcingArea.zw, 0.0, 1.0);
            return texture2D(uIcingHeights, uv * uIcingTexel + 0.5 / 256.0).r;
          }

          float icingFront(vec2 point) {
            float drips = 0.16 * pow(icingNoise(point * 4.0), 2.0)
              + 0.025 * icingNoise(point * 11.0)
              + 0.3 * pow(icingNoise(point * 2.3 + 7.1), 6.0);
            return mix(uIcingTop, uIcingBottom, uIcing) - drips * uIcing;
          }

          float icingCover = 0.0;
          float icingRelief = 0.0;
        `)
        .replace("#include <roughnessmap_fragment>", `
          #include <roughnessmap_fragment>
          vec3 icingFace = normalize(cross(dFdx(vIcingPosition), dFdy(vIcingPosition)));
          float icingUp = smoothstep(0.05, 0.5, abs(icingFace.y));
          if (uIcing > 0.0) {
            vec2 point = vIcingPosition.xz;
            float front = icingFront(point);
            float above = vIcingPosition.y - front;
            float top = smoothstep(-0.006, 0.006, above) * icingUp;
            float lip = exp(-pow((above - 0.025) / 0.035, 2.0)) * (1.0 - uIcing * 0.5);
            float shade = (1.0 - smoothstep(-0.006, 0.006, above)) * exp(above / 0.1) * icingUp * (1.0 - uIcing);

            float rim = icingTerrain(point);
            float spill = smoothstep(0.0, 0.25, rim - front);
            float along = vIcingPosition.x + vIcingPosition.z;
            float dripLength = 0.08 + 0.07 * icingNoise(vec2(along * 9.0, 1.7))
              + 0.35 * pow(icingNoise(vec2(along * 4.0, 4.3)), 3.0);
            float below = rim - vIcingPosition.y;
            float reachDown = dripLength * spill;
            float side = (1.0 - smoothstep(reachDown - 0.006, reachDown + 0.006, below))
              * step(-0.05, below) * step(0.001, spill) * (1.0 - icingUp);

            icingCover = max(top, side);
            icingRelief = uIcingThickness * top * (1.0 + 2.0 * lip) + 0.015 * side;
            diffuseColor.rgb *= 1.0 - 0.6 * shade;
            diffuseColor.rgb = mix(diffuseColor.rgb, uIcingColor, icingCover);
            roughnessFactor = mix(roughnessFactor, uIcingRoughness, icingCover);
          }
        `)
        .replace("#include <normal_fragment_maps>", `
          #include <normal_fragment_maps>
          if (uIcing > 0.0) {
            vec3 icingSurface = -vViewPosition;
            vec3 icingSigmaX = dFdx(icingSurface);
            vec3 icingSigmaY = dFdy(icingSurface);
            vec3 icingR1 = cross(icingSigmaY, normal);
            vec3 icingR2 = cross(normal, icingSigmaX);
            float icingDet = dot(icingSigmaX, icingR1) * faceDirection;
            vec2 icingSlope = vec2(dFdx(icingRelief), dFdy(icingRelief));
            vec3 icingGrad = sign(icingDet) * (icingSlope.x * icingR1 + icingSlope.y * icingR2);
            normal = normalize(abs(icingDet) * normal - icingGrad);
          }
        `);
    };
    material.customProgramCacheKey = () => `${cacheKey}|pink-icing`;
    material.needsUpdate = true;
    this.restore.push(() => {
      material.onBeforeCompile = onBeforeCompile;
      material.customProgramCacheKey = customProgramCacheKey;
      material.needsUpdate = true;
    });
  }

  dispose() {
    for (const restore of this.restore) restore();
    this.restore.length = 0;
    this.heights.dispose();
  }
}
