import Button3D from "./Button3D.js";
import AnimOrange from "./anims/orange/AnimOrange.js";
import AnimRed from "./anims/red/AnimRed.js";
import AnimGreen from "./anims/green/AnimGreen.js";
import AnimBlack from "./anims/black/AnimBlack.js";
import AnimBlue from "./anims/blue/AnimBlue.js";
import AnimPink from "./anims/pink/AnimPink.js";

const rowsZ = [-2.75, 0, 2.75];
const buttonX = 5.6;

const configs = [
  { id: "orange", color: "#e88b35", side: -1, row: 0, Anim: AnimOrange },
  { id: "red", color: "#e04848", side: -1, row: 1, Anim: AnimRed },
  { id: "green", color: "#7ec96a", side: -1, row: 2, Anim: AnimGreen },
  { id: "black", color: "#14161b", side: 1, row: 0, Anim: AnimBlack },
  { id: "blue", color: "#3a86e8", side: 1, row: 1, Anim: AnimBlue },
  { id: "pink", color: "#f078a8", side: 1, row: 2, Anim: AnimPink },
];

export default class Stations {
  constructor({ scene, camera, domElement, thickness }) {
    const buttonSize = 1.15;
    this.scene = scene;
    this.camera = camera;
    this.items = configs.map((config) => {
      const button = new Button3D({
        size: buttonSize,
        height: thickness,
        baseY: -thickness,
        mode: "toggle",
        color: config.color,
        camera,
        domElement,
      });
      button.mesh.castShadow = true;
      button.mesh.receiveShadow = true;
      button.mesh.position.x = config.side * buttonX;
      button.mesh.position.z = rowsZ[config.row];
      scene.add(button.mesh);
      return { ...config, button, playing: false };
    });
  }

  sectionBounds() {
    const rowBounds = [
      { zMin: -Infinity, zMax: -2 },
      { zMin: -2, zMax: 0.5 },
      { zMin: 0.5, zMax: Infinity },
    ];
    return this.items.map((station) => ({
      id: station.id,
      xMin: station.side < 0 ? -Infinity : 0,
      xMax: station.side < 0 ? 0 : Infinity,
      ...rowBounds[station.row],
    }));
  }

  createAnims({ mountain, theme, table }) {
    for (const station of this.items) {
      const { Anim } = station;
      station.anim = new Anim({
        scene: this.scene,
        mountain,
        sectionId: station.id,
        color: station.color,
        theme,
        table,
        camera: this.camera,
      });
    }
  }

  update(delta) {
    for (const station of this.items) {
      station.button.update();
      station.anim.update(delta);
    }
  }

  dispose() {
    for (const station of this.items) {
      station.anim.dispose();
      station.button.dispose();
    }
  }
}
