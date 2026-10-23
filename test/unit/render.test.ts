import { describe, expect, test } from "vite-plus/test";

import { ChaviError, render, type KeymapInput, type LayoutInput } from "../../src/index.ts";
import { numpad } from "../fixtures/index.ts";
import { goldenPage } from "../golden/page.ts";

describe("render", () => {
  test("returns a string with no style element and no script", () => {
    const html = render(numpad.layout, numpad.keymap);
    expect(html).toMatch(/^<section class="chavi"/);
    expect(html).not.toMatch(/<style|<script/i);
  });

  test("is pure: the same documents give the same string and stay unchanged", () => {
    const layout = structuredClone(numpad.layout);
    const keymap = structuredClone(numpad.keymap);
    expect(render(layout, keymap)).toBe(render(numpad.layout, numpad.keymap));
    expect([layout, keymap]).toEqual([numpad.layout, numpad.keymap]);
  });

  test("throws one ChaviError carrying every issue in both documents", () => {
    const layout = { ...numpad.layout, keys: [{ x: 0 }] } as LayoutInput;
    const keymap = { ...numpad.keymap, id: "" } as KeymapInput;
    const error = captureError(() => render(layout, keymap));
    expect(error).toBeInstanceOf(ChaviError);
    expect((error as ChaviError).issues.map(({ code, path }) => [code, path])).toEqual([
      ["missing-field", "/layout/keys/0/y"],
      ["invalid-value", "/keymap/id"],
    ]);
    expect((error as ChaviError).message).toContain("/layout/keys/0/y missing-field");
  });

  test("reports join issues once both documents are valid", () => {
    const keymap = { ...numpad.keymap, layout: "tkl" };
    const error = captureError(() => render(numpad.layout, keymap)) as ChaviError;
    expect(error.issues.map(({ code, path }) => [code, path])).toEqual([
      ["layout-mismatch", "/keymap/layout"],
    ]);
  });

  test.each([0, 6, 2.5])(
    "refuses headingLevel %s, since the Layer headings sit one level down",
    (level) => {
      expect(() => render(numpad.layout, numpad.keymap, { headingLevel: level as 2 })).toThrow(
        RangeError,
      );
    },
  );
});

test("the numpad's golden page", async () => {
  await expect(goldenPage("Numpad", render(numpad.layout, numpad.keymap))).toMatchFileSnapshot(
    "../golden/numpad.html",
  );
});

function captureError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("expected a throw");
}
