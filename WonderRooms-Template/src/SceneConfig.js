export function readUrlParams() {
  const themes = {
    orange: { background: "#ead1bc", floor: "#c46d3b" },
    pink: { background: "#e8cad7", floor: "#b85c84" },
    green: { background: "#c5dbc4", floor: "#568f5b" },
    black: { background: "#78808e", floor: "#575e6b" },
    blue: { background: "#b8d0ee", floor: "#3d6cb3" },
    red: { background: "#830a0a", floor: "#b73a3a" }, //#830a0a
  };
  const params = new URLSearchParams(window.location.search);
  const lighting = params.get("lighting");
  let color = params.get("color")?.toLowerCase();

  const isMulti = color === "multi";
  if (!isMulti && !Object.hasOwn(themes, color)) {
    const colors = Object.keys(themes);
    color = colors[Math.floor(Math.random() * colors.length)];
    params.set("color", color);
    window.history.replaceState(null, "", `?${params.toString()}`);
  }

  return {
    sceneId: color,
    userName: params.get("name") || "ecal-mid2",
    theme: isMulti
      ? { background: "#830a0a", floor: "#b73a3a" }
      : themes[color],
    isMulti,
    lighting: lighting !== "0",
    sectionGobo: lighting === "1",
    topo: params.get("topo") === "1" || color === "red" || isMulti,
    topoGui: params.get("topo") === "1",
    debugTable: params.get("debugTable") === "1",
  };
}
