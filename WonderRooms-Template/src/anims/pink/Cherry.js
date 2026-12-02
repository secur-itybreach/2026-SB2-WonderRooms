import * as THREE from "three";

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

export default class Cherry {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = "Cherry";

    const radius = 0.175;
    const fruit = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 32, 20),
      new THREE.MeshStandardMaterial({ color: 0xc8001e, roughness: 0.12, metalness: 0.05 }),
    );
    fruit.scale.y = 0.92;
    fruit.position.y = radius * 0.92;

    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, radius * 1.7, 0),
      new THREE.Vector3(0.02, 0.43, 0),
      new THREE.Vector3(0.07, 0.55, 0.01),
      new THREE.Vector3(0.14, 0.63, 0.03),
    ]);
    const stem = new THREE.Mesh(
      new THREE.TubeGeometry(stemCurve, 16, 0.012, 6, false),
      new THREE.MeshStandardMaterial({ color: 0x5a6b23, roughness: 0.8 }),
    );

    for (const mesh of [fruit, stem]) mesh.castShadow = true;
    this.group.add(fruit, stem);
  }

  dispose() {
    this.group.removeFromParent();
    disposeObject(this.group);
  }
}
