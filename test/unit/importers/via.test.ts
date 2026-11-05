// The VIA Importer from end to end: VIA's own definitions (GPL, test input
// only) with keymaps saved by hand for these tests (MIT).
import { describe, expect, test } from "vite-plus/test";

import { importVia, type ViaOptions } from "../../../src/importers/via.ts";
import { check, render, validate } from "../../../src/index.ts";
import type { TapHoldBinding } from "../../../src/types.ts";
import { goldenPage } from "../../golden/page.ts";
import dilemmaSaved from "../../fixtures/saved/dilemma_4x6_4.layout.json" with { type: "json" };
import kohakuSaved from "../../fixtures/saved/kohaku_solder_rgb.layout.json" with { type: "json" };
import hiroSaved from "../../fixtures/saved/mnk65.layout.json" with { type: "json" };
import dilemma from "../../fixtures/via/dilemma_4x6_4.json" with { type: "json" };
import kohaku from "../../fixtures/via/kohaku_solder_rgb.json" with { type: "json" };
import hiro from "../../fixtures/via/mnk65.json" with { type: "json" };

/** Each issue as its severity, code and path. */
const found = (result: { issues: { severity: string; code: string; path: string }[] }) =>
  result.issues.map(({ severity, code, path }) => [severity, code, path]);

/** Imports a board and proves that what came out validates, joins and renders. */
function importAndRender(definition: unknown, keymap: unknown, options?: ViaOptions) {
  const result = importVia({ definition, keymap }, options);
  if (!result.ok) throw new Error(`import failed: ${JSON.stringify(result.issues)}`);
  const layout = validate(result.layout);
  const joined = layout.ok && layout.value.kind === "layout" && check(layout.value, result.keymap);
  expect(joined && joined.issues).toEqual([]);
  expect(render(result.layout, result.keymap)).toMatch(/^<section class="chavi"/);
  return result;
}

/** The Labels a Layer shows on tap, in key order; a Layer action shows as its Layer. */
const taps = (bindings: unknown[]) =>
  bindings.map((binding) => {
    if (binding === null) return null;
    const { tap, hold } = binding as TapHoldBinding;
    if (typeof tap === "object") return `${tap.mode} ${tap.layer}`;
    return tap ?? `hold ${typeof hold === "object" ? hold.layer : hold}`;
  });

describe("import Hiro (MNK65)", () => {
  const result = importAndRender(hiro, hiroSaved);

  test("with every option at its first choice, which is reported", () => {
    expect(found(result)).toEqual([
      ["warning", "layout-options-defaulted", "/definition/layouts/labels"],
    ]);
    expect(result.layout.keys).toHaveLength(67);
  });

  test("named after the definition", () => {
    expect([result.layout.id, result.layout.name, result.keymap.id]).toEqual([
      "mnk65",
      "MNK65",
      "mnk65-keymap",
    ]);
  });

  test("with the board moved to start at 0, 0", () => {
    expect(result.layout.keys[0]).toEqual({ x: 0, y: 0 });
  });

  test("with every Layer but the empty fourth, which nothing turns on", () => {
    expect(result.keymap.layers.map(({ id }) => id)).toEqual(["layer-0", "layer-1", "layer-2"]);
  });

  test("with the saved keycodes as Labels", () => {
    const [base] = result.keymap.layers;
    expect(taps(base!.bindings as unknown[]).slice(0, 15)).toEqual([
      "Esc",
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "0",
      "-",
      "=",
      "Bksp",
      "Del",
    ]);
    expect(base!.bindings).toContainEqual({
      tap: "Enter",
      hold: "Shift",
      code: "MT(MOD_LSFT | MOD_RSFT,KC_ENT)",
    });
    expect(base!.bindings).toContainEqual({ hold: { layer: "layer-1" }, code: "MO(1)" });
  });
});

