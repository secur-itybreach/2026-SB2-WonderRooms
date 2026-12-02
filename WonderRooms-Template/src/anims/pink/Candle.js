import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// --- RÉGLAGES ---
const MODEL_URL = new URL("./asset/candle.glb", import.meta.url).href;
const CANDLE_HEIGHT = 0.75; // hauteur de la bougie (même unité que l'ancienne cerise ≈ 0.65)
const FLAME = true; // false = pas de flamme
const FLAME_COLOR = 0xffb347;
const FLAME_SIZE = 0.07; // largeur de la flamme
const FLAME_HEIGHT = 0.16; // hauteur de la flamme
const FLAME_GAP = 0.015; // petit espace entre le haut de la bougie et la flamme (la mèche)

function disposeObject(root) {
  root.traverse((object) => {
    object.geometry?.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material) continue;
      for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
      material.dispose();
    }
  });
}

// le modèle n'est chargé qu'une fois
let modelPromise;
function loadModel() {
  modelPromise ??= new GLTFLoader().loadAsync(MODEL_URL).then((gltf) => gltf.scene);
  return modelPromise;
}

export default class Candle {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = "Candle";
    this.time = Math.random() * 10;

    // flamme : une goutte lumineuse (sphère étirée vers le haut)
    if (FLAME) {
      const geometry = new THREE.SphereGeometry(0.5, 16, 12);
      const position = geometry.attributes.position;
      for (let index = 0; index < position.count; index++) {
        const y = position.getY(index);
        const pinch = y > 0 ? 1 - y * 1.4 : 1; // pointue en haut
        position.setX(index, position.getX(index) * pinch);
        position.setZ(index, position.getZ(index) * pinch);
      }
      geometry.translate(0, 0.5, 0);
      this.flame = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({ color: FLAME_COLOR, toneMapped: false }),
      );
      this.flame.scale.set(FLAME_SIZE, FLAME_HEIGHT, FLAME_SIZE);
      this.flame.position.y = CANDLE_HEIGHT + FLAME_GAP;
      this.group.add(this.flame);
    }

    loadModel().then((scene) => {
      if (this.disposed) return;
      const model = scene.clone();
      // les matériaux sont copiés pour ne pas être libérés deux fois
      model.traverse((object) => {
        if (!object.isMesh) return;
        object.material = object.material.clone();
        object.castShadow = true;
        object.receiveShadow = true;
      });
      // même hauteur que prévu, posée sur y = 0, centrée
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const scale = CANDLE_HEIGHT / size.y;
      const holder = new THREE.Group();
      holder.add(model);
      holder.scale.setScalar(scale);
      holder.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      this.group.add(holder);
    });
  }

  // fait vaciller la flamme
  update(delta) {
    if (!this.flame) return;
    this.time += delta;
    const t = this.time;
    const flicker = 1 + 0.12 * Math.sin(t * 17) * Math.sin(t * 5.3) + 0.06 * Math.sin(t * 31);
    this.flame.scale.set(FLAME_SIZE * (2 - flicker) ** 0.5, FLAME_HEIGHT * flicker, FLAME_SIZE * (2 - flicker) ** 0.5);
    this.flame.rotation.z = 0.08 * Math.sin(t * 3.1) * Math.sin(t * 1.7);
  }

  dispose() {
    this.disposed = true;
    this.group.removeFromParent();
    // la géométrie du modèle est partagée : on ne libère que la flamme et les matériaux copiés
    this.group.traverse((object) => {
      if (!object.isMesh) return;
      if (object === this.flame) return;
      object.material.dispose();
    });
    if (this.flame) disposeObject(this.flame);
  }
}
