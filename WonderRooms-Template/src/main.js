import App from "./App.js";
import "./style.css";

const params = new URLSearchParams(window.location.search);
const app = params.has("Metallic")
  ? import("./Test/metallic.js").then(({ default: preview }) => preview())
  : App.create();

if (import.meta.hot) {
  import.meta.hot.dispose(() => app.then((instance) => instance.dispose()));
}