describe("import Kohaku Solder RGB, with the owner's options", () => {
  const options = {
    "Split Backspace": true,
    "ISO Enter": true,
    "Split Left Shift": true,
    "Bottom Row": "6.25U",
  };
  const result = importAndRender(kohaku, kohakuSaved, { options });

  test("silently", () => {
    expect(found(result)).toEqual([]);
  });

  test("with each chosen option's Keys", () => {
    // 66 Keys at the first choices; split Backspace and split left Shift add
    // one each, the ISO Enter swaps two for two, and the 6.25u bottom row
    // has six Keys where the 7u one has five.
    expect(result.layout.keys).toHaveLength(69);
    expect(result.layout.keys.filter((key) => key.x2 !== undefined)).toEqual([
      expect.objectContaining({ w: 1.25, h: 2, x2: -0.25, y2: 0, w2: 1.5, h2: 1 }),
    ]);
  });

  test("whose ISO Enter sits where the ANSI row's backslash ends", () => {
    const enter = result.layout.keys.find((key) => key.x2 !== undefined);
    // Tab (1.5u), twelve 1u Keys, and the ISO Enter's upper part from there.
    expect(enter).toMatchObject({ x: 13.75, y: 1 });
  });
});

describe("import Dilemma Max split by matrix row", () => {
  // Both encoder sockets hold a switch instead.
  const options = { "Left Encoder": false, "Right Encoder": false };
  const result = importAndRender(dilemma, dilemmaSaved, { options, split: true });

  test("warned only that each Half's reading order is a close call, until it has Lines", () => {
    // Each Half's outer columns are staggered, so geometry could read them either way.
    expect(found(result)).toEqual([
      ["warning", "reading-order-unsure", "/keys/8"],
      ["warning", "reading-order-unsure", "/keys/7"],
    ]);
  });

  test("with the Keys wired to its first five rows on the left Half, the rest on the right", () => {
    // Each Half is four rows of six Keys and a thumb cluster of four.
    const { keys } = result.layout;
    expect(keys).toHaveLength(56);
    expect(keys.filter(({ half }) => half === "left")).toHaveLength(28);
    expect(keys.filter(({ half }) => half === "right")).toHaveLength(28);
    // The definition writes rows 0 and 5 side by side, Key by Key.
    expect(keys.slice(0, 3).map(({ half }) => half)).toEqual(["left", "right", "left"]);
  });

  test("whose golden page renders two Halves", async () => {
    const html = render(result.layout, result.keymap);
    expect(html.match(/data-half="\w+"/g)).toEqual([
      'data-half="left"',
      'data-half="right"',
      'data-half="left"',
      'data-half="right"',
    ]);
    await expect(goldenPage("Dilemma Max", html)).toMatchFileSnapshot(
      "../../golden/dilemma-max.html",
    );
  });

  // The right Half's two lower outer columns still read a row late, as
  // geometry reads them, and the golden page records that.
  test("whose left Half reads its number row first, the two lower outer columns included", () => {
    const html = render(result.layout, result.keymap);
    const left = html.slice(html.indexOf('data-half="left"'), html.indexOf('data-half="right"'));
    const taps = [...left.matchAll(/<span class="chavi-tap">(.*?)<\/span>/g)].map((m) => m[1]);
    expect(taps.slice(0, 12)).toEqual([
      "`",
      "1",
      "2",
      "3",
      "4",
      "5",
      "Tab",
      "Q",
      "W",
      "E",
      "R",
      "T",
    ]);
  });

  test("but never split without the option", () => {
    const whole = importAndRender(dilemma, dilemmaSaved, { options });
    expect(whole.layout.keys.filter((key) => "half" in key)).toEqual([]);
  });
});

const definition = {
  name: "Pair",
  vendorId: "0x1234",
  productId: "0x0001",
  matrix: { rows: 1, cols: 2 },
  layouts: { keymap: [["0,0", "0,1"]] },
};
const saved = {
  name: "Pair",
  vendorProductId: 0x1234 * 65536 + 1,
  layers: [
    ["KC_A", "MO(1)"],
    ["KC_B", "KC_TRNS"],
    ["KC_TRNS", "KC_TRNS"],
  ],
};

test("import a board into a Layout and a Keymap", () => {
  expect(importVia({ definition, keymap: saved })).toEqual({
    ok: true,
    layout: {
      $schema: "https://chavi.amorpheuz.dev/schema/v1/layout.json",
      kind: "layout",
      version: 1,
      id: "pair",
      name: "Pair",
      keys: [
        { x: 0, y: 0, line: 0 },
        { x: 1, y: 0, line: 0 },
      ],
    },
    keymap: {
      $schema: "https://chavi.amorpheuz.dev/schema/v1/keymap.json",
      kind: "keymap",
      version: 1,
      id: "pair-keymap",
      layout: "pair",
      layers: [
        {
          id: "layer-0",
          bindings: [
            { tap: "A", code: "KC_A" },
            { hold: { layer: "layer-1" }, code: "MO(1)" },
          ],
        },
        { id: "layer-1", bindings: [{ tap: "B", code: "KC_B" }, null] },
      ],
    },
    issues: [],
  });
});

