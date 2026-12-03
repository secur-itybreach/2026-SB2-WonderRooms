import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Exported from Blender in the same space as the table: add `group` to the table's group.
// Placeholder colours until the baked image textures are ready.
const buttons = {
  BlackWhite: "#1f1f1f",
  Blue: "#2f6fe0",
  Green: "#3bb54a",
  Orange: "#f08a24",
  Pink: "#f07ab8",
  Red: "#e0352b",
};

export default class ButtonModels {
  constructor({ roughness = 0.6 } = {}) {
    this.group = new THREE.Group();
    this.disposed = false;
    this.meshes = {};
    const loader = new GLTFLoader();
    this.ready = Promise.all(
      Object.entries(buttons).map(([name, color]) => this.load(loader, name, color, roughness)),
    );
  }

  async load(loader, name, color, roughness) {
    const file = new URL(`./3D_Models/Buttons/Button_${name}.glb`, import.meta.url).href;
    const { scene } = await loader.loadAsync(file);
    const material = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
    scene.traverse((child) => {
      if (!child.isMesh) return;
      [child.material].flat().forEach((original) => original.dispose());
      child.material = material;
      child.castShadow = true;
      child.receiveShadow = true;
    });
    if (this.disposed) return disposeMeshes(scene);
    scene.name = `Button_${name}`;
    this.meshes[name] = scene;
    this.group.add(scene);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    disposeMeshes(this.group);
    this.group.clear();
    this.group.removeFromParent();
  }
}

function disposeMeshes(group) {
  const resources = new Set();
  group.traverse((child) => {
    if (!child.isMesh) return;
    resources.add(child.geometry);
    resources.add(child.material);
  });
  for (const resource of resources) resource.dispose();
}
