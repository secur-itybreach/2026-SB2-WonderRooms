import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { blackMaterial, metalMaterial, setGrainBounds } from "./Materials.js";

// --- RÉGLAGES ---
const MODEL_URL = new URL("./asset/spatule.glb", import.meta.url).href;
// épaisseur de la plaque : elle doit passer dans le petit espace entre la table et le gâteau,
// sinon elle rentre dedans et ça fait des petites pointes qui clignotent
export const PLATE_THICKNESS = 0.018;

// Dans spatule.glb comme dans l'animation : la plaque est à plat, le bout arrondi vers +z,
// le manche part vers -z en remontant. La plaque est mise à la taille de la part de gâteau,
// et amincie sans changer la forme du manche.

let modelPromise;
let parts; // [{ geometry, isHandle }] avec les positions finales du modèle
let plate; // mesures de la plaque dans le modèle

export default class Spatula {
  // à attendre avant de créer une spatule
  static load() {
    modelPromise ??= new GLTFLoader().loadAsync(MODEL_URL).then((gltf) => {
      gltf.scene.updateMatrixWorld(true);
      parts = [];
      gltf.scene.traverse((object) => {
        if (!object.isMesh) return;
        parts.push({
          geometry: object.geometry.clone().applyMatrix4(object.matrixWorld),
          isHandle: object.material.name.startsWith("handle"),
        });
      });
      plate = measurePlate(parts);
    });
    return modelPromise;
  }

  // handleWidth : largeur du manche (même unité que la plaque). Sans valeur, il grandit avec la plaque.
  constructor({ bladeWidth = 1.6, bladeLength = 2.2, handleWidth = null } = {}) {
    if (!parts) throw new Error("Spatula : appeler Spatula.load() avant");
    this.handleWidth = handleWidth;
    this.group = new THREE.Group();
    this.group.name = "Spatula";
    this.blade = new THREE.Group();
    this.group.add(this.blade);

    // chaque spatule a sa copie de la géométrie (amincie selon sa taille)
    this.meshes = parts.map(({ geometry, isHandle }) => {
      const mesh = new THREE.Mesh(geometry.clone(), isHandle ? blackMaterial() : metalMaterial());
      mesh.userData.source = geometry.attributes.position;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.blade.add(mesh);
      return mesh;
    });
    this.setSize(bladeWidth, bladeLength);
  }

  setSize(width, length) {
    const safeWidth = Math.max(width, 0.0001);
    const safeLength = Math.max(length, 0.0001);
    const scaleX = safeWidth / plate.width;
    const scaleZ = safeLength / plate.length;
    // le manche garde ses proportions : même échelle dans les 3 directions
    const handleScale = this.handleWidth
      ? this.handleWidth / plate.handleWidth
      : Math.sqrt(scaleX * scaleZ);

    // plaque : à la taille de la part, et fine (PLATE_THICKNESS)
    // manche (+ la tige) : accroché à l'arrière de la plaque, à sa propre taille
    const squash = PLATE_THICKNESS / (plate.top - plate.bottom);
    const anchorZ = (plate.back - plate.centerZ) * scaleZ;
    const margin = (plate.top - plate.bottom) * 0.01;
    for (const mesh of this.meshes) {
      const source = mesh.userData.source;
      const position = mesh.geometry.attributes.position;
      for (let index = 0; index < position.count; index++) {
        const x = source.getX(index);
        const y = source.getY(index);
        const z = source.getZ(index);
        const inPlate = y <= plate.top + margin && z >= plate.back - margin;
        if (inPlate) {
          position.setXYZ(index, (x - plate.centerX) * scaleX, (y - plate.bottom) * squash, (z - plate.centerZ) * scaleZ);
        } else {
          position.setXYZ(
            index,
            (x - plate.centerX) * handleScale,
            PLATE_THICKNESS + (y - plate.top) * handleScale,
            anchorZ + (z - plate.back) * handleScale,
          );
        }
      }
      position.needsUpdate = true;
      mesh.geometry.computeBoundingBox();
      mesh.geometry.computeBoundingSphere();
    }
    // grain du noir calé sur la nouvelle taille de la spatule
    const bounds = new THREE.Box3();
    for (const mesh of this.meshes) bounds.union(mesh.geometry.boundingBox);
    for (const mesh of this.meshes) setGrainBounds(mesh.material, bounds);
    this.width = safeWidth;
    this.length = safeLength;
  }

  dispose() {
    this.group.removeFromParent();
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}

// La plaque = la partie large du modèle (le manche est étroit).
function measurePlate(list) {
  const points = [];
  const handle = new THREE.Box3();
  for (const { geometry, isHandle } of list) {
    const position = geometry.attributes.position;
    for (let index = 0; index < position.count; index++) {
      const point = new THREE.Vector3().fromBufferAttribute(position, index);
      points.push(point);
      if (isHandle) handle.expandByPoint(point);
    }
  }
  const box = new THREE.Box3().setFromPoints(points);
  const halfWidth = (box.max.x - box.min.x) / 2;
  const centerX = (box.max.x + box.min.x) / 2;
  const wide = points.filter((point) => Math.abs(point.x - centerX) > halfWidth * 0.5);
  const plateBox = new THREE.Box3().setFromPoints(wide);
  return {
    width: plateBox.max.x - plateBox.min.x,
    length: plateBox.max.z - plateBox.min.z,
    centerX,
    centerZ: (plateBox.max.z + plateBox.min.z) / 2,
    bottom: box.min.y,
    top: plateBox.max.y,
    back: plateBox.min.z, // arrière de la plaque, là où la tige du manche commence
    handleWidth: handle.max.x - handle.min.x,
  };
}
