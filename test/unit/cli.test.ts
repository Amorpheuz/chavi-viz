// Runs the chavi bin from source as its own process, the way a script or CI
// job would, and judges it only by what it prints and how it exits. Issue
// messages may change between releases, so the expected ones come from the
// library: what's under test is where the CLI puts them.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vite-plus/test";

import { importQmk } from "../../src/importers/qmk.ts";
import { importVial } from "../../src/importers/vial.ts";
import { importVia } from "../../src/importers/via.ts";
import {
  check,
  render,
  validate,
  type BindingInput,
  type KeymapInput,
  type LayoutInput,
} from "../../src/index.ts";
import { numpad, twin } from "../fixtures/index.ts";

const bin = fileURLToPath(new URL("../../src/cli/index.ts", import.meta.url));
const fixture = (path: string): string =>
  fileURLToPath(new URL(`../fixtures/${path}`, import.meta.url));

function chavi(...args: string[]): { status: number | null; stdout: string; stderr: string } {
  const { status, stdout, stderr } = spawnSync(process.execPath, [bin, ...args], {
    encoding: "utf8",
  });
  return { status, stdout, stderr };
}

const dir = mkdtempSync(join(tmpdir(), "chavi-cli-"));

/** Writes a document to a file of its own and returns the file's path. */
function writeDocument(name: string, doc: unknown): string {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(doc));
  return path;
}

/** The message of the one issue validate finds in a document. */
function validateMessage(doc: unknown): string {
  const [issue] = validate(doc).issues;
  if (issue === undefined) throw new Error("expected an issue");
  return issue.message;
}

/** The messages of the issues check finds joining a Keymap to a Layout, in order. */
function checkMessages(layout: unknown, keymap: unknown): string[] {
  const result = validate(layout);
  if (!result.ok || result.value.kind !== "layout") throw new Error("expected a valid Layout");
  const messages = check(result.value, keymap as KeymapInput).issues.map(({ message }) => message);
  if (messages.length === 0) throw new Error("expected an issue");
  return messages;
}

/** The message of the one issue check finds joining a Keymap to a Layout. */
const checkMessage = (layout: unknown, keymap: unknown): string =>
  checkMessages(layout, keymap)[0]!;

const numpadLayout = fixture("numpad/numpad.layout.json");
const numpadKeymap = fixture("numpad/numpad.keymap.json");
const twinFiles = [fixture("twin/twin.layout.json"), fixture("twin/twin.keymap.json")];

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
  layers: [{ id: "base", bindings: ["A", "B"] }],
};
const overfull = { ...keymap, layers: [{ id: "base", bindings: ["A", "B", "C"] }] };
const otherLayout = { ...keymap, layout: "other" };

const emptyLayout = { ...layout, keys: [] };
const empty = `#/keys  error  empty-list  ${validateMessage(emptyLayout)}\n`;

/** A Layout whose only issue is the unknown-field warning, and its line. */
const colourLayout = { ...layout, colour: "red" };
const misspelt = `#/colour  warning  unknown-field  ${validateMessage(colourLayout)}\n`;

/** A Layout whose only issue is reading-order-unsure: its last Key 0.75 from the row. */
const unsureLayout = { ...layout, keys: [...layout.keys, { x: 2, y: 0.75 }] };
const unsureLine = `#/keys/2  warning  reading-order-unsure  ${validateMessage(unsureLayout)}\n`;

describe("chavi validate", () => {
  test("a valid Layout passes silently", () => {
    expect(chavi("validate", numpadLayout)).toEqual({ status: 0, stdout: "", stderr: "" });
  });

  test("an error goes to stderr as file, pointer, severity, code and message, and exits 1", () => {
    const path = writeDocument("empty.layout.json", emptyLayout);
    expect(chavi("validate", path)).toEqual({ status: 1, stdout: "", stderr: `${path}${empty}` });
  });

  test("warnings alone are printed but exit 0", () => {
    const path = writeDocument("colour.layout.json", colourLayout);
    expect(chavi("validate", path)).toEqual({
      status: 0,
      stdout: "",
      stderr: `${path}${misspelt}`,
    });
  });

  test("--strict fails on warnings too", () => {
    const path = writeDocument("colour.layout.json", colourLayout);
    expect(chavi("validate", "--strict", path)).toEqual({
      status: 1,
      stdout: "",
      stderr: `${path}${misspelt}`,
    });
  });

  test("--strict doesn't fail on reading-order-unsure, which numbering the Half settles", () => {
    const path = writeDocument("unsure.layout.json", unsureLayout);
    expect(chavi("validate", "--strict", path)).toEqual({
      status: 0,
      stdout: "",
      stderr: `${path}${unsureLine}`,
    });
    const both = writeDocument("unsure-colour.layout.json", { ...unsureLayout, colour: "red" });
    expect(chavi("validate", "--strict", both).status).toBe(1);
  });

  test("--json prints the issues array instead, each issue naming its file", () => {
    const path = writeDocument("empty.layout.json", emptyLayout);
    const { status, stdout, stderr } = chavi("validate", "--json", numpadLayout, path);
    expect({ status, stdout, issues: JSON.parse(stderr) as unknown }).toEqual({
      status: 1,
      stdout: "",
      issues: [
        {
          file: path,
          severity: "error",
          code: "empty-list",
          path: "/keys",
          message: validateMessage(emptyLayout),
        },
      ],
    });
  });

  test("--json prints an empty array when there are no issues", () => {
    expect(chavi("validate", "--json", numpadLayout)).toEqual({
      status: 0,
      stdout: "",
      stderr: "[]\n",
    });
  });

  test("a Keymap given with the Layout it names is checked against it", () => {
    const layoutPath = writeDocument("pair.layout.json", layout);
    const keymapPath = writeDocument("overfull.keymap.json", overfull);
    expect(chavi("validate", keymapPath, layoutPath)).toEqual({
      status: 1,
      stdout: "",
      stderr: `${keymapPath}#/layers/0/bindings  error  binding-count-mismatch  ${checkMessage(layout, overfull)}\n`,
    });
  });

  test("a Keymap given with the only Layout is checked against it, even when it names another", () => {
    const layoutPath = writeDocument("pair.layout.json", layout);
    const short = { ...otherLayout, layers: [{ id: "base", bindings: ["A"] }] };
    const keymapPath = writeDocument("short.keymap.json", short);
    const [mismatch, bindingCount] = checkMessages(layout, short);
    expect(chavi("validate", layoutPath, keymapPath)).toEqual({
      status: 1,
      stdout: "",
      stderr:
        `${keymapPath}#/layout  error  layout-mismatch  ${mismatch!}\n` +
        `${keymapPath}#/layers/0/bindings  error  binding-count-mismatch  ${bindingCount!}\n`,
    });
  });

  test("a Layout that fails validation still counts, so two Layouts are matched by id", () => {
    const broken = writeDocument("other.layout.json", { ...emptyLayout, id: "other" });
    const pair = writeDocument("pair.layout.json", layout);
    expect(
      chavi("validate", broken, pair, writeDocument("other.keymap.json", otherLayout)),
    ).toEqual({
      status: 1,
      stdout: "",
      stderr: `${broken}${empty}`,
    });
  });

  test("among several Layouts, a Keymap that names none of them is validated alone", () => {
    const one = writeDocument("one.layout.json", { ...layout, id: "one" });
    const two = writeDocument("two.layout.json", { ...layout, id: "two" });
    expect(chavi("validate", one, two, writeDocument("overfull.keymap.json", overfull))).toEqual({
      status: 0,
      stdout: "",
      stderr: "",
    });
  });
});

