// Fails the build unless the built site is what it should be: the schemas the
// installed package ships, the headers that serve them, the example board,
// a search index, a Credits page and the llms.txt files.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { installedPackage } from "./install-tarball.mjs";
import { schemaNames } from "./schemas-integration.mjs";

/** The start of the rendered board (src/render/html.ts): its root section. */
export const marker = '<section class="chavi" id="twin"';

/** The start of the playground's sample board, rendered at build time for readers without JavaScript. */
export const playgroundMarker = '<section class="chavi" id="sample"';

/** The recipe pages, each with the id of the board it renders at build time. */
export const recipes = [
  { slug: "react", id: "react-twin" },
  { slug: "vue", id: "vue-twin" },
  { slug: "svelte", id: "svelte-twin" },
  { slug: "html", id: "html-twin" },
];

/** An issue code that llms-full.txt must carry, from the issue-codes page. */
export const knownCode = "binding-count-mismatch";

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

  // A recipe page renders its board at build time. A `client:` directive would
  // leave an <astro-island>, and the board would no longer be the server's.
  for (const { slug, id } of recipes) {
    const page = `recipes/${slug}/index.html`;
    const html = read(path.join(dist, page))?.toString();
    if (html === undefined) errors.push(`dist/${page} is missing.`);
    else {
      if (!html.includes(`<section class="chavi" id="${id}"`)) {
        errors.push(`dist/${page} has no rendered board (id ${id}).`);
      }
      if (html.includes("<astro-island")) {
        errors.push(
          `dist/${page} has an <astro-island>: the board must render without a client: directive.`,
        );
      }
    }
  }

  // Without JavaScript the playground explains itself and shows a sample board.
  const playground = read(path.join(dist, "playground/index.html"))?.toString();
  if (playground === undefined) errors.push("dist/playground/index.html is missing.");
  else {
    if (!playground.includes(playgroundMarker)) {
      errors.push("dist/playground/index.html has no sample board.");
    }
    if (!/<noscript[\s>]/.test(playground)) {
      errors.push(
        "dist/playground/index.html has no <noscript> note for readers without JavaScript.",
      );
    }
  }

  if (!existsSync(path.join(dist, "pagefind/pagefind.js"))) {
    errors.push("dist/pagefind has no Pagefind index.");
  }
  if (!existsSync(path.join(dist, "credits/index.html"))) {
    errors.push("dist/credits/index.html (the Credits page) is missing.");
  }

  for (const name of ["llms.txt", "llms-full.txt"]) {
    if (!existsSync(path.join(dist, name))) errors.push(`dist/${name} is missing.`);
  }
  const full = read(path.join(dist, "llms-full.txt"))?.toString();
  if (full !== undefined && !full.includes(knownCode)) {
    errors.push(`dist/llms-full.txt does not mention the issue code ${knownCode}.`);
  }

  const agents = read(path.join(dist, "guides/coding-agents.md"))?.toString();
  if (agents === undefined) errors.push("dist/guides/coding-agents.md is missing.");
  // `merge` is in the body, past the title and description, so finding it
  // shows the copy holds the page and not only its frontmatter.
  else if (!agents.includes("merge")) {
    errors.push("dist/guides/coding-agents.md does not mention merge.");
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
