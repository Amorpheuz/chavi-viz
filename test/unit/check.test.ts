import { describe, expect, test } from "vite-plus/test";

import { check, validate, type KeymapInput, type Layout } from "../../src/index.ts";
import { numpad } from "../fixtures/index.ts";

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

  test("the numpad's Keymap fits its Layout", () => {
    expect(check(layoutOf(numpad.layout), numpad.keymap).ok).toBe(true);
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
});
