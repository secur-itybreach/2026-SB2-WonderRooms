import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { MAX_LENSES, lenses } from "./Lensing.js";

const VIGNETTE = {
  strength: 0.13,
  start: 0.66,
  end: 1.04,
};

const HALFTONE = {
  halftoneSize: 5,
  halftoneAngle: 37,
  halftoneStrength: 0.77,
  halftoneMin: 0.07,
  halftoneMax: 0.53,
  halftoneScene: 0,
};

const fragmentShader = /* glsl */ `
  #include <tonemapping_pars_fragment>

  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform float strength;
  uniform float start;
  uniform float end;
  uniform float aspect;
  uniform vec2 resolution;
  uniform float pixelRatio;
  uniform float halftoneSize;
  uniform float halftoneAngle;
  uniform float halftoneStrength;
  uniform float halftoneMin;
  uniform float halftoneMax;
  uniform float halftoneScene;
  uniform int lensCount;
  uniform vec4 lensShape[${MAX_LENSES}];
  uniform vec2 lensBend[${MAX_LENSES}];
  varying vec2 vUv;

  vec2 rotate(vec2 p, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  }

  vec2 lensUv(vec2 uv) {
    vec2 result = uv;
    vec2 scale = vec2(aspect, 1.0);
    for (int i = 0; i < ${MAX_LENSES}; i++) {
      if (i >= lensCount) break;
      vec4 shape = lensShape[i];
      float radius = shape.z;
      float reach = radius * lensBend[i].x;
      vec2 offset = (uv - shape.xy) * scale;
      float dist = length(offset);
      if (radius <= 0.0 || dist <= radius || dist >= reach) continue;
      float t = (dist - radius) / (reach - radius);
      float fade = (1.0 - t) * (1.0 - t);
      float bend = shape.w * radius * 4.0 * t * fade;
      vec2 direction = rotate(offset / dist, lensBend[i].y * fade);
      result += (direction * (dist + bend) - offset) / scale;
    }
    return clamp(result, 0.0, 1.0);
  }

  float edgeDistance(vec2 uv) {
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
    return length(p) / length(vec2(0.5 * aspect, 0.5));
  }

  float halftoneDot(float radius, out vec2 cellUv) {
    float cell = halftoneSize * pixelRatio;
    float angle = radians(halftoneAngle);
    vec2 p = rotate(gl_FragCoord.xy, angle) / cell;
    vec2 center = floor(p) + 0.5;
    cellUv = rotate(center * cell, -angle) / resolution;
    float edge = 1.0 / cell;
    return 1.0 - smoothstep(radius - edge, radius + edge, length(p - center));
  }

  vec3 linearToSRGB(vec3 c) {
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
  }

  void main() {
    vec2 uv = lensUv(vUv);
    vec3 color = texture2D(tDiffuse, uv).rgb;
    bool isBackground = texture2D(tDepth, uv).x >= 0.99999;

    if (!isBackground) color = ACESFilmicToneMapping(color);

    vec2 cellUv;
    if (isBackground) {
      float vignette = smoothstep(start, end, edgeDistance(vUv));
      color *= 1.0 - strength * vignette;

      halftoneDot(0.0, cellUv);
      float tone = smoothstep(start, end, edgeDistance(cellUv));
      float radius = mix(halftoneMin, halftoneMax, sqrt(tone));
      color *= 1.0 - halftoneStrength * halftoneDot(radius, cellUv);
    } else if (halftoneScene > 0.0) {
      halftoneDot(0.0, cellUv);
      vec3 cellColor = ACESFilmicToneMapping(texture2D(tDiffuse, cellUv).rgb);
      float light = dot(linearToSRGB(cellColor), vec3(0.299, 0.587, 0.114));
      float radius = halftoneMax * sqrt(1.0 - light);
      color *= 1.0 - halftoneScene * halftoneStrength * halftoneDot(radius, cellUv);
    }

    gl_FragColor = vec4(linearToSRGB(color), 1.0);
  }
`;

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export default class PostProcess {
  constructor(renderer) {
    this.renderer = renderer;
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: 4,
      depthTexture: new THREE.DepthTexture(1, 1),
    });
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.target.texture },
        tDepth: { value: this.target.depthTexture },
        toneMappingExposure: { value: 1 },
        aspect: { value: 1 },
        resolution: { value: new THREE.Vector2(1, 1) },
        pixelRatio: { value: 1 },
        lensCount: { value: 0 },
        lensShape: { value: Array.from({ length: MAX_LENSES }, () => new THREE.Vector4()) },
        lensBend: { value: Array.from({ length: MAX_LENSES }, () => new THREE.Vector2()) },
        ...Object.fromEntries(
          Object.entries({ ...VIGNETTE, ...HALFTONE }).map(([k, v]) => [
            k,
            { value: v },
          ]),
        ),
      },
      vertexShader,
      fragmentShader,
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
    this.lensCenter = new THREE.Vector3();
    this.lensEdge = new THREE.Vector3();
    this.cameraRight = new THREE.Vector3();
  }

  updateLenses(camera) {
    const { uniforms } = this.material;
    const aspect = uniforms.aspect.value;
    camera.updateMatrixWorld();
    this.cameraRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    let count = 0;
    for (const lens of lenses) {
      if (count >= MAX_LENSES) break;
      if (lens.radius <= 0 || lens.strength === 0 && lens.swirl === 0) continue;
      const center = this.lensCenter.copy(lens.position).project(camera);
      if (center.z > 1) continue;
      const edge = this.lensEdge.copy(lens.position).addScaledVector(this.cameraRight, lens.radius).project(camera);
      const radius = Math.hypot((edge.x - center.x) * 0.5 * aspect, (edge.y - center.y) * 0.5);
      uniforms.lensShape.value[count].set(center.x * 0.5 + 0.5, center.y * 0.5 + 0.5, radius, lens.strength);
      uniforms.lensBend.value[count].set(Math.max(lens.reach, 1.01), lens.swirl);
      count++;
    }
    uniforms.lensCount.value = count;
  }

  setSize(width, height) {
    const ratio = this.renderer.getPixelRatio();
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    this.target.setSize(pixelWidth, pixelHeight);
    const { uniforms } = this.material;
    uniforms.aspect.value = width / height;
    uniforms.resolution.value.set(pixelWidth, pixelHeight);
    uniforms.pixelRatio.value = ratio;
  }

  render(scene, camera) {
    const { renderer } = this;
    this.material.uniforms.toneMappingExposure.value =
      renderer.toneMappingExposure;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    this.updateLenses(camera);
    this.quad.render(renderer);
  }

  dispose() {
    this.target.depthTexture.dispose();
    this.target.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}
