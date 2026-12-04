import * as THREE from "three";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";

const FILL_COLOR = "#ffe9cf";
const FILL_INTENSITY = 2.5;
const FILL_WIDTH = 6.6;
const FILL_HEIGHT = 0.6;
const FILL_POSITION = [6.6, 0.4, -0.2];
const FILL_TARGET = [5.2, -0.4, -0.2];

export function createSideFill() {
  RectAreaLightUniformsLib.init();
  const fill = new THREE.RectAreaLight(FILL_COLOR, FILL_INTENSITY, FILL_WIDTH, FILL_HEIGHT);
  fill.position.set(...FILL_POSITION);
  fill.lookAt(...FILL_TARGET);
  return fill;
}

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
    const fill = createSideFill();
    this.sunlight = sunlight;
    this.fill = fill;
    this.group = new THREE.Group();
    this.group.add(ambient, sunlight, fill);
  }

  dispose() {
    this.group.removeFromParent();
    this.sunlight.dispose();
    this.fill.dispose();
  }
}
