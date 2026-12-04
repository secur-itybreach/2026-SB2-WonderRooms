import * as THREE from "three";
import GUI from "three/addons/libs/lil-gui.module.min.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";

const STORAGE_KEY = "wonderrooms.topoLines.v2";

const DEFAULTS = {
  spacing: 0.12,
  offset: 0,
  sides: false,
  width: 1.5,
  indexEvery: 5,
  indexWidth: 3,
  lift: 0.004,
  intensity: 1,
  opacity: 1,
  zones: {
    orange: { color: "#e88b35", intensity: 1, opacity: 1, visible: true },
    black: { color: "#ffffff", intensity: 1, opacity: 1, visible: true },
    pink: { color: "#f078a8", intensity: 1, opacity: 1, visible: true },
    blue: { color: "#3a86e8", intensity: 1, opacity: 1, visible: true },
    red: { color: "#e04848", intensity: 1, opacity: 1, visible: true },
    green: { color: "#7ec96a", intensity: 1, opacity: 1, visible: true },
  },
};

export default class TopoLines {
  constructor({ mountain, gui = false }) {
    this.mountain = mountain;
    this.settings = this.load();
    this.disposed = false;
    this.group = new THREE.Group();
    this.zones = Object.fromEntries(Object.keys(DEFAULTS.zones).map((id) => [id, {
      triangles: null,
      bounds: null,
      minor: createLines(),
      major: createLines(),
    }]));
    for (const zone of Object.values(this.zones)) this.group.add(zone.minor, zone.major);

    mountain.ready.then(() => {
      if (this.disposed) return;
      mountain.group.add(this.group);
      mountain.group.updateMatrixWorld(true);
      for (const [id, zone] of Object.entries(this.zones)) {
        zone.bounds = mountain.getSectionBounds(id);
        zone.triangles = collectTriangles(mountain, id);
      }
      this.rebuild();
      this.apply();
      if (gui) this.createGui();
    });
  }

  load() {
    const settings = structuredClone(DEFAULTS);
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved) {
        const { zones, ...global } = saved;
        for (const key of Object.keys(global)) if (key in settings) settings[key] = global[key];
        for (const id of Object.keys(settings.zones)) Object.assign(settings.zones[id], zones?.[id]);
      }
    } catch {}
    return settings;
  }

  save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
  }

  rebuild() {
    const { spacing, offset, sides, indexEvery } = this.settings;
    for (const zone of Object.values(this.zones)) {
      if (!zone.triangles || !zone.bounds) continue;
      const { minor, major } = sliceContours(zone.triangles, zone.bounds, {
        spacing: Math.max(spacing, 0.005),
        offset: offset * spacing,
        sides,
        indexEvery,
      });
      setPositions(zone.minor, minor);
      setPositions(zone.major, major);
    }
  }

  apply() {
    const s = this.settings;
    this.group.position.y = s.lift;
    for (const [id, zone] of Object.entries(this.zones)) {
      const config = s.zones[id];
      for (const [lines, width] of [[zone.minor, s.width], [zone.major, s.indexWidth]]) {
        lines.visible = config.visible;
        lines.material.color.set(config.color).multiplyScalar(config.intensity * s.intensity);
        lines.material.opacity = config.opacity * s.opacity;
        lines.material.linewidth = width;
      }
    }
  }

  createGui() {
    const gui = this.gui = new GUI({ title: "Topographie" });
    const s = this.settings;
    const look = () => { this.apply(); this.save(); };
    const shape = () => { this.rebuild(); this.save(); };

    gui.add(s, "spacing", 0.02, 0.6, 0.005).name("Espacement").listen().onFinishChange(shape);
    gui.add(s, "offset", 0, 1, 0.01).name("Niveau (décalage)").listen().onFinishChange(shape);
    gui.add(s, "sides").name("Lignes sur les côtés").listen().onChange(shape);
    gui.add(s, "width", 0.25, 8, 0.05).name("Épaisseur (px)").listen().onChange(look);
    gui.add(s, "indexEvery", 0, 10, 1).name("Courbe maîtresse tous les").listen().onFinishChange(shape);
    gui.add(s, "indexWidth", 0.25, 12, 0.05).name("Épaisseur maîtresse (px)").listen().onChange(look);
    gui.add(s, "lift", 0, 0.03, 0.0005).name("Décollement").listen().onChange(look);
    gui.add(s, "intensity", 0, 5, 0.01).name("Intensité globale").listen().onChange(look);
    gui.add(s, "opacity", 0, 1, 0.01).name("Opacité globale").listen().onChange(look);
    for (const [id, zone] of Object.entries(s.zones)) {
      const folder = gui.addFolder(id).close();
      folder.add(zone, "visible").name("Visible").listen().onChange(look);
      folder.addColor(zone, "color").name("Couleur").listen().onChange(look);
      folder.add(zone, "intensity", 0, 5, 0.01).name("Intensité").listen().onChange(look);
      folder.add(zone, "opacity", 0, 1, 0.01).name("Opacité").listen().onChange(look);
    }
    gui.add({ reset: () => this.reset() }, "reset").name("Reset");
    gui.add({ copy: () => this.copy() }, "copy").name("Copier les valeurs");
  }

  reset() {
    localStorage.removeItem(STORAGE_KEY);
    const { zones, ...global } = structuredClone(DEFAULTS);
    Object.assign(this.settings, global);
    for (const id of Object.keys(zones)) Object.assign(this.settings.zones[id], zones[id]);
    this.rebuild();
    this.apply();
  }

  async copy() {
    const text = JSON.stringify(this.settings, null, 2);
    console.log(text);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      window.prompt("Valeurs topographie", text);
    }
  }

  dispose() {
    this.disposed = true;
    this.gui?.destroy();
    this.group.removeFromParent();
    for (const zone of Object.values(this.zones)) {
      for (const lines of [zone.minor, zone.major]) {
        lines.geometry.dispose();
        lines.material.dispose();
      }
    }
  }
}

