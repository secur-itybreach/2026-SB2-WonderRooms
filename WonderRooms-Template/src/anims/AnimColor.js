export default class AnimColor {
  constructor({ mountain, sectionId, color }) {
    this.mountain = mountain;
    this.sectionId = sectionId;
    this.color = color;
  }

  setActive(active) {
    this.mountain.setSectionColor(this.sectionId, active ? this.color : null);
  }

  update() {}

  dispose() {}
}