describe("chavi render", () => {
  test("writes the board's HTML to stdout", () => {
    expect(chavi("render", numpadLayout, numpadKeymap)).toEqual({
      status: 0,
      stdout: `${render(numpad.layout, numpad.keymap)}\n`,
      stderr: "",
    });
  });

  test("--heading-level, --id and --no-legend draw the board as render's options do", () => {
    const args = ["--heading-level", "3", "--id", "board", "--no-legend"];
    expect(chavi("render", ...args, ...twinFiles)).toEqual({
      status: 0,
      stdout: `${render(twin.layout, twin.keymap, { headingLevel: 3, id: "board", legend: false })}\n`,
      stderr: "",
    });
  });

  test("an error writes no HTML, and each issue names the file it points into", () => {
    const layoutPath = writeDocument("colour.layout.json", colourLayout);
    const keymapPath = writeDocument("other.keymap.json", otherLayout);
    expect(chavi("render", layoutPath, keymapPath)).toEqual({
      status: 1,
      stdout: "",
      stderr:
        `${layoutPath}${misspelt}` +
        `${keymapPath}#/layout  error  layout-mismatch  ${checkMessage(layout, otherLayout)}\n`,
    });
  });

  test("warnings are printed and the HTML is still written", () => {
    const layoutPath = writeDocument("colour.layout.json", colourLayout);
    const keymapPath = writeDocument("pair.keymap.json", keymap);
    expect(chavi("render", layoutPath, keymapPath)).toEqual({
      status: 0,
      stdout: `${render(layout as LayoutInput, keymap as KeymapInput)}\n`,
      stderr: `${layoutPath}${misspelt}`,
    });
  });

  test("--strict fails on warnings and writes no HTML", () => {
    const layoutPath = writeDocument("colour.layout.json", colourLayout);
    const keymapPath = writeDocument("pair.keymap.json", keymap);
    expect(chavi("render", "--strict", layoutPath, keymapPath)).toEqual({
      status: 1,
      stdout: "",
      stderr: `${layoutPath}${misspelt}`,
    });
  });

  test("--json prints the issues array, each issue naming its file", () => {
    const layoutPath = writeDocument("pair.layout.json", layout);
    const keymapPath = writeDocument("other.keymap.json", otherLayout);
    const { status, stdout, stderr } = chavi("render", "--json", layoutPath, keymapPath);
    expect({ status, stdout, issues: JSON.parse(stderr) as unknown }).toEqual({
      status: 1,
      stdout: "",
      issues: [
        {
          file: keymapPath,
          severity: "error",
          code: "layout-mismatch",
          path: "/layout",
          message: checkMessage(layout, otherLayout),
        },
      ],
    });
  });
});

describe("chavi migrate", () => {
  // Version 1 is the only format version, so a document is already the
  // newest; test/unit/migrate.test.ts proves an upgrade through a step that
  // exists only in tests.
  test("prints the document to stdout as written: shorthand, field order and unknown fields", () => {
    const doc = { ...keymap, colour: "red", layers: [{ bindings: { a: "A" }, id: "base" }] };
    expect(chavi("migrate", writeDocument("shorthand.keymap.json", doc))).toEqual({
      status: 0,
      stdout: `${JSON.stringify(doc, null, 2)}\n`,
      stderr: "",
    });
  });

  test("a version it can't read writes nothing, and its issue goes to stderr", () => {
    const newer = { ...layout, version: 2 };
    const path = writeDocument("newer.layout.json", newer);
    expect(chavi("migrate", path)).toEqual({
      status: 1,
      stdout: "",
      stderr: `${path}#/version  error  unsupported-version  ${validateMessage(newer)}\n`,
    });
  });

  test("--json prints the issues array instead, each issue naming its file", () => {
    const newer = { ...layout, version: 2 };
    const path = writeDocument("newer.layout.json", newer);
    const { status, stdout, stderr } = chavi("migrate", "--json", path);
    expect({ status, stdout, issues: JSON.parse(stderr) as unknown }).toEqual({
      status: 1,
      stdout: "",
      issues: [
        {
          file: path,
          severity: "error",
          code: "unsupported-version",
          path: "/version",
          message: validateMessage(newer),
        },
      ],
    });
  });
});

describe("chavi lines", () => {
  /** A split Layout: the left Half names its Lines, the right is read by geometry, a close call. */
  const split = {
    ...layout,
    keys: [
      { x: 5, y: 0, half: "right", id: "y" },
      { x: 6, y: 0, half: "right" },
      { x: 7, y: 0.75, half: "right", id: "n" },
      { x: 1, y: 1, half: "left", line: 4, id: "w" },
      { x: 0, y: 0, half: "left", line: 1 },
      { x: 0, y: 1, half: "left", line: 4, id: "q" },
    ],
  };
  const unsureSplit = `#/keys/2  warning  reading-order-unsure  ${validateMessage(split)}\n`;

  test("prints each Half's Lines in reading order, its Keys by id or #index, the unsure ones marked ?", () => {
    const path = writeDocument("split.layout.json", split);
    expect(chavi("lines", path)).toEqual({
      status: 0,
      stdout: [
        "left   line 1    #4",
        "left   line 4    q w",
        "right  geometry  y #1",
        "right  geometry  n?",
        "",
      ].join("\n"),
      stderr: `${path}${unsureSplit}`,
    });
  });

  test("--number prints the Layout with every Key of that Half given the Line it is read in now", () => {
    const path = writeDocument("split.layout.json", split);
    const keys = [
      { x: 5, y: 0, half: "right", id: "y", line: 0 },
      { x: 6, y: 0, half: "right", line: 0 },
      { x: 7, y: 0.75, half: "right", id: "n", line: 1 },
      { x: 1, y: 1, half: "left", line: 4, id: "w" },
      { x: 0, y: 0, half: "left", line: 1 },
      { x: 0, y: 1, half: "left", line: 4, id: "q" },
    ];
    expect(chavi("lines", "--number", "right", path)).toEqual({
      status: 0,
      stdout: `${JSON.stringify({ ...split, keys }, null, 2)}\n`,
      stderr: `${path}${unsureSplit}`,
    });
  });

  test("--number on a Half that names its Lines keeps them", () => {
    const path = writeDocument("split.layout.json", split);
    expect(chavi("lines", "--number", "left", path).stdout).toBe(
      `${JSON.stringify(split, null, 2)}\n`,
    );
  });

  test("--number whole numbers a one-piece Layout", () => {
    const path = writeDocument("pair.layout.json", layout);
    const keys = [
      { x: 0, y: 0, line: 0 },
      { x: 1, y: 0, line: 0 },
    ];
    expect(chavi("lines", "--number", "whole", path)).toEqual({
      status: 0,
      stdout: `${JSON.stringify({ ...layout, keys }, null, 2)}\n`,
      stderr: "",
    });
  });

  test("shows a QMK import's Lines from its LAYOUT order, and --number treats them as any named Lines", () => {
    // The Redox's left Half passes as listed; its right Half is read by geometry.
    const imported = chavi(
      "import",
      "qmk",
      fixture("qmk/redox-rev1-base.json"),
      fixture("saved/redox.keymap.json"),
    );
    const { layout: redox } = JSON.parse(imported.stdout) as {
      layout: { keys: { half: string; line?: number }[] };
    };
    const path = writeDocument("redox.layout.json", redox);
    const keys = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, k) => `#${from + k}`).join(" ");
    const shown = chavi("lines", path);
    expect(shown.status).toBe(0);
    expect(shown.stdout.split("\n").filter((line) => line.startsWith("left"))).toEqual([
      `left   line 0    ${keys(0, 5)}`,
      `left   line 1    ${keys(12, 18)}`,
      `left   line 2    ${keys(26, 32)}`,
      `left   line 3    ${keys(40, 47)}`,
      `left   line 4    ${keys(56, 62)}`,
    ]);
    expect(shown.stdout).toContain("right  geometry  ");
    expect(chavi("lines", "--number", "left", path).stdout).toBe(
      `${JSON.stringify(redox, null, 2)}\n`,
    );
    const numbered = JSON.parse(chavi("lines", "--number", "right", path).stdout) as typeof redox;
    expect(numbered.keys.filter(({ line }) => line === undefined)).toEqual([]);
    expect(numbered.keys.filter(({ half }) => half === "left")).toEqual(
      redox.keys.filter(({ half }) => half === "left"),
    );
  });

  test("an error prints nothing, and --json prints the issues array with its file", () => {
    const path = writeDocument("empty.layout.json", emptyLayout);
    expect(chavi("lines", path)).toEqual({ status: 1, stdout: "", stderr: `${path}${empty}` });
    const { status, stdout, stderr } = chavi("lines", "--json", "--number", "whole", path);
    expect({ status, stdout, issues: JSON.parse(stderr) as unknown }).toEqual({
      status: 1,
      stdout: "",
      issues: [
        {
          file: path,
          severity: "error",
          code: "empty-list",
          path: "/keys",
          message: validateMessage(emptyLayout),
        },
      ],
    });
  });
});

