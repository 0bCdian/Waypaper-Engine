import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import ErrorBoundary from "./components/ErrorBoundary";
import { useUserThemesStore } from "./stores/userThemesStore";
import { daemonClient } from "./client/daemonClient";
import { findTheme } from "./themes/themes";
import { paintTheme } from "./themes/themeCss";
import "./index.css";

const persisted = localStorage.getItem("waypaper-theme");
const initialTheme =
  findTheme(persisted ?? "") ??
  findTheme(
    window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "kolision-raw-dark"
      : "kolision-raw",
  );
if (initialTheme) paintTheme(initialTheme);

const root = document.getElementById("root");
if (root === null) {
  throw new Error("Could not find root div element");
}

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

const loadUserThemes = () => void useUserThemesStore.getState().loadFromDaemon();
loadUserThemes();
daemonClient.on("themes_changed", loadUserThemes);
daemonClient.on("sse_reconnected", loadUserThemes);
