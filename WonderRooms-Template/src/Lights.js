import * as THREE from "three";

export default class Lights {
  constructor() {
    const ambient = new THREE.HemisphereLight("#fff5e8", "#7e94aa", 1.7);
    const sunlight = new THREE.DirectionalLight("#ffe9cf", 1.8);
    sunlight.position.set(-6, 14, 10);
    sunlight.castShadow = true;
    sunlight.shadow.mapSize.set(2048, 2048);
    sunlight.shadow.camera.left = -8;
    sunlight.shadow.camera.right = 8;
    sunlight.shadow.camera.top = 8;
    sunlight.shadow.camera.bottom = -8;
    sunlight.shadow.radius = 4;
    sunlight.shadow.intensity = 0.45;
    this.sunlight = sunlight;
    this.group = new THREE.Group();
    this.group.add(ambient, sunlight);
  }

  dispose() {
    this.group.removeFromParent();
    this.sunlight.dispose();
  }
}
