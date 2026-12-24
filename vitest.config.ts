import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": resolve(__dirname, "src") },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: [
      "src/**/*.test.{ts,tsx}",
      "electron/**/*.test.ts",
      "shared/**/*.test.ts",
      "scripts/**/*.test.ts",
    ],
    coverage: { provider: "v8", include: ["src/**"] },
  },
});
