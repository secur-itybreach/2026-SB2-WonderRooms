import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export default class FallingParking {
  constructor({
    file,
    width = 1.4,
    dropHeight = 18,
    gravity = 30,
    liftAcceleration = 10,
  }) {
    this.dropHeight = dropHeight;
    this.gravity = gravity;
    this.liftAcceleration = liftAcceleration;

    this.group = new THREE.Group();
    this.group.visible = false;
    this.body = new THREE.Group();
    this.group.add(this.body);

    this.state = "idle";
    this.spot = null;
    this.velocity = 0;
    this.timer = 0;
    this.squashTime = 0;
    this.squashAmount = 0;
    this.tilt = new THREE.Vector2();
    this.halfX = width / 2;
    this.halfZ = width / 2;
    this.loaded = false;

    new GLTFLoader().load(file, (gltf) => {
      if (this.disposed) return;
      const model = gltf.scene;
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
      this.halfX = (size.x * scale) / 2;
      this.halfZ = (size.z * scale) / 2;
      this.body.add(model);
      this.loaded = true;
    });
  }

  get bottom() {
    return this.group.position.y;
  }

  get present() {
    return this.state === "falling" || this.state === "pressing" || this.state === "landed";
  }

  drop(spot) {
    this.spot = spot;
    this.state = "falling";
    this.velocity = 0;
    this.squashAmount = 0;
    this.group.position.set(spot.x, spot.contact + this.dropHeight, spot.z);
    this.group.rotation.set(0, spot.yaw, 0);
    this.tilt.set(THREE.MathUtils.randFloatSpread(0.35), THREE.MathUtils.randFloatSpread(0.35));
    this.pressDuration = THREE.MathUtils.clamp(0.25 + (spot.contact - spot.level) * 0.6, 0.25, 0.9);
    this.group.visible = true;
  }

  lift() {
    if (!this.present) return;
    this.state = "rising";
    this.velocity = Math.max(this.velocity, 0);
  }

  update(delta) {
    this.updateSquash(delta);
    const spot = this.spot;
    let event = null;
    let y = this.group.position.y;

    if (this.state === "falling") {
      this.velocity -= this.gravity * delta;
      y += this.velocity * delta;
      const k = THREE.MathUtils.clamp((y - spot.contact) / this.dropHeight, 0, 1);
      this.body.rotation.set(this.tilt.x * k, 0, this.tilt.y * k);
      if (y <= spot.contact) {
        y = spot.contact;
        this.state = "pressing";
        this.timer = 0;
        this.squashAmount = THREE.MathUtils.clamp((-this.velocity / this.gravity) * 0.2, 0.05, 0.2);
        this.squashTime = 0;
        this.velocity = 0;
        event = "impact";
      }
    } else if (this.state === "pressing") {
      this.timer += delta;
      const t = Math.min(this.timer / this.pressDuration, 1);
      y = THREE.MathUtils.lerp(spot.contact, spot.level, 1 - (1 - t) ** 3);
      if (t >= 1) this.state = "landed";
    } else if (this.state === "rising") {
      this.velocity += this.liftAcceleration * delta;
      y += this.velocity * delta;
      this.body.rotation.x = THREE.MathUtils.damp(this.body.rotation.x, this.tilt.x * 0.5, 1.5, delta);
      if (y > spot.contact + this.dropHeight) {
        this.state = "idle";
        this.group.visible = false;
        event = "gone";
      }
    }

    this.group.position.y = y;
    return event;
  }

  updateSquash(delta) {
    this.squashTime += delta;
    const t = this.squashTime;
    const wave = this.squashAmount * Math.exp(-7 * t) * Math.cos(16 * t);
    this.body.scale.set(1 + wave * 0.3, 1 - wave, 1 + wave * 0.3);
  }

  dispose() {
    this.disposed = true;
    const resources = new Set();
    this.group.traverse((child) => {
      if (!child.isMesh) return;
      resources.add(child.geometry);
      [child.material].flat().forEach((material) => {
        resources.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
      });
    });
    for (const resource of resources) resource.dispose();
    this.group.removeFromParent();
  }
}