describe("chavi import via", () => {
  const definition = fixture("via/kohaku_solder_rgb.json");
  const saved = fixture("saved/kohaku_solder_rgb.layout.json");
  const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
  const options = {
    "Split Backspace": true,
    "ISO Enter": true,
    "Split Left Shift": true,
    "Bottom Row": "6.25U",
  };
  const optionArgs = [
    "--option",
    "Split Backspace",
    "--option",
    "ISO Enter",
    "--option",
    "Split Left Shift",
    "--option",
    "Bottom Row=6.25U",
  ];
  const imported = importVia({ definition: read(definition), keymap: read(saved) }, { options });
  if (!imported.ok) throw new Error("expected the Kohaku to import");

  test("writes { layout, keymap } to stdout, taking each --option by name or name=choice", () => {
    const { layout, keymap } = imported;
    expect(chavi("import", "via", ...optionArgs, definition, saved)).toEqual({
      status: 0,
      stdout: `${JSON.stringify({ layout, keymap }, null, 2)}\n`,
      stderr: "",
    });
  });

  // Each option as --option arguments, the way a shell passes them.
  const asArgs = (...given: string[]) => given.flatMap((option) => ["--option", option]);
  const stdoutOf = ({ layout, keymap }: { layout: unknown; keymap: unknown }) =>
    `${JSON.stringify({ layout, keymap }, null, 2)}\n`;

  test("a toggle turned on by name=true or another word git takes", () => {
    const args = asArgs("Split Backspace=true", "ISO Enter=on", "Split Left Shift=yes");
    expect(
      chavi("import", "via", ...args, "--option", "Bottom Row=6.25U", definition, saved).stdout,
    ).toBe(stdoutOf(imported));
  });

  test("a toggle turned off by name=false", () => {
    const off = importVia(
      { definition: read(definition), keymap: read(saved) },
      { options: { ...options, "Split Backspace": false } },
    );
    if (!off.ok) throw new Error("expected the Kohaku to import without Split Backspace");
    const args = asArgs(
      "Split Backspace=false",
      "ISO Enter",
      "Split Left Shift",
      "Bottom Row=6.25U",
    );
    expect(chavi("import", "via", ...args, definition, saved).stdout).toBe(stdoutOf(off));
  });

  test("--out writes <layout-id>.layout.json and <keymap-id>.keymap.json to a folder", () => {
    const out = join(dir, "kohaku");
    expect(chavi("import", "via", ...optionArgs, "--out", out, definition, saved)).toEqual({
      status: 0,
      stdout: "",
      stderr: "",
    });
    expect(readdirSync(out).sort()).toEqual([
      "kohaku-solder-rgb-keymap.keymap.json",
      "kohaku-solder-rgb.layout.json",
    ]);
    expect(read(join(out, "kohaku-solder-rgb.layout.json"))).toEqual(imported.layout);
    expect(read(join(out, "kohaku-solder-rgb-keymap.keymap.json"))).toEqual(imported.keymap);
  });

  test("--labels renames Labels by keycode, from a JSON file", () => {
    const labels = { KC_LGUI: "⌘", KC_LALT: { label: "⌥", name: "Option" } };
    const named = importVia(
      { definition: read(definition), keymap: read(saved) },
      { options, labels },
    );
    if (!named.ok) throw new Error("expected the Kohaku to import with labels");
    const file = writeDocument("mac.labels.json", labels);
    const { stdout } = chavi("import", "via", ...optionArgs, "--labels", file, definition, saved);
    expect(stdout).toBe(stdoutOf(named));
    expect(stdout).toContain('"tap": "⌘"');
  });

  test.each([
    ["a list", ["⌘"]],
    ["a Label that isn't text", { KC_LGUI: 5 }],
    ["a spoken name that isn't text", { KC_LGUI: { label: "⌘", name: 5 } }],
  ])("--labels with %s exits 2", (_, labels) => {
    const file = writeDocument("bad.labels.json", labels);
    expect(chavi("import", "via", "--labels", file, definition, saved)).toEqual({
      status: 2,
      stdout: "",
      stderr: `chavi: ${file} must map keycodes to Labels, as { "KC_LGUI": "⌘" } or { "KC_LALT": { "label": "⌥", "name": "Option" } }. Run chavi import --help for usage.\n`,
    });
  });

  // A warning about an input file names that file, with a pointer into it.
  const defaulted = importVia({ definition: read(definition), keymap: read(saved) }).issues[0]!;
  const defaultedLine = `${definition}#/layouts/labels  warning  layout-options-defaulted  ${defaulted.message}\n`;

  test("warnings go to stderr, each naming its file, and the documents still come out", () => {
    const { status, stdout, stderr } = chavi("import", "via", definition, saved);
    expect({ status, stderr }).toEqual({ status: 0, stderr: defaultedLine });
    expect(Object.keys(JSON.parse(stdout) as object)).toEqual(["layout", "keymap"]);
  });

  test("--strict fails on warnings and writes nothing", () => {
    const out = join(dir, "strict");
    expect(chavi("import", "via", "--strict", "--out", out, definition, saved)).toEqual({
      status: 1,
      stdout: "",
      stderr: defaultedLine,
    });
    expect(() => readdirSync(out)).toThrow();
  });

  test("--split splits a board into Halves by matrix row", () => {
    const dilemma = fixture("via/dilemma_4x6_4.json");
    const dilemmaSaved = fixture("saved/dilemma_4x6_4.layout.json");
    const encoders = { "Left Encoder": false, "Right Encoder": false };
    const split = importVia(
      { definition: read(dilemma), keymap: read(dilemmaSaved) },
      { options: encoders, split: true },
    );
    if (!split.ok) throw new Error("expected the Dilemma Max to import split");
    const args = asArgs("Left Encoder=false", "Right Encoder=false");
    // Its Halves come without Lines, so each is warned of as a close call.
    const warned = split.issues.map(
      ({ document, path, severity, code, message }) =>
        `${document}#${path}  ${severity}  ${code}  ${message}\n`,
    );
    expect(chavi("import", "via", ...args, "--split", dilemma, dilemmaSaved)).toEqual({
      status: 0,
      stdout: stdoutOf(split),
      stderr: warned.join(""),
    });
  });

  test("--split on rows that don't part the board writes nothing", () => {
    const [issue] = importVia(
      { definition: read(definition), keymap: read(saved) },
      { options, split: true },
    ).issues;
    expect(chavi("import", "via", ...optionArgs, "--split", definition, saved)).toEqual({
      status: 1,
      stdout: "",
      stderr: `${definition}#${issue!.path.slice("/definition".length)}  error  split-rows-overlap  ${issue!.message}\n`,
    });
  });

  test("--split on a matrix of one row says it has one row", () => {
    // The wording is what's under test here, so it is written out. The
    // one-row pair board lives with the packed-package tests.
    const packed = (name: string) => fileURLToPath(new URL(`../packed/${name}`, import.meta.url));
    const pairDefinition = packed("pair.definition.json");
    const pairSaved = packed("pair.saved.layout.json");
    expect(chavi("import", "via", "--split", pairDefinition, pairSaved)).toEqual({
      status: 1,
      stdout: "",
      stderr: `${pairDefinition}#/matrix/rows  error  split-rows-overlap  The matrix has 1 row, so its rows can't part the board into a left and a right Half.\n`,
    });
  });

  test("an error writes nothing, and --json prints it with its file", () => {
    const short = { ...(read(saved) as object), layers: [[]] };
    const shortPath = writeDocument("short.layout.json", short);
    const [issue] = importVia({ definition: read(definition), keymap: short }).issues;
    const { status, stdout, stderr } = chavi("import", "via", "--json", definition, shortPath);
    expect({ status, stdout, issues: JSON.parse(stderr) as unknown }).toEqual({
      status: 1,
      stdout: "",
      issues: [
        {
          file: shortPath,
          severity: "error",
          code: "keymap-matrix-mismatch",
          path: "/layers/0",
          message: issue!.message,
        },
      ],
    });
  });
});

