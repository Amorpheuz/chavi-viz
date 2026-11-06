import { describe, expect, test } from "vite-plus/test";

import { validate, type KeyInput } from "../../src/index.ts";
import { numpad, numpadNav } from "../fixtures/index.ts";

describe("validate a Layout", () => {
  test("a valid Layout comes back with each Key's width, height and rotation defaulted", () => {
    const result = validate({
      kind: "layout",
      version: 1,
      id: "pair",
      keys: [
        { x: 0, y: 0 },
        { x: 1, y: 0, w: 2, h: 1.5 },
      ],
    });
    expect(result).toEqual({
      ok: true,
      value: {
        kind: "layout",
        version: 1,
        id: "pair",
        keys: [
          { x: 0, y: 0, w: 1, h: 1, r: 0 },
          { x: 1, y: 0, w: 2, h: 1.5, r: 0 },
        ],
      },
      issues: [],
    });
  });

  test("Key ids are kept when given", () => {
    const result = validate(numpad.layout);
    expect(result.ok && result.value.kind === "layout" && result.value.keys[4]).toEqual({
      x: 0,
      y: 1,
      w: 1,
      h: 1,
      r: 0,
      id: "n7",
    });
  });

  test("a rotated Key keeps its angle and the point it turns about", () => {
    const result = validate({
      kind: "layout",
      version: 1,
      id: "thumbs",
      keys: [
        { x: 4.6, y: 4.1, r: 15, rx: 4.6, ry: 4.1 },
        { x: 0, y: 0, r: -7.5, rx: -1, ry: 0 },
      ],
    });
    expect(result.ok && result.value.kind === "layout" && result.value.keys).toEqual([
      { x: 4.6, y: 4.1, w: 1, h: 1, r: 15, rx: 4.6, ry: 4.1 },
      { x: 0, y: 0, w: 1, h: 1, r: -7.5, rx: -1, ry: 0 },
    ]);
  });

  test("an unrotated Key may still name a point to turn about, as KLE writes it", () => {
    const result = validate({
      kind: "layout",
      version: 1,
      id: "kle",
      keys: [{ x: 0, y: 0, r: 0, rx: 2, ry: 3 }],
    });
    expect(result.ok && result.value.kind === "layout" && result.value.keys).toEqual([
      { x: 0, y: 0, w: 1, h: 1, r: 0, rx: 2, ry: 3 },
    ]);
  });

  test("an ISO Enter keeps its second rectangle, its size defaulting to the Key's", () => {
    const result = validate({
      kind: "layout",
      version: 1,
      id: "iso",
      keys: [
        { x: 13.75, y: 1, w: 1.25, h: 2, x2: -0.25, w2: 1.5, h2: 1 },
        { x: 0, y: 0, w: 2, y2: 0.5 },
      ],
    });
    expect(result.ok && result.value.kind === "layout" && result.value.keys).toEqual([
      { x: 13.75, y: 1, w: 1.25, h: 2, r: 0, x2: -0.25, y2: 0, w2: 1.5, h2: 1 },
      { x: 0, y: 0, w: 2, h: 1, r: 0, x2: 0, y2: 0.5, w2: 2, h2: 1 },
    ]);
  });

  test("a Key with no second rectangle carries none", () => {
    const result = validate({ kind: "layout", version: 1, id: "one", keys: [{ x: 0, y: 0 }] });
    expect(result.ok && result.value.kind === "layout" && result.value.keys[0]).not.toHaveProperty(
      "x2",
    );
  });

  test("each Key of a split Layout keeps its Half", () => {
    const result = validate({
      kind: "layout",
      version: 1,
      id: "split",
      keys: [
        { x: 0, y: 0, half: "left" },
        { x: 3, y: 0, half: "right", id: "j" },
      ],
    });
    expect(result.ok && result.value.kind === "layout" && result.value.keys).toEqual([
      { x: 0, y: 0, w: 1, h: 1, r: 0, half: "left" },
      { x: 3, y: 0, w: 1, h: 1, r: 0, half: "right", id: "j" },
    ]);
  });

  test("a Layout may name one Half only", () => {
    const result = validate({
      kind: "layout",
      version: 1,
      id: "left-only",
      keys: [
        { x: 0, y: 0, half: "left" },
        { x: 1, y: 0, half: "left" },
      ],
    });
    expect(result.ok).toBe(true);
  });

  test("the name is kept when given", () => {
    const result = validate(numpad.layout);
    expect(result.ok && result.value.name).toBe("Numpad");
  });

  test("the result is a copy, so editing it leaves the document alone", () => {
    const doc = { kind: "layout", version: 1, id: "one", keys: [{ x: 0, y: 0 }] };
    const result = validate(doc);
    if (!result.ok || result.value.kind !== "layout") throw new Error("expected a Layout");
    result.value.keys[0]!.x = 5;
    expect(doc.keys[0]).toEqual({ x: 0, y: 0 });
  });
});

