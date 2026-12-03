import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const PRESS_DEPTH_RATIO = 0.35;
const POSITION_DAMP = 30;
const GLOW_INTENSITY = 1.4;
const GLOW_DAMP = 12;
const HOVER_LIGHTNESS = 0.08;
const ROUGHNESS = 0.6;
const MOMENTARY_RELEASE_MS = 120;

export default class TableButton extends EventTarget {
  constructor({ name, parent, camera, domElement, mode = "momentary", color, glow = GLOW_INTENSITY }) {
    super();
    this.object = null;
    this.disposed = false;
    this.camera = camera;
    this.domElement = domElement;
    this.mode = mode;
    this.active = false;
    this.pressedPointer = null;
    this.pointerEvent = null;
    this.releaseAt = 0;
    this.lastUpdate = performance.now();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.hoverColor = new THREE.Color(color).offsetHSL(0, 0, HOVER_LIGHTNESS);
    this.normalColor = new THREE.Color(color);
    this.glow = glow;

    this.handlers = {
      pointermove: (event) => (this.pointerEvent = event),
      pointerdown: (event) => this.onPointerDown(event),
      pointerup: (event) => this.onPointerUp(event),
      pointerleave: () => this.reset(),
      pointercancel: () => this.reset(),
    };
    for (const [type, handler] of Object.entries(this.handlers)) {
      domElement.addEventListener(type, handler);
    }

    this.load(name, parent).catch((error) => {
      if (!this.disposed) console.error(`Could not load Button_${name}`, error);
    });
  }

  async load(name, parent) {
    const url = new URL(`./3D_Models/Buttons/Button_${name}.glb`, import.meta.url).href;
    const { scene } = await new GLTFLoader().loadAsync(url);
    const originalMaterials = new Set();
    const geometries = new Set();
    const meshes = [];
    scene.traverse((child) => {
      if (!child.isMesh) return;
      meshes.push(child);
      geometries.add(child.geometry);
      for (const material of [child.material].flat()) originalMaterials.add(material);
    });
    for (const material of originalMaterials) material.dispose();

    const textureUrl = new URL(
      `./3D_Models/NewLighting/Image_textures/Button/${name}Button.png`, import.meta.url,
    ).href;
    const map = await new THREE.TextureLoader().loadAsync(textureUrl).catch((error) => {
      if (!this.disposed) console.warn(`Could not load the baked texture for Button_${name}`, error);
      return null;
    });
    if (this.disposed) {
      map?.dispose();
      for (const geometry of geometries) geometry.dispose();
      return;
    }

    if (map) {
      map.colorSpace = THREE.SRGBColorSpace;
      map.flipY = false;
      map.anisotropy = 8;
    }
    this.material = new THREE.MeshStandardMaterial({
      color: this.normalColor,
      emissive: this.normalColor,
      emissiveIntensity: 0,
      roughness: ROUGHNESS,
      map,
    });
    if (map) {
      this.normalColor.setHex(0xffffff);
      this.hoverColor.copy(this.normalColor).multiplyScalar(1 + HOVER_LIGHTNESS);
      this.material.color.copy(this.normalColor);
    }
    this.geometries = geometries;
    scene.updateMatrixWorld(true);
    const sceneInverse = scene.matrixWorld.clone().invert();
    const bounds = new THREE.Box3();
    for (const mesh of meshes) {
      mesh.material = this.material;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.geometry.computeBoundingBox();
      const meshToScene = new THREE.Matrix4().multiplyMatrices(sceneInverse, mesh.matrixWorld);
      bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(meshToScene));
    }

    const size = bounds.getSize(new THREE.Vector3());
    const thickness = Math.min(size.x, size.y, size.z);
    const axis = size.x === thickness ? "x" : size.y === thickness ? "y" : "z";
    const center = bounds.getCenter(new THREE.Vector3()).applyMatrix4(scene.matrix);
    const direction = new THREE.Vector3();
    direction[axis] = 1;
    direction.applyMatrix3(new THREE.Matrix3().setFromMatrix4(scene.matrix));
    this.restPosition = scene.position.clone();
    this.pressedPosition = this.restPosition.clone().addScaledVector(
      direction, (center.dot(direction) > 0 ? -1 : 1) * thickness * PRESS_DEPTH_RATIO,
    );

    this.object = scene;
    parent.add(scene);
  }

  onPointerDown(event) {
    if (event.button === 0 && this.isHit(event)) {
      this.pointerEvent = event;
      this.pressedPointer = event.pointerId;
    }
  }

  onPointerUp(event) {
    if (event.button !== 0 || event.pointerId !== this.pressedPointer) return;
    this.pressedPointer = null;
    if (!this.isHit(event)) return;

    if (this.mode === "toggle") this.active = !this.active;
    else this.releaseAt = performance.now() + MOMENTARY_RELEASE_MS;
    this.dispatchEvent(new CustomEvent("button-click", {
      detail: { button: this, mode: this.mode, active: this.active },
    }));
  }

  reset() {
    this.pointerEvent = null;
    this.pressedPointer = null;
  }

  isHit(event) {
    if (!event || !this.object) return false;
    const rect = this.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.object.updateWorldMatrix(true, true);
    this.camera.updateWorldMatrix(true, false);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return this.raycaster.intersectObject(this.object, true).length > 0;
  }

  update() {
    const now = performance.now();
    const delta = Math.min((now - this.lastUpdate) / 1000, 0.05);
    this.lastUpdate = now;
    if (!this.object) return false;

    const down = this.pressedPointer !== null || this.active || now < this.releaseAt;
    this.object.position.lerp(
      down ? this.pressedPosition : this.restPosition, 1 - Math.exp(-POSITION_DAMP * delta),
    );

    const hovered = this.isHit(this.pointerEvent);
    this.material.color.copy(hovered ? this.hoverColor : this.normalColor);
    this.material.emissiveIntensity = THREE.MathUtils.damp(
      this.material.emissiveIntensity, down ? this.glow : 0, GLOW_DAMP, delta,
    );
    return hovered;
  }

  dispose() {
    this.disposed = true;
    for (const [type, handler] of Object.entries(this.handlers)) {
      this.domElement.removeEventListener(type, handler);
    }
    if (!this.object) return;
    this.object.removeFromParent();
    for (const geometry of this.geometries) geometry.dispose();
    this.material.map?.dispose();
    this.material.dispose();
    this.object = null;
  }
}
