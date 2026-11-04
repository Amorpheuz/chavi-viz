import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { checkDist, marker } from "./check-dist.mjs";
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
  mkdirSync(path.join(dist, "credits"));
  writeFileSync(path.join(dist, "credits/index.html"), "<h1>Credits</h1>");
  mkdirSync(path.join(dist, "pagefind"));
  writeFileSync(path.join(dist, "pagefind/pagefind.js"), "");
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

test("a missing Pagefind index or Credits page fails", () => {
  const { dist, pkg } = fixture();
  rmSync(path.join(dist, "credits"), { recursive: true });
  rmSync(path.join(dist, "pagefind"), { recursive: true });
  const errors = checkDist(dist, pkg).join("\n");
  assert.match(errors, /Pagefind/);
  assert.match(errors, /Credits/);
});
