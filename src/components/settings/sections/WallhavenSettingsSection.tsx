import type React from "react";
import { useState } from "react";
import { cn } from "@/utils/cn";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShallow } from "zustand/react/shallow";
import { SettingRow } from "../SettingRow";
import { WallhavenDisclaimerModal } from "@/components/WallhavenDisclaimerModal";

interface WallhavenSettingsSectionProps {
  className?: string;
}

const WallhavenSettingsSection: React.FC<WallhavenSettingsSectionProps> = ({ className }) => {
  const { config, saveConfigSection } = useSettingsStore(
    useShallow((s) => ({
      config: s.config,
      saveConfigSection: s.saveConfigSection,
    })),
  );

  const [showKey, setShowKey] = useState(false);
  const [keyDraft, setKeyDraft] = useState<string | null>(null);
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const [testStatus, setTestStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [testMessage, setTestMessage] = useState("");

  if (!config) return null;

  const wallhaven = config.wallhaven ?? {
    api_key: "",
    enabled: false,
    scroll_mode: "paginated" as const,
    blur_nsfw_thumbnails: true,
  };

  const commitKey = () => {
    if (keyDraft !== null && keyDraft !== wallhaven.api_key) {
      void saveConfigSection("wallhaven", { api_key: keyDraft });
    }
    setKeyDraft(null);
  };

  const handleTestConnection = async () => {
    const key = keyDraft ?? wallhaven.api_key;
    if (!key) {
      setTestStatus("error");
      setTestMessage("Please enter an API key first.");
      return;
    }

    setTestStatus("loading");
    setTestMessage("");

    try {
      await window.API_RENDERER.wallhaven.testApiKey(key);
      setTestStatus("success");
      setTestMessage("API key is valid.");
    } catch (err) {
      setTestStatus("error");
      const msg = err instanceof Error ? err.message : "Unknown error";
      if (msg.includes("401")) {
        setTestMessage("Invalid API key.");
      } else {
        setTestMessage(msg);
      }
    }
  };

  return (
    <div className={cn("space-y-0", className)}>
      <h2 className="text-lg font-semibold text-base-content mb-1">Wallhaven</h2>

      <SettingRow
        settingKey="enabled"
        label="Enable Wallhaven"
        description="Show the Wallhaven page in the sidebar for browsing wallpapers"
      >
        <input
          type="checkbox"
          className="toggle toggle-primary"
          checked={wallhaven.enabled}
          onChange={(e) => {
            if (e.target.checked) {
              setShowDisclaimer(true);
            } else {
              void saveConfigSection("wallhaven", { enabled: false });
            }
          }}
        />
      </SettingRow>

      <SettingRow
        settingKey="api_key"
        label="API Key"
        description="Your Wallhaven API key. Required for NSFW content and favorites. Found at wallhaven.cc/settings/account."
        stacked
      >
        <div className="flex items-center gap-3">
          <div className="relative flex-1">
            <input
              type={showKey ? "text" : "password"}
              className="input input-bordered input-sm w-full pr-10 text-sm font-mono"
              placeholder="Enter your Wallhaven API key"
              value={keyDraft ?? wallhaven.api_key}
              onChange={(e) => setKeyDraft(e.target.value)}
              onBlur={commitKey}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitKey();
              }}
            />
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 btn btn-ghost btn-xs"
              onClick={() => setShowKey(!showKey)}
              title={showKey ? "Hide" : "Show"}
            >
              {showKey ? (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="size-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21"
                  />
                </svg>
              ) : (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="size-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                  />
                </svg>
              )}
            </button>
          </div>
          <button
            type="button"
            className={cn(
              "btn btn-sm btn-outline shrink-0",
              testStatus === "loading" && "btn-disabled",
            )}
            onClick={() => void handleTestConnection()}
          >
            {testStatus === "loading" ? (
              <span className="loading loading-spinner loading-xs" />
            ) : (
              "Test"
            )}
          </button>
        </div>
        {testMessage && (
          <div
            className={cn(
              "text-xs mt-1.5",
              testStatus === "success" ? "text-success" : "text-error",
            )}
          >
            {testMessage}
          </div>
        )}
      </SettingRow>

      <SettingRow
        settingKey="blur_nsfw_thumbnails"
        label="Blur NSFW thumbnails"
        description="Blur NSFW card thumbnails by default. Hovering or focusing a card reveals the image. Disable to always show thumbnails at full opacity."
      >
        <input
          type="checkbox"
          className="toggle toggle-primary"
          checked={wallhaven.blur_nsfw_thumbnails ?? true}
          onChange={(e) => {
            void saveConfigSection("wallhaven", { blur_nsfw_thumbnails: e.target.checked });
          }}
        />
      </SettingRow>

      <WallhavenDisclaimerModal
        isOpen={showDisclaimer}
        onConfirm={() => {
          setShowDisclaimer(false);
          void saveConfigSection("wallhaven", { enabled: true });
        }}
        onCancel={() => setShowDisclaimer(false)}
      />
    </div>
  );
};

export default WallhavenSettingsSection;
