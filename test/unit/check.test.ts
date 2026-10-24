import { describe, expect, test } from "vite-plus/test";

import { check, validate, type KeymapInput, type Layout } from "../../src/index.ts";
import { numpad, numpadNav } from "../fixtures/index.ts";

function layoutOf(doc: unknown): Layout {
  const result = validate(doc);
  if (!result.ok || result.value.kind !== "layout") throw new Error("expected a valid Layout");
  return result.value;
}

const layout = layoutOf({
  kind: "layout",
  version: 1,
  id: "pair",
  keys: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
  ],
});

const keymap: KeymapInput = {
  kind: "keymap",
  version: 1,
  id: "pair-main",
  layout: "pair",
  layers: [{ id: "base", bindings: ["A", "B"] }],
};

describe("check", () => {
  test("a Keymap that fits its Layout comes back normalised", () => {
    expect(check(layout, keymap)).toEqual({
      ok: true,
      value: {
        kind: "keymap",
        version: 1,
        id: "pair-main",
        layout: "pair",
        layers: [{ id: "base", bindings: [{ tap: "A" }, { tap: "B" }] }],
      },
      issues: [],
    });
  });

  test("the numpad's Keymaps fit their Layout", () => {
    expect(check(layoutOf(numpad.layout), numpad.keymap).ok).toBe(true);
    expect(check(layoutOf(numpadNav.layout), numpadNav.keymap).ok).toBe(true);
  });

  test("a Keymap naming another Layout is reported at its layout field", () => {
    const result = check(layout, { ...keymap, layout: "other" });
    expect(result).toEqual({
      ok: false,
      issues: [
        {
          severity: "error",
          code: "layout-mismatch",
          document: "keymap",
          path: "/layout",
          message: expect.stringContaining('"other"'),
        },
      ],
    });
  });

  test("a Layer with too few or too many Bindings is reported at its bindings", () => {
    const result = check(layout, {
      ...keymap,
      layers: [
        { id: "base", bindings: ["A"] },
        { id: "fn", bindings: ["A", "B", "C"] },
      ],
    });
    expect(result.issues.map(({ code, path }) => [code, path])).toEqual([
      ["binding-count-mismatch", "/layers/0/bindings"],
      ["binding-count-mismatch", "/layers/1/bindings"],
    ]);
    expect(result.issues[0]?.message).toMatch(/1 Binding.*2 Keys/);
  });

  test("a Label becomes a tap, and a Binding object is kept as it is", () => {
    const result = check(layout, {
      ...keymap,
      layers: [
        { id: "base", bindings: ["A", { tap: "B", hold: { layer: "fn" }, code: "LT(1,KC_B)" }] },
        { id: "fn", bindings: [{ hold: "Ctrl" }, { tap: { layer: "base", mode: "to" } }] },
      ],
    });
    expect(result.ok && result.value.layers.map((layer) => layer.bindings)).toEqual([
      [{ tap: "A" }, { tap: "B", hold: { layer: "fn" }, code: "LT(1,KC_B)" }],
      [{ hold: "Ctrl" }, { tap: { layer: "base", mode: "to" } }],
    ]);
  });

  test("null becomes transparent and { none: true } stays none", () => {
    const result = check(layout, {
      ...keymap,
      layers: [
        { id: "base", bindings: ["A", { none: true }] },
        { id: "fn", bindings: [null, "F2"] },
      ],
    });
    expect(result.ok && result.value.layers.map((layer) => layer.bindings)).toEqual([
      [{ tap: "A" }, { none: true }],
      [{ transparent: true }, { tap: "F2" }],
    ]);
  });
});

describe("check keyed Bindings", () => {
  const keyed = layoutOf({
    kind: "layout",
    version: 1,
    id: "pair",
    keys: [
      { x: 0, y: 0, id: "a" },
      { x: 1, y: 0 },
      { x: 2, y: 0, id: "c/~" },
    ],
  });
  const base = { id: "base", bindings: ["A", "B", "C"] };

  test("become a list in key order, with every Key they leave out transparent", () => {
    const result = check(keyed, {
      ...keymap,
      layers: [base, { id: "fn", bindings: { "c/~": "F3", a: { none: true } } }],
    });
    expect(result.ok && result.value.layers[1]!.bindings).toEqual([
      { none: true },
      { transparent: true },
      { tap: "F3" },
    ]);
  });

  test("an empty object leaves the whole Layer transparent", () => {
    const result = check(keyed, { ...keymap, layers: [base, { id: "fn", bindings: {} }] });
    expect(result.ok && result.value.layers[1]!.bindings).toEqual(
      Array.from({ length: 3 }, () => ({ transparent: true })),
    );
  });

  test("a Binding naming no Key is reported at its own pointer, escaped", () => {
    const result = check(keyed, {
      ...keymap,
      layers: [base, { id: "fn", bindings: { a: "F1", "b/~": "F2", c: "F3" } }],
    });
    expect(result.issues.map(({ code, path }) => [code, path])).toEqual([
      ["unknown-key", "/layers/1/bindings/b~1~0"],
      ["unknown-key", "/layers/1/bindings/c"],
    ]);
    expect(result.issues[0]?.message).toContain('"b/~"');
  });

  test("a keyed base Layer must name every Key, and a Key with no id can't be named", () => {
    const result = check(keyed, { ...keymap, layers: [{ id: "base", bindings: { a: "A" } }] });
    expect(result.issues.map(({ code, path }) => [code, path])).toEqual([
      ["transparent-on-base", "/layers/0/bindings"],
    ]);
    expect(result.issues[0]?.message).toMatch(/2 Keys.*Key 1 \(no id\).*"c\/~"/);
  });

  test("a keyed Layer has no Binding count to match", () => {
    const result = check(keyed, { ...keymap, layers: [base, { id: "fn", bindings: { a: "F1" } }] });
    expect(result.ok).toBe(true);
  });
});
