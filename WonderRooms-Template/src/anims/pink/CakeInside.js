import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const MODEL_URL = new URL("./asset/cake.glb", import.meta.url).href;
const BLENDER_SCALE = 1000;
const FLAT = 1e-4;

let modelPromise;
let modelScene;

function thinnestAxis(box) {
  const size = box.getSize(new THREE.Vector3());
  return [0, 1, 2].reduce((best, axis) => (size.getComponent(axis) < size.getComponent(best) ? axis : best));
}

function fitToBox(geometry, source, target) {
  const position = geometry.attributes.position;
  for (let index = 0; index < position.count; index++) {
    for (let axis = 0; axis < 3; axis++) {
      const min = source.min.getComponent(axis);
      const span = source.max.getComponent(axis) - min;
      const t = span > FLAT ? (position.getComponent(index, axis) - min) / span : 0;
      position.setComponent(index, axis, THREE.MathUtils.lerp(target.min.getComponent(axis), target.max.getComponent(axis), t));
    }
  }
  position.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export default class CakeInside {
  static load() {
    modelPromise ??= new GLTFLoader().loadAsync(MODEL_URL).then((gltf) => {
      modelScene = gltf.scene;
    });
    return modelPromise;
  }

  constructor(sourceMatrix) {
    if (!modelScene) throw new Error("CakeInside: call CakeInside.load() first");
    const toMountain = sourceMatrix.clone().scale(new THREE.Vector3().setScalar(BLENDER_SCALE));
    modelScene.updateMatrixWorld(true);
    this.templates = [];
    modelScene.traverse((object) => {
      if (!object.isMesh) return;
      const geometry = object.geometry.clone()
        .applyMatrix4(new THREE.Matrix4().multiplyMatrices(toMountain, object.matrixWorld));
      geometry.computeBoundingBox();
      this.templates.push({ geometry, axis: thinnestAxis(geometry.boundingBox), material: object.material.clone() });
    });
  }

  side(from, to) {
    const template = this.templates.find(({ axis }) => axis === (from.x === to.x ? 0 : 2));
    const { min, max } = template.geometry.boundingBox;
    const mesh = this.create(template, new THREE.Box3(
      new THREE.Vector3(Math.min(from.x, to.x), min.y, Math.min(from.z, to.z)),
      new THREE.Vector3(Math.max(from.x, to.x), max.y, Math.max(from.z, to.z)),
    ));
    mesh.castShadow = true;
    return mesh;
  }

  bottom({ xMin, xMax, zMin, zMax }, y) {
    const template = this.templates.find(({ axis }) => axis === 1);
    return this.create(template, new THREE.Box3(new THREE.Vector3(xMin, y, zMin), new THREE.Vector3(xMax, y, zMax)));
  }

  create({ geometry, material }, target) {
    const mesh = new THREE.Mesh(fitToBox(geometry.clone(), geometry.boundingBox, target), material);
    mesh.name = "CakeInside";
    mesh.receiveShadow = true;
    return mesh;
  }

  dispose() {
    for (const { geometry, material } of this.templates) {
      geometry.dispose();
      material.dispose();
    }
    this.templates = [];
  }
}
