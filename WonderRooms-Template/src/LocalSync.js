export default class LocalSync {
  constructor(stations) {
    this.listeners = stations.map((station) => {
      const onClick = (event) => {
        station.playing = event.detail.active;
        station.anim.setActive(station.playing);
      };
      station.button.addEventListener("button-click", onClick);
      return { button: station.button, onClick };
    });
  }

  dispose() {
    for (const { button, onClick } of this.listeners) {
      button.removeEventListener("button-click", onClick);
    }
  }
}
