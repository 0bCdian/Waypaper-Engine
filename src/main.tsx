import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import ErrorBoundary from "./components/layout/ErrorBoundary";
import { useUserThemesStore } from "./stores/userThemesStore";
import { daemonClient } from "@/client";
import { findTheme, initialThemeName } from "./themes/themes";
import { paintTheme } from "./themes/themeCss";
import "./index.css";

const initialTheme = findTheme(initialThemeName());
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
