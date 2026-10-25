import { describe, expect, test } from "vite-plus/test";

import { migrate } from "../../src/index.ts";
import { migrateWith } from "../../src/migrate.ts";
import { validateWith } from "../../src/validate.ts";
import { badDocuments } from "../corpus/bad.ts";
import { withVersion0 } from "../steps.ts";

describe("migrate an older document", () => {
  test("a Layout changes only what the step needs, plus its version", () => {
    const doc = {
      kind: "layout",
      id: "pair",
      version: 0,
      colour: "red",
      keys: [
        { width: 2, x: 0, y: 0, colour: "red" },
        { x: 2, y: 0, height: 1.5 },
      ],
    };
    const result = migrateWith(doc, withVersion0);
    expect(result).toEqual({
      ok: true,
      value: {
        kind: "layout",
        id: "pair",
        version: 1,
        colour: "red",
        keys: [
          { w: 2, x: 0, y: 0, colour: "red" },
          { x: 2, y: 0, h: 1.5 },
        ],
      },
      issues: [],
    });
    expect(result.ok && Object.keys(result.value)).toEqual(Object.keys(doc));
    expect(result.ok && Object.keys((result.value.keys as object[])[0]!)).toEqual([
      "w",
      "x",
      "y",
      "colour",
    ]);
  });

  test("a Keymap keeps its shorthand: bare Labels, keyed Bindings, transparent and none", () => {
    const doc = {
      kind: "keymap",
      version: 0,
      id: "pair-main",
      layout: "pair",
      layers: [
        { id: "base", bindings: ["A", { label: "B", hold: "Ctrl" }] },
        { id: "fn", bindings: { a: null, b: { none: true }, c: { label: "F1", colour: "red" } } },
      ],
    };
    expect(migrateWith(doc, withVersion0)).toEqual({
      ok: true,
      value: {
        kind: "keymap",
        version: 1,
        id: "pair-main",
        layout: "pair",
        layers: [
          { id: "base", bindings: ["A", { tap: "B", hold: "Ctrl" }] },
          { id: "fn", bindings: { a: null, b: { none: true }, c: { tap: "F1", colour: "red" } } },
        ],
      },
      issues: [],
    });
  });

  test("a rename whose new name is already taken leaves both fields as written", () => {
    const doc = { kind: "layout", version: 0, id: "one", keys: [{ x: 0, y: 0, width: 2, w: 3 }] };
    const result = migrateWith(doc, withVersion0);
    expect(result.ok && result.value.keys).toEqual([{ x: 0, y: 0, width: 2, w: 3 }]);
  });

  test("the document given is left alone", () => {
    const doc = { kind: "layout", version: 0, id: "one", keys: [{ x: 0, y: 0, width: 2 }] };
    const written = structuredClone(doc);
    migrateWith(doc, withVersion0);
    expect(doc).toEqual(written);
  });

  test("$schema pointing at a chavi schema moves to the newest version's", () => {
    const doc = {
      $schema: "https://chavi.amorpheuz.dev/schema/v0/keymap.json",
      kind: "keymap",
      version: 0,
      id: "k",
      layout: "l",
      layers: [{ id: "base", bindings: ["A"] }],
    };
    const result = migrateWith(doc, withVersion0);
    expect(result.ok && result.value.$schema).toBe(
      "https://chavi.amorpheuz.dev/schema/v1/keymap.json",
    );
    expect(result.ok && Object.keys(result.value)).toEqual(Object.keys(doc));
  });

  test.each([
    "./my-keymap.schema.json",
    "https://example.com/schema/v0/keymap.json",
    "https://chavi.amorpheuz.dev/schema/v0/board.json",
  ])("$schema pointing anywhere else is left alone: %s", ($schema) => {
    const doc = { $schema, kind: "layout", version: 0, id: "one", keys: [{ x: 0, y: 0 }] };
    const result = migrateWith(doc, withVersion0);
    expect(result.ok && result.value.$schema).toBe($schema);
  });

  test("a version older than the oldest step is not one the package reads", () => {
    const result = migrateWith(
      { kind: "layout", version: -1, id: "one", keys: [{ x: 0, y: 0 }] },
      withVersion0,
    );
    expect(result).toEqual({
      ok: false,
      issues: [
        {
          severity: "error",
          code: "invalid-value",
          path: "/version",
          message: expect.stringContaining("from 0"),
        },
      ],
    });
  });
});