describe("chavi import vial", () => {
  const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
  const definition = fixture("vial/lumberjack.json");
  const saved = fixture("saved/lumberjack.vil");
  const stdoutOf = (result: ReturnType<typeof importVial>) =>
    result.ok
      ? `${JSON.stringify({ layout: result.layout, keymap: result.keymap }, null, 2)}\n`
      : "";
  const imported = importVial({ definition: read(definition), keymap: read(saved) });

  test("writes the Layout and Keymap to stdout, with the options the .vil saved", () => {
    const { status, stdout, stderr } = chavi("import", "vial", definition, saved);
    expect({ status, stdout }).toEqual({ status: 0, stdout: stdoutOf(imported) });
    expect(stderr).toBe(
      `${saved}#/combo  warning  combos-ignored  The saved keymap sets combos, which chavi-viz doesn't show.\n` +
        `${saved}#/layout/0/5/6  warning  layer-mod-dropped  ${imported.issues[1]!.message}\n`,
    );
  });

  test("takes the same flags as import via", () => {
    const labels = writeDocument("vial-labels.json", { KC_LGUI: "⌘" });
    const out = mkdtempSync(join(tmpdir(), "chavi-vial-"));
    const args = ["--option", "Bottom Row=Grid", "--labels", labels, "--out", out];
    const grid = importVial(
      { definition: read(definition), keymap: read(saved) },
      { options: { "Bottom Row": "Grid" }, labels: { KC_LGUI: "⌘" } },
    );
    if (!grid.ok) throw new Error("expected the Lumberjack to import with a grid");
    expect(chavi("import", "vial", ...args, definition, saved).status).toBe(0);
    expect(read(join(out, "lumberjack.layout.json"))).toEqual(grid.layout);
    expect(read(join(out, "lumberjack-keymap.keymap.json"))).toEqual(grid.keymap);
    expect(grid.layout.keys).toHaveLength(60);
  });

  test("--split fails on a one-piece board, as in import via", () => {
    const { status, stdout } = chavi("import", "vial", "--split", definition, saved);
    expect({ status, stdout }).toEqual({ status: 1, stdout: "" });
  });

  test("--strict fails on its warnings", () => {
    expect(chavi("import", "vial", "--strict", definition, saved).status).toBe(1);
  });

  test("--out keeps two boards without a name apart, and re-imports each in place", () => {
    const { name: _, ...nameless } = read(definition) as { name: string };
    const board = writeDocument("nameless.json", nameless);
    const savedAs = (uid: number) =>
      writeDocument(`nameless-${uid}.vil`, { ...(read(saved) as object), uid });
    const out = mkdtempSync(join(tmpdir(), "chavi-nameless-"));
    const run = (uid: number) => chavi("import", "vial", "--out", out, board, savedAs(uid)).status;

    expect(run(1)).toBe(0);
    const first = join(out, "keyboard-1-keymap.keymap.json");
    const edited = { ...(read(first) as object), name: "Daily" };
    writeFileSync(first, JSON.stringify(edited));
    expect([run(2), run(1)]).toEqual([0, 0]);
    expect(readdirSync(out).toSorted()).toEqual([
      "keyboard-1-keymap.keymap.json",
      "keyboard-1.layout.json",
      "keyboard-2-keymap.keymap.json",
      "keyboard-2.layout.json",
    ]);
    expect(read(first)).toEqual(edited);
  });
});

describe("chavi import qmk", () => {
  const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
  const info = fixture("qmk/lily58-rev1.json");
  const saved = fixture("saved/lily58.keymap.json");
  const stdoutOf = (result: ReturnType<typeof importQmk>) =>
    result.ok
      ? `${JSON.stringify({ layout: result.layout, keymap: result.keymap }, null, 2)}\n`
      : "";
  const imported = importQmk({ info: read(info), keymap: read(saved) });

  test("writes the Layout and Keymap to stdout, from the info and then the keymap", () => {
    const { status, stdout } = chavi("import", "qmk", info, saved);
    expect({ status, stdout }).toEqual({ status: 0, stdout: stdoutOf(imported) });
  });

  test("a board the info says is split comes out in two Halves without --split", () => {
    const { status, stdout } = chavi("import", "qmk", info, saved);
    const { layout } = JSON.parse(stdout) as { layout: { keys: { half?: string }[] } };
    expect(status).toBe(0);
    expect(layout.keys.filter(({ half }) => half === "left")).toHaveLength(29);
    expect(layout.keys.filter(({ half }) => half === "right")).toHaveLength(29);
  });

  test("an issue in the keymap names the keymap file, with a pointer into it", () => {
    const short = writeDocument("short.keymap.json", {
      ...(read(saved) as object),
      layers: [["KC_A"]],
    });
    const [issue] = importQmk({ info: read(info), keymap: read(short) }).issues;
    expect(issue).toMatchObject({ path: "/keymap/layers/0" });
    expect(chavi("import", "qmk", info, short)).toEqual({
      status: 1,
      stdout: "",
      stderr: `${short}#/layers/0  error  keymap-count-mismatch  ${issue!.message}\n`,
    });
  });

  test("a ZMK keymap beside an info is an issue naming the keymap file at its first binding", () => {
    const zmk = writeDocument("zmk-pair.keymap.json", {
      keyboard: "lily58/rev1",
      layout: "LAYOUT",
      layers: [["&kp ESC"]],
    });
    const [issue] = importQmk({ info: read(info), keymap: read(zmk) }).issues;
    expect(chavi("import", "qmk", info, zmk)).toEqual({
      status: 1,
      stdout: "",
      stderr: `${zmk}#/layers/0/0  error  invalid-value  ${issue!.message}\n`,
    });
  });

  test("an issue in the info names the info file, through QMK's wrapper", () => {
    const published = read(info) as { keyboards: Record<string, { layouts: object }> };
    const lily58 = published.keyboards["lily58/rev1"]!;
    const { LAYOUT } = lily58.layouts as { LAYOUT: { layout: { matrix?: unknown }[] } };
    delete LAYOUT.layout[1]!.matrix;
    const broken = writeDocument("lily58-broken.info.json", published);
    const [issue] = importQmk({ info: published, keymap: read(saved) }).issues;
    expect(chavi("import", "qmk", broken, saved)).toEqual({
      status: 1,
      stdout: "",
      stderr: `${broken}#/keyboards/lily58~1rev1/layouts/LAYOUT/layout/1/matrix  error  missing-field  ${issue!.message}\n`,
    });
  });

  test("takes the same flags as import via", () => {
    const labels = writeDocument("qmk-labels.json", { KC_LGUI: "⌘" });
    const out = mkdtempSync(join(tmpdir(), "chavi-qmk-"));
    const named = importQmk(
      { info: read(info), keymap: read(saved) },
      { labels: { KC_LGUI: "⌘" } },
    );
    if (!named.ok) throw new Error("expected the Lily58 to import with labels");
    expect(chavi("import", "qmk", "--labels", labels, "--out", out, info, saved).status).toBe(0);
    expect(readdirSync(out).toSorted()).toEqual([
      "lily58-keymap.keymap.json",
      "lily58.layout.json",
    ]);
    expect(read(join(out, "lily58.layout.json"))).toEqual(named.layout);
    expect(read(join(out, "lily58-keymap.keymap.json"))).toEqual(named.keymap);
    expect(JSON.stringify(named.keymap)).toContain('"tap":"⌘"');
  });

  // The pair board from the packed-package tests, with a keycode no table has.
  const packed = (name: string) => fileURLToPath(new URL(`../packed/${name}`, import.meta.url));
  const pairInfo = packed("pair.info.json");
  const unknownKeymap = {
    ...(read(packed("pair.qmk.keymap.json")) as object),
    layers: [["KC_A", "KC_NOPE"]],
  };

  test("--strict fails on its warnings, and --json prints them with their file", () => {
    const keymapFile = writeDocument("pair-unknown.keymap.json", unknownKeymap);
    const [issue] = importQmk({ info: read(pairInfo), keymap: unknownKeymap }).issues;
    const { status, stdout, stderr } = chavi(
      "import",
      "qmk",
      "--strict",
      "--json",
      pairInfo,
      keymapFile,
    );
    expect({ status, stdout, issues: JSON.parse(stderr) as unknown }).toEqual({
      status: 1,
      stdout: "",
      issues: [
        {
          file: keymapFile,
          severity: "warning",
          code: "unknown-keycode",
          path: "/layers/0/1",
          message: issue!.message,
        },
      ],
    });
  });
});

