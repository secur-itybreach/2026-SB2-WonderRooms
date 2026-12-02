import * as THREE from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import GUI from "three/addons/libs/lil-gui.module.min.js";

const storageKey = "wonderrooms.tableDebug";
const minimumScale = 0.1;
const quarterTurn = Math.PI / 2;

export default class TableDebug {
  constructor({ table, mountain, stage, scene }) {
    this.table = table;
    this.group = table.group;
    this.mountain = mountain.group;
    this.mountainVisible = this.mountain.visible;
    this.scene = scene;
    this.camera = stage.camera;
    this.controls = stage.controls;
    this.canvas = stage.renderer.domElement;
    this.defaults = this.values();
    this.ghostMaterials = new Map();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.plane = new THREE.Plane();
    this.intersection = new THREE.Vector3();

    this.restore();

    this.gizmo = new TransformControls(this.camera, this.canvas);
    this.gizmo.attach(this.group);
    this.helper = this.gizmo.getHelper();
    scene.add(this.helper);
    this.gizmo.addEventListener("dragging-changed", ({ value }) => {
      if (value) {
        this.scaleAtDragStart = this.group.scale.x;
        this.lockOrbit();
        this.setCursor("grabbing");
      } else {
        this.unlockOrbit();
        this.setCursor();
      }
    });
    this.gizmo.addEventListener("objectChange", () => this.onGizmoChange());

    this.cursorStyle = document.createElement("style");
    this.cursorStyle.textContent = [
      'canvas[data-table-debug-cursor="grab"] { cursor: grab !important; }',
      'canvas[data-table-debug-cursor="grabbing"] { cursor: grabbing !important; }',
    ].join("\n");
    document.head.append(this.cursorStyle);

    this.handlers = {
      pointerdown: (event) => this.onPointerDown(event),
      pointermove: (event) => this.onPointerMove(event),
      pointerup: (event) => this.endDrag(event),
      pointercancel: (event) => {
        this.endDrag(event);
        this.endGizmoDrag(event);
      },
      lostpointercapture: (event) => {
        this.endDrag(event);
        this.endGizmoDrag(event);
      },
      pointerleave: () => { if (!this.drag && !this.gizmo.dragging) this.setCursor(); },
      wheel: (event) => this.onWheel(event),
    };
    for (const [type, handler] of Object.entries(this.handlers)) {
      this.canvas.addEventListener(type, handler, { capture: true, passive: false });
    }
    this.onKeyDown = (event) => this.onKey(event);
    window.addEventListener("keydown", this.onKeyDown);
    this.createGui();
    mountain.ready.then(() => {
      if (!this.disposed && this.settings.ghost) this.setGhost(true);
    });
  }

  values() {
    const { x, y, z } = this.group.position;
    return { scale: this.group.scale.x, x, y, z, rotation: this.group.rotation.y };
  }

  apply({ scale, x, y, z, rotation }) {
    this.group.position.set(x, y, z);
    this.group.scale.setScalar(scale);
    this.group.rotation.y = rotation;
  }

  restore() {
    try {
      const values = JSON.parse(localStorage.getItem(storageKey));
      if (values && Object.keys(this.defaults).every((key) => Number.isFinite(values[key]))
        && values.scale > 0) {
        this.apply(values);
      }
    } catch {}
  }

