import { builtinModules } from "node:module";

import { defineConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

// The package runs in Workers and browsers as well as Node, so outside the
// CLI and the packed suite it may not reach for Node's modules or globals.
const nodeOnly = "Node-only; the package must stay runtime-neutral.";
const nodeModules = builtinModules.filter((name) => !name.startsWith("_"));
const nodeGlobals = [
  "Buffer",
  "process",
  "global",
  "require",
  "module",
  "exports",
  "__dirname",
  "__filename",
  "setImmediate",
  "clearImmediate",
];

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  pack: {
    entry: ["src/index.ts"],
    format: "esm",
    platform: "neutral",
    dts: true,
  },
  fmt: {},
  lint: {
    ignorePatterns: ["dist/**"],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: nodeModules.map((name) => ({ name, message: nodeOnly })),
          patterns: [{ group: ["node:*"], message: nodeOnly }],
        },
      ],
      "no-restricted-globals": [
        "error",
        ...nodeGlobals.map((name) => ({ name, message: nodeOnly })),
      ],
    },
    overrides: [
      {
        files: ["src/cli/**", "test/packed/**", "vite.config.ts"],
        rules: {
          "no-restricted-imports": "off",
          "no-restricted-globals": "off",
        },
      },
    ],
  },
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: ["test/unit/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        test: {
          name: "browser",
          include: ["test/browser/**/*.test.ts"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium" }, { browser: "firefox" }, { browser: "webkit" }],
          },
        },
      },
    ],
  },
});
