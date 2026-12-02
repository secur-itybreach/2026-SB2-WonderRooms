import RemoteControl from "./RemoteControl.js";

export default class StationSync {
  constructor(stations, { sceneId, userName }) {
    this.stations = stations;
    this.sceneId = sceneId;
    this.remoteControl = new RemoteControl({
      id: sceneId,
      name: userName,
      onUpdate: (connections) => this.handleRemoteUpdate(connections),
    });
    this.onButtonClick = (event) => this.handleButtonClick(event);
    for (const station of stations) {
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
      if (this.sceneId && station.button.mode === "toggle") {
        station.button.active =
          ownConnections?.[station.id]?.position === "down";
      }

      const senderCommand = this.sceneId
        ? connections[station.id]?.[this.sceneId]
        : null;
      station.playing = senderCommand?.position === "down";
      station.anim.setActive(station.playing);
    }
  }

  dispose() {
    this.remoteControl.dispose();
    for (const station of this.stations) {
      station.button.removeEventListener("button-click", this.onButtonClick);
    }
  }
}
