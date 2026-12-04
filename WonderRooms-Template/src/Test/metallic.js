import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createSideFill } from "../Lights.js";
import TableModel from "../TableModel.js";

export default async function createMetallicPreview() {
  const title = document.title;
  document.title = "Metallic Table Preview";
  const panel = document.createElement("div");
  panel.style.cssText = "position:fixed;top:12px;left:12px;padding:8px 12px;border-radius:6px;" +
    "background:#15171c;color:#fff;font:14px system-ui,sans-serif";
  panel.innerHTML = `
    <label><input id="metallic" type="checkbox" checked disabled> Metallic materials</label>
    <p role="status" style="margin:4px 0 0">Loading table…</p>`;
  document.body.appendChild(panel);
  const status = panel.querySelector('[role="status"]');
  const disposePreview = await previewTable(panel.querySelector("#metallic"), status).catch((error) => {
    status.textContent = "Could not load the table preview.";
    console.error(error);
  });

  return {
    dispose() {
      disposePreview?.();
      panel.remove();
      document.title = title;
    },
  };
}

async function previewTable(metallic, status) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x300100);

  const table = new TableModel();
  scene.add(table.group);
  const fill = createSideFill();
  scene.add(fill);
  const disposeScene = () => {
    fill.dispose();
    table.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
  await table.ready.catch((error) => {
    disposeScene();
    throw error;
  });

  const bounds = new THREE.Box3().setFromObject(table.group).getBoundingSphere(new THREE.Sphere());
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  camera.position.copy(bounds.center).addScaledVector(new THREE.Vector3(1, 1.12, 1), bounds.radius * 2);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(bounds.center);
  controls.minZoom = 0.5;
  controls.maxZoom = 6;
  controls.update();

  const render = () => renderer.render(scene, camera);
  const resize = () => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const aspect = width / height;
    const halfHeight = bounds.radius * 1.08 / Math.min(aspect, 1);
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    render();
  };
  const onToggle = () => {
    table.setMetallic(metallic.checked);
    render();
  };

  window.addEventListener("resize", resize);
  controls.addEventListener("change", render);
  metallic.addEventListener("change", onToggle);
  metallic.disabled = false;
  resize();
  status.hidden = true;

  return () => {
    window.removeEventListener("resize", resize);
    controls.removeEventListener("change", render);
    metallic.removeEventListener("change", onToggle);
    controls.dispose();
    disposeScene();
  };
}
