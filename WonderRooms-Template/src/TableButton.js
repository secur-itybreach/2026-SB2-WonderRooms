import * as THREE from "three";

const PRESS_EXPOSURE_RATIO = 0.9;
const FALLBACK_PRESS_RATIO = 0.2;
const HOLDER_PREFIX = "ButtonHolder";
const POSITION_DAMP = 30;
const GLOW_INTENSITY = 0.8;
const GLOW_DAMP = 12;
const HALO_INTENSITY = 3;
const HALO_DISTANCE = 5;
const HALO_GAP = 0.35;
const HOVER_LIGHTNESS = 0.08;
const BAKED_HOVER_GAIN = 0.15;
const MOMENTARY_RELEASE_MS = 120;

export default class TableButton extends EventTarget {
  constructor({
    name, table, camera, domElement, mode = "momentary", color, glow = GLOW_INTENSITY,
    glowColor = color, halo = HALO_INTENSITY, restOffset = 0, pressRatio = PRESS_EXPOSURE_RATIO,
  }) {
    super();
    this.restOffset = restOffset;
    this.pressRatio = pressRatio;
    this.object = null;
    this.disposed = false;
    this.name = name;
    this.table = table;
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
    this.bakedHoverColor = new THREE.Color(1, 1, 1).multiplyScalar(1 + BAKED_HOVER_GAIN);
    this.glow = glow;
    this.glowColor = new THREE.Color(glowColor);
    this.haloIntensity = halo;
    this.glowAmount = 0;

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

    this.load().catch((error) => {
      if (!this.disposed) console.error(`Could not load table button ${name}`, error);
    });
  }

  async load() {
    const { table, name } = this;
    await table.ready;
    if (this.disposed || table.disposed) return;
    const mesh = table.getPart(name);
    if (!mesh) return;

    table.group.updateWorldMatrix(true, false);
    const worldToTable = table.group.matrixWorld.clone().invert();
    const bounds = partBounds(mesh, worldToTable);
    const size = bounds.getSize(new THREE.Vector3());
    const thickness = Math.min(size.x, size.y, size.z);
    const axis = size.x === thickness ? "x" : size.y === thickness ? "y" : "z";
    const center = bounds.getCenter(new THREE.Vector3());
    const outward = center[axis] > 0 ? 1 : -1;
    const depth = this.pressDepth(bounds, axis, outward, worldToTable) ?? thickness * FALLBACK_PRESS_RATIO;
    const parentToTable = worldToTable.clone().multiply(mesh.parent.matrixWorld);
    const tableToParent = new THREE.Matrix3().setFromMatrix4(parentToTable.invert());
    const alongAxis = (amount) => {
      const vector = new THREE.Vector3();
      vector[axis] = outward * amount;
      return vector.applyMatrix3(tableToParent);
    };

    this.originalPosition = mesh.position.clone();
    this.restPosition = this.originalPosition.clone().add(alongAxis(this.restOffset));
    this.pressedPosition = this.restPosition.clone().add(alongAxis(-depth));
    mesh.position.copy(this.restPosition);

    const front = center.clone();
    front[axis] += outward * (thickness / 2 + this.restOffset + HALO_GAP);
    this.halo = new THREE.PointLight(this.glowColor, 0, HALO_DISTANCE, 2);
    this.halo.position.copy(front);
    table.group.add(this.halo);

    const map = mesh.material.map;
    const color = map ? 0xffffff : this.normalColor;
    this.materials = {
      lit: new THREE.MeshStandardMaterial({
        color,
        map,
        emissive: this.glowColor,
        emissiveIntensity: 0,
        roughness: table.roughness,
        metalness: 0,
      }),
      unlit: new THREE.MeshBasicMaterial({ color, map, toneMapped: false }),
    };
    table.setPartMaterials(name, this.materials);
    this.object = mesh;
  }

  pressDepth(bounds, axis, outward, worldToTable) {
    const others = ["x", "y", "z"].filter((key) => key !== axis);
    const center = bounds.getCenter(new THREE.Vector3());
    let holder = null;
    let best = Infinity;
    for (const partName of this.table.parts.keys()) {
      if (!partName.startsWith(HOLDER_PREFIX)) continue;
      const box = partBounds(this.table.getPart(partName), worldToTable);
      if (others.some((key) => center[key] < box.min[key] || center[key] > box.max[key])) continue;
      const distance = box.getCenter(new THREE.Vector3()).distanceTo(center);
      if (distance < best) {
        best = distance;
        holder = box;
      }
    }
    if (!holder) return null;
    const face = (box) => (outward > 0 ? box.max[axis] : box.min[axis]);
    const exposed = (face(bounds) - face(holder)) * outward;
    return exposed > 0 ? Math.max(0, exposed + this.restOffset) * this.pressRatio : null;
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
    if (!event || !this.object || this.table.disposed) return false;
    const rect = this.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.object.updateWorldMatrix(true, false);
    this.camera.updateWorldMatrix(true, false);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return this.raycaster.intersectObject(this.object, false).length > 0;
  }

  update() {
    const now = performance.now();
    const delta = Math.min((now - this.lastUpdate) / 1000, 0.05);
    this.lastUpdate = now;
    if (!this.object || this.table.disposed) return false;

    const down = this.pressedPointer !== null || this.active || now < this.releaseAt;
    this.object.position.lerp(
      down ? this.pressedPosition : this.restPosition, 1 - Math.exp(-POSITION_DAMP * delta),
    );

    const hovered = this.isHit(this.pointerEvent);
    const material = this.object.material;
    if (material.map) {
      if (hovered) material.color.copy(this.bakedHoverColor);
      else material.color.setHex(0xffffff);
    } else {
      material.color.copy(hovered ? this.hoverColor : this.normalColor);
    }
    this.glowAmount = THREE.MathUtils.damp(this.glowAmount, down ? 1 : 0, GLOW_DAMP, delta);
    if (material.isMeshBasicMaterial) {
      material.color.multiplyScalar(1 + this.glow * this.glowAmount);
    } else {
      material.emissiveIntensity = this.glow * this.glowAmount;
    }
    this.halo.intensity = this.haloIntensity * this.glowAmount;
    return hovered;
  }

  dispose() {
    this.disposed = true;
    for (const [type, handler] of Object.entries(this.handlers)) {
      this.domElement.removeEventListener(type, handler);
    }
    if (!this.object) return;
    this.object.position.copy(this.originalPosition);
    this.halo.removeFromParent();
    this.halo.dispose();
    this.table.setPartMaterials(this.name, null);
    this.materials.lit.dispose();
    this.materials.unlit.dispose();
    this.object = null;
  }
}

function partBounds(mesh, worldToTable) {
  mesh.updateWorldMatrix(true, false);
  mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox.clone().applyMatrix4(worldToTable.clone().multiply(mesh.matrixWorld));
}
