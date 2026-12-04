import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import PostProcess from "./PostProcess.js";

export default class Stage {
  constructor(background) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(background);
    document.documentElement.style.backgroundColor = background;
    document.body.style.backgroundColor = background;
    this.camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 100);
    this.camera.position.set(12, 13.5, 12);
    this.camera.lookAt(0, 0, 0);
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.localClippingEnabled = true;
    document.body.appendChild(this.renderer.domElement);
    this.post = new PostProcess(this.renderer);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableRotate = false;
    this.controls.enablePan = false;
    this.controls.enableZoom = true;
    this.controls.minZoom = 0.6;
    this.controls.maxZoom = 3;
    this.controls.zoomSpeed = 0.8;
    this.controls.update();
    this.onResize = () => this.resize();
    window.addEventListener("resize", this.onResize);
    this.resize();
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const aspect = width / height;
    const halfHeight = 7.6 / Math.min(aspect, 1);
    this.camera.left = -halfHeight * aspect;
    this.camera.right = halfHeight * aspect;
    this.camera.top = halfHeight;
    this.camera.bottom = -halfHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.post.setSize(width, height);
  }

  start(update) {
    this.renderer.setAnimationLoop((time) => {
      const delta = (time - (this.lastTime ?? time)) / 1000;
      this.lastTime = time;
      update(Math.min(Math.max(delta, 0), 0.05));
    });
  }

  render(scene) {
    this.controls.update();
    this.post.render(scene, this.camera);
  }

  dispose() {
    window.removeEventListener("resize", this.onResize);
    this.renderer.setAnimationLoop(null);
    this.controls.dispose();
    this.post.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