describe("chavi import, re-importing over an earlier import", () => {
  const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
  const write = (path: string, doc: unknown) => writeFileSync(path, JSON.stringify(doc));
  const stdoutOf = ({ layout, keymap }: { layout: unknown; keymap: unknown }) =>
    `${JSON.stringify({ layout, keymap }, null, 2)}\n`;

  /** The owner's edits to an import: names, a Role, ids, and the first Binding spelt out. */
  function handEdit(layout: LayoutInput, keymap: KeymapInput) {
    const [base, ...rest] = keymap.layers;
    const [first, ...others] = base!.bindings as BindingInput[];
    return {
      layout: { ...layout, keys: layout.keys.map((key, place) => ({ ...key, id: `k${place}` })) },
      keymap: {
        ...keymap,
        name: "Daily",
        roles: [{ id: "edge", label: "Edge keys" }],
        layers: [
          { ...base!, name: "Base", bindings: [{ ...(first as object), role: "edge" }, ...others] },
          ...rest,
        ],
      },
    };
  }

  describe("from VIA", () => {
    const definition = fixture("via/kohaku_solder_rgb.json");
    const saved = fixture("saved/kohaku_solder_rgb.layout.json");
    const args = ["--option", "ISO Enter", "--option", "Bottom Row=6.25U"];
    const options = { "ISO Enter": true, "Bottom Row": "6.25U" };
    const first = importVia({ definition: read(definition), keymap: read(saved) }, { options });
    if (!first.ok) throw new Error("expected the Kohaku to import");
    const edited = handEdit(first.layout, first.keymap);
    // The saved keymap with its second keycode, KC_2, changed in the firmware.
    const changedKeymap = structuredClone(read(saved)) as { layers: string[][] };
    changedKeymap.layers[0]![1] = "KC_AT";
    const changed = writeDocument("kohaku-changed.layout.json", changedKeymap);
    const again = importVia(
      { definition: read(definition), keymap: changedKeymap },
      { options, previous: edited },
    );
    if (!again.ok) throw new Error("expected the Kohaku to re-import");
    const replaced = again.issues.filter(({ code }) => code === "binding-replaced");

    test("--previous-layout and --previous-keymap carry the owner's edits, as previous does", () => {
      const layoutFile = writeDocument("kohaku-previous.layout.json", edited.layout);
      const keymapFile = writeDocument("kohaku-previous.keymap.json", edited.keymap);
      const previous = ["--previous-layout", layoutFile, "--previous-keymap", keymapFile];
      const { status, stdout, stderr } = chavi(
        "import",
        "via",
        ...args,
        ...previous,
        definition,
        changed,
      );
      expect({ status, stdout }).toEqual({ status: 0, stdout: stdoutOf(again) });
      expect(replaced).toHaveLength(1);
      expect(stderr).toContain(
        `keymap#${replaced[0]!.path}  warning  binding-replaced  ${replaced[0]!.message}\n`,
      );
    });

    test("--out re-imports in place, the files already there taken as previous", () => {
      const out = mkdtempSync(join(tmpdir(), "chavi-reimport-"));
      expect(chavi("import", "via", ...args, "--out", out, definition, saved).status).toBe(0);
      const layoutFile = join(out, "kohaku-solder-rgb.layout.json");
      const keymapFile = join(out, "kohaku-solder-rgb-keymap.keymap.json");
      const owners = handEdit(read(layoutFile) as LayoutInput, read(keymapFile) as KeymapInput);
      write(layoutFile, owners.layout);
      write(keymapFile, owners.keymap);
      expect(chavi("import", "via", ...args, "--out", out, definition, changed).status).toBe(0);
      expect(readdirSync(out).sort()).toEqual([
        "kohaku-solder-rgb-keymap.keymap.json",
        "kohaku-solder-rgb.layout.json",
      ]);
      expect(read(layoutFile)).toEqual(again.layout);
      expect(read(keymapFile)).toEqual(again.keymap);
    });

    test("--out writes back to the file it read, though the owner changed the id inside", () => {
      const out = mkdtempSync(join(tmpdir(), "chavi-reimport-"));
      expect(chavi("import", "via", ...args, "--out", out, definition, saved).status).toBe(0);
      const keymapFile = join(out, "kohaku-solder-rgb-keymap.keymap.json");
      write(keymapFile, { ...(read(keymapFile) as KeymapInput), id: "daily" });
      expect(chavi("import", "via", ...args, "--out", out, definition, changed).status).toBe(0);
      expect(readdirSync(out).sort()).toEqual([
        "kohaku-solder-rgb-keymap.keymap.json",
        "kohaku-solder-rgb.layout.json",
      ]);
      expect(read(keymapFile)).toMatchObject({ id: "daily" });
    });

    test("an error in a previous file names that file, and nothing is written", () => {
      const keymapFile = writeDocument("kohaku-future.keymap.json", {
        ...edited.keymap,
        version: 2,
      });
      const { status, stdout, stderr } = chavi(
        "import",
        "via",
        ...args,
        "--previous-keymap",
        keymapFile,
        definition,
        changed,
      );
      expect({ status, stdout }).toEqual({ status: 1, stdout: "" });
      expect(stderr).toMatch(new RegExp(`^${keymapFile}#/version  error  unsupported-version  `));
    });
  });

  test("from Vial, --out re-imports in place", () => {
    const definition = fixture("vial/lumberjack.json");
    const saved = fixture("saved/lumberjack.vil");
    const out = mkdtempSync(join(tmpdir(), "chavi-reimport-"));
    expect(chavi("import", "vial", "--out", out, definition, saved).status).toBe(0);
    const layoutFile = join(out, "lumberjack.layout.json");
    const keymapFile = join(out, "lumberjack-keymap.keymap.json");
    const owners = handEdit(read(layoutFile) as LayoutInput, read(keymapFile) as KeymapInput);
    write(layoutFile, owners.layout);
    write(keymapFile, owners.keymap);
    const vil = read(saved) as { layout: string[][][] };
    vil.layout[0]![0]![1] = "KC_EXLM";
    const changed = writeDocument("lumberjack-changed.vil", vil);
    const again = importVial({ definition: read(definition), keymap: vil }, { previous: owners });
    if (!again.ok) throw new Error("expected the Lumberjack to re-import");
    const { status, stderr } = chavi("import", "vial", "--out", out, definition, changed);
    expect(status).toBe(0);
    expect(stderr).toContain("keymap#/layers/0/bindings/1  warning  binding-replaced  ");
    expect(read(layoutFile)).toEqual(again.layout);
    expect(read(keymapFile)).toEqual(again.keymap);
    expect(read(keymapFile)).toMatchObject({
      name: "Daily",
      roles: [{ id: "edge", label: "Edge keys" }],
    });
  });

  test("from QMK, --out re-imports in place", () => {
    const info = fixture("qmk/lily58-rev1.json");
    const saved = fixture("saved/lily58.keymap.json");
    const out = mkdtempSync(join(tmpdir(), "chavi-reimport-"));
    expect(chavi("import", "qmk", "--out", out, info, saved).status).toBe(0);
    const layoutFile = join(out, "lily58.layout.json");
    const keymapFile = join(out, "lily58-keymap.keymap.json");
    const owners = handEdit(read(layoutFile) as LayoutInput, read(keymapFile) as KeymapInput);
    write(layoutFile, owners.layout);
    write(keymapFile, owners.keymap);
    const keymap = read(saved) as { layers: string[][] };
    keymap.layers[0]![1] = "KC_EXLM";
    const changed = writeDocument("lily58-changed.keymap.json", keymap);
    const again = importQmk({ info: read(info), keymap }, { previous: owners });
    if (!again.ok) throw new Error("expected the Lily58 to re-import");
    const { status, stderr } = chavi("import", "qmk", "--out", out, info, changed);
    expect(status).toBe(0);
    expect(stderr).toContain("keymap#/layers/0/bindings/1  warning  binding-replaced  ");
    expect(readdirSync(out).toSorted()).toEqual([
      "lily58-keymap.keymap.json",
      "lily58.layout.json",
    ]);
    expect(read(layoutFile)).toEqual(again.layout);
    expect(read(keymapFile)).toEqual(again.keymap);
    expect(read(keymapFile)).toMatchObject({
      name: "Daily",
      roles: [{ id: "edge", label: "Edge keys" }],
    });
    expect((read(layoutFile) as LayoutInput).keys[0]).toMatchObject({ id: "k0" });
  });

  test("from QMK, --out over a VIA import of the same board stops with key-order-changed and writes nothing", () => {
    const out = mkdtempSync(join(tmpdir(), "chavi-reimport-"));
    const viaArgs = [fixture("via/lily58.json"), fixture("saved/lily58.layout.json")];
    expect(chavi("import", "via", "--out", out, ...viaArgs).status).toBe(0);
    const layoutFile = join(out, "lily58.layout.json");
    const keymapFile = join(out, "lily58-keymap.keymap.json");
    const before = [readFileSync(layoutFile), readFileSync(keymapFile)];
    const info = fixture("qmk/lily58-rev1.json");
    const saved = fixture("saved/lily58.keymap.json");
    const { status, stdout, stderr } = chavi("import", "qmk", "--out", out, info, saved);
    expect({ status, stdout }).toEqual({ status: 1, stdout: "" });
    expect(stderr).toMatch(new RegExp(`^${layoutFile}#/keys/2  error  key-order-changed  `));
    expect(stderr).toContain("Import into an empty folder, or under another `id`.");
    expect(readdirSync(out).toSorted()).toEqual([
      "lily58-keymap.keymap.json",
      "lily58.layout.json",
    ]);
    expect([readFileSync(layoutFile), readFileSync(keymapFile)]).toEqual(before);
  });

  test("from QMK, --previous-layout and --previous-keymap name the files their issues point into", () => {
    const info = fixture("qmk/lily58-rev1.json");
    const saved = fixture("saved/lily58.keymap.json");
    const first = importQmk({ info: read(info), keymap: read(saved) });
    if (!first.ok) throw new Error("expected the Lily58 to import");
    const layoutFile = writeDocument("lily58-future.layout.json", { ...first.layout, version: 2 });
    const { status, stdout, stderr } = chavi(
      "import",
      "qmk",
      "--previous-layout",
      layoutFile,
      info,
      saved,
    );
    expect({ status, stdout }).toEqual({ status: 1, stdout: "" });
    expect(stderr).toMatch(new RegExp(`^${layoutFile}#/version  error  unsupported-version  `));
  });

  describe("from QMK, --keep-layout naming the Layout file in the --out folder", () => {
    const info = fixture("qmk/lily58-rev1.json");
    const saved = fixture("saved/lily58.keymap.json");

    /**
     * A folder holding a QMK import of the Lily58, its Layout edited by
     * hand since (a tall thumb turned, and `layout` passed to it) and its
     * Keymap renamed, with the files of each.
     */
    function correctedImport(layoutEdit: (layout: LayoutInput) => unknown) {
      const out = mkdtempSync(join(tmpdir(), "chavi-keep-"));
      expect(chavi("import", "qmk", "--out", out, info, saved).status).toBe(0);
      const layoutFile = join(out, "lily58.layout.json");
      const keymapFile = join(out, "lily58-keymap.keymap.json");
      const imported = read(layoutFile) as LayoutInput;
      const turned = {
        ...imported,
        keys: imported.keys.map((key, k) => (k === 53 ? { ...key, r: 15, rx: 6.5, ry: 5 } : key)),
      };
      write(layoutFile, layoutEdit(turned));
      write(keymapFile, { ...(read(keymapFile) as KeymapInput), name: "Mine" });
      return { out, layoutFile, keymapFile };
    }

    test("rewrites only the Keymap file, onto the kept Layout, and an issue in it names that file", () => {
      const { out, layoutFile, keymapFile } = correctedImport((turned) => ({
        ...turned,
        colour: "red",
      }));
      const kept = readFileSync(layoutFile);
      const keymap = read(saved) as { layers: string[][] };
      keymap.layers[0]![1] = "KC_EXLM";
      const changed = writeDocument("lily58-kept.keymap.json", keymap);
      const again = importQmk(
        { info: read(info), keymap },
        { keepLayout: read(layoutFile), previous: { keymap: read(keymapFile) } },
      );
      if (!again.ok) throw new Error("expected the Lily58 to import onto its kept Layout");
      const { status, stdout, stderr } = chavi(
        "import",
        "qmk",
        "--keep-layout",
        layoutFile,
        "--out",
        out,
        info,
        changed,
      );
      expect({ status, stdout }).toEqual({ status: 0, stdout: "" });
      expect(stderr).toContain(`${layoutFile}#/colour  warning  unknown-field  `);
      expect(stderr).toContain("keymap#/layers/0/bindings/1  warning  binding-replaced  ");
      expect(readdirSync(out).toSorted()).toEqual([
        "lily58-keymap.keymap.json",
        "lily58.layout.json",
      ]);
      expect(readFileSync(layoutFile)).toEqual(kept);
      expect(read(keymapFile)).toEqual(again.keymap);
      expect(read(keymapFile)).toMatchObject({ name: "Mine", layout: "lily58" });
    });

    test("an error in the kept Layout names that file and writes nothing", () => {
      const { out, layoutFile, keymapFile } = correctedImport((turned) => ({
        ...turned,
        keys: turned.keys.slice(0, -1),
      }));
      const before = [readFileSync(layoutFile), readFileSync(keymapFile)];
      const { status, stdout, stderr } = chavi(
        "import",
        "qmk",
        "--out",
        out,
        "--keep-layout",
        layoutFile,
        info,
        saved,
      );
      expect({ status, stdout }).toEqual({ status: 1, stdout: "" });
      expect(stderr).toMatch(
        new RegExp(`^${layoutFile}#/keys  error  kept-layout-count-mismatch  `),
      );
      expect(readdirSync(out).toSorted()).toEqual([
        "lily58-keymap.keymap.json",
        "lily58.layout.json",
      ]);
      expect([readFileSync(layoutFile), readFileSync(keymapFile)]).toEqual(before);
    });
  });
});