test("the id option names the documents", () => {
  const result = importVia({ definition, keymap: saved }, { id: { layout: "duo" } });
  expect(result.ok && [result.layout.id, result.keymap.id, result.keymap.layout]).toEqual([
    "duo",
    "duo-keymap",
    "duo",
  ]);
});

describe("a board's own keycodes", () => {
  const custom = {
    ...definition,
    customKeycodes: [
      { name: "Default DPI Forward", title: "Default DPI Forward", shortName: "DPI+" },
      { name: "Sniping Mode", title: "Sniping Mode" },
      { title: "no name" },
      { name: "Same", shortName: "Same" },
    ],
  };
  const read = (codes: string[]) =>
    importVia({ definition: custom, keymap: { ...saved, layers: [codes] } });

  test("show the definition's short name, spoken as its name", () => {
    const result = read(["CUSTOM(0)", "CUSTOM(1)"]);
    expect(result.ok && result.keymap.layers[0]!.bindings).toEqual([
      { tap: "DPI+", name: "Default DPI Forward", code: "CUSTOM(0)" },
      { tap: "Sniping Mode", code: "CUSTOM(1)" },
    ]);
    expect(result.issues).toEqual([]);
  });

  test("without a name, or past the list, as written with a warning", () => {
    const result = read(["CUSTOM(2)", "CUSTOM(4)"]);
    expect(result.ok && result.keymap.layers[0]!.bindings).toEqual([
      { tap: "CUSTOM(2)", code: "CUSTOM(2)" },
      { tap: "CUSTOM(4)", code: "CUSTOM(4)" },
    ]);
    expect(found(result)).toEqual([
      ["warning", "unknown-keycode", "/keymap/layers/0/0"],
      ["warning", "unknown-keycode", "/keymap/layers/0/1"],
    ]);
  });

  test("with a short name equal to the name, not spoken twice", () => {
    const result = read(["CUSTOM(3)", "KC_A"]);
    expect(result.ok && result.keymap.layers[0]!.bindings).toEqual([
      { tap: "Same", code: "CUSTOM(3)" },
      { tap: "A", code: "KC_A" },
    ]);
  });

  test("and none from a definition whose list can't be read", () => {
    const result = importVia({
      definition: { ...definition, customKeycodes: "DPI+" },
      keymap: { ...saved, layers: [["CUSTOM(0)", "KC_A"]] },
    });
    expect(found(result)).toEqual([["warning", "unknown-keycode", "/keymap/layers/0/0"]]);
  });
});

test("the labels option renames Labels by source spelling, before the table", () => {
  const result = importVia(
    { definition, keymap: { ...saved, layers: [["KC_LGUI", "LGUI(KC_C)"]] } },
    { labels: { KC_LGUI: { label: "⌘", name: "Command" } } },
  );
  expect(result.ok && result.keymap.layers[0]!.bindings).toEqual([
    { tap: "⌘", name: "Command", code: "KC_LGUI" },
    { tap: "⌘+C", name: "Command+C", code: "LGUI(KC_C)" },
  ]);
});

test("labels that aren't an object, from plain JavaScript, are none", () => {
  const result = importVia(
    { definition, keymap: { ...saved, layers: [["KC_LGUI", "KC_A"]] } },
    { labels: "⌘" as never },
  );
  expect(result.ok && result.keymap.layers[0]!.bindings).toEqual([
    { tap: "GUI", code: "KC_LGUI" },
    { tap: "A", code: "KC_A" },
  ]);
});

const labelled = {
  ...definition,
  layouts: {
    labels: ["Wide"],
    keymap: [
      ["0,0", "0,1\n\n\n0,0"],
      [{ w: 2 }, "0,1\n\n\n0,1"],
    ],
  },
};