describe("migrate a document of the newest version", () => {
  test("it comes back as written, shorthand, field order and unknown fields and all", () => {
    const doc = {
      layout: "pair",
      version: 1,
      kind: "keymap",
      id: "pair-main",
      colour: "red",
      layers: [{ bindings: { a: "A", b: { none: true } }, id: "base" }],
    };
    const result = migrate(doc);
    expect(result).toEqual({ ok: true, value: doc, issues: [] });
    expect(result.ok && Object.keys(result.value)).toEqual(Object.keys(doc));
  });
});

describe("migrate refuses a document whose kind or version it can't read", () => {
  // migrate reads only a document's kind and version, so of each known-bad
  // document's issues it finds those, but for outdated-version: raising
  // that is validate's work.
  const readByMigrate = new Set(["", "/kind", "/version"]);

  test.each(badDocuments)("$name", ({ doc, issues, history }) => {
    const expected = issues.filter(
      ([code, path]) => readByMigrate.has(path) && code !== "outdated-version",
    );
    const result = history === undefined ? migrate(doc) : migrateWith(doc, history);
    expect(result.issues.map(({ code, path }) => [code, path])).toEqual(expected);
    expect(result.ok).toBe(expected.length === 0);
  });

  test("it leaves the rest of the document alone", () => {
    const result = migrate({ kind: "layout", version: "1", id: "one", keys: "none" });
    expect(result.issues.map(({ code }) => code)).toEqual(["invalid-type"]);
  });
});

describe("validate upgrades an older document as it reads it", () => {
  test("a Layout reads as the newest version, with a warning that it is outdated", () => {
    const result = validateWith(
      {
        kind: "layout",
        version: 0,
        id: "pair",
        keys: [{ x: 0, y: 0, width: 2, colour: "red" }],
      },
      withVersion0,
    );
    expect(result).toEqual({
      ok: true,
      value: { kind: "layout", version: 1, id: "pair", keys: [{ x: 0, y: 0, w: 2, h: 1, r: 0 }] },
      issues: [
        {
          severity: "warning",
          code: "outdated-version",
          path: "/version",
          message: expect.stringContaining("version 0"),
        },
        {
          severity: "warning",
          code: "unknown-field",
          path: "/keys/0/colour",
          message: expect.stringContaining('"colour"'),
        },
      ],
    });
  });

  test("a Keymap keeps its shorthand, read as validate reads the newest version", () => {
    const result = validateWith(
      {
        kind: "keymap",
        version: 0,
        id: "k",
        layout: "l",
        layers: [{ id: "base", bindings: { a: "A", b: { label: "B", hold: "Ctrl" } } }],
      },
      withVersion0,
    );
    expect(result).toEqual({
      ok: true,
      value: {
        kind: "keymap",
        version: 1,
        id: "k",
        layout: "l",
        layers: [{ id: "base", bindings: { a: "A", b: { tap: "B", hold: "Ctrl" } } }],
      },
      issues: [expect.objectContaining({ code: "outdated-version" })],
    });
  });

  test("an error after the upgrade still fails the document", () => {
    const result = validateWith(
      { kind: "layout", version: 0, id: "pair", keys: [{ x: 0, y: 0, width: 0 }] },
      withVersion0,
    );
    expect(result.ok).toBe(false);
    expect(result.issues.map(({ code, path }) => [code, path])).toEqual([
      ["outdated-version", "/version"],
      ["invalid-value", "/keys/0/w"],
    ]);
  });
});
