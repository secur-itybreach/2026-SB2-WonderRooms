import * as THREE from "three";

const width = 16.7058;
const height = 9.22378;
const power = 1200;
const tableLightGain = 1;
const sideFillIntensity = 1.1;
const sideFills = [
  { position: [8, -2.6, 2.2], target: [5.5, -0.35, 2.2] },
  { position: [-2, -2.6, -7.2], target: [-2, -0.35, -4.74] },
];

export default class TableLight {
  constructor(tableGroup) {
    const blenderToThree = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    const emitter = new THREE.Object3D();
    emitter.name = "Main area light";
    emitter.position.set(0, -4.5042, 6.26938).applyQuaternion(blenderToThree);
    emitter.rotation.x = THREE.MathUtils.degToRad(66.7897);
    emitter.quaternion.premultiply(blenderToThree);
    const mainColor = new THREE.Color().setScalar(power * tableLightGain / (Math.PI * width * height));
    const lights = [areaLight(emitter, width, height, mainColor)];
    for (const { position, target } of sideFills) {
      const sideEmitter = new THREE.Object3D();
      sideEmitter.position.set(...position);
      const orientation = new THREE.Matrix4().lookAt(sideEmitter.position, new THREE.Vector3(...target), sideEmitter.up);
      sideEmitter.quaternion.setFromRotationMatrix(orientation);
      lights.push(areaLight(sideEmitter, 12, 3, new THREE.Color("#ffe9cf").multiplyScalar(sideFillIntensity)));
    }
    tableGroup.add(...lights.map(({ emitter }) => emitter));

    const viewMatrix = new THREE.Matrix4();
    this.update = (renderer, scene, camera) => {
      for (const { emitter, width, height, uniform } of lights) {
        viewMatrix.multiplyMatrices(camera.matrixWorldInverse, emitter.matrixWorld);
        uniform.position.setFromMatrixPosition(viewMatrix);
        uniform.halfWidth.setFromMatrixColumn(viewMatrix, 0).multiplyScalar(width / 2);
        uniform.halfHeight.setFromMatrixColumn(viewMatrix, 1).multiplyScalar(height / 2);
      }
    };
    this.compile = (shader) => {
      shader.uniforms.tableAreaLights = { value: lights.map(({ uniform }) => uniform) };
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_pars_begin>",
        `#include <lights_pars_begin>
#if NUM_RECT_AREA_LIGHTS > 0
uniform RectAreaLight tableAreaLights[${lights.length}];
#endif`,
      ).replace(
        "#include <lights_fragment_begin>",
        `#include <lights_fragment_begin>
#if NUM_RECT_AREA_LIGHTS > 0 && defined(RE_Direct_RectArea)
  for (int i = 0; i < ${lights.length}; i++) {
    RE_Direct_RectArea(tableAreaLights[i], geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  }
#endif`,
      );
    };
  }

  applyTo(material) {
    material.onBeforeCompile = this.compile;
    material.onBeforeRender = this.update;
  }
}

function areaLight(emitter, width, height, color) {
  return {
    emitter,
    width,
    height,
    uniform: {
      color,
      position: new THREE.Vector3(),
      halfWidth: new THREE.Vector3(),
      halfHeight: new THREE.Vector3(),
    },
  };
}
