import TableButton from "./TableButton.js";
import AnimOrange from "./anims/orange/AnimOrange.js";
import AnimRed from "./anims/red/AnimRed.js";
import AnimGreen from "./anims/green/AnimGreen.js";
import AnimBlack from "./anims/black/AnimBlack.js";
import AnimBlue from "./anims/blue/AnimBlue.js";
import AnimPink from "./anims/pink/AnimPink.js";

const configs = [
  { id: "orange", model: "Orange", color: "#e88b35", side: -1, row: 0, Anim: AnimOrange },
  { id: "red", model: "Red", color: "#e04848", side: -1, row: 1, Anim: AnimRed },
  { id: "green", model: "Green", color: "#7ec96a", side: -1, row: 2, Anim: AnimGreen },
  { id: "black", model: "BlackWhite", color: "#14161b", side: 1, row: 0, Anim: AnimBlack },
  { id: "blue", model: "Blue", color: "#3a86e8", side: 1, row: 1, Anim: AnimBlue },
  { id: "pink", model: "Pink", color: "#f078a8", side: 1, row: 2, Anim: AnimPink },
];

export default class Stations {
  constructor({ scene, table, camera, domElement }) {
    this.domElement = domElement;
    this.defaultCursor = domElement.style.cursor;
    this.scene = scene;
    this.camera = camera;
    this.items = configs.map((config) => {
      const button = new TableButton({
        name: config.model,
        parent: table.group,
        mode: "toggle",
        color: config.color,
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
