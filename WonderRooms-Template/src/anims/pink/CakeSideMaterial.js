import * as THREE from "three";

const SPONGE = "#f3dca4";
const SPONGE_DARK = "#e2c587";
const FILLING = "#f76fae";

export function drawCakeCrumb(canvas) {
  const context = canvas.getContext("2d");
  const { width, height } = canvas;

  context.fillStyle = SPONGE;
  context.fillRect(0, 0, width, height);

  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  context.fillStyle = SPONGE_DARK;
  for (let index = 0; index < 900; index++) {
    const size = 1 + random() * 2;
    context.globalAlpha = 0.25 + random() * 0.4;
    context.fillRect(random() * width, random() * height, size, size);
  }
  context.globalAlpha = 1;
}

function drawBands(canvas) {
  drawCakeCrumb(canvas);
  const context = canvas.getContext("2d");
  const { width, height } = canvas;
  const rowOf = (v) => (1 - v) * height;
  for (const [v, thickness] of [
    [0.2, 0.022],
    [0.4, 0.026],
    [0.6, 0.024],
    [0.8, 0.022],
  ]) {
    context.fillStyle = FILLING;
    context.fillRect(0, rowOf(v + thickness / 2), width, thickness * height);
  }
}

export function createCakeSideMaterial() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 512;
  drawBands(canvas);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;

  const sponge = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85 });
  sponge.name = "CakeSponge";
  const icing = new THREE.MeshStandardMaterial({ color: 0xff8fc2, roughness: 0.45 });
  icing.name = "CakeIcing";
  sponge.userData.dispose = () => {
    texture.dispose();
    sponge.dispose();
    icing.dispose();
  };
  return [sponge, icing];
}

export default createCakeSideMaterial;
