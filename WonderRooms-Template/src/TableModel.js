import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import TableLight from "./TableLight.js";

const defaultFile = new URL("./3D_Models/NewLighting/FullRedTableFinal.glb", import.meta.url).href;
const defaultScale = 7.6 / 7770.48 * 1000;
const defaultRotation = -Math.PI / 2;
const mountainBaseOffset = 0.2;
const FALLBACK_COLOR = 0x14161b;
const metallicParts = /^(RedTable|LED_PLATE(?:-[2-4])?|DiagonalPannel[1-4]|Corner[1-3]|Screw[1-8])$/;

const textureFiles = import.meta.glob("./3D_Models/NewLighting/Image_textures/Table/**/*.png", {
  eager: true,
  query: "?url",
  import: "default",
});
const textureUrls = new Map(Object.entries(textureFiles).map(([path, url]) => [
  normalizeName(path.split("/").pop().slice(0, -4)), url,
]));

export default class TableModel {
  constructor({
    file = defaultFile,
    lit = true,
    roughness = 0.75,
    scale = defaultScale,
    x = 0,
    y = mountainBaseOffset * scale,
    z = 0,
    rotation = defaultRotation,
  } = {}) {
    this.group = new THREE.Group();
    this.group.scale.setScalar(scale);
    this.group.position.set(x, y, z);
    this.group.rotation.y = rotation;
    this.tableLight = new TableLight(this.group);
    this.disposed = false;
    this.lit = lit;
    this.metallic = true;
    this.roughness = roughness;
    this.parts = new Map();
    this.materials = new Map();
    this.partMaterialOverrides = new Map();
    this.ready = this.load(file);
  }

  async load(file) {
    const { scene } = await new GLTFLoader().loadAsync(file);
    const meshes = [];
    const originals = new Set();
    scene.traverse((child) => {
      if (!child.isMesh) return;
      meshes.push(child);
      for (const material of [child.material].flat()) originals.add(material);
    });

    const maps = new Map();
    if (!this.disposed) {
      const urls = new Set(meshes.map((mesh) => textureUrls.get(normalizeName(mesh.name))));
      urls.delete(undefined);
      const loader = new THREE.TextureLoader();
      await Promise.all(Array.from(urls, async (url) => {
        const map = await loader.loadAsync(url).catch(() => null);
        if (!map) return;
        if (this.disposed) map.dispose();
        else maps.set(url, configureTexture(map));
      }));
    }

    for (const material of originals) material.dispose();
    if (this.disposed) {
      for (const geometry of new Set(meshes.map((mesh) => mesh.geometry))) geometry.dispose();
      for (const map of maps.values()) map.dispose();
      return;
    }

    const untextured = [];
    for (const mesh of meshes) {
      const map = maps.get(textureUrls.get(normalizeName(mesh.name))) ?? null;
      if (!map) untextured.push(mesh.name);
      if (!this.materials.has(map)) this.materials.set(map, this.createMaterials(map));
      const metallicMaterial = map && metallicParts.test(mesh.name)
        ? new THREE.MeshStandardMaterial({ map, metalness: 1.0, roughness: 0.5 })
        : null;
      if (metallicMaterial) {
        this.tableLight.applyTo(metallicMaterial);
        if (mesh.name === "RedTable") restoreButtonSideFinish(mesh.geometry, metallicMaterial, this.roughness);
      }
      this.parts.set(mesh.name, { mesh, map, metallicMaterial });
    }
    if (untextured.length) console.warn(`Untextured table meshes: ${untextured.join(", ")}`);

    this.group.add(scene);
    if (new URLSearchParams(window.location.search).has("uvdebug")) this.applyUvDebug();
    this.setLit(this.lit);
  }

  createMaterials(map) {
    const color = map ? 0xffffff : FALLBACK_COLOR;
    return {
      lit: new THREE.MeshStandardMaterial({ color, map, roughness: this.roughness, metalness: 0 }),
      unlit: new THREE.MeshBasicMaterial({ color, map, toneMapped: false }),
    };
  }

  getPart(name) {
    return this.parts.get(name)?.mesh ?? null;
  }

  setPartMaterials(name, materials) {
    const part = this.parts.get(name);
    if (!part) return;
    if (materials) this.partMaterialOverrides.set(name, materials);
    else this.partMaterialOverrides.delete(name);
    this.applyPartMaterial(name, part);
  }

