import { vi, describe, it, expect, beforeEach } from "vitest";
import { act } from "@testing-library/react";
import { createMockAPI } from "../../test/mocks/apiRenderer";

describe("useSettingsStore", () => {
  let mockAPI: ReturnType<typeof createMockAPI>;

  beforeEach(() => {
    vi.resetModules();
    mockAPI = createMockAPI();
    Object.defineProperty(window, "API_RENDERER", {
      value: mockAPI,
      writable: true,
      configurable: true,
    });
  });

  async function getStore() {
    const mod = await import("../settingsStore");
    return mod.useSettingsStore;
  }

  it("loadConfig fetches from daemon and sets state", async () => {
    const useSettingsStore = await getStore();

    await act(async () => {
      await useSettingsStore.getState().loadConfig();
    });

    const state = useSettingsStore.getState();
    expect(state.config).not.toBeNull();
    expect(state.config!.app.theme).toBe("kolision-raw");
    expect(state.config!.app.font_preset).toBe("bundled");
    expect(state.config!.backend.type).toBe("awww");
    expect(state.isLoading).toBe(false);
    expect(mockAPI.goDaemon.getConfig).toHaveBeenCalled();
  });

  it("loadConfig handles error and falls back to default", async () => {
    mockAPI.goDaemon.getConfig = vi.fn().mockRejectedValue(new Error("daemon down"));

    const useSettingsStore = await getStore();

    await act(async () => {
      await useSettingsStore.getState().loadConfig();
    });

    const state = useSettingsStore.getState();
    expect(state.config).not.toBeNull();
    expect(state.isLoading).toBe(false);
    expect(state.errors).toHaveLength(1);
    expect(state.errors[0]?.message).toContain("Failed to load");
  });

  it("saveConfigSection updates local state and calls API", async () => {
    const useSettingsStore = await getStore();

    await act(async () => {
      await useSettingsStore.getState().loadConfig();
    });

    await act(async () => {
      await useSettingsStore.getState().saveConfigSection("app", { notifications: false });
    });

    const state = useSettingsStore.getState();
    expect(state.config!.app.notifications).toBe(false);
    expect(mockAPI.goDaemon.updateConfigSection).toHaveBeenCalledWith("app", {
      notifications: false,
    });
  });

  it("saveConfigSection handles backend type change", async () => {
    const useSettingsStore = await getStore();

    await act(async () => {
      await useSettingsStore.getState().loadConfig();
    });

    // Mock getConfig to return the updated backend type after activation.
    mockAPI.goDaemon.getConfig = vi.fn().mockResolvedValue({
      ...(await mockAPI.goDaemon.getConfig()),
      backend: { type: "feh" },
    });

    await act(async () => {
      await useSettingsStore.getState().saveConfigSection("backend", { type: "feh" });
    });

    const state = useSettingsStore.getState();
    expect(state.config!.backend.type).toBe("feh");
    expect(mockAPI.goDaemon.activateBackend).toHaveBeenCalledWith("feh");
  });

  it("saveConfigSection activates configured backend when switching selection_mode to fixed", async () => {
    const useSettingsStore = await getStore();

    await act(async () => {
      await useSettingsStore.getState().loadConfig();
    });

    mockAPI.goDaemon.activateBackend = vi.fn().mockResolvedValue({
      status: "activated",
      backend: "awww",
    });

    await act(async () => {
      await useSettingsStore.getState().saveConfigSection("backend", { selection_mode: "fixed" });
    });

    expect(mockAPI.goDaemon.updateConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        backend: expect.objectContaining({ selection_mode: "fixed" }),
      }),
    );
    expect(mockAPI.goDaemon.activateBackend).toHaveBeenCalledWith("awww");
  });

  it("saveBackendPatch merges locally and calls updateBackendConfig(name, patch)", async () => {
    const useSettingsStore = await getStore();

    await act(async () => {
      await useSettingsStore.getState().loadConfig();
    });

    await act(async () => {
      await useSettingsStore.getState().saveBackendPatch("awww", { resize: "fit" });
    });

    const state = useSettingsStore.getState();
    expect((state.config!.backend as unknown as Record<string, unknown>).awww).toMatchObject({
      resize: "fit",
    });
    expect(mockAPI.goDaemon.updateBackendConfig).toHaveBeenCalledWith("awww", {
      resize: "fit",
    });
  });

  it("saveBackendPatch restores the old value when the save fails", async () => {
    mockAPI.goDaemon.updateBackendConfig = vi.fn().mockRejectedValue(new Error("nope"));
    const useSettingsStore = await getStore();
    await act(async () => {
      await useSettingsStore.getState().loadConfig();
    });
    const before = structuredClone(useSettingsStore.getState().config!.backend);

    await act(async () => {
      await useSettingsStore.getState().saveBackendPatch("awww", { resize: "fit" });
    });

    expect(useSettingsStore.getState().config!.backend).toEqual(before);
  });

  it("resetAllSettingsToDaemonDefaults calls resetAllConfig then reloads from daemon", async () => {
    const useSettingsStore = await getStore();

    await act(async () => {
      await useSettingsStore.getState().loadConfig();
    });

    await act(async () => {
      await useSettingsStore.getState().resetAllSettingsToDaemonDefaults();
    });

    expect(mockAPI.goDaemon.resetAllConfig).toHaveBeenCalledTimes(1);
    expect(mockAPI.goDaemon.getConfig).toHaveBeenCalled();
    const state = useSettingsStore.getState();
    expect(state.isLoading).toBe(false);
  });

  it("setSearchTerm filters sections based on config keys", async () => {
    const useSettingsStore = await getStore();

    await act(async () => {
      await useSettingsStore.getState().loadConfig();
    });

    act(() => {
      useSettingsStore.getState().setSearchTerm("theme");
    });

    const state = useSettingsStore.getState();
    expect(state.searchTerm).toBe("theme");
    expect(state.filteredSections).toContain("app");
  });

  it("setSearchTerm includes backend from search index when config keys do not match", async () => {
    const useSettingsStore = await getStore();

    await act(async () => {
      await useSettingsStore.getState().loadConfig();
    });

    act(() => {
      useSettingsStore.getState().setSearchTerm("backend");
    });

    expect(useSettingsStore.getState().filteredSections).toContain("backend");
  });

  it("setSearchTerm multi-word query matches section via tokens (index + config)", async () => {
    const useSettingsStore = await getStore();

    await act(async () => {
      await useSettingsStore.getState().loadConfig();
    });

    act(() => {
      useSettingsStore.getState().setSearchTerm("backend settings");
    });

    expect(useSettingsStore.getState().filteredSections).toContain("backend");
  });

  it("setSearchTerm matches daemon log via separate tokens on keys", async () => {
    const useSettingsStore = await getStore();

    await act(async () => {
      await useSettingsStore.getState().loadConfig();
    });

    act(() => {
      useSettingsStore.getState().setSearchTerm("log file");
    });

    expect(useSettingsStore.getState().filteredSections).toContain("daemon");
  });

  it("clearSearch resets search term and shows all sections", async () => {
    const useSettingsStore = await getStore();

    await act(async () => {
      await useSettingsStore.getState().loadConfig();
    });

    act(() => {
      useSettingsStore.getState().setSearchTerm("theme");
    });
    act(() => {
      useSettingsStore.getState().clearSearch();
    });

    const state = useSettingsStore.getState();
    expect(state.searchTerm).toBe("");
    expect(state.filteredSections).toEqual(["app", "daemon", "backend", "monitors", "wallhaven"]);
  });

  it("setPendingBackendSettingsTab stores pending inner tab", async () => {
    const useSettingsStore = await getStore();

    act(() => {
      useSettingsStore.getState().setPendingBackendSettingsTab("wal-qt");
    });
    expect(useSettingsStore.getState().pendingBackendSettingsTab).toBe("wal-qt");

    act(() => {
      useSettingsStore.getState().clearPendingBackendSettingsTab();
    });
    expect(useSettingsStore.getState().pendingBackendSettingsTab).toBeNull();
  });
  describe("config_changed handling", () => {
    async function loaded() {
      const useSettingsStore = await getStore();
      await act(async () => {
        await useSettingsStore.getState().loadConfig();
      });
      vi.mocked(mockAPI.goDaemon.getConfig).mockClear();
      vi.mocked(mockAPI.goDaemon.getBackends).mockClear();
      return useSettingsStore;
    }

    function deferred<T>() {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>((r) => (resolve = r));
      return { promise, resolve };
    }

    it("one event triggers exactly one config fetch", async () => {
      const useSettingsStore = await loaded();

      useSettingsStore.getState().handleConfigChange({ sections: ["app"], source: "api" } as never);
      await vi.waitFor(() => expect(mockAPI.goDaemon.getConfig).toHaveBeenCalledTimes(1));
      await new Promise((r) => setTimeout(r, 20));

      expect(mockAPI.goDaemon.getConfig).toHaveBeenCalledTimes(1);
    });

    it("an app-only event skips the backend subsection requests", async () => {
      const useSettingsStore = await loaded();

      useSettingsStore
        .getState()
        .handleConfigChange({ sections: ["app"], source: "file" } as never);
      await vi.waitFor(() => expect(mockAPI.goDaemon.getConfig).toHaveBeenCalledTimes(1));
      await new Promise((r) => setTimeout(r, 20));

      expect(mockAPI.goDaemon.getBackends).not.toHaveBeenCalled();
    });

    it("a backend event refreshes backend subsections", async () => {
      const useSettingsStore = await loaded();

      useSettingsStore
        .getState()
        .handleConfigChange({ sections: ["backend"], source: "api" } as never);

      await vi.waitFor(() => expect(mockAPI.goDaemon.getBackends).toHaveBeenCalledTimes(1));
    });

    it("events arriving during an in-flight reload coalesce into one more reload", async () => {
      const useSettingsStore = await loaded();
      const first = deferred<unknown>();
      const original = vi.mocked(mockAPI.goDaemon.getConfig).getMockImplementation()!;
      vi.mocked(mockAPI.goDaemon.getConfig).mockImplementationOnce(async () => {
        await first.promise;
        return original();
      });

      const { handleConfigChange } = useSettingsStore.getState();
      handleConfigChange({ sections: ["app"] } as never);
      await vi.waitFor(() => expect(mockAPI.goDaemon.getConfig).toHaveBeenCalledTimes(1));
      handleConfigChange({ sections: ["app"] } as never);
      handleConfigChange({ sections: ["app"] } as never);
      handleConfigChange({ sections: ["app"] } as never);
      first.resolve(undefined);

      await vi.waitFor(() => expect(mockAPI.goDaemon.getConfig).toHaveBeenCalledTimes(2));
      await new Promise((r) => setTimeout(r, 20));
      expect(mockAPI.goDaemon.getConfig).toHaveBeenCalledTimes(2);
    });

    it("waits for a pending local save before reloading", async () => {
      const useSettingsStore = await loaded();
      const save = deferred<unknown>();
      vi.mocked(mockAPI.goDaemon.updateConfigSection).mockImplementationOnce(
        () => save.promise as never,
      );

      const saving = useSettingsStore.getState().saveConfigSection("app", { images_per_page: 30 });
      useSettingsStore.getState().handleConfigChange({ sections: ["app"], source: "api" } as never);
      await new Promise((r) => setTimeout(r, 20));
      expect(mockAPI.goDaemon.getConfig).not.toHaveBeenCalled();

      save.resolve({ images_per_page: 30 });
      await saving;
      await vi.waitFor(() => expect(mockAPI.goDaemon.getConfig).toHaveBeenCalledTimes(1));
    });

    it("keeps unchanged sections reference-equal across reloads", async () => {
      const useSettingsStore = await loaded();
      const before = useSettingsStore.getState().config!;

      await act(async () => {
        await useSettingsStore.getState().loadConfig();
      });
      expect(useSettingsStore.getState().config).toBe(before);

      const original = vi.mocked(mockAPI.goDaemon.getConfig).getMockImplementation()!;
      vi.mocked(mockAPI.goDaemon.getConfig).mockImplementationOnce(async () => {
        const cfg = await original();
        return { ...cfg, app: { ...cfg.app, theme: "nord" } };
      });
      await act(async () => {
        await useSettingsStore.getState().loadConfig();
      });

      const after = useSettingsStore.getState().config!;
      expect(after.app).not.toBe(before.app);
      expect(after.app.theme).toBe("nord");
      expect(after.monitors).toBe(before.monitors);
      expect(after.backend).toBe(before.backend);
    });
  });
});
