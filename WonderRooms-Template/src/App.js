import { readUrlParams } from "./SceneConfig.js";
import Stage from "./Stage.js";
import TableModel from "./TableModel.js";
import TableDebug from "./TableDebug.js";
import Lights from "./Lights.js";
import Stations from "./Stations.js";
import MountainModel from "./MountainModel.js";
import LocalSync from "./LocalSync.js";
import SectionGobo from "./SectionGobo.js";
import TopoLines from "./TopoLines.js";

export default class App {
  static async create() {
    const config = readUrlParams();
    const Sync = config.isMulti ? LocalSync : (await import("./StationSync.js")).default;
    return new App(config, Sync);
  }

  constructor(config, Sync) {
    const { theme, lighting, sectionGobo } = config;
    const stage = new Stage(theme.background);
    const { scene, camera, renderer } = stage;
    renderer.shadowMap.enabled = lighting;
    const table = new TableModel({ lit: lighting, scale: 1.11, x: -0.0666, y: -0.1644, z: 0.0527, rotation: -1.5708 });
    scene.add(table.group);
    const lights = lighting ? new Lights() : null;
    if (lights) scene.add(lights.group);

    const stations = new Stations({
      scene,
      camera,
      domElement: renderer.domElement,
      table,
      lit: lighting,
    });
    const mountain = new MountainModel({ sections: stations.sectionBounds(), lit: lighting });
    scene.add(mountain.group);
    const tableDebug = config.debugTable ? new TableDebug({ table, mountain, stage, scene }) : null;
    const gobo = sectionGobo ? new SectionGobo({ mountain }) : null;
    if (gobo) scene.add(gobo.group);
    stations.createAnims({ mountain, theme, table });
    const topo = config.topo ? new TopoLines({ mountain, stations: stations.items, gui: config.topoGui }) : null;
    const sync = new Sync(stations.items, config);

    stage.start((delta) => {
      stations.update(delta);
      topo?.update();
      stage.render(scene);
    });

    this.dispose = () => {
      sync.dispose();
      topo?.dispose();
      stations.dispose();
      gobo?.dispose();
      tableDebug?.dispose();
      mountain.dispose();
      lights?.dispose();
      table.dispose();
      stage.dispose();
    };
  }
}
