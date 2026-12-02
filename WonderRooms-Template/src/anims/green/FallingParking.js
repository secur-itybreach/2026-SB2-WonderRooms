import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export default class FallingParking {
  constructor({
    file,
    width = 1.4, // taille du plus grand côté (ignorée si "fit" est donné)
    fit = null, // { x, z } : le modèle est agrandi au maximum pour tenir dans ce rectangle
    tiles = 1, // nombre de copies du modèle posées côte à côte (sur l'axe x)
    dropHeight = 18,
    gravity = 30,
    liftAcceleration = 10,
    bounce = 0, // rebond à l'impact : 0 = aucun, 0.3 = petit rebond (part de la vitesse gardée)
    modelYaw = 0, // tourne le modèle sur lui-même (ex. pour mettre une façade face à la caméra)
    onLoad = null, // fonction appelée avec le modèle chargé (ex. pour changer ses matériaux)
  }) {
    this.dropHeight = dropHeight;
    this.gravity = gravity;
    this.liftAcceleration = liftAcceleration;
    this.bounce = bounce;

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
    this.height = 0;
    this.tiles = tiles;
    this.loaded = false;

    this.ready = new GLTFLoader().loadAsync(file).then((gltf) => {
      if (this.disposed) return;
      const single = gltf.scene;
      single.rotation.y = modelYaw;
      onLoad?.(single);

      // copies côte à côte
      const model = new THREE.Group();
      const tileBox = new THREE.Box3().setFromObject(single);
      const tileWidth = tileBox.max.x - tileBox.min.x;
      for (let index = 0; index < tiles; index++) {
        const copy = index === 0 ? single : single.clone();
        copy.position.x += index * tileWidth;
        model.add(copy);
      }

      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const scale = fit ? Math.min(fit.x / size.x, fit.z / size.z) : width / Math.max(size.x, size.z);
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      model.traverse((child) => {
        if (!child.isMesh) return;
        child.castShadow = true;
        child.receiveShadow = true;
      });
      this.halfX = (size.x * scale) / 2;
      this.halfZ = (size.z * scale) / 2;
      this.height = size.y * scale;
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
    this.impacted = false;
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
        this.squashAmount = THREE.MathUtils.clamp((-this.velocity / this.gravity) * 0.2, 0.05, 0.2);
        this.squashTime = 0;
        if (!this.impacted) event = "impact"; // poussière seulement au premier contact
        this.impacted = true;
        const rebound = -this.velocity * this.bounce;
        if (rebound > 0.3) {
          this.velocity = rebound; // petit rebond, puis il retombe
        } else {
          this.state = "pressing";
          this.timer = 0;
          this.velocity = 0;
        }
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
