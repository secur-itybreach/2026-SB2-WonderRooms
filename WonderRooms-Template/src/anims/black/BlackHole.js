import * as THREE from "three";

function discTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  const center = size / 2;
  const gradient = context.createRadialGradient(center, center, 0, center, center, center);
  gradient.addColorStop(0, "#000000");
  gradient.addColorStop(0.53, "#000000");
  gradient.addColorStop(0.56, "#fff1c8");
  gradient.addColorStop(0.64, "#ff9a2e");
  gradient.addColorStop(0.8, "#b8308c");
  gradient.addColorStop(0.92, "#3a0a52");
  gradient.addColorStop(1, "#000000");
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);

  context.lineCap = "round";
  for (let index = 0; index < 36; index++) {
    const seed = Math.sin(index * 12.9898) * 43758.5453;
    const random = seed - Math.floor(seed);
    const radius = center * (0.58 + 0.38 * random);
    const start = (index / 36) * Math.PI * 2;
    context.strokeStyle = index % 2 ? "rgba(0,0,0,0.55)" : "rgba(255,220,180,0.35)";
    context.lineWidth = 1.5 + 3 * random;
    context.beginPath();
    context.arc(center, center, radius, start, start + 0.6 + random);
    context.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function glowTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  const center = size / 2;
  const gradient = context.createRadialGradient(center, center, 0, center, center, center);
  gradient.addColorStop(0, "rgba(255,255,255,0)");
  gradient.addColorStop(0.27, "rgba(255,255,255,0)");
  gradient.addColorStop(0.33, "rgba(255,255,255,1)");
  gradient.addColorStop(0.42, "rgba(255,255,255,0.8)");
  gradient.addColorStop(0.6, "rgba(255,255,255,0.2)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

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

export default class BlackHole {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = "BlackHole";
    this.body = new THREE.Group();
    this.group.add(this.body);

    const horizon = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 32, 16),
      new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, metalness: 0 }),
    );
    horizon.castShadow = true;

    const map = discTexture();
    this.disc = new THREE.Mesh(
      new THREE.RingGeometry(0.33, 0.6, 96, 1),
      new THREE.MeshStandardMaterial({
        color: 0x000000,
        emissive: 0xffffff,
        emissiveMap: map,
        emissiveIntensity: 1.6,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.disc.rotation.x = -Math.PI / 2;
    this.disc.castShadow = true;
    const tilt = new THREE.Group();
    tilt.rotation.x = 0.35;
    tilt.add(this.disc);

    this.glow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.9),
      new THREE.MeshBasicMaterial({
        map: glowTexture(),
        color: 0xa04cff,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
      }),
    );
    this.glow.renderOrder = 3;
    const parentRotation = new THREE.Quaternion();
    const glow = this.glow;
    glow.onBeforeRender = (renderer, scene, camera) => {
      glow.parent.getWorldQuaternion(parentRotation);
      glow.quaternion.copy(parentRotation.invert().multiply(camera.quaternion));
      glow.updateMatrixWorld();
    };

    this.body.add(glow, horizon, tilt);
    this.setSize(1);
    this.setSpin(0);
    this.setGlow(1);
  }

  setSize(t) {
    const size = Math.max(t, 0);
    this.body.scale.setScalar(Math.max(size, 0.0001));
    this.body.visible = size > 0.0001;
  }

  setGlow(t) {
    const amount = Math.max(t, 0);
    this.glow.material.opacity = Math.min(0.8 * amount, 1);
    this.glow.scale.setScalar(0.75 + 0.25 * amount);
    this.disc.material.emissiveIntensity = 1.6 * (0.7 + 0.3 * amount);
  }

  setSpin(angle) {
    this.disc.rotation.z = angle;
  }

  dispose() {
    this.group.removeFromParent();
    disposeObject(this.group);
  }
}