describe("validate a Layout's Lines", () => {
  const lined = (keys: KeyInput[]) => validate({ kind: "layout", version: 1, id: "lines", keys });
  const found = (keys: KeyInput[]) =>
    lined(keys).issues.map(({ code, path }): [string, string] => [code, path]);
  /** Rows of 1u Keys from (dx, dy), the r-th numbered `lines[r]`, each with `fields`. */
  const rows = (lines: number[], width: number, fields: Partial<KeyInput> = {}, dx = 0, dy = 0) =>
    lines.flatMap((line, r) =>
      Array.from({ length: width }, (_, c): KeyInput => ({
        x: dx + c,
        y: dy + r,
        line,
        ...fields,
      })),
    );

  test("each Key keeps its Line, and a Half is numbered on its own", () => {
    const result = lined([
      { x: 0, y: 0, half: "left", line: 3 },
      { x: 3, y: 0, half: "right" },
    ]);
    expect(result.ok && result.value.kind === "layout" && result.value.keys).toEqual([
      { x: 0, y: 0, w: 1, h: 1, r: 0, half: "left", line: 3 },
      { x: 3, y: 0, w: 1, h: 1, r: 0, half: "right" },
    ]);
    expect(result.issues).toEqual([]);
  });

  test("a Key missing its Line is told which Key numbered its Half", () => {
    const [issue] = lined([
      { x: 0, y: 0, half: "right" },
      { x: 4, y: 0, half: "left" },
      { x: 3, y: 0, half: "right", line: 0 },
    ]).issues;
    expect(issue).toEqual({
      severity: "error",
      code: "missing-field",
      path: "/keys/0/line",
      message:
        'Key 2 names a Line, so the right Half is read by its Lines and every Key of it needs a "line": a whole number from 0.',
    });
  });

  test("a later Line a unit above an earlier one, on average, is a warning at its first Key", () => {
    // Line 1's Keys sit at 0 and 0.4, a mean 1 unit above Line 0's at 1.2.
    const result = lined([
      { x: 0, y: 1.2, line: 0 },
      { x: 1, y: 1.2, line: 0 },
      { x: 1, y: 0.4, line: 1 },
      { x: 0, y: 0, line: 1 },
    ]);
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([
      {
        severity: "warning",
        code: "lines-out-of-order",
        path: "/keys/3/line",
        message:
          "Line 1 is read after Line 0, but its Keys sit 1 unit above that Line's on average. Lines are read smallest number first, so check their numbers.",
      },
    ]);
  });

  test("a later Line less than a unit above an earlier one is quiet", () => {
    expect(
      found([
        { x: 0, y: 0.001, line: 1 },
        { x: 0, y: 1, line: 0 },
      ]),
    ).toEqual([]);
  });

  test("every later Line above an earlier one is warned of, in each Half", () => {
    expect(
      found([...rows([2, 1, 0], 2, { half: "left" }), ...rows([0, 1, 2], 2, { half: "right" }, 3)]),
    ).toEqual([
      ["lines-out-of-order", "/keys/2/line"],
      ["lines-out-of-order", "/keys/0/line"],
    ]);
  });

  test("two Keys of one Line less than half a unit apart across is a warning at the lower", () => {
    const result = lined([
      { x: 0, y: 0.3, line: 0 },
      { x: 0.499, y: 0, line: 0 },
      { x: 1.5, y: 0, line: 0 },
    ]);
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([
      {
        severity: "warning",
        code: "column-in-line",
        path: "/keys/0/line",
        message:
          "Key 0 stands 0.499 units across from Key 1, below it in Line 0, so the two make a column, not a row. Give the lower Key a Line of its own.",
      },
    ]);
  });

  test("two Keys of one Line half a unit apart across are quiet", () => {
    expect(
      found([
        { x: 0, y: 0.3, line: 0 },
        { x: 0.5, y: 0, line: 0 },
      ]),
    ).toEqual([]);
  });

  test("of two Keys level in a column of one Line, the one read second is warned of", () => {
    expect(
      found([
        { x: 0, y: 0, w: 0.5, line: 0 },
        { x: 0.1, y: 0, w: 0.5, line: 0 },
      ]),
    ).toEqual([["column-in-line", "/keys/1/line"]]);
  });

  test.each([180, 90, -90])(
    "a Half turned %s° as a whole is measured as written, so its Lines are quiet",
    (r) => {
      expect(found(rows([0, 1], 3, { r, rx: 0, ry: 0 }))).toEqual([]);
    },
  );

  test("a Half without Lines is never warned of its rows", () => {
    expect(
      found([
        { x: 0, y: 0, half: "left", line: 0 },
        { x: 0, y: 1, half: "right" },
        { x: 0.1, y: 2, half: "right" },
      ]),
    ).toEqual([]);
  });

  test("Lines are not measured once the Layout has errors", () => {
    expect(
      found([
        { x: 0, y: 0, line: 1 },
        { x: 0, y: 1, line: 0, w: 0 },
      ]),
    ).toEqual([["invalid-value", "/keys/1/w"]]);
  });
});

