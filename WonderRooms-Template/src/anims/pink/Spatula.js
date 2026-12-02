import * as THREE from "three";

const BASE_WIDTH = 1.6;
const BASE_LENGTH = 2.2;
const THICKNESS = 0.03;
const RIM = 0.035;

function bladeOutline(width, length, inset = 0) {
  const halfBack = width / 2 - inset;
  const halfFront = width * 0.36 - inset;
  const back = -length / 2 + inset;
  const shoulder = length * 0.22;
  const tip = length / 2 - inset;
  const shape = new THREE.Shape();
  shape.moveTo(-halfBack, back);
  shape.lineTo(halfBack, back);
  shape.lineTo(halfFront, shoulder);
  shape.quadraticCurveTo(halfFront * 0.9, tip, 0, tip);
  shape.quadraticCurveTo(-halfFront * 0.9, tip, -halfFront, shoulder);
  shape.closePath();
  return shape;
}

function flatExtrude(shape, depth) {
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 16 });
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, depth, 0);
  return geometry;
}

function disposeObject(root) {
  root.traverse((object) => {
    object.geometry?.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) material?.dispose();
  });
}

export default class Spatula {
  constructor({ bladeWidth = BASE_WIDTH, bladeLength = BASE_LENGTH } = {}) {
    this.group = new THREE.Group();
    this.group.name = "Spatula";

    const steel = new THREE.MeshStandardMaterial({ color: 0xdfe3e8, metalness: 0.85, roughness: 0.25 });
    const grip = new THREE.MeshStandardMaterial({ color: 0x2c2f38, roughness: 0.6 });

    this.blade = new THREE.Group();
    const plate = new THREE.Mesh(flatExtrude(bladeOutline(BASE_WIDTH, BASE_LENGTH), THICKNESS), steel);
    const rimShape = bladeOutline(BASE_WIDTH, BASE_LENGTH);
    rimShape.holes.push(bladeOutline(BASE_WIDTH, BASE_LENGTH, RIM));
    const rim = new THREE.Mesh(flatExtrude(rimShape, THICKNESS), steel);
    rim.position.y = THICKNESS;
    this.blade.add(plate, rim);

    this.handle = new THREE.Group();
    const neckLength = 0.55;
    const neckGeometry = new THREE.BoxGeometry(0.16, THICKNESS * 1.5, neckLength);
    neckGeometry.translate(0, 0, -neckLength / 2);
    const neck = new THREE.Mesh(neckGeometry, steel);
    neck.rotation.x = 0.45;

    const handleLength = 1.5;
    const handleGeometry = new THREE.CapsuleGeometry(0.09, handleLength, 4, 16);
    handleGeometry.scale(1, 1, 0.6);
    handleGeometry.rotateX(Math.PI / 2);
    handleGeometry.translate(0, 0, -handleLength / 2 - 0.05);
    const handle = new THREE.Mesh(handleGeometry, grip);
    handle.position.set(0, Math.sin(0.45) * neckLength, -Math.cos(0.45) * neckLength);
    handle.rotation.x = 0.18;
    this.handle.add(neck, handle);

    for (const mesh of [plate, rim, neck, handle]) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    this.group.add(this.blade, this.handle);
    this.setSize(bladeWidth, bladeLength);
  }

  setSize(width, length) {
    const safeWidth = Math.max(width, 0.0001);
    const safeLength = Math.max(length, 0.0001);
    this.blade.scale.set(safeWidth / BASE_WIDTH, 1, safeLength / BASE_LENGTH);
    this.handle.position.set(0, THICKNESS, -safeLength / 2 + 0.02);
    this.width = safeWidth;
    this.length = safeLength;
  }

  dispose() {
    this.group.removeFromParent();
    disposeObject(this.group);
  }
}