function createLines() {
  const material = new LineMaterial({
    color: 0xffffff,
    linewidth: 1.5,
    transparent: true,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const lines = new LineSegments2(new LineSegmentsGeometry(), material);
  lines.renderOrder = 1;
  lines.frustumCulled = false;
  return lines;
}

function setPositions(lines, positions) {
  lines.geometry.dispose();
  lines.geometry = new LineSegmentsGeometry();
  lines.geometry.setPositions(positions);
}

function collectTriangles(mountain, id) {
  const toLocal = new THREE.Matrix4().copy(mountain.group.matrixWorld).invert();
  const matrix = new THREE.Matrix4();
  const vertex = new THREE.Vector3();
  const out = [];
  for (const mesh of mountain.getSectionMeshes(id)) {
    matrix.multiplyMatrices(toLocal, mesh.matrixWorld);
    const position = mesh.geometry.attributes.position;
    const index = mesh.geometry.index;
    const local = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(matrix);
      local[i * 3] = vertex.x;
      local[i * 3 + 1] = vertex.y;
      local[i * 3 + 2] = vertex.z;
    }
    const count = index ? index.count : position.count;
    const triangles = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const v = index ? index.getX(i) : i;
      triangles[i * 3] = local[v * 3];
      triangles[i * 3 + 1] = local[v * 3 + 1];
      triangles[i * 3 + 2] = local[v * 3 + 2];
    }
    out.push(triangles);
  }
  return out;
}

function sliceContours(meshes, bounds, { spacing, offset, sides, indexEvery }) {
  const minor = [];
  const major = [];
  const p = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const hit = [];

  for (const tri of meshes) {
    for (let t = 0; t < tri.length; t += 9) {
      for (let k = 0; k < 3; k++) {
        p[k][0] = tri[t + k * 3];
        p[k][1] = tri[t + k * 3 + 1];
        p[k][2] = tri[t + k * 3 + 2];
      }
      if (!sides) {
        const ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2];
        const vx = p[2][0] - p[0][0], vy = p[2][1] - p[0][1], vz = p[2][2] - p[0][2];
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const length = Math.hypot(nx, ny, nz);
        if (length === 0 || Math.abs(ny) / length < 0.25) continue;
      }
      const yMin = Math.min(p[0][1], p[1][1], p[2][1]);
      const yMax = Math.max(p[0][1], p[1][1], p[2][1]);
      const first = Math.ceil((yMin - offset) / spacing);
      const last = Math.floor((yMax - offset) / spacing);
      for (let level = first; level <= last; level++) {
        const height = offset + level * spacing;
        hit.length = 0;
        for (let e = 0; e < 3; e++) {
          const a = p[e];
          const b = p[(e + 1) % 3];
          const aboveA = a[1] >= height;
          const aboveB = b[1] >= height;
          if (aboveA === aboveB) continue;
          const f = (height - a[1]) / (b[1] - a[1]);
          hit.push(a[0] + (b[0] - a[0]) * f, height, a[2] + (b[2] - a[2]) * f);
        }
        if (hit.length !== 6) continue;
        const target = indexEvery > 0 && level % indexEvery === 0 ? major : minor;
        clipSegment(hit, bounds, target);
      }
    }
  }
  return { minor, major };
}

function clipSegment(s, { xMin, xMax, zMin, zMax }, out) {
  const dx = s[3] - s[0];
  const dz = s[5] - s[2];
  let t0 = 0;
  let t1 = 1;
  const checks = [[-dx, s[0] - xMin], [dx, xMax - s[0]], [-dz, s[2] - zMin], [dz, zMax - s[2]]];
  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return;
  }
  out.push(
    s[0] + dx * t0, s[1], s[2] + dz * t0,
    s[0] + dx * t1, s[4], s[2] + dz * t1,
  );
}