describe("report what is lost as a warning, and still import", () => {
  test.each([
    [
      "an unknown keycode, at its place in the saved keymap",
      { definition, keymap: { ...saved, layers: [["KC_A", "KC_HUH"]] } },
      undefined,
      [["warning", "unknown-keycode", "/keymap/layers/0/1"]],
    ],
    [
      "a keymap saved from another board",
      { definition, keymap: { ...saved, vendorProductId: 1 } },
      undefined,
      [["warning", "keymap-board-mismatch", "/keymap/vendorProductId"]],
    ],
    [
      "layout options left unnamed",
      { definition: labelled, keymap: saved },
      undefined,
      [["warning", "layout-options-defaulted", "/definition/layouts/labels"]],
    ],
    [
      "no warning once one is named",
      { definition: labelled, keymap: saved },
      { options: { Wide: true } },
      [],
    ],
  ])("%s", (_, input, options, issues) => {
    const result = importVia(input, options);
    expect([result.ok, found(result)]).toEqual([true, issues]);
  });
});

describe("report what stops an import as an error, never a throw", () => {
  test.each([
    ["no input", null, [["error", "invalid-type", ""]]],
    [
      "neither file an object",
      { definition: 5, keymap: [] },
      [
        ["error", "invalid-type", "/definition"],
        ["error", "invalid-type", "/keymap"],
      ],
    ],
    [
      "a definition without a name or matrix",
      { definition: { layouts: definition.layouts }, keymap: saved },
      [
        ["error", "missing-field", "/definition/name"],
        ["error", "missing-field", "/definition/matrix"],
      ],
    ],
    [
      "a matrix that isn't whole numbers",
      { definition: { ...definition, matrix: { rows: 1, cols: "2" } }, keymap: saved },
      [["error", "invalid-value", "/definition/matrix/cols"]],
    ],
    [
      "a definition without a KLE keymap",
      { definition: { ...definition, layouts: {} }, keymap: saved },
      [["error", "missing-field", "/definition/layouts/keymap"]],
    ],
    [
      "a saved keymap without Layers",
      { definition, keymap: { name: "Pair" } },
      [["error", "missing-field", "/keymap/layers"]],
    ],
    [
      "a saved keymap with no Layers",
      { definition, keymap: { ...saved, layers: [] } },
      [["error", "empty-list", "/keymap/layers"]],
    ],
    [
      "a Layer that isn't a list",
      { definition, keymap: { ...saved, layers: ["KC_A"] } },
      [["error", "invalid-type", "/keymap/layers/0"]],
    ],
    [
      "a Layer that doesn't fit the matrix",
      { definition, keymap: { ...saved, layers: [["KC_A", "KC_B"], ["KC_A"]] } },
      [["error", "keymap-matrix-mismatch", "/keymap/layers/1"]],
    ],
    [
      "a KLE row KLE refuses",
      {
        definition: { ...definition, layouts: { keymap: [["0,0", { r: 5 }, "0,1"]] } },
        keymap: saved,
      },
      [["error", "invalid-kle-row", "/definition/layouts/keymap/0/1"]],
    ],
  ])("%s", (_, input, issues) => {
    const result = importVia(input as Parameters<typeof importVia>[0]);
    expect(result).toEqual({ ok: false, issues: expect.any(Array) });
    expect(found(result)).toEqual(issues);
  });

  test("options that aren't objects, from plain JavaScript, as none", () => {
    const input = { definition, keymap: saved };
    expect(importVia(input, null as unknown as ViaOptions).ok).toBe(true);
    expect(importVia(input, { id: null } as unknown as ViaOptions).ok).toBe(true);
  });

  test("an unknown layout option", () => {
    const result = importVia(
      { definition: labelled, keymap: saved },
      { options: { Narrow: true } },
    );
    expect([result.ok, found(result)]).toEqual([
      false,
      [["error", "unknown-layout-option", "/definition/layouts/labels"]],
    ]);
  });

  test("split rows that don't part the board, as on the one-piece 10-row Kohaku", () => {
    const result = importVia({ definition: kohaku, keymap: kohakuSaved }, { split: true });
    expect(result.ok).toBe(false);
    expect(found(result).filter(([severity]) => severity === "error")).toEqual([
      ["error", "split-rows-overlap", expect.stringMatching(/^\/definition\/layouts\/keymap\//)],
    ]);
    expect(result.issues.find(({ code }) => code === "split-rows-overlap")!.message).toContain(
      "The Key wired to 0,7 reaches right of the Key wired to 6,0",
    );
  });

  test("documents the format rejects, such as an id with a space", () => {
    const result = importVia({ definition, keymap: saved }, { id: { keymap: "my keymap" } });
    expect(result.ok).toBe(false);
    expect(result.issues.map(({ document, code, path }) => [document, code, path])).toEqual([
      ["keymap", "invalid-value", "/id"],
    ]);
  });
});