  applyUvDebug() {
    this.gridMap = randomColorGridTexture();
    this.materials.set(this.gridMap, this.createMaterials(this.gridMap));
    this.showGrid = true;

    const panel = document.createElement("div");
    panel.style.cssText =
      "position:fixed;top:8px;left:8px;z-index:99999;background:rgba(0,0,0,.8);color:#fff;" +
      "font:12px monospace;padding:8px 10px;border-radius:6px;display:grid;gap:6px";
    panel.innerHTML = `
      <b>UV debug — table</b>
      <label>texture <select data-k="texture">
        <option value="grid">random UV grid</option>
        <option value="baked">baked textures</option>
      </select></label>
      <label><input type="checkbox" data-k="lit"> scene lighting (off = baked only)</label>`;
    this.debugLighting = panel.querySelector('[data-k="lit"]');
    panel.addEventListener("change", (event) => {
      if (event.target.dataset.k === "texture") this.showGrid = event.target.value === "grid";
      this.setLit(this.debugLighting.checked);
    });
    document.body.appendChild(panel);
    this.debugPanel = panel;
  }

  applyPartMaterial(name, { mesh, map, metallicMaterial }) {
    const activeMap = this.showGrid ? this.gridMap : map;
    const defaults = this.materials.get(activeMap);
    const overrides = this.partMaterialOverrides.get(name);
    const metal = this.metallic && !this.showGrid ? metallicMaterial : null;
    const material = this.lit ? overrides?.lit ?? metal ?? defaults.lit : overrides?.unlit ?? defaults.unlit;
    if (material.map !== activeMap) {
      material.map = activeMap;
      material.needsUpdate = true;
    }
    if (material.isMeshStandardMaterial && material !== metallicMaterial) this.tableLight.applyTo(material);
    mesh.material = material;
    mesh.castShadow = this.lit;
    mesh.receiveShadow = this.lit;
  }

  setLit(lit) {
    this.lit = lit;
    if (this.debugLighting) this.debugLighting.checked = lit;
    for (const [name, part] of this.parts) this.applyPartMaterial(name, part);
  }

  setMetallic(metallic) {
    this.metallic = metallic;
    this.setLit(this.lit);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    const geometries = new Set(Array.from(this.parts.values(), ({ mesh }) => mesh.geometry));
    for (const geometry of geometries) geometry.dispose();
    for (const { metallicMaterial } of this.parts.values()) metallicMaterial?.dispose();
    for (const [map, { lit, unlit }] of this.materials) {
      lit.dispose();
      unlit.dispose();
      map?.dispose();
    }
    this.parts.clear();
    this.materials.clear();
    this.partMaterialOverrides.clear();
    this.debugPanel?.remove();
    this.group.clear();
    this.group.removeFromParent();
  }
}

function restoreButtonSideFinish(geometry, material, roughness) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const { position, normal } = geometry.attributes;
  const weight = new Float32Array(position.count);
  const sideX = max.x - (max.x - min.x) * 0.02;
  const sideZ = min.z + (max.z - min.z) * 0.02;
  for (let i = 0; i < position.count; i++) {
    const alongX = position.getX(i) > sideX ? normal.getX(i) : 0;
    const alongZ = position.getZ(i) < sideZ ? -normal.getZ(i) : 0;
    weight[i] = THREE.MathUtils.smoothstep(Math.max(alongX, alongZ), 0.5, 0.9);
  }
  geometry.setAttribute("buttonSideWeight", new THREE.BufferAttribute(weight, 1));
  const compileLighting = material.onBeforeCompile;
  material.onBeforeCompile = (shader) => {
    compileLighting(shader);
    shader.vertexShader = "attribute float buttonSideWeight;\nvarying float vButtonSide;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvButtonSide = buttonSideWeight;");
    shader.uniforms.buttonSideRoughness = { value: roughness };
    shader.fragmentShader = "varying float vButtonSide;\nuniform float buttonSideRoughness;\n" +
      shader.fragmentShader.replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
        metalnessFactor *= 1.0 - vButtonSide;
        roughnessFactor = mix(roughnessFactor, buttonSideRoughness, vButtonSide);`);
  };
}

function normalizeName(name) {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function configureTexture(map) {
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = false;
  map.channel = 0;
  map.anisotropy = 8;
  return map;
}

function randomColorGridTexture(cells = 16, size = 1024) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  const step = size / cells;
  ctx.font = `${Math.floor(step * 0.3)}px monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      ctx.fillStyle = `hsl(${Math.random() * 360}, ${60 + Math.random() * 40}%, ${40 + Math.random() * 30}%)`;
      ctx.fillRect(x * step, y * step, step, step);
      ctx.fillStyle = "#000";
      ctx.fillText(`${x},${y}`, x * step + step / 2, y * step + step / 2);
    }
  }
  return configureTexture(new THREE.CanvasTexture(canvas));
}
