// Serves the JSON Schemas at their `$schema` URLs. They are copied from the
// installed package, not the repo's schema folder, so the site publishes what
// users get. `_headers` is Cloudflare's static-assets header file.
import { cp, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { installedPackage } from "./install-tarball.mjs";

export const schemaNames = ["layout.json", "keymap.json"];

export const headersFile = schemaNames
  .map(
    (name) =>
      `/schema/v1/${name}\n  Content-Type: application/schema+json\n  Access-Control-Allow-Origin: *\n`,
  )
  .join("\n");

export function schemas() {
  return {
    name: "chavi-schemas",
    hooks: {
      "astro:build:done": async ({ dir }) => {
        const from = path.join(installedPackage, "schema/v1");
        const to = path.join(fileURLToPath(dir), "schema/v1");
        await mkdir(to, { recursive: true });
        for (const name of schemaNames) await cp(path.join(from, name), path.join(to, name));
        await writeFile(new URL("_headers", dir), headersFile);
      },
    },
  };
}