describe("validate a Keymap", () => {
  test("a valid Keymap comes back as written, without its $schema", () => {
    const { $schema: _, ...written } = numpad.keymap;
    expect(validate(numpad.keymap)).toEqual({ ok: true, value: written, issues: [] });
  });

  test("Bindings keyed by Key id, transparent and none come back as written", () => {
    const { $schema: _, ...written } = numpadNav.keymap;
    expect(validate(numpadNav.keymap)).toEqual({
      ok: true,
      value: written,
      // Its upper Layers are switched to by their tabs alone.
      issues: [
        expect.objectContaining({ code: "unreachable-layer", path: "/layers/1" }),
        expect.objectContaining({ code: "unreachable-layer", path: "/layers/2" }),
      ],
    });
  });

  test("Bindings in their object form come back with their known fields", () => {
    const doc = {
      kind: "keymap",
      version: 1,
      id: "k",
      layout: "l",
      layers: [
        {
          id: "base",
          bindings: [
            { tap: "Space", hold: { layer: "nav" } },
            { tap: "A", hold: "Ctrl", code: "LCTL_T(KC_A)" },
            { hold: { layer: "fn" } },
            { tap: { layer: "fn", mode: "oneshot" } },
          ],
        },
        {
          id: "nav",
          bindings: {
            j: { tap: "⏯", name: "Play/Pause" },
            esc: { tap: { layer: "base", mode: "to" } },
          },
        },
        { id: "fn", bindings: { k: { tap: { layer: "nav", mode: "toggle" } } } },
      ],
    };
    expect(validate(doc)).toEqual({ ok: true, value: doc, issues: [] });
  });

  test("a Layer action may name its own Layer, or one after it", () => {
    const result = validate({
      kind: "keymap",
      version: 1,
      id: "k",
      layout: "l",
      layers: [
        { id: "base", bindings: [{ tap: "A", hold: { layer: "nav" } }] },
        { id: "nav", bindings: [{ tap: { layer: "nav", mode: "toggle" } }] },
      ],
    });
    expect(result.ok).toBe(true);
  });

  test("the result is a copy of each Binding object", () => {
    const binding = { tap: { layer: "base", mode: "to" }, hold: { layer: "base" } };
    const result = validate({
      kind: "keymap",
      version: 1,
      id: "k",
      layout: "l",
      layers: [{ id: "base", bindings: [binding] }],
    });
    if (!result.ok || result.value.kind !== "keymap") throw new Error("expected a Keymap");
    const [copy] = result.value.layers[0]!.bindings as object[];
    expect(copy).toEqual(binding);
    expect(copy).not.toBe(binding);
    expect((copy as typeof binding).tap).not.toBe(binding.tap);
    expect((copy as typeof binding).hold).not.toBe(binding.hold);
  });

  test("a Layer without a name is valid", () => {
    const result = validate({
      kind: "keymap",
      version: 1,
      id: "k",
      layout: "l",
      layers: [{ id: "base", bindings: ["A"] }],
    });
    expect(result.ok).toBe(true);
  });
});

