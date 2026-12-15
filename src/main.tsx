import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/App";
import { initPwaInstallListeners } from "./lib/pwa";
import "./index.css";

initPwaInstallListeners();

async function registerSW() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("/sw.js", {
      scope: "/connect",
    });
  } catch {
    // SW not supported or blocked; continue without it
  }
}

void registerSW();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
