import { readUrlParams } from "./SceneConfig.js";
import Stage from "./Stage.js";
import Floor from "./Floor.js";
import Lights from "./Lights.js";
import Stations from "./Stations.js";
import MountainModel from "./MountainModel.js";
import LocalSync from "./LocalSync.js";
import SectionGobo from "./SectionGobo.js";

export default class App {
  static async create() {
    const config = readUrlParams();
    const Sync = config.isMulti ? LocalSync : (await import("./StationSync.js")).default;
    return new App(config, Sync);
  }

  constructor(config, Sync) {
    const { theme } = config;
    const stage = new Stage(theme.background);
    const { scene, camera, renderer } = stage;
    const floor = new Floor({
      color: theme.floor,
      maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    });
    const lights = new Lights();
    scene.add(floor.mesh, lights.group);

    const stations = new Stations({
      scene,
      camera,
      domElement: renderer.domElement,
      thickness: floor.thickness,
    });
    const mountain = new MountainModel({ sections: stations.sectionBounds() });
    scene.add(mountain.group);
    const gobo = new SectionGobo({ mountain });
    scene.add(gobo.group);
    stations.createAnims({ mountain, theme });
    const sync = new Sync(stations.items, config);

    stage.start((delta) => {
      stations.update(delta);
      stage.render(scene);
    });

    this.dispose = () => {
      sync.dispose();
      stations.dispose();
      gobo.dispose();
      mountain.dispose();
      lights.dispose();
      floor.dispose();
      stage.dispose();
    };
  }
}