describe("validate never throws", () => {
  test.each([null, undefined, 0, "layout", [], {}, () => {}, Symbol("x")])(
    "%s is reported, not thrown",
    (doc) => {
      const result = validate(doc);
      expect(result.ok).toBe(false);
      expect(result.issues.length).toBeGreaterThan(0);
    },
  );

  test("every problem in a document is reported at once", () => {
    const result = validate({ kind: "layout", version: 1, keys: [{ x: "0" }, { y: 0, w: 0 }] });
    expect(result.issues.map(({ code, path }) => [code, path])).toEqual([
      ["missing-field", "/id"],
      ["invalid-type", "/keys/0/x"],
      ["missing-field", "/keys/0/y"],
      ["missing-field", "/keys/1/x"],
      ["invalid-value", "/keys/1/w"],
    ]);
  });

  test("each issue has a severity, code, JSON Pointer path and message", () => {
    const result = validate({ kind: "layout", version: 1, id: "x", keys: [{ x: 0, y: "1" }] });
    expect(result.issues).toEqual([
      {
        severity: "error",
        code: "invalid-type",
        path: "/keys/0/y",
        message: expect.stringMatching(/\S/),
      },
    ]);
  });
});

describe("validate a Keymap's Roles", () => {
  const keymap = {
    kind: "keymap",
    version: 1,
    id: "k",
    layout: "l",
    roles: [
      { id: "mod", label: "Modifier", match: ["Ctrl", "Shift"] },
      { id: "nav", label: "Navigation" },
    ],
    layers: [
      { id: "base", bindings: ["Ctrl", { tap: "Space", hold: { layer: "nav" }, role: "nav" }] },
      { id: "nav", bindings: { j: { tap: "↓", role: "nav" } } },
    ],
  };

  test("Roles and each Binding's role come back as written", () => {
    expect(validate(keymap)).toEqual({ ok: true, value: keymap, issues: [] });
  });

  test("the result is a copy of each Role and its match", () => {
    const result = validate(keymap);
    if (!result.ok || result.value.kind !== "keymap") throw new Error("expected a Keymap");
    const [mod] = result.value.roles!;
    expect(mod).not.toBe(keymap.roles[0]);
    expect(mod!.match).not.toBe(keymap.roles[0]!.match);
  });

  test("a Role may be declared and never used", () => {
    expect(
      validate({ ...keymap, roles: [...keymap.roles, { id: "spare", label: "Spare" }] }),
    ).toEqual(expect.objectContaining({ ok: true, issues: [] }));
  });

  test("a match that reaches no Binding is a warning, and the Keymap still validates", () => {
    const result = validate({
      ...keymap,
      roles: [{ id: "mod", label: "Modifier", match: ["Alt"] }, keymap.roles[1]],
    });
    expect(result).toEqual({
      ok: true,
      value: expect.anything(),
      issues: [
        {
          severity: "warning",
          code: "unused-match",
          path: "/roles/0/match",
          message: expect.stringContaining('"mod"'),
        },
      ],
    });
  });

  test("a match whose Labels each carry their own role reaches nothing", () => {
    const result = validate({
      ...keymap,
      layers: [{ id: "base", bindings: [{ tap: "Ctrl", role: "nav" }, "A"] }],
    });
    expect(result.issues.map(({ code, path }) => [code, path])).toEqual([
      ["unused-match", "/roles/0/match"],
    ]);
  });

  test("a match whose Labels an earlier Role takes reaches nothing", () => {
    const result = validate({
      ...keymap,
      roles: [
        { id: "mod", label: "Modifier", match: ["Ctrl"] },
        { id: "ctrl", label: "Control", match: ["Ctrl"] },
      ],
      layers: [{ id: "base", bindings: ["Ctrl", "A"] }],
    });
    expect(result.issues.map(({ code, path }) => [code, path])).toEqual([
      ["unused-match", "/roles/1/match"],
    ]);
  });

  test("a match is not checked once the Keymap has errors", () => {
    const result = validate({
      ...keymap,
      roles: [{ id: "mod", label: "Modifier", match: ["Alt"] }],
      layers: [{ id: "base", bindings: ["Ctrl", 2] }],
    });
    expect(result.issues.map(({ code }) => code)).toEqual(["invalid-type"]);
  });
});