describe("when chavi can't run", () => {
  test("an unknown command exits 2 and points at the help", () => {
    expect(chavi("lint", "a.json")).toEqual({
      status: 2,
      stdout: "",
      stderr: 'chavi: unknown command "lint". Run chavi --help for usage.\n',
    });
  });

  test("an unknown option exits 2 and points at the command's help", () => {
    expect(chavi("validate", "--colour", "a.json")).toEqual({
      status: 2,
      stdout: "",
      stderr: 'chavi: unknown option "--colour". Run chavi validate --help for usage.\n',
    });
    expect(chavi("render", "-x", "a.json", "b.json")).toEqual({
      status: 2,
      stdout: "",
      stderr: 'chavi: unknown option "-x". Run chavi render --help for usage.\n',
    });
  });

  test("an option missing its value, or given one it doesn't take, exits 2", () => {
    expect(chavi("render", "a.json", "b.json", "--id")).toEqual({
      status: 2,
      stdout: "",
      stderr: 'chavi: option "--id" needs a value. Run chavi render --help for usage.\n',
    });
    expect(chavi("render", "a.json", "b.json", "--id", "--strict")).toEqual({
      status: 2,
      stdout: "",
      stderr:
        'chavi: option "--id" needs a value, but the next argument is "--strict". If that is the value, write --id=--strict. Run chavi render --help for usage.\n',
    });
    expect(chavi("validate", "--strict=yes", "a.json")).toEqual({
      status: 2,
      stdout: "",
      stderr: 'chavi: option "--strict" takes no value. Run chavi validate --help for usage.\n',
    });
  });

  test("validate with no files exits 2", () => {
    expect(chavi("validate", "--strict")).toEqual({
      status: 2,
      stdout: "",
      stderr: "chavi: validate needs at least one file. Run chavi validate --help for usage.\n",
    });
  });

  test("render with anything but two files exits 2", () => {
    expect(chavi("render", "a.layout.json")).toEqual({
      status: 2,
      stdout: "",
      stderr:
        "chavi: render needs a Layout file and a Keymap file, in that order. Run chavi render --help for usage.\n",
    });
  });

  test("migrate with anything but one file exits 2", () => {
    expect(chavi("migrate", "a.layout.json", "b.layout.json")).toEqual({
      status: 2,
      stdout: "",
      stderr: "chavi: migrate needs one file. Run chavi migrate --help for usage.\n",
    });
  });

  test("lines with anything but one file exits 2", () => {
    expect(chavi("lines")).toEqual({
      status: 2,
      stdout: "",
      stderr: "chavi: lines needs one Layout file. Run chavi lines --help for usage.\n",
    });
  });

  test("lines given a Keymap exits 2", () => {
    const path = writeDocument("pair.keymap.json", keymap);
    expect(chavi("lines", path)).toEqual({
      status: 2,
      stdout: "",
      stderr: `chavi: lines reads a Layout, and ${path} is a Keymap. Run chavi lines --help for usage.\n`,
    });
  });

  test("--number with anything but left, right or whole exits 2", () => {
    expect(chavi("lines", "--number", "both", fixture("twin/twin.layout.json"))).toEqual({
      status: 2,
      stdout: "",
      stderr:
        'chavi: --number takes left, right or whole, not "both". Run chavi lines --help for usage.\n',
    });
  });

  test("--number on a Half the Layout doesn't have exits 2", () => {
    const twinLayout = fixture("twin/twin.layout.json");
    expect(chavi("lines", "--number", "whole", twinLayout)).toEqual({
      status: 2,
      stdout: "",
      stderr: `chavi: ${twinLayout} is split, so --number takes left or right, not whole. Run chavi lines --help for usage.\n`,
    });
    const path = writeDocument("pair.layout.json", layout);
    expect(chavi("lines", "--number", "left", path)).toEqual({
      status: 2,
      stdout: "",
      stderr: `chavi: ${path} is one piece, so --number takes whole, not left. Run chavi lines --help for usage.\n`,
    });
  });

  test("import with no format exits 2", () => {
    expect(chavi("import")).toEqual({
      status: 2,
      stdout: "",
      stderr:
        "chavi: import needs a format: via, vial or qmk. Run chavi import --help for usage.\n",
    });
  });

  test("import from an unknown format exits 2", () => {
    expect(chavi("import", "kle", "a.json")).toEqual({
      status: 2,
      stdout: "",
      stderr:
        'chavi: import takes via, vial or qmk, not "kle". Run chavi import --help for usage.\n',
    });
  });

  test("import via with anything but two files exits 2", () => {
    expect(chavi("import", "via", "a.json")).toEqual({
      status: 2,
      stdout: "",
      stderr:
        "chavi: import via needs a definition file and a saved keymap, in that order. Run chavi import --help for usage.\n",
    });
  });

  test("import vial with anything but two files exits 2", () => {
    expect(chavi("import", "vial", "a.json", "b.vil", "c.vil")).toEqual({
      status: 2,
      stdout: "",
      stderr:
        "chavi: import vial needs a vial.json and a saved .vil, in that order. Run chavi import --help for usage.\n",
    });
  });

  const qmkUsage =
    "chavi: import qmk needs the board's QMK info and a keymap.json, in that order. Run chavi import --help for usage.\n";

  test("import qmk with anything but two files exits 2", () => {
    for (const files of [[], ["a.json", "b.json", "c.json"]]) {
      expect(chavi("import", "qmk", ...files)).toEqual({ status: 2, stdout: "", stderr: qmkUsage });
    }
  });

  test("import qmk given only the info exits 2 with the usage error", () => {
    const info = fileURLToPath(new URL("../packed/pair.info.json", import.meta.url));
    expect(chavi("import", "qmk", info)).toEqual({ status: 2, stdout: "", stderr: qmkUsage });
  });

  test("import qmk given only a keymap exits 2 and says how to get its board's info", () => {
    // The wording is what's under test here, so it is written out. Nothing is fetched.
    const keymapFile = fixture("saved/lily58.keymap.json");
    expect(chavi("import", "qmk", keymapFile)).toEqual({
      status: 2,
      stdout: "",
      stderr:
        "chavi: import qmk needs the board's QMK info before its keymap.json. With QMK set up, print it with\n" +
        "  qmk info -kb lily58/rev1 -f json > info.json\n" +
        "or download QMK's file for the board:\n" +
        "  https://keyboards.qmk.fm/v1/keyboards/lily58/rev1/info.json\n" +
        "The link needs the board's current name, while qmk info follows old names too.\n",
    });
  });

  test.each([
    ["no keyboard", {}],
    ["an empty keyboard", { keyboard: "" }],
    ["a keyboard that isn't text", { keyboard: 58 }],
    ["capitals", { keyboard: "Lily58/rev1" }],
    ["a dot", { keyboard: "../lily58" }],
    ["a leading slash", { keyboard: "/lily58" }],
    ["a space and a semicolon", { keyboard: "lily58; rm -rf ~" }],
    ["a query", { keyboard: "lily58?x=1" }],
    ["a second line", { keyboard: "lily58\nrm -rf ~" }],
    ["a trailing newline", { keyboard: "lily58/rev1\n" }],
  ])("import qmk given only a keymap with %s exits 2 with the usage error", (_, fields) => {
    const { keyboard: __, ...rest } = JSON.parse(
      readFileSync(fixture("saved/lily58.keymap.json"), "utf8"),
    ) as { keyboard: string };
    const keymapFile = writeDocument("odd.keymap.json", { ...rest, ...fields });
    expect(chavi("import", "qmk", keymapFile)).toEqual({ status: 2, stdout: "", stderr: qmkUsage });
  });

  test.each([
    ["text", ["&kp Q", "&kp W"], '"&kp Q"'],
    ["objects", [{ value: "&kp", params: [{ value: "Q", params: [] }] }], '"&kp"'],
  ])(
    "import qmk given only a ZMK keymap of bindings as %s exits 2 and says it is ZMK's",
    (_, layer, shown) => {
      // A board name QMK allows, so only the ZMK check keeps the info hint away.
      const keymapFile = writeDocument("zmk.keymap.json", {
        keyboard: "corne",
        layout: "LAYOUT",
        layers: [layer],
      });
      expect(chavi("import", "qmk", keymapFile)).toEqual({
        status: 2,
        stdout: "",
        stderr: `chavi: import qmk takes a QMK keymap.json, and this one is ZMK's: ${shown} is a ZMK binding. chavi-viz imports QMK keymaps, not ZMK ones.\n`,
      });
    },
  );

  test("import qmk with --option exits 2, since the keymap names its layout", () => {
    expect(chavi("import", "qmk", "--option", "ISO Enter", "a.json", "b.json")).toEqual({
      status: 2,
      stdout: "",
      stderr:
        "chavi: import qmk takes no --option: the keymap.json names its layout. Run chavi import --help for usage.\n",
    });
  });

  test.each([
    ["via", "VIA"],
    ["vial", "Vial"],
  ])(
    "import %s with --keep-layout exits 2, since only QMK lists turned Keys flat",
    (format, name) => {
      expect(chavi("import", format, "--keep-layout", "kept.json", "a.json", "b.json")).toEqual({
        status: 2,
        stdout: "",
        stderr: `chavi: import ${format} takes no --keep-layout: ${name} turns Keys itself, so a re-import keeps your edits with --out or --previous-layout. Run chavi import --help for usage.\n`,
      });
    },
  );

  test.each([
    [
      "--previous-layout",
      ["--previous-layout", "earlier.json"],
      "--keep-layout takes the place of --previous-layout: the kept Layout is the Layout.",
    ],
    [
      "--split",
      ["--split"],
      "--keep-layout takes no --split: the kept Layout keeps its own Halves.",
    ],
  ])("import qmk with --keep-layout and %s exits 2", (_, flags, message) => {
    expect(
      chavi("import", "qmk", "--keep-layout", "kept.json", ...flags, "a.json", "b.json"),
    ).toEqual({
      status: 2,
      stdout: "",
      stderr: `chavi: ${message} Run chavi import --help for usage.\n`,
    });
  });

  test("import qmk with a --keep-layout file that can't be read exits 2, as any file", () => {
    const path = join(dir, "missing-kept.layout.json");
    const info = fixture("qmk/lily58-rev1.json");
    const saved = fixture("saved/lily58.keymap.json");
    const { status, stdout, stderr } = chavi("import", "qmk", "--keep-layout", path, info, saved);
    expect({ status, stdout }).toEqual({ status: 2, stdout: "" });
    expect(stderr.startsWith(`chavi: can't read ${path}: `)).toBe(true);
    expect(stderr).toContain("ENOENT");
  });

  test("import qmk with a --keep-layout file that isn't JSON exits 2, as any file", () => {
    const path = join(dir, "broken-kept.layout.json");
    writeFileSync(path, "{ kind: layout");
    const info = fixture("qmk/lily58-rev1.json");
    const saved = fixture("saved/lily58.keymap.json");
    const { status, stdout, stderr } = chavi("import", "qmk", "--keep-layout", path, info, saved);
    expect({ status, stdout }).toEqual({ status: 2, stdout: "" });
    expect(stderr.startsWith(`chavi: ${path} isn't JSON: `)).toBe(true);
  });

  test("a file that can't be read exits 2", () => {
    const path = join(dir, "missing.json");
    const { status, stdout, stderr } = chavi("validate", path);
    expect({ status, stdout }).toEqual({ status: 2, stdout: "" });
    expect(stderr.startsWith(`chavi: can't read ${path}: `)).toBe(true);
    expect(stderr).toContain("ENOENT");
  });

  test("a file that isn't JSON exits 2", () => {
    const path = join(dir, "broken.json");
    writeFileSync(path, "{ kind: layout");
    const { status, stdout, stderr } = chavi("validate", path);
    expect({ status, stdout }).toEqual({ status: 2, stdout: "" });
    expect(stderr.startsWith(`chavi: ${path} isn't JSON: `)).toBe(true);
  });

  test.each([
    [
      "a comment",
      '{\n  // Configurator\n  "layout": "LAYOUT",\n  "layers": [["KC_A", "MO(1)"]]\n}',
    ],
    ["a trailing comma", '{ "layout": "LAYOUT", "layers": [["KC_A", "MO(1)"],] }'],
  ])("a QMK keymap.json with %s exits 2, as any file that isn't JSON", (_, text) => {
    const info = fileURLToPath(new URL("../packed/pair.info.json", import.meta.url));
    const path = join(dir, "commented.keymap.json");
    writeFileSync(path, text);
    const { status, stdout, stderr } = chavi("import", "qmk", info, path);
    expect({ status, stdout }).toEqual({ status: 2, stdout: "" });
    expect(stderr.startsWith(`chavi: ${path} isn't JSON: `)).toBe(true);
  });

  test.each(["0", "6", "2.5", "two"])("--heading-level %s exits 2", (level) => {
    expect(chavi("render", "--heading-level", level, ...twinFiles)).toEqual({
      status: 2,
      stdout: "",
      stderr: `chavi: --heading-level must be a whole number from 1 to 5, not ${level}. Run chavi render --help for usage.\n`,
    });
  });

  test("an --id with whitespace exits 2", () => {
    expect(chavi("render", "--id", "my board", ...twinFiles)).toEqual({
      status: 2,
      stdout: "",
      stderr:
        'chavi: --id must be non-empty and contain no whitespace, not "my board". Run chavi render --help for usage.\n',
    });
  });
});

