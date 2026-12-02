import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { blackMaterial, metalMaterial } from "./Materials.js";

// --- RÉGLAGES ---
const MODEL_URL = new URL("./asset/knife.glb", import.meta.url).href;
const KNIFE_LENGTH = 3.9; // longueur totale pointe → bout du manche (même taille que l'ancien couteau)
const LEAN = -0.3; // le manche penche vers l'avant (sens de la coupe), la pointe traîne derrière, plus bas

// Dans knife.glb : la pointe est vers +z, le tranchant (bas de la lame, en V) vers -y,
// le dos de la lame et le manche vers +y.
// Dans l'animation : la pointe est en bas (-y) et le couteau avance vers +x pendant la coupe.
// Le tranchant regarde donc vers +x (dans le sens du mouvement), le dos vers -x.
const ORIENTATION = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 0, 1), // x du modèle (épaisseur de la lame)
    new THREE.Vector3(-1, 0, 0), // y du modèle (dos de la lame) → vers l'arrière, donc le tranchant vers l'avant
    new THREE.Vector3(0, -1, 0), // z du modèle (pointe) → vers le bas
  ),
);

let modelPromise;
let modelScene;

export default class Knife {
  // à attendre avant de créer un couteau
  static load() {
    modelPromise ??= new GLTFLoader().loadAsync(MODEL_URL).then((gltf) => {
      modelScene = gltf.scene;
    });
    return modelPromise;
  }

  constructor() {
    if (!modelScene) throw new Error("Knife : appeler Knife.load() avant");
    this.group = new THREE.Group();
    this.group.name = "Knife";

    const model = modelScene.clone();
    // boîte du modèle entier (pour le grain du noir, comme les coordonnées "Generated" de Blender)
    const bounds = new THREE.Box3();
    model.traverse((object) => {
      if (!object.isMesh) return;
      object.geometry.computeBoundingBox();
      bounds.union(object.geometry.boundingBox);
    });
    model.traverse((object) => {
      if (!object.isMesh) return;
      const isHandle = object.material.name.startsWith("handle");
      object.material = isHandle ? blackMaterial(bounds) : metalMaterial();
      object.userData.handle = isHandle;
      object.castShadow = true;
    });

    // tourne le modèle, puis met la pointe sur l'origine (0, 0, 0)
    const oriented = new THREE.Group();
    oriented.quaternion.copy(ORIENTATION);
    oriented.add(model);
    const holder = new THREE.Group();
    holder.add(oriented);
    holder.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(holder);
    const scale = KNIFE_LENGTH / (box.max.y - box.min.y);
    const tip = tipPoint(holder, box.min.y, (box.max.y - box.min.y) * 0.002);
    oriented.position.set(-tip.x, -tip.y, -tip.z);
    holder.scale.setScalar(scale);

    // épaisseur du manche (pour donner la même à la spatule)
    holder.updateMatrixWorld(true);
    const handleBox = new THREE.Box3();
    holder.traverse((object) => {
      if (object.isMesh && object.userData.handle) handleBox.expandByObject(object);
    });
    const handleSize = handleBox.getSize(new THREE.Vector3());
    this.handleWidth = Math.max(handleSize.x, handleSize.z); // dans les unités du couteau, avant group.scale

    const lean = new THREE.Group();
    lean.rotation.z = LEAN;
    lean.add(holder);
    this.group.add(lean);
  }

  dispose() {
    this.group.removeFromParent();
    // la géométrie est partagée entre les couteaux : on ne libère que les matériaux
    this.group.traverse((object) => {
      if (object.isMesh) object.material.dispose();
    });
  }
}

// milieu des sommets tout en bas (le bout de la pointe)
function tipPoint(root, minY, tolerance) {
  const tip = new THREE.Vector3();
  const vertex = new THREE.Vector3();
  let count = 0;
  root.traverse((object) => {
    if (!object.isMesh) return;
    const position = object.geometry.attributes.position;
    for (let index = 0; index < position.count; index++) {
      vertex.fromBufferAttribute(position, index).applyMatrix4(object.matrixWorld);
      if (vertex.y > minY + tolerance) continue;
      tip.add(vertex);
      count++;
    }
  });
  return count ? tip.divideScalar(count) : tip.set(0, minY, 0);
}
