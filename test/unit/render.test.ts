import { describe, expect, test } from "vite-plus/test";

import {
  ChaviError,
  render,
  validate,
  type BindingInput,
  type KeymapInput,
  type LayoutInput,
} from "../../src/index.ts";
import { iso, numpad, numpadHolds, numpadNav, twin } from "../fixtures/index.ts";
import { goldenPage } from "../golden/page.ts";

describe("render", () => {
  test("returns a string with no style element and no script", () => {
    const html = render(numpad.layout, numpad.keymap);
    expect(html).toMatch(/^<section class="chavi"/);
    expect(html).not.toMatch(/<style|<script/i);
  });

  // WebKit stops calling a list a list once its markers are styled away, and
  // VoiceOver then reads a Half as a "group", as it did on a macOS runner.
  test("names every list a list, a one-piece board's and the Legend's too", () => {
    const split = render(twin.layout, twin.keymap);
    for (const html of [split, render(numpad.layout, numpad.keymap)]) {
      const lists = html.match(/<ul [^>]*>/g)!;
      expect(lists.length).toBeGreaterThan(0);
      for (const list of lists) expect(list).toContain(' role="list"');
    }
    expect(split).toContain('<ul class="chavi-legend" role="list"');
  });

  test("is pure: the same documents give the same string and stay unchanged", () => {
    const layout = structuredClone(numpad.layout);
    const keymap = structuredClone(numpad.keymap);
    expect(render(layout, keymap)).toBe(render(numpad.layout, numpad.keymap));
    expect([layout, keymap]).toEqual([numpad.layout, numpad.keymap]);
  });

  test("throws one ChaviError carrying every issue in both documents, each naming its document", () => {
    const layout = { ...numpad.layout, keys: [{ x: 0 }] } as LayoutInput;
    const keymap = { ...numpad.keymap, id: "" } as KeymapInput;
    const error = captureError(() => render(layout, keymap));
    expect(error).toBeInstanceOf(ChaviError);
    expect(
      (error as ChaviError).issues.map(({ document, code, path }) => [document, code, path]),
    ).toEqual([
      ["layout", "missing-field", "/keys/0/y"],
      ["keymap", "invalid-value", "/id"],
    ]);
    expect((error as ChaviError).message).toContain("layout#/keys/0/y missing-field");
  });

  test("reports join issues once both documents are valid", () => {
    const keymap = { ...numpad.keymap, layout: "tkl" };
    const error = captureError(() => render(numpad.layout, keymap)) as ChaviError;
    expect(error.issues.map(({ document, code, path }) => [document, code, path])).toEqual([
      ["keymap", "layout-mismatch", "/layout"],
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

  test.each(["", "two words", 7])(
    "refuses the anchor root %j, since every id grows from it",
    (id) => {
      expect(() => render(numpad.layout, numpad.keymap, { id: id as string })).toThrow(RangeError);
    },
  );

  test.each([0, "false", null])("refuses legend %j, which is true or false", (legend) => {
    expect(() =>
      render(numpad.layout, numpad.keymap, { legend: legend as unknown as boolean }),
    ).toThrow(RangeError);
  });

  test("warnings never stop a render", () => {
    const keymap: KeymapInput = {
      ...numpad.keymap,
      roles: [{ id: "mod", label: "Modifier", match: ["Ctrl"] }],
    };
    expect(render(numpad.layout, keymap)).toMatch(/^<section class="chavi"/);
  });

  test.each([
    ["an unknown field", { ...numpad.keymap, colour: "red" }],
    [
      "an unknown value",
      {
        ...numpad.keymap,
        layers: [
          {
            id: "base",
            bindings: [
              { tap: { layer: "base", mode: "momentary" } },
              ...(numpad.keymap.layers[0]!.bindings as BindingInput[]).slice(1),
            ],
          },
        ],
      },
    ],
    [
      "a Layer no Key reaches",
      { ...numpad.keymap, layers: [...numpad.keymap.layers, { id: "fn", bindings: {} }] },
    ],
  ])("renders past %s, and the warning never stops it", (_, keymap) => {
    expect(validate(keymap).issues.map(({ severity }) => severity)).toEqual(["warning"]);
    expect(render(numpad.layout, keymap as KeymapInput)).toMatch(/^<section class="chavi"/);
  });

  test("fails on a newer major version", () => {
    const keymap = { ...numpad.keymap, version: 2 } as unknown as KeymapInput;
    const error = captureError(() => render(numpad.layout, keymap)) as ChaviError;
    expect(error).toBeInstanceOf(ChaviError);
    expect(error.issues.map(({ document, code, path }) => [document, code, path])).toEqual([
      ["keymap", "unsupported-version", "/version"],
    ]);
  });
});

test("the numpad's golden page", async () => {
  await expect(goldenPage("Numpad", render(numpad.layout, numpad.keymap))).toMatchFileSnapshot(
    "../golden/numpad.html",
  );
});

test("the numpad's golden page with three Layers", async () => {
  await expect(
    goldenPage("Numpad with three Layers", render(numpadNav.layout, numpadNav.keymap)),
  ).toMatchFileSnapshot("../golden/numpad-nav.html");
});

test("the numpad's golden page with holds and Layer actions", async () => {
  await expect(
    goldenPage(
      "Numpad with holds and Layer actions",
      render(numpadHolds.layout, numpadHolds.keymap),
    ),
  ).toMatchFileSnapshot("../golden/numpad-holds.html");
});

test("the rotated split board's golden page", async () => {
  await expect(goldenPage("Twin", render(twin.layout, twin.keymap))).toMatchFileSnapshot(
    "../golden/twin.html",
  );
});

test("the ISO block's golden page", async () => {
  await expect(goldenPage("ISO block", render(iso.layout, iso.keymap))).toMatchFileSnapshot(
    "../golden/iso.html",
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
