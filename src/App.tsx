import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { Routes, Route, HashRouter } from "react-router-dom";
import Modals from "./components/Modals";
import { ThemeProvider } from "./contexts/ThemeContext";
import { useLoadAppConfig } from "./hooks/useLoadAppConfig";
import { useSyncAppTypography } from "./hooks/useSyncAppTypography";
import { useLoadMonitors } from "./hooks/useLoadMonitors";
import { useResyncOnReconnect } from "./hooks/useResyncOnReconnect";
import { useRealTimeImageProcessing } from "./hooks/useRealTimeImageProcessing";
import useNotifications from "./hooks/useNotifications";
import ToastContainer from "./components/ToastContainer";
import ImageDetailSidebar from "./components/ImageDetailSidebar";
import ContextMenu from "./components/ContextMenu";
import ConfirmDialog from "./components/ConfirmDialog";
import { ModernAppLayout } from "./components/layout/ModernAppLayout";
import { useSettingsModalStore } from "./stores/settingsModalStore";

const Home = lazy(() => import("./routes/Home"));
const Wallhaven = lazy(() => import("./routes/Wallhaven"));
const History = lazy(() => import("./routes/History"));
const ShaderStudio = lazy(() => import("./routes/ShaderStudio"));

function SettingsShortcut() {
  const openModal = useSettingsModalStore((s) => s.openModal);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ",") {
        e.preventDefault();
        openModal();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [openModal]);
  return null;
}

function InertBehindSettings({ children }: { children: ReactNode }) {
  const settingsOpen = useSettingsModalStore((s) => s.open);
  return (
    <div className="contents" inert={settingsOpen}>
      {children}
    </div>
  );
}

const App = () => {
  useLoadAppConfig()();
  useSyncAppTypography();
  useLoadMonitors();
  useResyncOnReconnect();
  useRealTimeImageProcessing();
  useNotifications();
  return (
    <ThemeProvider defaultTheme="kolision-raw" persist={true}>
      <HashRouter>
        <SettingsShortcut />
        <ToastContainer />
        <ContextMenu />
        <ConfirmDialog />
        <InertBehindSettings>
          <ModernAppLayout>
            <Suspense fallback={<div className="skeleton w-full h-full" />}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/wallhaven" element={<Wallhaven />} />
                <Route path="/history" element={<History />} />
                <Route path="/shader-studio" element={<ShaderStudio />} />
              </Routes>
            </Suspense>
          </ModernAppLayout>
          <ImageDetailSidebar />
        </InertBehindSettings>
        <Modals />
      </HashRouter>
    </ThemeProvider>
  );
};

export default App;
