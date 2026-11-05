import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const docs = new URL("../src/content/docs/recipes/", import.meta.url);
const components = new URL("../src/components/recipes/", import.meta.url);

// Each recipe page that shows a component. Add the Vue page and VueBoard.vue
// here when it lands.
const recipes = [
  ["react.mdx", "ReactBoard.tsx"],
  ["svelte.mdx", "SvelteBoard.svelte"],
];

/** The bodies of the page's fenced code blocks. */
function fences(mdx) {
  return [...mdx.matchAll(/^```[^\n]*\n([\s\S]*?)^```$/gm)].map((match) => match[1]);
}

for (const [page, component] of recipes) {
  test(`${page} shows ${component} exactly, in a fenced block`, () => {
    const source = readFileSync(new URL(component, components), "utf8");
    const blocks = fences(readFileSync(new URL(page, docs), "utf8"));
    assert.ok(
      blocks.some((body) => body.trimEnd() === source.trimEnd()),
      `no fenced block in ${page} equals ${component}`,
    );
  });
}
