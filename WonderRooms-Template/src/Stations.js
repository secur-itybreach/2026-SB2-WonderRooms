import TableButton from "./TableButton.js";
import AnimOrange from "./anims/orange/AnimOrange.js";
import AnimRed from "./anims/red/AnimRed.js";
import AnimGreen from "./anims/green/AnimGreen.js";
import AnimBlack from "./anims/black/AnimBlack.js";
import AnimBlue from "./anims/blue/AnimBlue.js";
import AnimPink from "./anims/pink/AnimPink.js";

const configs = [
  { id: "orange", node: "OrangeButton", color: "#e88b35", side: -1, row: 0, Anim: AnimOrange, glowColor: "#ff6d2e" },
  { id: "red", node: "RedButton", color: "#e04848", side: -1, row: 1, Anim: AnimRed, glowColor: "#ff2d2d" },
  { id: "green", node: "GreenButton", color: "#7ec96a", side: -1, row: 2, Anim: AnimGreen, glowColor: "#29ff2e" },
  { id: "black", node: "WhiteButton", color: "#14161b", side: 1, row: 0, Anim: AnimBlack, restOffset: -0.05, glowColor: "#ffffff" },
  { id: "blue", node: "BlueButton", color: "#3a86e8", side: 1, row: 1, Anim: AnimBlue, restOffset: -0.05, glowColor: "#1a66ff", glow: 1.3, halo: 9 },
  { id: "pink", node: "PinkButton", color: "#f078a8", side: 1, row: 2, Anim: AnimPink, restOffset: -0.05, glowColor: "#ff28b4" },
];

export default class Stations {
  constructor({ scene, table, camera, domElement }) {
    this.domElement = domElement;
    this.defaultCursor = domElement.style.cursor;
    this.scene = scene;
    this.camera = camera;
    this.items = configs.map((config) => {
      const button = new TableButton({
        name: config.node,
        table,
        mode: "toggle",
        color: config.color,
        glowColor: config.glowColor,
        glow: config.glow,
        halo: config.halo,
        restOffset: config.restOffset,
        pressRatio: config.pressRatio,
        camera,
        domElement,
      });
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
    let hovered = false;
    for (const station of this.items) {
      if (station.button.update()) hovered = true;
      station.anim.update(delta);
    }
    this.domElement.style.cursor = hovered ? "pointer" : this.defaultCursor;
  }

  dispose() {
    for (const station of this.items) {
      station.anim.dispose();
      station.button.dispose();
    }
    this.domElement.style.cursor = this.defaultCursor;
  }
}
