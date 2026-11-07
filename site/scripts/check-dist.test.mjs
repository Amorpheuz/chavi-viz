import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { checkDist, marker, playgroundMarker, recipes } from "./check-dist.mjs";
import { headersFile, schemaNames } from "./schemas-integration.mjs";

// A dist that passes every check, and the package whose schemas it copies.
function fixture() {
  const base = mkdtempSync(path.join(tmpdir(), "chavi-dist-"));
  const pkg = path.join(base, "pkg");
  const dist = path.join(base, "dist");
  for (const dir of [path.join(pkg, "schema/v1"), path.join(dist, "schema/v1")]) {
    mkdirSync(dir, { recursive: true });
  }
  for (const name of schemaNames) {
    writeFileSync(path.join(pkg, "schema/v1", name), `{"name":"${name}"}\n`);
    writeFileSync(path.join(dist, "schema/v1", name), `{"name":"${name}"}\n`);
  }
  writeFileSync(path.join(dist, "_headers"), headersFile);
  mkdirSync(path.join(dist, "example"));
  writeFileSync(
    path.join(dist, "example/index.html"),
    `${marker} aria-labelledby="twin-title">board</section>`,
  );
  for (const { slug, id } of recipes) {
    mkdirSync(path.join(dist, "recipes", slug), { recursive: true });
    writeFileSync(
      path.join(dist, "recipes", slug, "index.html"),
      `<section class="chavi" id="${id}" aria-labelledby="${id}-title">board</section>`,
    );
  }
  mkdirSync(path.join(dist, "playground"));
  writeFileSync(
    path.join(dist, "playground/index.html"),
    `<noscript><p>Needs JavaScript.</p></noscript>${playgroundMarker} aria-labelledby="sample-title">board</section>`,
  );
  mkdirSync(path.join(dist, "credits"));
  writeFileSync(path.join(dist, "credits/index.html"), "<h1>Credits</h1>");
  mkdirSync(path.join(dist, "pagefind"));
  writeFileSync(path.join(dist, "pagefind/pagefind.js"), "");
  writeFileSync(path.join(dist, "llms.txt"), "# chavi-viz\n");
  writeFileSync(path.join(dist, "llms-full.txt"), "### binding-count-mismatch\n");
  mkdirSync(path.join(dist, "guides"));
  writeFileSync(path.join(dist, "guides/coding-agents.md"), "# Agents\n\nDo not merge twice.\n");
  return { dist, pkg };
}

test("a complete dist passes", () => {
  const { dist, pkg } = fixture();
  assert.deepEqual(checkDist(dist, pkg), []);
});

test("a schema that differs from the installed package fails", () => {
  const { dist, pkg } = fixture();
  writeFileSync(path.join(dist, "schema/v1/layout.json"), "{}\n");
  assert.match(checkDist(dist, pkg).join("\n"), /layout\.json.*differs/);
});

test("a missing header fails", () => {
  const { dist, pkg } = fixture();
  writeFileSync(path.join(dist, "_headers"), headersFile.replace("application/schema+json", "x"));
  assert.match(checkDist(dist, pkg).join("\n"), /Content-Type/);
  writeFileSync(
    path.join(dist, "_headers"),
    headersFile.replaceAll("Access-Control-Allow-Origin: *", ""),
  );
  assert.match(checkDist(dist, pkg).join("\n"), /Access-Control-Allow-Origin/);
});

test("an example page without the board fails", () => {
  const { dist, pkg } = fixture();
  writeFileSync(path.join(dist, "example/index.html"), "<p>nothing</p>");
  assert.match(checkDist(dist, pkg).join("\n"), /board/);
});

test("a playground page without its sample board or no-script note fails", () => {
  const { dist, pkg } = fixture();
  writeFileSync(path.join(dist, "playground/index.html"), `${playgroundMarker}>board</section>`);
  assert.match(checkDist(dist, pkg).join("\n"), /playground\/index\.html has no <noscript>/);
  writeFileSync(path.join(dist, "playground/index.html"), "<noscript>JS</noscript>");
  assert.match(checkDist(dist, pkg).join("\n"), /playground\/index\.html has no sample board/);
  rmSync(path.join(dist, "playground"), { recursive: true });
  assert.match(checkDist(dist, pkg).join("\n"), /playground\/index\.html is missing/);
});

test("a missing Pagefind index or Credits page fails", () => {
  const { dist, pkg } = fixture();
  rmSync(path.join(dist, "credits"), { recursive: true });
  rmSync(path.join(dist, "pagefind"), { recursive: true });
  const errors = checkDist(dist, pkg).join("\n");
  assert.match(errors, /Pagefind/);
  assert.match(errors, /Credits/);
});

test("a recipe page without its board fails, naming the page", () => {
  for (const { slug, id } of recipes) {
    const { dist, pkg } = fixture();
    // Another page's board does not count.
    writeFileSync(
      path.join(dist, "recipes", slug, "index.html"),
      '<section class="chavi" id="other">board</section>',
    );
    const errors = checkDist(dist, pkg).join("\n");
    assert.match(errors, new RegExp(`recipes/${slug}/index\\.html has no rendered board`));
    assert.ok(errors.includes(id));
  }
});

test("a missing recipe page fails", () => {
  const { dist, pkg } = fixture();
  rmSync(path.join(dist, "recipes/svelte"), { recursive: true });
  assert.match(checkDist(dist, pkg).join("\n"), /recipes\/svelte\/index\.html is missing/);
});

test("a recipe page with an island fails, which a client directive leaves", () => {
  for (const { slug } of recipes) {
    const { dist, pkg } = fixture();
    const file = path.join(dist, "recipes", slug, "index.html");
    writeFileSync(
      file,
      `<section class="chavi" id="${slug}-twin">board</section><astro-island uid="x"></astro-island>`,
    );
    assert.match(
      checkDist(dist, pkg).join("\n"),
      new RegExp(`recipes/${slug}/index\\.html has an <astro-island>`),
    );
  }
});

test("a missing llms.txt or llms-full.txt fails", () => {
  const { dist, pkg } = fixture();
  rmSync(path.join(dist, "llms.txt"));
  rmSync(path.join(dist, "llms-full.txt"));
  const errors = checkDist(dist, pkg).join("\n");
  assert.match(errors, /dist\/llms\.txt is missing/);
  assert.match(errors, /dist\/llms-full\.txt is missing/);
});

test("an llms-full.txt without the issue codes fails", () => {
  const { dist, pkg } = fixture();
  writeFileSync(path.join(dist, "llms-full.txt"), "# chavi-viz\n");
  assert.match(checkDist(dist, pkg).join("\n"), /llms-full\.txt.*binding-count-mismatch/);
});

test("a missing or empty Markdown copy of the coding-agents page fails", () => {
  const { dist, pkg } = fixture();
  rmSync(path.join(dist, "guides/coding-agents.md"));
  assert.match(checkDist(dist, pkg).join("\n"), /guides\/coding-agents\.md is missing/);
  writeFileSync(path.join(dist, "guides/coding-agents.md"), "# Agents\n");
  assert.match(checkDist(dist, pkg).join("\n"), /coding-agents\.md.*merge/);
});
