import * as THREE from "three";

function verticalFadeTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, "#ffffff");
  gradient.addColorStop(0.6, "#8a8a8a");
  gradient.addColorStop(1, "#1a1a1a");
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  return new THREE.CanvasTexture(canvas);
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

export default class Ufo {
  constructor({ beamColor = 0x7dff9a, lightColor = 0xff3344, lightCount = 10 } = {}) {
    this.group = new THREE.Group();
    this.group.name = "Ufo";

    const profile = [
      [0, -0.07],
      [0.1, -0.075],
      [0.2, -0.05],
      [0.29, -0.012],
      [0.3, 0],
      [0.29, 0.012],
      [0.2, 0.035],
      [0.1, 0.05],
      [0, 0.05],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const hull = new THREE.Mesh(
      new THREE.LatheGeometry(profile, 32),
      new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.8, roughness: 0.3, flatShading: true }),
    );

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: 0x99ddff,
        emissive: 0x113344,
        metalness: 0.1,
        roughness: 0.05,
        transparent: true,
        opacity: 0.6,
      }),
    );
    dome.position.y = 0.045;

    const emitter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.07, 0.025, 16),
      new THREE.MeshStandardMaterial({ color: 0x222222, emissive: beamColor, emissiveIntensity: 1.2 }),
    );
    emitter.position.y = -0.075;

    this.lights = [];
    const lightGeometry = new THREE.SphereGeometry(0.018, 8, 6);
    for (let index = 0; index < lightCount; index++) {
      const angle = (index / lightCount) * Math.PI * 2;
      const light = new THREE.Mesh(
        lightGeometry,
        new THREE.MeshStandardMaterial({ color: 0x220000, emissive: lightColor, emissiveIntensity: 1 }),
      );
      light.position.set(Math.cos(angle) * 0.245, 0.028, Math.sin(angle) * 0.245);
      this.lights.push(light);
    }

    this.glowMaterial = new THREE.MeshStandardMaterial({
      color: 0x111111,
      emissive: beamColor,
      emissiveIntensity: 0,
      roughness: 0.4,
    });
    const glowRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.012, 8, 40), this.glowMaterial);
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.y = -0.062;

    const antenna = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.006, 0.09, 6),
      new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.8, roughness: 0.3 }),
    );
    antenna.position.y = 0.19;
    this.tipMaterial = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: lightColor, emissiveIntensity: 1 });
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), this.tipMaterial);
    tip.position.y = 0.24;

    for (const mesh of [hull, dome, emitter, antenna, tip, ...this.lights]) mesh.castShadow = true;

    const beamGeometry = new THREE.ConeGeometry(0.35, 1, 32, 1, true);
    beamGeometry.translate(0, -0.5, 0);
    this.beamMaterial = new THREE.MeshStandardMaterial({
      color: 0x000000,
      emissive: beamColor,
      emissiveIntensity: 1.5,
      alphaMap: verticalFadeTexture(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.beam = new THREE.Mesh(beamGeometry, this.beamMaterial);
    this.beam.position.y = -0.08;
    this.beam.renderOrder = 1;

    this.group.add(hull, dome, emitter, glowRing, antenna, tip, ...this.lights, this.beam);
    this.setBeam(0);
    this.setGlow(0);
    this.setBeamLength(1);
    this.setLights(0);
  }

  setBeam(t) {
    const amount = THREE.MathUtils.clamp(t, 0, 1);
    this.beamMaterial.opacity = 0.55 * amount;
    this.beam.visible = amount > 0.001;
  }

  setGlow(t) {
    this.glowMaterial.emissiveIntensity = 2.4 * THREE.MathUtils.clamp(t, 0, 1);
  }

  setBeamLength(length) {
    this.beam.scale.setScalar(Math.max(length, 0.001));
  }

  setLights(phase) {
    const count = this.lights.length;
    this.lights.forEach((light, index) => {
      const wave = 0.5 + 0.5 * Math.cos(phase - (index / count) * Math.PI * 2);
      light.material.emissiveIntensity = 0.2 + 2.8 * wave ** 4;
    });
    this.tipMaterial.emissiveIntensity = 0.3 + 2.7 * Math.max(0, Math.sin(phase * 0.35)) ** 16;
  }

  dispose() {
    this.group.removeFromParent();
    disposeObject(this.group);
  }
}
