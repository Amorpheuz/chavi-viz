// Runs against the installed tarball, not the source, on every runtime the
// package supports. It uses node:test and nothing else so that Node, Bun and
// Deno can all run it without installing a dev dependency.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { ChaviError, check, render, validate } from "chavi-viz";
import manifest from "chavi-viz/package.json" with { type: "json" };

const root = dirname(fileURLToPath(import.meta.resolve("chavi-viz/package.json")));

function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [relative(root, path)];
  });
}

const layout = {
  kind: "layout",
  version: 1,
  id: "pair",
  keys: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
  ],
};
const keymap = {
  kind: "keymap",
  version: 1,
  id: "pair-main",
  layout: "pair",
  layers: [{ id: "base", bindings: ["A", "<B>"] }],
};

test("the root export validates, checks and renders", () => {
  const result = validate(layout);
  assert.equal(result.ok, true);
  assert.equal(check(result.value, keymap).ok, true);
  const html = render(layout, keymap);
  assert.match(html, /^<section class="chavi" id="pair-main"/);
  assert.match(html, /<span class="chavi-tap">&lt;B&gt;<\/span>/);
});

test("render throws a ChaviError carrying its issues", () => {
  assert.throws(
    () => render(layout, { ...keymap, layout: "other" }),
    (error) => error instanceof ChaviError && error.issues[0].code === "layout-mismatch",
  );
});

test("base.css resolves", () => {
  const css = readFileSync(fileURLToPath(import.meta.resolve("chavi-viz/base.css")), "utf8");
  assert.match(css, /\.chavi-key\s*\{/);
});

// Each schema resolves at its versioned path and is the schema for its kind.
test("both schema files resolve", () => {
  for (const kind of ["layout", "keymap"]) {
    const path = fileURLToPath(import.meta.resolve(`chavi-viz/schema/v1/${kind}.json`));
    const schema = JSON.parse(readFileSync(path, "utf8"));
    assert.equal(schema.$id, `https://chavi.amorpheuz.dev/schema/v1/${kind}.json`);
    assert.equal(schema.properties.kind.const, kind);
  }
});

test("the manifest is exported", () => {
  assert.equal(manifest.name, "chavi-viz");
});

// Everything the tarball may hold. A file outside it, such as a fixture
// copied in under any name, fails here. This is the real fixture guard: VIA
// and Vial definitions are JSON with no licence text, so the GPL check below
// can't see them. Widen it by exact file name as the package grows (base.css,
// schema/v1/layout.json, …), never with a pattern like `.+\.json`.
const shipped =
  /^(package\.json|LICENSE|README\.md|dist[\\/].+\.(js|d\.ts)|dist[\\/]base\.css|schema[\\/]v1[\\/](layout|keymap)\.json)$/;

test("the tarball holds only what the package ships", () => {
  assert.deepEqual(
    filesUnder(root).filter((file) => !shipped.test(file)),
    [],
  );
});

test("the tarball holds no fixture", () => {
  const fixtures = filesUnder(root).filter((file) => /(^|[\\/])fixtures?[\\/]/.test(file));
  assert.deepEqual(fixtures, []);
});

// REUSE-IgnoreStart: the pattern below is not this file's licence.
const gplText = /GNU (Lesser |Affero )?General Public License|SPDX-License-Identifier:\s*[AL]?GPL/;
// REUSE-IgnoreEnd

test("the tarball holds no GPL file", () => {
  const gpl = filesUnder(root).filter((file) =>
    gplText.test(readFileSync(join(root, file), "utf8")),
  );
  assert.deepEqual(gpl, []);
});
