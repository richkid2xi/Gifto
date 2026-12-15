import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/App";
import "./index.css";

let swRegistered = false;

async function registerSW() {
  if (swRegistered) return;
  try {
    const registration = await navigator.serviceWorker.register("/sw.js", {
      scope: "/connect",
    });
    swRegistered = true;
    // On iOS, show install prompt hint
    if (
      (window.navigator as Navigator & { standalone?: boolean }).standalone === false &&
      "serviceWorker" in navigator
    ) {
      // iOS not-installed: leave SW unactivated for now; user opens /connect in Safari
    }
  } catch (e) {
    // SW not supported or blocked; continue without it
  }
}

registerSW().then(() => {
  // hydration / ready handled by React root render
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
