// Runs against the installed tarball, not the source, on every runtime the
// package supports. It uses node:test and nothing else so that Node, Bun and
// Deno can all run it without installing a dev dependency.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { ChaviError, check, migrate, numberHalf, readLines, render, validate } from "chavi-viz";
import { importQmk } from "chavi-viz/importers/qmk";
import { merge, relabel } from "chavi-viz/importers/shared";
import { importVial } from "chavi-viz/importers/vial";
import { importVia } from "chavi-viz/importers/via";
import manifest from "chavi-viz/package.json" with { type: "json" };

import definition from "./pair.definition.json" with { type: "json" };
import info from "./pair.info.json" with { type: "json" };
import keymap from "./pair.keymap.json" with { type: "json" };
import layout from "./pair.layout.json" with { type: "json" };
import qmkKeymap from "./pair.qmk.keymap.json" with { type: "json" };
import saved from "./pair.saved.layout.json" with { type: "json" };

const root = dirname(fileURLToPath(import.meta.resolve("chavi-viz/package.json")));
// A .vil is JSON under its own extension, which an import attribute won't take.
const vil = JSON.parse(readFileSync(new URL("pair.vil", import.meta.url), "utf8"));

function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [relative(root, path)];
  });
}

test("the root export validates, checks and renders", () => {
  const result = validate(layout);
  assert.equal(result.ok, true);
  assert.equal(check(result.value, keymap).ok, true);
  const html = render(layout, keymap);
  assert.match(html, /^<section class="chavi" id="pair-main"/);
  assert.match(html, /<span class="chavi-tap">&lt;B&gt;<\/span>/);
});

test("the root export migrates, leaving a document of the newest version as written", () => {
  assert.deepEqual(migrate(layout), { ok: true, value: layout, issues: [] });
});

test("the root export reads a Layout's Lines and numbers a Half with them", () => {
  const result = validate(layout);
  assert.equal(result.ok, true);
  const [whole] = readLines(result.value);
  assert.deepEqual(whole, { half: "whole", lines: [{ keys: [0, 1] }], unsure: [] });
  assert.deepEqual(
    numberHalf(layout, whole).keys.map((key) => key.line),
    [0, 0],
  );
});

test("render throws a ChaviError carrying its issues", () => {
  assert.throws(
    () => render(layout, { ...keymap, layout: "other" }),
    (error) => error instanceof ChaviError && error.issues[0].code === "layout-mismatch",
  );
});

test("the VIA Importer imports a board that renders", () => {
  const result = importVia({ definition, keymap: saved });
  assert.deepEqual(result.issues, []);
  assert.equal(result.keymap.layers[0].bindings[1].hold.layer, "layer-1");
  assert.match(render(result.layout, result.keymap), /^<section class="chavi" id="pair-keymap"/);
});

test("the Vial Importer imports a board that renders", () => {
  const result = importVial({ definition, keymap: vil });
  assert.deepEqual(result.issues, []);
  assert.equal(result.keymap.layers[0].bindings[1].hold.layer, "layer-1");
  assert.match(render(result.layout, result.keymap), /^<section class="chavi" id="pair-keymap"/);
});

test("the QMK Importer imports a board that renders", () => {
  const result = importQmk({ info, keymap: qmkKeymap });
  assert.deepEqual(result.issues, []);
  assert.equal(result.keymap.layers[0].bindings[1].hold.layer, "layer-1");
  assert.match(render(result.layout, result.keymap), /^<section class="chavi" id="pair-keymap"/);
});

test("the shared Importer stages relabel an imported Keymap", () => {
  const result = importVia({ definition, keymap: saved });
  const renamed = relabel(result.keymap, { KC_A: "α" });
  assert.equal(renamed.layers[0].bindings[0].tap, "α");
});

test("the shared Importer stages merge a fresh import over an edited one", () => {
  const fresh = importVia({ definition, keymap: saved });
  const keymap = { ...fresh.keymap, id: "mine", name: "Mine" };
  const result = merge({ keymap }, fresh);
  assert.deepEqual(result.issues, []);
  assert.deepEqual([result.keymap.id, result.keymap.name], ["mine", "Mine"]);
});

