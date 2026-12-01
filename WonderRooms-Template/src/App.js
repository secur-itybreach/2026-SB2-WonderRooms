import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import FloorTexture from "./FloorTexture.js";
import Button3D from "./Button3D.js";
import MountainModel from "./MountainModel.js";
import RemoteControl from "./RemoteControl.js";

export default class App {
  constructor() {
    this.readUrlParams();
    this.createScene();
    this.createCamera();
    this.createRenderer();
    this.createStations();
    this.createFloor();
    this.createButtons();
    this.createMountain();
    this.createRemoteControl();
    this.createLights();
    this.createControls();
    this.setupEvents();
    this.resize();
    this.startAnimation();
  }

  readUrlParams() {
    // La scène est toujours la rouge : identifiant fixe et thème unique.
    const params = new URLSearchParams(window.location.search);
    this.sceneId = "red";
    this.userName = params.get("name") || "ecal-mid2";
    this.theme = { background: "#e69a96", floor: "#b83b3b" };
  }

  createScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.theme.background);
    document.documentElement.style.backgroundColor = this.theme.background;
    document.body.style.backgroundColor = this.theme.background;
  }

  createCamera() {
    this.camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 100);
    this.camera.position.set(12, 13.5, 12);
    this.camera.lookAt(0, 0, 0);
  }

  createRenderer() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    document.body.appendChild(this.renderer.domElement);
  }

  createStations() {
    // Boutons répartis sur 3 rangées à l'extérieur de la dalle (bord à x = ±4,7),
    // la montagne au centre.
    const rowsZ = [-2.75, 0, 2.75];
    const buttonX = 5.6;

    const configs = [
      { id: "orange", color: "#e88b35", side: -1, row: 0 },
      { id: "pink", color: "#f078a8", side: -1, row: 1 },
      { id: "green", color: "#7ec96a", side: -1, row: 2 },
      { id: "black", color: "#14161b", side: 1, row: 0 },
      { id: "blue", color: "#3a86e8", side: 1, row: 1 },
      { id: "red", color: "#e04848", side: 1, row: 2 },
    ];

    this.stations = configs.map((config) => ({
      ...config,
      buttonPosition: { x: config.side * buttonX, z: rowsZ[config.row] },
      button: null,
    }));
  }

  createFloor() {
    const size = 9.4;
    const thickness = 0.26;
    const cornerRadius = 0.65;
    const bevel = 0.035;
    this.floorSize = size;
    this.floorThickness = thickness;

    // Carré aux coins arrondis extrudé pour adoucir la silhouette de la plateforme.
    const half = size / 2 - bevel;
    const r = cornerRadius - bevel;
    const shape = new THREE.Shape()
      .moveTo(-half + r, -half)
      .lineTo(half - r, -half)
      .absarc(half - r, -half + r, r, -Math.PI / 2, 0, false)
      .lineTo(half, half - r)
      .absarc(half - r, half - r, r, 0, Math.PI / 2, false)
      .lineTo(-half + r, half)
      .absarc(-half + r, half - r, r, Math.PI / 2, Math.PI, false)
      .lineTo(-half, -half + r)
      .absarc(-half + r, -half + r, r, Math.PI, Math.PI * 1.5, false);

    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: thickness - bevel * 2,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 4,
      curveSegments: 24,
    });
    geometry.rotateX(-Math.PI / 2);
    geometry.computeBoundingBox();
    // Aligner exactement la face supérieure à y = 0.
    geometry.translate(0, -geometry.boundingBox.max.y, 0);

    // ExtrudeGeometry exprime ses UV en unités du monde : 0.5 répète le grain tous les 2 m.
    this.floorTexture = new FloorTexture(
      this.renderer.capabilities.getMaxAnisotropy(),
      0.5,
      0.5,
    );
    const material = new THREE.MeshStandardMaterial({
      color: this.theme.floor,
      map: this.floorTexture,
      bumpMap: this.floorTexture,
      bumpScale: 0.025,
      roughness: 0.95,
      metalness: 0,
    });

    this.floor = new THREE.Mesh(geometry, material);
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);
  }

  createButtons() {
    const buttonSize = 1.15;
    const height = this.floorThickness;
    for (const station of this.stations) {
      station.button = new Button3D({
        size: buttonSize,
        height,
        // Base alignée sur le dessous de la dalle : le dessus affleure le sol (y = 0).
        baseY: -this.floorThickness,
        mode: "toggle",
        color: station.color,
        camera: this.camera,
        domElement: this.renderer.domElement,
      });
      station.button.mesh.castShadow = true;
      station.button.mesh.receiveShadow = true;
      station.button.mesh.position.x = station.buttonPosition.x;
      station.button.mesh.position.z = station.buttonPosition.z;
      this.scene.add(station.button.mesh);
    }
  }

  createMountain() {
    // 8,6 unités de large : marge de 0,4 avec le bord de la dalle (9,4), coins arrondis compris.
    this.mountain = new MountainModel({ file: "moutain-test.glb", width: 8.6 });
    this.scene.add(this.mountain.group);
  }

  createRemoteControl() {
    this.remoteControl = new RemoteControl({
      id: this.sceneId,
      name: this.userName,
      onUpdate: (connections) => this.handleRemoteUpdate(connections),
    });
  }

  createLights() {
    const ambient = new THREE.HemisphereLight("#fff5e8", "#7e94aa", 1.7);
    const sunlight = new THREE.DirectionalLight("#ffe9cf", 1.8);
    sunlight.position.set(-6, 14, 10);
    sunlight.castShadow = true;
    sunlight.shadow.mapSize.set(2048, 2048);
    sunlight.shadow.camera.left = -8;
    sunlight.shadow.camera.right = 8;
    sunlight.shadow.camera.top = 8;
    sunlight.shadow.camera.bottom = -8;
    sunlight.shadow.radius = 4;
    sunlight.shadow.intensity = 0.45;
    this.scene.add(ambient, sunlight);
  }

  createControls() {
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableRotate = false;
    this.controls.enablePan = false;
    this.controls.enableZoom = true;
    this.controls.minZoom = 0.6;
    this.controls.maxZoom = 3;
    this.controls.zoomSpeed = 0.8;
    this.controls.update();
  }

  setupEvents() {
    this.onResize = this.resize.bind(this);
    window.addEventListener("resize", this.onResize);
    this.onButtonClick = this.handleButtonClick.bind(this);
    for (const station of this.stations) {
      station.button.addEventListener("button-click", this.onButtonClick);
    }
  }

  handleButtonClick(event) {
    console.log("Button clicked", event.detail);
    const station = this.stations.find((s) => s.button === event.detail.button);
    if (!station) return;

    this.remoteControl.send({
      target: station.id,
      active: event.detail.active,
    });
  }

  handleRemoteUpdate(connections) {
    const ownConnections = this.sceneId ? connections[this.sceneId] : null;

    for (const station of this.stations) {
      // En mode toggle, garder chaque bouton synchronisé avec son entrée Firebase.
      if (this.sceneId && station.button.mode === "toggle") {
        station.button.active =
          ownConnections?.[station.id]?.position === "down";
      }
    }
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const aspect = width / height;
    // Garder le carré 9,4 × 9,4 entier visible, même dans une fenêtre verticale.
    const halfHeight = 7.6 / Math.min(aspect, 1);
    this.camera.left = -halfHeight * aspect;
    this.camera.right = halfHeight * aspect;
    this.camera.top = halfHeight;
    this.camera.bottom = -halfHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  startAnimation() {
    this.renderer.setAnimationLoop(this.render.bind(this));
  }

  render() {
    this.controls.update();
    for (const station of this.stations) station.button.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    window.removeEventListener("resize", this.onResize);
    this.renderer.setAnimationLoop(null);
    this.remoteControl.dispose();
    this.controls.dispose();
    for (const station of this.stations) {
      station.button.removeEventListener("button-click", this.onButtonClick);
      station.button.dispose();
    }
    this.mountain.dispose();
    this.floor.geometry.dispose();
    this.floor.material.dispose();
    this.floorTexture.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
