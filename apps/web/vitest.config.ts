import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const overviewAssetsStub = {
  "overview-effect-ui": {
    entryScript: "/assets/overview-effect-ui.js",
    modulePreloads: [],
    stylesheets: ["/assets/overview-effect-ui.css"],
  },
};

const overviewAssetsPlugin = (): Plugin => ({
  load(id) {
    if (
      id !== "virtual:overview-effect-ui-assets" &&
      id !== "\0virtual:overview-effect-ui-assets"
    ) {
      return null;
    }

    return `export default ${JSON.stringify(overviewAssetsStub)};`;
  },
  name: "test-overview-effect-ui-assets",
  resolveId(id) {
    if (id === "virtual:overview-effect-ui-assets") {
      return "\0virtual:overview-effect-ui-assets";
    }

    return null;
  },
});

export default defineConfig({
  plugins: [overviewAssetsPlugin()],
  test: {
    include: ["test/**/*.test.ts"],
  },
});