describe("validate tolerates what a newer package may write", () => {
  const keymap = {
    kind: "keymap",
    version: 1,
    id: "k",
    layout: "l",
    roles: [{ id: "layer", label: "Layer key" }],
    layers: [
      { id: "base", bindings: ["A"] },
      { id: "fn", name: "Fn", bindings: ["F1"] },
    ],
  };
  const withBase = (...bindings: unknown[]) => ({
    ...keymap,
    layers: [{ id: "base", bindings }, ...keymap.layers.slice(1)],
  });

  test("an unknown field is a warning naming it, and the value leaves it out", () => {
    const result = validate({
      kind: "layout",
      version: 1,
      id: "one",
      colour: "red",
      keys: [{ x: 0, y: 0, legend: "A" }],
    });
    expect(result).toEqual({
      ok: true,
      value: { kind: "layout", version: 1, id: "one", keys: [{ x: 0, y: 0, w: 1, h: 1, r: 0 }] },
      issues: [
        {
          severity: "warning",
          code: "unknown-field",
          path: "/colour",
          message: expect.stringContaining('"colour"'),
        },
        {
          severity: "warning",
          code: "unknown-field",
          path: "/keys/0/legend",
          message: expect.stringContaining('"legend"'),
        },
      ],
    });
  });

  test("$schema is known, and left out of the value", () => {
    const result = validate({
      ...keymap,
      $schema: "https://chavi.amorpheuz.dev/schema/v1/keymap.json",
      layers: [{ id: "base", bindings: ["A"] }],
    });
    expect(result).toEqual({
      ok: true,
      value: { ...keymap, layers: [{ id: "base", bindings: ["A"] }] },
      issues: [],
    });
  });

  test("a Layer action in an unknown mode is a warning, and the Key shows its Layer's name", () => {
    const result = validate(withBase({ tap: { layer: "fn", mode: "momentary" } }));
    expect(result).toEqual({
      ok: true,
      value: withBase({ tap: "Fn" }),
      issues: [
        {
          severity: "warning",
          code: "unknown-value",
          path: "/layers/0/bindings/0/tap/mode",
          message: expect.stringContaining('"momentary"'),
        },
      ],
    });
  });

  test("a Layer with no name lends its id instead", () => {
    const result = validate({
      ...keymap,
      layers: [{ id: "base", bindings: [{ tap: { layer: "base", mode: "momentary" } }] }],
    });
    expect(result.ok && result.value.kind === "keymap" && result.value.layers[0]!.bindings).toEqual(
      [{ tap: "base" }],
    );
  });

  test("the Key keeps the Binding's hold, role and code, and drops its spoken name", () => {
    const result = validate(
      withBase({
        tap: { layer: "fn", mode: "momentary" },
        hold: "Ctrl",
        role: "layer",
        name: "Momentary Fn",
        code: "MO(1)",
      }),
    );
    expect(result.ok && result.value).toEqual(
      withBase({ tap: "Fn", hold: "Ctrl", role: "layer", code: "MO(1)" }),
    );
  });

  test("a Layer action in an unknown mode still reaches its Layer", () => {
    const result = validate(withBase({ tap: { layer: "fn", mode: "x" } }));
    expect(result.issues.map(({ code }) => code)).toEqual(["unknown-value"]);
  });

  test("a Layer is reached through a tap, a hold, or a Layer reached first", () => {
    const result = validate({
      ...keymap,
      layers: [
        { id: "base", bindings: [{ tap: "Space", hold: { layer: "nav" } }] },
        { id: "nav", bindings: [{ tap: { layer: "media", mode: "oneshot" } }] },
        { id: "media", bindings: [{ tap: { layer: "fn", mode: "toggle" } }] },
        { id: "fn", bindings: [null] },
      ],
    });
    expect(result).toEqual(expect.objectContaining({ ok: true, issues: [] }));
  });

  test("Layers are not checked for reach once the Keymap has errors", () => {
    const result = validate({
      ...keymap,
      layers: [
        { id: "base", bindings: [2] },
        { id: "fn", bindings: ["F1"] },
      ],
    });
    expect(result.issues.map(({ code }) => code)).toEqual(["invalid-type"]);
  });

  test("a newer major version is an error, with no word on its fields", () => {
    const result = validate({ ...keymap, version: 2, colour: "red" });
    expect(result).toEqual({
      ok: false,
      issues: [
        {
          severity: "error",
          code: "unsupported-version",
          path: "/version",
          message: expect.stringContaining("version 2"),
        },
      ],
    });
  });
});