test("base.css resolves", () => {
  const css = readFileSync(fileURLToPath(import.meta.resolve("chavi-viz/base.css")), "utf8");
  assert.match(css, /\.chavi-key\s*\{/);
});

test("theme.css resolves", () => {
  const css = readFileSync(fileURLToPath(import.meta.resolve("chavi-viz/theme.css")), "utf8");
  assert.match(css, /--chavi-paper: Canvas;/);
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

// The bin runs on the runtime under test, which Deno needs told it may read
// the documents.
const bin = join(root, manifest.bin.chavi);
const runtime = globalThis.Deno === undefined ? [] : ["run", "--allow-read"];
const here = (file) => fileURLToPath(new URL(file, import.meta.url));

function chavi(...args) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [...runtime, bin, ...args], {
    encoding: "utf8",
  });
  return { status, stdout, stderr };
}

test("chavi validate passes a Keymap that fits its Layout", () => {
  assert.deepEqual(chavi("validate", here("pair.layout.json"), here("pair.keymap.json")), {
    status: 0,
    stdout: "",
    stderr: "",
  });
});

test("chavi validate --json reports a join error and exits 1", () => {
  const { status, stderr } = chavi(
    "validate",
    "--json",
    here("pair.layout.json"),
    here("overfull.keymap.json"),
  );
  assert.equal(status, 1);
  assert.deepEqual(
    JSON.parse(stderr).map(({ file, code, path }) => ({ file, code, path })),
    [
      {
        file: here("overfull.keymap.json"),
        code: "binding-count-mismatch",
        path: "/layers/0/bindings",
      },
    ],
  );
});

test("chavi render writes the board's HTML to stdout", () => {
  assert.deepEqual(chavi("render", here("pair.layout.json"), here("pair.keymap.json")), {
    status: 0,
    stdout: `${render(layout, keymap)}\n`,
    stderr: "",
  });
});

test("chavi render prints each error as a line and writes no HTML", () => {
  const { status, stdout, stderr } = chavi(
    "render",
    here("pair.layout.json"),
    here("overfull.keymap.json"),
  );
  assert.deepEqual({ status, stdout }, { status: 1, stdout: "" });
  assert.match(
    stderr,
    /^\S+overfull\.keymap\.json#\/layers\/0\/bindings {2}error {2}binding-count-mismatch {2}/,
  );
});

test("chavi migrate writes the document to stdout", () => {
  assert.deepEqual(chavi("migrate", here("pair.keymap.json")), {
    status: 0,
    stdout: `${JSON.stringify(keymap, null, 2)}\n`,
    stderr: "",
  });
});

test("chavi import via writes the Layout and Keymap to stdout", () => {
  const { layout, keymap } = importVia({ definition, keymap: saved });
  assert.deepEqual(
    chavi("import", "via", here("pair.definition.json"), here("pair.saved.layout.json")),
    { status: 0, stdout: `${JSON.stringify({ layout, keymap }, null, 2)}\n`, stderr: "" },
  );
});

test("chavi import vial writes the Layout and Keymap to stdout", () => {
  const { layout, keymap } = importVial({ definition, keymap: vil });
  assert.deepEqual(chavi("import", "vial", here("pair.definition.json"), here("pair.vil")), {
    status: 0,
    stdout: `${JSON.stringify({ layout, keymap }, null, 2)}\n`,
    stderr: "",
  });
});

test("chavi import qmk writes the Layout and Keymap to stdout", () => {
  const { layout, keymap } = importQmk({ info, keymap: qmkKeymap });
  assert.deepEqual(chavi("import", "qmk", here("pair.info.json"), here("pair.qmk.keymap.json")), {
    status: 0,
    stdout: `${JSON.stringify({ layout, keymap }, null, 2)}\n`,
    stderr: "",
  });
});

// What a script or CI job runs: the link npm made, through its shebang.
test("npm links the bin as chavi", () => {
  const { status, stdout } = spawnSync(join(root, "..", ".bin", "chavi"), ["--help"], {
    encoding: "utf8",
  });
  assert.equal(status, 0);
  assert.match(stdout, /^Usage: chavi <command>/);
});

test("the manifest is exported", () => {
  assert.equal(manifest.name, "chavi-viz");
});

// Everything the tarball may hold. A file outside it, such as a fixture
// copied in under any name, fails here. This is the real fixture guard: VIA
// and Vial definitions are JSON with no licence text, so the GPL check below
// can't see them. Widen it by exact file name as the package grows (theme.css,
// schema/v1/layout.json, …), never with a pattern like `.+\.json`.
const shipped =
  /^(package\.json|LICENSE|README\.md|dist[\\/].+\.(js|d\.ts)|dist[\\/](base|theme)\.css|schema[\\/]v1[\\/](layout|keymap)\.json)$/;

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
