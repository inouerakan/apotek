import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App";
import { translateValidation } from "./utils/validity";

translateValidation();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
