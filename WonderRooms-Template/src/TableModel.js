import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const defaultFile = new URL("./3D_Models/NewLighting/Table_Red_02.glb", import.meta.url).href;
const defaultTexture = new URL("./3D_Models/NewLighting/Image_textures/Combines_Table_Relit_Red.png", import.meta.url).href;
const defaultScale = 7.6 / 7770.48 * 1000;
const defaultRotation = -Math.PI / 2;
const mountainBaseOffset = 0.2;

export default class TableModel {
  constructor({
    file = defaultFile,
    texture = defaultTexture,
    uvChannel = 1,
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
    this.disposed = false;
    this.lit = lit;
    this.roughness = roughness;
    this.meshes = [];
    this.ready = this.load(file, texture, uvChannel);
  }

  async load(file, texture, uvChannel) {
    const { scene } = await new GLTFLoader().loadAsync(file);
    if (this.disposed) {
      disposeMeshes(scene);
      return;
    }

    this.group.add(scene);
    const map = await new THREE.TextureLoader().loadAsync(texture).catch(() => {
      if (!this.disposed) console.warn(`Could not load baked table texture at ${texture}`);
    });
    if (!map) return;
    if (this.disposed) {
      map.dispose();
      return;
    }

    this.texture = map;
    map.colorSpace = THREE.SRGBColorSpace;
    map.flipY = false;
    map.channel = uvChannel;
    map.anisotropy = 8;

    this.materials = {
      lit: new THREE.MeshStandardMaterial({ map, roughness: this.roughness, metalness: 0 }),
      baked: new THREE.MeshBasicMaterial({ map }),
    };
    const originals = new Set();
    scene.traverse((child) => {
      if (!child.isMesh) return;
      [child.material].flat().forEach((original) => originals.add(original));
      this.meshes.push(child);
    });
    this.setLit(this.lit);
    for (const original of originals) original.dispose();
  }

  setLit(lit) {
    this.lit = lit;
    if (!this.materials) return;
    const material = lit ? this.materials.lit : this.materials.baked;
    for (const mesh of this.meshes) {
      mesh.material = material;
      mesh.castShadow = lit;
      mesh.receiveShadow = lit;
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    disposeMeshes(this.group);
    if (this.materials) Object.values(this.materials).forEach((material) => material.dispose());
    this.texture?.dispose();
    this.group.clear();
    this.group.removeFromParent();
  }
}

function disposeMeshes(group) {
  const resources = new Set();
  group.traverse((child) => {
    if (!child.isMesh) return;
    resources.add(child.geometry);
    [child.material].flat().forEach((material) => resources.add(material));
  });
  for (const resource of resources) resource.dispose();
}