describe("chavi --help", () => {
  test.each([["--help"], ["-h"], ["help"]])("chavi %s lists the commands", (flag) => {
    const { status, stdout, stderr } = chavi(flag);
    expect({ status, stderr }).toEqual({ status: 0, stderr: "" });
    expect(stdout).toMatch(/^Usage: chavi <command> \[options\]\n/);
    expect(stdout).toContain("  validate <file>...");
    expect(stdout).toContain("  render <layout> <keymap>");
    expect(stdout).toContain("  migrate <file>");
    expect(stdout).toContain("  lines <layout>");
    expect(stdout).toContain("  import via <definition> <saved>");
    expect(stdout).toContain("  import vial <vial.json> <saved.vil>");
    expect(stdout).toContain("  import qmk <info> <keymap>");
  });

  test("chavi import --help shows each format's argument shape", () => {
    const { stdout } = chavi("import", "--help");
    expect(stdout).toContain("\n       chavi import vial [options] <vial.json> <saved.vil>\n");
    expect(stdout).toContain("\n       chavi import qmk [options] <info> <keymap>\n");
  });

  test("chavi import --help lists --keep-layout", () => {
    expect(chavi("import", "--help").stdout).toContain("\n  --keep-layout <file>   QMK only: ");
  });

  test("chavi alone prints the help to stderr and exits 2", () => {
    const { status, stdout, stderr } = chavi();
    expect({ status, stdout }).toEqual({ status: 2, stdout: "" });
    expect(stderr).toMatch(/^Usage: chavi <command> \[options\]\n/);
  });

  test.each([
    ["validate", "Usage: chavi validate [--json] [--strict] <file>...\n"],
    ["render", "Usage: chavi render [options] <layout> <keymap>\n"],
    ["migrate", "Usage: chavi migrate [--json] <file>\n"],
    ["lines", "Usage: chavi lines [--number <left|right|whole>] [--json] <layout>\n"],
    ["import", "Usage: chavi import via [options] <definition> <saved>\n"],
  ])("chavi %s --help shows the command's argument shape", (command, usage) => {
    const { status, stdout, stderr } = chavi(command, "--help");
    expect({ status, stderr }).toEqual({ status: 0, stderr: "" });
    expect(stdout.startsWith(usage)).toBe(true);
  });
});
