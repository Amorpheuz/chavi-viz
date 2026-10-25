// Runs the chavi bin from source as its own process, the way a script or CI
// job would, and judges it only by what it prints and how it exits. Issue
// messages may change between releases, so the expected ones come from the
// library: what's under test is where the CLI puts them.
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vite-plus/test";

import { check, render, validate, type KeymapInput, type LayoutInput } from "../../src/index.ts";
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

/** The message of the one issue check finds joining a Keymap to a Layout. */
function checkMessage(layout: unknown, keymap: unknown): string {
  const result = validate(layout);
  if (!result.ok || result.value.kind !== "layout") throw new Error("expected a valid Layout");
  const [issue] = check(result.value, keymap as KeymapInput).issues;
  if (issue === undefined) throw new Error("expected an issue");
  return issue.message;
}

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

  test("a Keymap given without its Layout is validated alone", () => {
    const other = writeDocument("other.layout.json", { ...layout, id: "other" });
    expect(chavi("validate", writeDocument("overfull.keymap.json", overfull), other)).toEqual({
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

describe("when chavi can't run", () => {
  test("an unknown command exits 2 and points at the help", () => {
    expect(chavi("lint", "a.json")).toEqual({
      status: 2,
      stdout: "",
      stderr: 'chavi: unknown command "lint". Run chavi --help for usage.\n',
    });
  });

  test("an unknown option exits 2", () => {
    const { status, stdout, stderr } = chavi("validate", "--colour", "a.json");
    expect({ status, stdout }).toEqual({ status: 2, stdout: "" });
    expect(stderr).toMatch(/^chavi: .*--colour/);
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
  ])("chavi %s --help shows the command's argument shape", (command, usage) => {
    const { status, stdout, stderr } = chavi(command, "--help");
    expect({ status, stderr }).toEqual({ status: 0, stderr: "" });
    expect(stdout.startsWith(usage)).toBe(true);
  });
});
