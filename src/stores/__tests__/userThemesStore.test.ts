import { beforeEach, describe, expect, it, vi } from "vitest";
import { findTheme } from "../../themes/themes";

const neon = { ...findTheme("omarchy-nord")!, name: "neon", displayName: "Neon", source: "user" };

async function freshStore() {
  vi.resetModules();
  return (await import("../userThemesStore")).useUserThemesStore;
}

describe("userThemesStore", () => {
  const getThemes = () => vi.mocked(window.API_RENDERER.goDaemon.getThemes);

  beforeEach(() => {
    localStorage.clear();
    getThemes().mockReset();
  });

  it("loads usable themes, skips broken ones and is ready at the next start", async () => {
    getThemes().mockResolvedValue([neon, { ...neon, name: "broken", palette: {} }] as never);
    const store = await freshStore();
    expect(store.getState().themes).toEqual([]);

    await store.getState().loadFromDaemon();
    expect(store.getState().themes.map((t) => t.name)).toEqual(["neon"]);

    const nextStart = await freshStore();
    expect(nextStart.getState().themes.map((t) => t.name)).toEqual(["neon"]);
  });

  it("keeps the known themes when the daemon is unreachable", async () => {
    localStorage.setItem("waypaper-user-themes", JSON.stringify([neon]));
    getThemes().mockRejectedValue(new Error("offline"));
    const store = await freshStore();
    await store.getState().loadFromDaemon();
    expect(store.getState().themes.map((t) => t.name)).toEqual(["neon"]);
  });
});
