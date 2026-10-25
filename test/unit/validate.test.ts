import { describe, expect, test } from "vite-plus/test";

import { validate } from "../../src/index.ts";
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

describe("validate a Keymap", () => {
  test("a valid Keymap comes back as written", () => {
    expect(validate(numpad.keymap)).toEqual({ ok: true, value: numpad.keymap, issues: [] });
  });

  test("Bindings keyed by Key id, transparent and none come back as written", () => {
    expect(validate(numpadNav.keymap)).toEqual({ ok: true, value: numpadNav.keymap, issues: [] });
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
