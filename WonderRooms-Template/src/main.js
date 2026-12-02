import App from "./App.js";
import "./style.css";

const app = App.create();

if (import.meta.hot) {
  import.meta.hot.dispose(() => app.then((instance) => instance.dispose()));
}