  save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(this.values()));
    } catch {}
  }

  reset() {
    this.apply(this.defaults);
    try {
      localStorage.removeItem(storageKey);
    } catch {}
  }

  createGui() {
    const debug = this;
    this.settings = {
      get scale() { return debug.group.scale.x; },
      set scale(value) { debug.group.scale.setScalar(value); },
      get rotation() { return THREE.MathUtils.radToDeg(debug.group.rotation.y); },
      set rotation(value) { debug.setRotation(THREE.MathUtils.degToRad(value)); },
      snap: false,
      visible: this.mountain.visible,
      ghost: false,
      lit: this.table.lit,
      reset: () => this.reset(),
      copy: () => this.copyValues(),
    };

    const gui = this.gui = new GUI({ title: "Table placement" });
    for (const axis of ["x", "y", "z"]) {
      gui.add(this.group.position, axis).name(axis.toUpperCase()).step(0.001).listen()
        .onChange(() => this.save());
    }
    gui.add(this.settings, "scale").name("Scale").min(minimumScale).step(0.001).listen()
      .onChange(() => this.save());
    gui.add(this.settings, "rotation").name("Rotation Y (°)").step(1).listen()
      .onChange(() => this.save());
    gui.add(this.settings, "snap").name("Snap rotation to 90°").onChange((enabled) => {
      this.gizmo.setRotationSnap(enabled ? quarterTurn : null);
      if (enabled) {
        this.setRotation(this.group.rotation.y);
        this.save();
      }
    });
    gui.add(this.settings, "visible").name("Mountain visible")
      .onChange((visible) => { this.mountain.visible = visible; });
    gui.add(this.settings, "ghost").name("Mountain ghost")
      .onChange((ghost) => this.setGhost(ghost));
    gui.add(this.settings, "lit").name("Table lit by scene")
      .onChange((lit) => this.table.setLit(lit));
    gui.add(this.settings, "reset").name("Reset to code defaults");
    gui.add(this.settings, "copy").name("Copy values");

    const hint = document.createElement("div");
    hint.textContent = "Drag: move · Shift+drag: height · Alt+wheel: scale · G/S/R/H gizmo";
    hint.style.cssText = "padding: 5px 8px; white-space: nowrap; font-size: 10px";
    gui.domElement.append(hint);
    gui.domElement.style.width = "max-content";
  }

  setRotation(radians) {
    this.group.rotation.y = this.settings.snap ? Math.round(radians / quarterTurn) * quarterTurn : radians;
  }

  async copyValues() {
    const entries = Object.entries(this.values()).map(([key, value]) => `${key}: ${value.toFixed(4)}`);
    const placement = `{ ${entries.join(", ")} }`;
    console.log(placement);
    try {
      await navigator.clipboard.writeText(placement);
    } catch {
      window.prompt("Copy table placement", placement);
    }
  }

  setGhost(enabled) {
    if (enabled) {
      this.mountain.traverse((object) => {
        if (!object.isMesh) return;
        for (const material of [object.material].flat()) {
          if (this.ghostMaterials.has(material)) continue;
          this.ghostMaterials.set(material, { transparent: material.transparent, opacity: material.opacity });
          material.transparent = true;
          material.opacity = 0.35;
          material.needsUpdate = true;
        }
      });
    } else {
      for (const [material, original] of this.ghostMaterials) {
        Object.assign(material, original);
        material.needsUpdate = true;
      }
      this.ghostMaterials.clear();
    }
  }

  updateRay(event) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  tableHit() {
    this.scene.updateMatrixWorld();
    const meshes = [];
    this.scene.traverseVisible((object) => {
      if (object.isMesh) meshes.push(object);
    });
    const hit = this.raycaster.intersectObjects(meshes, false).find(({ object, point, face }) => {
      const material = Array.isArray(object.material) ? object.material[face.materialIndex] : object.material;
      if (!material.visible) return false;
      const planes = material.clippingPlanes;
      if (!planes?.length) return true;
      const clipped = (plane) => plane.distanceToPoint(point) < 0;
      return !(material.clipIntersection ? planes.every(clipped) : planes.some(clipped));
    });
    for (let object = hit?.object; object; object = object.parent) {
      if (object === this.group) return hit;
    }
    return null;
  }

  setCursor(cursor) {
    if (cursor) this.canvas.dataset.tableDebugCursor = cursor;
    else delete this.canvas.dataset.tableDebugCursor;
  }

  lockOrbit() {
    this.orbitWasEnabled = this.controls.enabled;
    this.controls.enabled = false;
  }

  unlockOrbit() {
    this.controls.enabled = this.orbitWasEnabled;
  }

  onPointerDown(event) {
    if (event.button !== 0 || !event.isPrimary || this.drag || this.gizmo.dragging) return;
    this.updateRay(event);
    const hit = this.tableHit();
    if (this.gizmo.enabled) {
      this.gizmo.pointerHover(this.pointer);
      if (this.gizmo.axis) {
        this.gizmoPointerId = event.pointerId;
        return;
      }
    }
    if (!hit) return;

    const normal = new THREE.Vector3(0, 1, 0);
    if (event.shiftKey) {
      this.camera.getWorldDirection(normal);
      normal.y = 0;
      normal.normalize();
    }
    this.plane.setFromNormalAndCoplanarPoint(normal, hit.point);
    this.drag = {
      id: event.pointerId,
      vertical: event.shiftKey,
      hit: hit.point,
      position: this.group.position.clone(),
    };
    this.lockOrbit();
    this.canvas.setPointerCapture(event.pointerId);
    this.setCursor("grabbing");
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  onPointerMove(event) {
    if (this.gizmo.dragging) return;
    this.updateRay(event);
    if (!this.drag) {
      this.setCursor(this.tableHit() ? "grab" : null);
      return;
    }
    if (this.drag.id !== event.pointerId) return;
    event.stopImmediatePropagation();
    if (!this.raycaster.ray.intersectPlane(this.plane, this.intersection)) return;
    const { vertical, hit, position } = this.drag;
    if (vertical) {
      this.group.position.y = position.y + this.intersection.y - hit.y;
    } else {
      this.group.position.x = position.x + this.intersection.x - hit.x;
      this.group.position.z = position.z + this.intersection.z - hit.z;
    }
    this.save();
  }

  endDrag(event) {
    if (this.drag?.id !== event.pointerId) return;
    this.drag = null;
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
    this.unlockOrbit();
    this.setCursor();
    event.stopImmediatePropagation();
    if (event.type === "pointerup") this.onPointerMove(event);
  }

  endGizmoDrag(event) {
    if (this.gizmoPointerId !== event.pointerId) return;
    this.gizmoPointerId = null;
    if (this.gizmo.dragging) this.gizmo.pointerUp(null);
  }

  onWheel(event) {
    if (!event.altKey || this.drag || this.gizmo.dragging) return;
    const notch = event.deltaMode === 1 ? 3 : event.deltaMode === 2 ? 1 : 100;
    if (!event.deltaY) return;
    this.updateRay(event);
    if (!this.tableHit()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const step = event.shiftKey ? 1.002 : 1.01;
    const scale = this.group.scale.x * step ** (-event.deltaY / notch);
    if (!Number.isFinite(scale)) return;
    this.group.scale.setScalar(Math.max(minimumScale, scale));
    this.save();
  }

  onGizmoChange() {
    if (this.gizmo.mode === "scale") {
      const start = this.scaleAtDragStart;
      const { x, y, z } = this.group.scale;
      const scale = [y, z].reduce((largest, axis) =>
        Math.abs(axis - start) > Math.abs(largest - start) ? axis : largest, x);
      this.group.scale.setScalar(Math.max(minimumScale, scale));
    }
    this.save();
  }

  onKey(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || this.drag || this.gizmo.dragging
      || event.target.closest?.("input, textarea, select, [contenteditable]")) return;
    const key = event.key.toLowerCase();
    if (key === "h") {
      this.gizmo.enabled = this.helper.visible = !this.helper.visible;
      this.gizmo.axis = null;
      return;
    }
    const mode = { g: "translate", s: "scale", r: "rotate" }[key];
    if (!mode) return;
    this.gizmo.setMode(mode);
    this.gizmo.showX = this.gizmo.showZ = this.gizmo.showE = this.gizmo.showXYZE = mode !== "rotate";
    this.gizmo.axis = null;
  }

  dispose() {
    this.disposed = true;
    for (const [type, handler] of Object.entries(this.handlers)) {
      this.canvas.removeEventListener(type, handler, true);
    }
    window.removeEventListener("keydown", this.onKeyDown);
    const pointerId = this.drag?.id ?? this.gizmoPointerId;
    if (pointerId != null && this.canvas.hasPointerCapture(pointerId)) {
      this.canvas.releasePointerCapture(pointerId);
    }
    this.drag = null;
    this.setCursor();
    this.cursorStyle.remove();
    this.gizmo.detach();
    this.gizmo.dispose();
    this.helper.removeFromParent();
    this.gui.destroy();
    this.setGhost(false);
    this.mountain.visible = this.mountainVisible;
    this.controls.enabled = true;
  }
}
