import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// --- RÉGLAGES DU MODÈLE ---
const MODEL_URL = new URL("./asset/ovni.glb", import.meta.url).href;
const MODEL_DIAMETER = 0.6; // même largeur que l'ancien OVNI dessiné en code
const MODEL_BOTTOM = -0.08; // le dessous du modèle touche le départ du rayon
// noms des objets dans Blender (Three.js enlève les points : "ovni_light_back.002" → "ovni_light_back002")
const RIM_LIGHTS = THREE.PropertyBinding.sanitizeNodeName("ovni_light_back.002"); // les 13 cercles du bord
const WINDOW_LIGHTS = THREE.PropertyBinding.sanitizeNodeName("ovni_light_back.003"); // les 8 hublots du dôme
const LIGHT_OFF = 0.25; // couleur des cercles éteints : 0 = noirs, 1 = couleur du modèle
const LIGHT_GAP = THREE.MathUtils.degToRad(5); // écart d'angle qui sépare deux cercles

// le modèle n'est chargé qu'une fois, même avec plusieurs OVNIs
let modelPromise;
function loadModel() {
  modelPromise ??= new GLTFLoader().loadAsync(MODEL_URL).then((gltf) => {
    prepareRimLights(gltf.scene.getObjectByName(RIM_LIGHTS)?.geometry);
    return gltf.scene;
  });
  return modelPromise;
}

// Donne à chaque sommet l'angle du cercle auquel il appartient,
// pour qu'un cercle s'allume d'un bloc au lieu d'être coupé par la vague.
function prepareRimLights(geometry) {
  if (!geometry || geometry.attributes.lightAngle) return;
  geometry.computeBoundingBox();
  const center = geometry.boundingBox.getCenter(new THREE.Vector3());
  const position = geometry.attributes.position;
  const angles = [];
  for (let index = 0; index < position.count; index++) {
    angles.push(Math.atan2(position.getZ(index) - center.z, position.getX(index) - center.x));
  }

  // range les sommets par angle et coupe là où il y a un trou entre deux cercles
  const order = angles.map((angle, index) => index).sort((a, b) => angles[a] - angles[b]);
  const list = [[order[0]]];
  for (let index = 1; index < order.length; index++) {
    if (angles[order[index]] - angles[order[index - 1]] > LIGHT_GAP) list.push([]);
    list[list.length - 1].push(order[index]);
  }
  // le premier et le dernier groupe peuvent être le même cercle, coupé à -180° / 180°
  const first = list[0];
  const last = list[list.length - 1];
  if (list.length > 1 && angles[first[0]] + Math.PI * 2 - angles[last[last.length - 1]] < LIGHT_GAP) {
    first.push(...list.pop());
  }

  const lightAngle = new Float32Array(position.count);
  for (const vertices of list) {
    let x = 0;
    let z = 0;
    for (const vertex of vertices) {
      x += Math.cos(angles[vertex]);
      z += Math.sin(angles[vertex]);
    }
    const angle = Math.atan2(z, x);
    for (const vertex of vertices) lightAngle[vertex] = angle;
  }
  geometry.setAttribute("lightAngle", new THREE.BufferAttribute(lightAngle, 1));
}

// Matériau des cercles du bord : chaque cercle brille selon une vague qui tourne,
// comme les lumières de l'ancien OVNI.
function rimLightMaterial(source, color) {
  const material = source.clone();
  material.color.multiplyScalar(LIGHT_OFF);
  material.emissive.set(color);
  material.emissiveIntensity = 1;
  material.userData.phase = { value: 0 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lightPhase = material.userData.phase;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float lightAngle;\nuniform float lightPhase;\nvarying float vLightPower;",
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float wave = 0.5 + 0.5 * cos(lightPhase - lightAngle);
        vLightPower = 0.05 + 2.95 * pow(wave, 4.0);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vLightPower;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vLightPower;");
  };
  return material;
}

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
  constructor({ beamColor = 0x7dff9a, lightColor = 0xffffff, beamOpacity = 0.55 } = {}) {
    this.group = new THREE.Group();
    this.beamOpacity = beamOpacity;
    this.group.name = "Ufo";
    this.lightColor = lightColor;
    this.lightPhase = 0;

    // --- MODÈLE ovni.glb (arrive quand il est chargé) ---
    this.model = new THREE.Group();
    this.group.add(this.model);
    loadModel().then((scene) => {
      if (this.disposed) return;
      this.addModel(scene.clone());
    });

    // --- ANNEAU LUMINEUX SOUS L'OVNI ---
    this.glowMaterial = new THREE.MeshStandardMaterial({
      color: 0x111111,
      emissive: beamColor,
      emissiveIntensity: 0,
      roughness: 0.4,
    });
    const glowRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.012, 8, 40), this.glowMaterial);
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.y = MODEL_BOTTOM - 0.005;

    // --- RAYON ---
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
    this.beam.position.y = MODEL_BOTTOM;
    this.beam.renderOrder = 1;

    this.group.add(glowRing, this.beam);
    this.setBeam(0);
    this.setGlow(0);
    this.setBeamLength(1);
    this.setLights(0);
  }

  addModel(model) {
    // met le modèle à la taille de l'ancien OVNI, centré, le dessous sur le rayon
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const scale = MODEL_DIAMETER / Math.max(size.x, size.z);
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, MODEL_BOTTOM - box.min.y * scale, -center.z * scale);

    model.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = true;
      if (object.name === RIM_LIGHTS) {
        object.material = rimLightMaterial(object.material, this.lightColor);
        this.rimMaterial = object.material;
      } else if (object.name === WINDOW_LIGHTS) {
        object.material = object.material.clone();
        object.material.color.multiplyScalar(LIGHT_OFF);
        object.material.emissive.set(this.lightColor);
        this.windowMaterial = object.material;
      } else {
        object.material = object.material.clone();
      }
    });
    this.model.add(model);
    this.setLights(this.lightPhase);
  }

  setBeam(t) {
    const amount = THREE.MathUtils.clamp(t, 0, 1);
    this.beamMaterial.opacity = this.beamOpacity * amount;
    this.beam.visible = amount > 0.001;
  }

  setGlow(t) {
    this.glowMaterial.emissiveIntensity = 2.4 * THREE.MathUtils.clamp(t, 0, 1);
  }

  setBeamLength(length, width = length) {
    this.beam.scale.set(Math.max(width, 0.001), Math.max(length, 0.001), Math.max(width, 0.001));
  }

  // cercles du bord : vague qui tourne / hublots : clignotent ensemble
  setLights(phase) {
    this.lightPhase = phase;
    if (this.rimMaterial) this.rimMaterial.userData.phase.value = phase;
    if (this.windowMaterial) {
      this.windowMaterial.emissiveIntensity = 0.1 + 2.9 * Math.max(0, Math.sin(phase * 0.35)) ** 16;
    }
  }

  dispose() {
    this.disposed = true;
    this.group.removeFromParent();
    // la géométrie du modèle est partagée entre les OVNIs : on ne libère que les matériaux
    this.model.traverse((object) => {
      if (object.isMesh) object.material.dispose();
    });
    this.group.remove(this.model);
    disposeObject(this.group);
  }
}
