import * as THREE from "three";

const goboUrl = new URL("./gobos/mountain-section-grid-wireframe.png", import.meta.url).href;

// Laser-like spotlight straight above the mountain, projecting the section grid gobo.
// The gobo image covers exactly the terrain bounds (top = -Z, right = +X), so the
// projection frustum is fitted to those bounds and the lines land on the section cuts.
export default class SectionGobo {
  constructor({ mountain, color = "red", intensity = 6, height = 300 }) {
    this.group = new THREE.Group();
    this.disposed = false;

    const light = new THREE.SpotLight(color, intensity, 0, Math.PI / 6, 0, 0);
    light.castShadow = true; // required for SpotLight.map
    light.shadow.mapSize.set(2048, 2048);
    light.shadow.bias = -0.0005;
    light.shadow.camera.up.set(0, 0, -1); // image top points towards -Z
    this.light = light;

    // Gobo is drawn into a black square canvas larger than the cone, so every
    // pixel the cone touches is sampled from the image: no unmasked light circle.
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 4096;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    light.map = this.texture;
    light.intensity = 0; // stay dark until the gobo is ready

    const image = new THREE.ImageLoader().loadAsync(goboUrl);
    Promise.all([mountain.ready, image]).then(([, img]) => {
      if (this.disposed) return;
      const { xMin, xMax, zMin, zMax } = mountain.heightGrid.bounds;
      const cx = (xMin + xMax) / 2;
      const cz = (zMin + zMax) / 2;
      const width = xMax - xMin;
      const depth = zMax - zMin;

      light.position.set(cx, height, cz);
      light.target.position.set(cx, 0, cz);

      // Cone just reaches the terrain corners; the square frustum (focus 1)
      // encloses the whole cone, and the image fills only the terrain rectangle.
      const halfSpan = Math.hypot(width, depth) / 2 * 1.02;
      light.angle = Math.atan(halfSpan / height);
      light.shadow.focus = 1;
      light.shadow.aspect = 1;
      light.shadow.camera.near = height * 0.3;
      light.shadow.camera.far = height * 1.2;

      const ctx = canvas.getContext("2d");
      const px = canvas.width / (2 * halfSpan);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, canvas.width / 2 - (width / 2) * px, canvas.height / 2 - (depth / 2) * px, width * px, depth * px);
      this.texture.needsUpdate = true;

      light.intensity = intensity;
      this.group.add(light, light.target);
    });
  }

  dispose() {
    this.disposed = true;
    this.group.removeFromParent();
    this.light.dispose();
    this.texture.dispose();
  }
}
