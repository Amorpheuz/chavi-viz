// Runs against the installed tarball, not the source, on every runtime the
// package supports. It uses node:test and nothing else so that Node, Bun and
// Deno can all run it without installing a dev dependency.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { placeholder } from "chavi-viz";
import manifest from "chavi-viz/package.json" with { type: "json" };

const root = dirname(fileURLToPath(import.meta.resolve("chavi-viz/package.json")));

function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [relative(root, path)];
  });
}

test("the root export loads", () => {
  assert.equal(placeholder(), "chavi-viz");
});

test("the manifest is exported", () => {
  assert.equal(manifest.name, "chavi-viz");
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
