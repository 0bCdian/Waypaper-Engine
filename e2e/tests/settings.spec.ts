import { test, expect } from "../fixtures";

test.describe("Settings", () => {
  test("read full config", async ({ api }) => {
    const res = await api.get("/config");
    expect(res.status).toBe(200);
    const config = res.data as Record<string, unknown>;
    expect(config.app).toMatchObject({ images_per_page: 50, theme: "kolision-raw" });
    expect(config.daemon).toBeDefined();
    expect(config.backend).toBeDefined();
    expect(config.monitors).toBeDefined();
  });

  test("patch app config section", async ({ api }) => {
    const patchRes = await api.patch("/config/app", {
      notifications: false,
      images_per_page: 25,
    });
    expect(patchRes.status).toBe(200);

    const readRes = await api.get("/config");
    expect(readRes.status).toBe(200);
    expect(readRes.data).toMatchObject({ app: { notifications: false, images_per_page: 25 } });
  });

  test("config persists across reads", async ({ api }) => {
    await api.patch("/config/app", { images_per_page: 100 });

    for (let read = 0; read < 2; read++) {
      const res = await api.get("/config");
      expect(res.data).toMatchObject({ app: { images_per_page: 100 } });
    }
  });
});
