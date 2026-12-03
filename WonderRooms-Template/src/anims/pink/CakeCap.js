import * as THREE from "three";
import { drawCakeCrumb } from "./CakeSideMaterial.js";

const RIM = 0.04;
const SLOPE_STEP = 0.01;
const MIN_SLOPE = 0.12;

export default class CakeCap {
  constructor({ xMin, xMax, zMin, zMax }, heightAt, cutY, steps) {
    const positions = [];
    const uvs = [];
    const reaches = [];
    const indices = [];
    const fullIndices = [];
    const stride = steps + 1;
    const above = [];
    for (let row = 0; row <= steps; row++) {
      for (let column = 0; column <= steps; column++) {
        const u = column / steps;
        const v = row / steps;
        const x = THREE.MathUtils.lerp(xMin, xMax, u);
        const z = THREE.MathUtils.lerp(zMin, zMax, v);
        const height = heightAt(x, z);
        const slope = Math.hypot(
          heightAt(x + SLOPE_STEP, z) - heightAt(x - SLOPE_STEP, z),
          heightAt(x, z + SLOPE_STEP) - heightAt(x, z - SLOPE_STEP),
        ) / (2 * SLOPE_STEP);
        positions.push(x, cutY, z);
        uvs.push(u * (xMax - xMin), v * (zMax - zMin));
        above.push(height - cutY);
        reaches.push((height - cutY) / Math.max(slope, MIN_SLOPE));
      }
    }
    for (let row = 0; row < steps; row++) {
      for (let column = 0; column < steps; column++) {
        const a = row * stride + column;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        fullIndices.push(a, c, b, b, c, d);
        if (Math.max(above[a], above[b], above[c], above[d]) > 0) indices.push(a, c, b, b, c, d);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute("reach", new THREE.Float32BufferAttribute(reaches, 1));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const baseGeometry = geometry.clone();
    baseGeometry.setIndex(fullIndices);
    baseGeometry.computeVertexNormals();
    const underside = geometry.clone();
    underside.setIndex(indices.slice().reverse());
    underside.computeVertexNormals();
    geometry.dispose();

    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    drawCakeCrumb(canvas);
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.wrapS = THREE.RepeatWrapping;
    this.texture.wrapT = THREE.RepeatWrapping;
    this.texture.repeat.set(0.45, 0.45);
    this.texture.anisotropy = 4;
    this.material = new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.85 });
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.cakeRim = { value: RIM };
      shader.uniforms.cakeIcing = { value: new THREE.Color(0xff8fc2) };
      shader.vertexShader = `attribute float reach;
varying float cakeReach;
${shader.vertexShader}`.replace("#include <begin_vertex>", "#include <begin_vertex>\ncakeReach = reach;");
      shader.fragmentShader = `varying float cakeReach;
uniform float cakeRim;
uniform vec3 cakeIcing;
${shader.fragmentShader}`
        .replace("#include <map_fragment>", `
        if (cakeReach < 0.0) discard;
        #include <map_fragment>
        float cakeEdge = max(fwidth(cakeReach), 1e-4);
        float cakeIcingBand = 1.0 - smoothstep(cakeRim - cakeEdge, cakeRim + cakeEdge, cakeReach);
        diffuseColor.rgb = mix(diffuseColor.rgb, cakeIcing, cakeIcingBand);
        `)
        .replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.3, cakeIcingBand);
        `);
    };

    this.baseMaterial = new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.85 });
    this.top = new THREE.Mesh(baseGeometry, this.baseMaterial);
    this.top.name = "CakeCap";
    this.top.receiveShadow = true;
    this.underside = new THREE.Mesh(underside, this.material);
    this.underside.name = "CakeUnderside";
    this.underside.receiveShadow = true;
  }

  dispose() {
    for (const mesh of [this.top, this.underside]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.texture.dispose();
    this.material.dispose();
    this.baseMaterial.dispose();
  }
}
