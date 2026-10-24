import { describe, expect, test } from "vite-plus/test";

import { validate } from "../../src/index.ts";
import { numpad, numpadNav } from "../fixtures/index.ts";

describe("validate a Layout", () => {
  test("a valid Layout comes back with each Key's width and height defaulted", () => {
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
          { x: 0, y: 0, w: 1, h: 1 },
          { x: 1, y: 0, w: 2, h: 1.5 },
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
      id: "n7",
    });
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
