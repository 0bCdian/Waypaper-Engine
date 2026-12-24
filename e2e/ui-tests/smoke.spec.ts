import { test, expect } from "../ui-fixtures";

test("starts on the gallery", async ({ page }) => {
  await expect(page).toHaveTitle("Waypaper Engine");
  await expect(page.getByText("No images yet")).toBeVisible();
});

test("opens every page from the sidebar", async ({ page }) => {
  for (const [name, hash] of [
    ["Wallhaven", "#/wallhaven"],
    ["History", "#/history"],
    ["Shader Studio", "#/shader-studio"],
    ["Gallery", "#/"],
  ]) {
    await page.getByRole("navigation").getByRole("link", { name }).click();
    await expect(page).toHaveURL(new RegExp(`${hash}$`));
  }
});
