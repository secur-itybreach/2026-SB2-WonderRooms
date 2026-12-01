import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export default class MountainModel {
  constructor({ file, width = 5.6, x = 0, z = 0 }) {
    this.group = new THREE.Group();
    this.group.position.set(x, 0, z);
    this.disposed = false;

    new GLTFLoader().load(file, (gltf) => {
      const model = gltf.scene;

      // Le modèle est en mètres (6 × 6 km) : on le ramène à `width` unités de large,
      // centré sur la dalle et posé à y = 0, en gardant les proportions réelles.
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const scale = width / Math.max(size.x, size.z);
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

      model.traverse((child) => {
        if (!child.isMesh) return;
        child.castShadow = true;
        child.receiveShadow = true;
      });
      this.group.add(model);

      if (this.disposed) this.dispose();
    });
  }

  dispose() {
    this.disposed = true;
    this.group.traverse((child) => {
      if (!child.isMesh) return;
      child.geometry.dispose();
      child.material.dispose();
    });
    this.group.removeFromParent();
  }
}
