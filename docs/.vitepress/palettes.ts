import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { themeCss } from "../../src/themes/themeCss.ts";
import type { ThemeFile } from "../../src/themes/types.ts";

const CSS_ID = "virtual:wp-palettes.css";
const LIST_ID = "virtual:wp-palettes";

/** Serves the app's built-in palettes (src/themes/builtin/*.json) to the docs. */
export function palettesPlugin(themesDir: string): Plugin {
  function load() {
    const list: { name: string; displayName: string; category: string }[] = [];
    const blocks: string[] = [];
    for (const file of readdirSync(themesDir).sort()) {
      if (!file.endsWith(".json")) continue;
      const theme: ThemeFile = JSON.parse(readFileSync(path.join(themesDir, file), "utf8"));
      const name = path.basename(file, ".json");
      blocks.push(themeCss(theme, `[data-theme="${name}"]`));
      list.push({ name, displayName: theme.displayName, category: theme.category });
    }
    return { css: blocks.join("\n"), list };
  }

  return {
    name: "waypaper:docs-palettes",
    resolveId(id) {
      if (id === CSS_ID || id === LIST_ID) return "\0" + id;
    },
    load(id) {
      if (id === "\0" + CSS_ID) return load().css;
      if (id === "\0" + LIST_ID) return `export default ${JSON.stringify(load().list)};`;
    },
  };
}
