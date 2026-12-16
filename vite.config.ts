import { builtinModules, createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { defineConfig, type UserConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

import {
  colorsAt,
  columnAtScale,
  emulateForcedColors,
  screenshotAtScale,
  stepWithoutScripts,
} from "./test/commands.ts";

// Vite+ pins Vitest exactly. The Playwright provider and the overrides in
// pnpm-workspace.yaml must match that pin, and an update bot can't know it,
// so every `vp` command refuses to run once they drift apart.
function assertToolchainMatchesVitePlus(): void {
  const fromRoot = createRequire(import.meta.url);
  const fromVitePlus = createRequire(fromRoot.resolve("vite-plus/package.json"));
  const fromVitest = createRequire(fromVitePlus.resolve("vitest/package.json"));
  const fromProvider = createRequire(fromRoot.resolve("@vitest/browser-playwright/package.json"));
  const version = (load: NodeJS.Require, name: string): string =>
    (load(`${name}/package.json`) as { version: string }).version;
  const core = fromVitest("vite/package.json") as { name: string; version: string };
  const pins = (fromRoot("vite-plus/package.json") as { dependencies: Record<string, string> })
    .dependencies;

  const found = {
    vitest: version(fromVitePlus, "vitest"),
    "@vitest/browser-playwright": version(fromRoot, "@vitest/browser-playwright"),
    "the provider's vitest": version(fromProvider, "vitest"),
  };
  const drift = Object.entries(found).filter(([, actual]) => actual !== pins.vitest);
  if (`npm:${core.name}@${core.version}` !== pins.vite) {
    drift.push(["vite", `npm:${core.name}@${core.version}`]);
  }
  if (drift.length > 0) {
    const list = drift.map(([name, actual]) => `${name} is ${actual}`).join(", ");
    throw new Error(
      `Vite+ pins vitest ${pins.vitest} and vite ${pins.vite}, but ${list}. ` +
        "Update the catalog in pnpm-workspace.yaml to match vite-plus.",
    );
  }
}
assertToolchainMatchesVitePlus();

// The package runs in Workers and browsers as well as Node, so it may not
// reach for Node's modules or globals. The exceptions are the CLI and its
// test, the packed suite, the test that reads theme.css from disk, and the
// build tooling, which only runs in Node: vite.config.ts, scripts/, the
// site's config and scripts, and the recipe that runs the packed bin.
const nodeOnlyMessage = "Node-only; the package must stay runtime-neutral.";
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

const config: UserConfig = defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  pack: {
    // The CLI imports the package's own code, so they share chunks. The
    // Importers' stages build as chunks too, which the exports map never
    // lists.
    entry: {
      index: "src/index.ts",
      "importers/via": "src/importers/via.ts",
      "importers/vial": "src/importers/vial.ts",
      "importers/qmk": "src/importers/qmk.ts",
      "importers/shared": "src/importers/shared.ts",
      cli: "src/cli/index.ts",
    },
    format: "esm",
    platform: "neutral",
    // A neutral build doesn't know Node's modules, which only the CLI
    // imports. They stay imports, as written.
    deps: { neverBundle: [/^node:/] },
    dts: true,
    // Stylesheets ship unprocessed.
    copy: ["src/base.css", "src/theme.css"],
  },
  fmt: {
    // Golden pages are snapshots: render writes them, and a reformat would
    // fail the comparison. VIA's definitions and QMK's info files are GPL
    // copies kept as published, so a reformat would be a change needing its
    // own notice. The hard cases keep one Key to a line, so each Key's
    // geometry and Line read as one row.
    // release-please writes the changelog and its manifest in its own style,
    // and the release build runs `vp check` on the commit that holds them.
    ignorePatterns: [
      ".release-please-manifest.json",
      "CHANGELOG.md",
      "test/golden/*.html",
      "test/fixtures/via/*.json",
      "test/fixtures/qmk/*.json",
      "test/fixtures/hard-cases/*.json",
    ],
  },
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
          paths: nodeModules.map((name) => ({ name, message: nodeOnlyMessage })),
          patterns: [{ group: ["node:*"], message: nodeOnlyMessage }],
        },
      ],
      "no-restricted-globals": [
        "error",
        ...nodeGlobals.map((name) => ({ name, message: nodeOnlyMessage })),
      ],
    },
    overrides: [
      {
        files: [
          "src/cli/**",
          "scripts/**",
          "test/unit/cli.test.ts",
          "test/unit/release-scripts.test.ts",
          "test/unit/theme-section.test.ts",
          "test/packed/**",
          "test/screen-readers/**",
          "vite.config.ts",
          "site/astro.config.mjs",
          "site/scripts/**",
          // Runs the packed bin at site build time.
          "site/src/components/recipes/HtmlBoard.astro",
        ],
        rules: {
          "no-restricted-imports": "off",
          "no-restricted-globals": "off",
        },
      },
      {
        // node:test's test() returns a Promise that the runner already tracks.
        files: ["test/packed/**", "site/scripts/**/*.test.mjs"],
        rules: { "typescript/no-floating-promises": "off" },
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
          setupFiles: ["test/schema.setup.ts"],
        },
      },
      {
        // The site's playground imports the package by name, as the page
        // does from the tarball; the tests run it against the source.
        resolve: {
          alias: [
            {
              find: /^chavi-viz$/,
              replacement: fileURLToPath(new URL("src/index.ts", import.meta.url)),
            },
            {
              find: /^chavi-viz\/importers\/(via|vial|qmk)$/,
              replacement: fileURLToPath(new URL("src/importers/$1.ts", import.meta.url)),
            },
          ],
        },
        // Pre-bundled up front, so Vite never reloads a test run to add them.
        optimizeDeps: { include: ["ajv/dist/2020.js", "axe-core", "vite-plus/test/browser"] },
        test: {
          name: "browser",
          include: ["test/browser/**/*.test.ts"],
          setupFiles: ["test/schema.setup.ts"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            commands: {
              colorsAt,
              columnAtScale,
              emulateForcedColors,
              screenshotAtScale,
              stepWithoutScripts,
            },
            instances: [{ browser: "chromium" }, { browser: "firefox" }, { browser: "webkit" }],
          },
        },
      },
    ],
  },
});

export default config;
