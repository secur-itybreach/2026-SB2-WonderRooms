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

function bladeGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(-0.44, 0.35, -0.48, 1.1);
  shape.lineTo(-0.48, 2.6);
  shape.lineTo(0.06, 2.6);
  shape.lineTo(0.06, 1.6);
  shape.quadraticCurveTo(0.06, 0.6, 0, 0);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.02,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 16,
  });
  const position = geometry.attributes.position;
  const tip = new THREE.Vector3(0, Infinity, 0);
  const vertex = new THREE.Vector3();
  for (let index = 0; index < position.count; index++) {
    vertex.fromBufferAttribute(position, index);
    if (vertex.y < tip.y) tip.copy(vertex);
  }
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  geometry.translate(-tip.x, -tip.y, -(min.z + max.z) / 2);
  return geometry;
}

export default class Knife {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = "Knife";

    const steel = new THREE.MeshStandardMaterial({ color: 0xd9dee4, metalness: 0.9, roughness: 0.22 });
    const blade = new THREE.Mesh(bladeGeometry(), steel);

    const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.1), steel);
    bolster.position.set(-0.21, 2.64, 0);

    const handleGeometry = new THREE.CapsuleGeometry(0.1, 1.0, 4, 16);
    handleGeometry.scale(1, 1, 0.55);
    const handle = new THREE.Mesh(
      handleGeometry,
      new THREE.MeshStandardMaterial({ color: 0x3b2417, roughness: 0.7 }),
    );
    handle.position.set(-0.21, 3.28, 0);

    const rivetGeometry = new THREE.CylinderGeometry(0.025, 0.025, 0.12, 12);
    rivetGeometry.rotateX(Math.PI / 2);
    const rivets = [2.95, 3.28, 3.61].map((y) => {
      const rivet = new THREE.Mesh(rivetGeometry, steel);
      rivet.position.set(-0.21, y, 0);
      return rivet;
    });

    for (const mesh of [blade, bolster, handle, ...rivets]) mesh.castShadow = true;
    this.group.add(blade, bolster, handle, ...rivets);
  }

  dispose() {
    this.group.removeFromParent();
    disposeObject(this.group);
  }
}
