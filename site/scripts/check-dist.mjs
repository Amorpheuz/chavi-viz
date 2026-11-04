// Fails the build unless the built site is what it should be: the schemas the
// installed package ships, the headers that serve them, the example board,
// a search index and a Credits page.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { installedPackage } from "./install-tarball.mjs";
import { schemaNames } from "./schemas-integration.mjs";

/** The start of the rendered board (src/render/html.ts): its root section. */
export const marker = '<section class="chavi" id="twin"';

const read = (file) => (existsSync(file) ? readFileSync(file) : undefined);

/** Returns what is wrong with a built site, one line each; empty when fine. */
export function checkDist(dist, installedPackage) {
  const errors = [];

  for (const name of schemaNames) {
    const built = read(path.join(dist, "schema/v1", name));
    const shipped = read(path.join(installedPackage, "schema/v1", name));
    if (built === undefined) errors.push(`dist/schema/v1/${name} is missing.`);
    else if (shipped === undefined || !built.equals(shipped)) {
      errors.push(`dist/schema/v1/${name} differs from the installed package's.`);
    }
  }

  const headers = read(path.join(dist, "_headers"))?.toString() ?? "";
  for (const name of schemaNames) {
    const block = headers.split(/\n(?=\S)/).find((part) => part.startsWith(`/schema/v1/${name}`));
    if (block === undefined) errors.push(`dist/_headers has no rules for /schema/v1/${name}.`);
    else {
      if (!/^\s+Content-Type: application\/schema\+json$/m.test(block)) {
        errors.push(
          `dist/_headers: /schema/v1/${name} lacks Content-Type: application/schema+json.`,
        );
      }
      if (!/^\s+Access-Control-Allow-Origin: \*$/m.test(block)) {
        errors.push(`dist/_headers: /schema/v1/${name} lacks Access-Control-Allow-Origin: *.`);
      }
    }
  }

  const example = read(path.join(dist, "example/index.html"))?.toString() ?? "";
  if (!example.includes(marker)) errors.push("dist/example/index.html has no rendered board.");

  if (!existsSync(path.join(dist, "pagefind/pagefind.js"))) {
    errors.push("dist/pagefind has no Pagefind index.");
  }
  if (!existsSync(path.join(dist, "credits/index.html"))) {
    errors.push("dist/credits/index.html (the Credits page) is missing.");
  }
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const site = fileURLToPath(new URL("..", import.meta.url));
  const errors = checkDist(path.join(site, "dist"), installedPackage);
  if (errors.length > 0) {
    console.error(errors.map((line) => `dist check: ${line}`).join("\n"));
    process.exit(1);
  }
  console.log("dist check: ok");
}
