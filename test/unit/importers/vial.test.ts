// The Vial Importer from end to end: Vial's own definitions (GPL, test input
// only) with keymaps saved by hand for these tests (MIT).
import { describe, expect, test } from "vite-plus/test";

import { importVial, type VialOptions } from "../../../src/importers/vial.ts";
import { check, render, validate } from "../../../src/index.ts";
import type { TapHoldBinding } from "../../../src/types.ts";
import optionMove from "../../fixtures/option-move/option-move.json" with { type: "json" };
import lumberjack from "../../fixtures/vial/lumberjack.json" with { type: "json" };
import lumberjackSavedText from "../../fixtures/saved/lumberjack.vil?raw";

const lumberjackSaved: unknown = JSON.parse(lumberjackSavedText);

/** Each issue as its severity, code and path. */
const found = (result: { issues: { severity: string; code: string; path: string }[] }) =>
  result.issues.map(({ severity, code, path }) => [severity, code, path]);

/** Imports a board and proves that what came out validates, joins and renders. */
function importAndRender(definition: unknown, keymap: unknown, options?: VialOptions) {
  const result = importVial({ definition, keymap }, options);
  if (!result.ok) throw new Error(`import failed: ${JSON.stringify(result.issues)}`);
  const layout = validate(result.layout);
  const joined = layout.ok && layout.value.kind === "layout" && check(layout.value, result.keymap);
  expect(joined && joined.issues).toEqual([]);
  expect(render(result.layout, result.keymap)).toMatch(/^<section class="chavi"/);
  return result;
}

/** The base Layer's Binding at a place in key order, or the issues when the import failed. */
const bound = (result: ReturnType<typeof importVial>, place: number) =>
  result.ok ? (result.keymap.layers[0]!.bindings as unknown[])[place] : found(result);

/** The Labels a Layer shows on tap, in key order; a hold alone shows as `hold …`. */
const taps = (bindings: unknown[]) =>
  bindings.map((binding) => {
    if (binding === null) return null;
    const { tap, hold } = binding as TapHoldBinding;
    if (typeof tap === "object") return `${tap.mode} ${tap.layer}`;
    return tap ?? `hold ${typeof hold === "object" ? hold.layer : hold}`;
  });

describe("import the Lumberjack", () => {
  const result = importAndRender(lumberjack, lumberjackSaved);

  test("warned only of the combo it ignores and the modifier its LM key drops", () => {
    expect(found(result)).toEqual([
      ["warning", "combos-ignored", "/keymap/combo"],
      ["warning", "layer-mod-dropped", "/keymap/layout/0/5/6"],
    ]);
  });

  test("named after the definition", () => {
    expect([result.layout.id, result.layout.name, result.keymap.id]).toEqual([
      "lumberjack",
      "Lumberjack",
      "lumberjack-keymap",
    ]);
  });

  test("with the bottom row the saved keymap chose, 2u space bars", () => {
    // 60 Keys on the grid; the 2u space bars each take two Keys' places.
    expect(result.layout.keys).toHaveLength(58);
    expect(result.layout.keys.filter(({ w }) => w === 2)).toEqual([
      { x: 4, y: 4, w: 2 },
      { x: 9, y: 4, w: 2 },
    ]);
  });

  test("with every Layer but the empty fourth", () => {
    expect(result.keymap.layers.map(({ id }) => id)).toEqual(["layer-0", "layer-1", "layer-2"]);
  });

  test("with the saved keycodes as Labels, the tap dance and the hex among them", () => {
    const [base] = result.keymap.layers;
    const bindings = base!.bindings as unknown[];
    expect(taps(bindings).slice(0, 12)).toEqual([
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
      "Bksp",
    ]);
    expect(bindings).toContainEqual({ tap: "`", hold: "Shift", code: "TD(0)" });
    expect(bindings).toContainEqual({
      tap: "Space",
      hold: { layer: "layer-1" },
      code: "LT1(KC_SPACE)",
    });
    // Vial saves a code it can't name as hex; this one is LM(1, MOD_LSFT).
    expect(bindings).toContainEqual({ hold: { layer: "layer-1" }, code: "LM(1,MOD_LSFT)" });
  });

  test("with a passed option over the saved one", () => {
    const grid = importAndRender(lumberjack, lumberjackSaved, {
      options: { "Bottom Row": "Grid" },
    });
    expect(grid.layout.keys).toHaveLength(60);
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
  version: 1,
  uid: 1,
  layout: [[["KC_A", "MO(1)"]], [["KC_B", "KC_TRNS"]], [["KC_TRNS", "KC_TRNS"]]],
  encoder_layout: [[], [], []],
  layout_options: -1,
  vial_protocol: 6,
  via_protocol: 9,
  tap_dance: [],
  combo: [],
  key_override: [],
};

test("import a board into a Layout and a Keymap", () => {
  expect(importVial({ definition, keymap: saved })).toEqual({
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

test("the id and labels options work as VIA's do", () => {
  const result = importVial(
    { definition, keymap: { ...saved, layout: [[["KC_LGUI", "KC_A"]]] } },
    { id: { layout: "duo" }, labels: { KC_LGUI: "⌘" } },
  );
  expect(result.ok && [result.layout.id, result.keymap.id]).toEqual(["duo", "duo-keymap"]);
  expect(bound(result, 0)).toEqual({ tap: "⌘", code: "KC_LGUI" });
});

describe("a definition without a name, which Vial doesn't ask for", () => {
  const { name: _, ...nameless } = definition;
  const ids = (result: ReturnType<typeof importVial>) =>
    result.ok ? [result.layout.id, result.layout.name, result.keymap.id] : found(result);

  test("imports under a general name, with a warning and an id from the keymap's uid", () => {
    const result = importAndRender(nameless, { ...saved, uid: 0xd4a36200 });
    expect(found(result)).toEqual([["warning", "board-name-defaulted", "/definition/name"]]);
    expect(ids(result)).toEqual(["keyboard-d4a36200", "Keyboard", "keyboard-d4a36200-keymap"]);
  });

  test("a uid past 2^53, as Vial's are, gives one id every time", () => {
    const read = () =>
      importAndRender(nameless, { ...saved, uid: JSON.parse("7311029245117213291") });
    expect(ids(read())).toEqual(ids(read()));
    expect(read().layout.id).toMatch(/^keyboard-[0-9a-f]{16}$/);
  });

  test.each([undefined, -1, 0, 1.5, "1"])("a uid of %s gives the plain id", (uid) => {
    expect(ids(importAndRender(nameless, { ...saved, uid }))).toEqual([
      "keyboard",
      "Keyboard",
      "keyboard-keymap",
    ]);
  });

  test("the id option wins over the uid, and an earlier import's ids over both", () => {
    const options = { id: { layout: "mine", keymap: "daily" } };
    const named = importAndRender(nameless, saved, options);
    expect(ids(named)).toEqual(["mine", "Keyboard", "daily"]);
    const { layout, keymap } = named;
    const previous = { layout, keymap };
    expect(ids(importAndRender(nameless, saved, { previous }))).toEqual([
      "mine",
      "Keyboard",
      "daily",
    ]);
    expect(
      ids(importAndRender(nameless, saved, { id: { layout: "other", keymap: "other" }, previous })),
    ).toEqual(["mine", "Keyboard", "daily"]);
  });
});

test("a board's own keycodes, USERnn, by the definition's names", () => {
  const result = importVial({
    definition: { ...definition, customKeycodes: [{ name: "Sniping Mode", shortName: "Snipe" }] },
    keymap: { ...saved, layout: [[["USER00", "KC_A"]]] },
  });
  expect(bound(result, 0)).toEqual({
    tap: "Snipe",
    name: "Sniping Mode",
    code: "USER00",
  });
});

// Three option groups: a toggle, a list of three choices and a toggle,
// each choice a Key of its own width.
const options = {
  ...definition,
  matrix: { rows: 1, cols: 4 },
  layouts: {
    labels: ["A", ["B", "x", "y", "z"], "C"],
    keymap: [
      ["0,0", "0,1\n\n\n0,0", "0,2\n\n\n1,0", "0,3\n\n\n2,0"],
      [{ x: 1, w: 1.25 }, "0,1\n\n\n0,1", { w: 2 }, "0,2\n\n\n1,1", { w: 1.5 }, "0,3\n\n\n2,1"],
      [{ x: 2.25, w: 3 }, "0,2\n\n\n1,2"],
    ],
  },
};
const fourKeys = { ...saved, layout: [[["KC_A", "KC_B", "KC_C", "KC_D"]]] };
const widths = (result: ReturnType<typeof importVial>) =>
  result.ok ? result.layout.keys.map(({ w }) => w ?? 1) : found(result);

describe("layout options from the saved keymap's layout_options", () => {
  // Vial packs the choices into one number, the first option in its highest
  // bits: a toggle takes one bit, a list as many as its last choice's place.
  test("each option read from its own bits", () => {
    // A on, B's third choice, C on: 1, 10, 1. Keys come in the order the
    // definition writes them.
    expect(
      widths(importVial({ definition: options, keymap: { ...fourKeys, layout_options: 0b1101 } })),
    ).toEqual([1, 1.25, 1.5, 3]);
    expect(
      widths(importVial({ definition: options, keymap: { ...fourKeys, layout_options: 0b0010 } })),
    ).toEqual([1, 1, 1, 2]);
  });

  test("a passed option overrides the saved one", () => {
    const result = importVial(
      { definition: options, keymap: { ...fourKeys, layout_options: 0b1101 } },
      { options: { A: false, B: "x" } },
    );
    expect(widths(result)).toEqual([1, 1, 1, 1.5]);
  });

  test("none saved takes each first choice, with a warning", () => {
    const { layout_options: _, ...unsaved } = fourKeys;
    const result = importVial({ definition: options, keymap: unsaved });
    expect([widths(result), found(result)]).toEqual([
      [1, 1, 1, 1],
      [["warning", "layout-options-defaulted", "/keymap/layout_options"]],
    ]);
    // Not when the options are passed instead.
    expect(
      found(importVial({ definition: options, keymap: unsaved }, { options: { A: true } })),
    ).toEqual([]);
  });

  test("a saved choice the list lacks is an error, unless an option passed replaces it", () => {
    const lacking = { ...fourKeys, layout_options: 0b0110 };
    expect(found(importVial({ definition: options, keymap: lacking }))).toEqual([
      ["error", "unknown-layout-option", "/keymap/layout_options"],
    ]);
    expect(importVial({ definition: options, keymap: lacking }, { options: { B: "y" } }).ok).toBe(
      true,
    );
  });

  // Vial writes a list's choice in binary, padded to the bits its last
  // choice needs; with one choice, choice 0 is still written "0", a bit.
  test("a list of one choice takes a bit, as Vial packs it", () => {
    const single = {
      ...options,
      layouts: { ...options.layouts, labels: ["A", ["B", "x"], "C"] },
    };
    // A on, B's only choice, C off: 1, 0, 0. A's Key is written last.
    const result = importVial({
      definition: single,
      keymap: { ...fourKeys, layout_options: 0b100 },
    });
    expect(widths(result)).toEqual([1, 1, 1, 1.25]);
  });

  test("an unknown option passed is an error, as in VIA", () => {
    const result = importVial({ definition: options, keymap: fourKeys }, { options: { D: true } });
    expect(found(result)).toEqual([
      ["error", "unknown-layout-option", "/definition/layouts/labels"],
    ]);
  });
});

test("a chosen option moves by Vial's rule", () => {
  // The option-move board's Tall Key, which VIA would put at x 5.173648.
  const keymap = {
    ...saved,
    layout: [Array.from({ length: 3 }, () => ["KC_A", "KC_B", "KC_C", "KC_D"])],
    layout_options: 0b0001,
  };
  const result = importVial({ definition: optionMove, keymap });
  expect(result.ok && result.layout.keys.find(({ r }) => r === 20)).toEqual({
    x: 6.199709,
    y: 5.120615,
    h: 2,
    r: 20,
    rx: 6.199709,
    ry: 3.120615,
  });
});

describe("Vial hex, decoded for its bit-packed forms at vial_protocol 6", () => {
  test.each([
    ["0x5022", { hold: { layer: "layer-1" }, code: "LM(1,MOD_LSFT)" }],
    ["0x3304", { tap: "A", hold: "Ctrl+Shift", code: "MT(MOD_RCTL|MOD_RSFT,KC_A)" }],
    ["0x1305", { tap: "Ctrl+Shift+B", code: "RCTL(RSFT(KC_B))" }],
    ["0x412c", { tap: "Space", hold: { layer: "layer-1" }, code: "LT(1,KC_SPACE)" }],
    ["0x5221", { hold: { layer: "layer-1" }, code: "MO(1)" }],
    ["0x52a3", { tap: "Ctrl+Shift", code: "OSM(MOD_LCTL|MOD_LSFT)" }],
    ["0x7701", { tap: "M1", code: "M1" }],
  ])("%s", (hex, binding) => {
    const result = importVial({
      definition,
      keymap: { ...saved, layout: [[["KC_A", hex]], [["KC_B", "KC_C"]]] },
    });
    expect(bound(result, 1)).toEqual(binding);
  });

  test("but shown as written, with a warning, at older protocols or past the forms", () => {
    for (const [protocol, hex] of [
      [5, "0x5022"],
      [6, "0x7c77"],
    ] as const) {
      const result = importVial({
        definition,
        keymap: { ...saved, vial_protocol: protocol, layout: [[["KC_A", hex]]] },
      });
      expect(bound(result, 1)).toEqual({ tap: hex, code: hex });
      expect(found(result)).toEqual([["warning", "unknown-keycode", "/keymap/layout/0/0/1"]]);
    }
  });
});

describe("lossy case: Combos, key overrides, encoders present", () => {
  // Bit 7 of a key override's options enables it.
  const off = { trigger: "KC_NO", replacement: "KC_NO", layers: 65535, options: 0x87 };
  const on = { ...off, trigger: "KC_A", replacement: "KC_B" };
  test.each([
    [
      "combos",
      {
        combo: [
          ["KC_A", "KC_B", "KC_NO", "KC_NO", "KC_ESC"],
          ["KC_C", "KC_D", "KC_NO", "KC_NO", "KC_TAB"],
        ],
      },
      "combos-ignored",
      "/keymap/combo",
    ],
    [
      "key overrides",
      { key_override: [off, on, on] },
      "key-overrides-ignored",
      "/keymap/key_override",
    ],
    [
      "encoders",
      {
        encoder_layout: [
          [["KC_VOLU", "KC_VOLD"]],
          [["KC_TRNS", "KC_TRNS"]],
          [["KC_TRNS", "KC_TRNS"]],
        ],
      },
      "encoders-ignored",
      "/keymap/encoder_layout",
    ],
  ])("%s are ignored with one warning", (_, extra, code, path) => {
    const result = importVial({ definition, keymap: { ...saved, ...extra } });
    expect([result.ok, found(result)]).toEqual([true, [["warning", code, path]]]);
  });

  test("but a key override turned off is no warning", () => {
    const result = importVial({
      definition,
      keymap: { ...saved, key_override: [{ ...on, options: 7 }] },
    });
    expect(found(result)).toEqual([]);
  });

  test("but none set, as Vial saves every empty slot, is no warning", () => {
    const result = importVial({
      definition,
      keymap: {
        ...saved,
        combo: [["KC_NO", "KC_NO", "KC_NO", "KC_NO", "KC_NO"]],
        key_override: [off],
        encoder_layout: [[["KC_NO", "KC_TRNS"]], [[-1, -1]], []],
      },
    });
    expect(found(result)).toEqual([]);
  });
});

test("the tap dances come from the saved keymap", () => {
  const result = importVial({
    definition,
    keymap: {
      ...saved,
      layout: [[["TD(0)", "KC_A"]]],
      tap_dance: [["KC_A", "KC_LCTL", "KC_B", "KC_NO", 200]],
    },
  });
  expect(bound(result, 0)).toEqual({
    tap: "A",
    hold: "Ctrl",
    code: "TD(0)",
  });
  expect(found(result)).toEqual([["warning", "tap-dance-partial", "/keymap/layout/0/0/0"]]);
});

test("an encoder Vial draws isn't a Key", () => {
  // Vial writes an encoder as its index and direction, centred "e".
  const result = importVial({
    definition: {
      ...definition,
      layouts: { keymap: [["0,0", "0,1", "0,0\n\n\n\n\n\n\n\n\ne", "0,1\n\n\n\n\n\n\n\n\ne"]] },
    },
    keymap: saved,
  });
  expect(result.ok && result.layout.keys).toHaveLength(2);
});

test("an encoder or a decal leaves the matrix rows the Lines are read from alone", () => {
  // Read as Keys, the encoder's index and the decal would each stack below 0,0.
  const result = importVial({
    definition: {
      ...definition,
      layouts: {
        keymap: [
          ["0,0", "0,1"],
          ["0,0\n\n\n\n\n\n\n\n\ne", { d: true }, "0,1"],
        ],
      },
    },
    keymap: saved,
  });
  expect(result.ok && result.layout.keys.map(({ line }) => line)).toEqual([0, 0]);
});

test("a Key centred E is a Key, as Vial reads only e as an encoder", () => {
  const result = importVial({
    definition: { ...definition, layouts: { keymap: [["0,0", "0,1\n\n\n\n\n\n\n\n\nE"]] } },
    keymap: saved,
  });
  expect(result.ok && result.layout.keys).toHaveLength(2);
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
      "a definition whose name isn't text",
      { definition: { ...definition, name: null }, keymap: saved },
      [["error", "invalid-type", "/definition/name"]],
    ],
    [
      "a saved keymap without its layout",
      { definition, keymap: { ...saved, layout: undefined } },
      [["error", "missing-field", "/keymap/layout"]],
    ],
    [
      "a saved keymap with no Layers",
      { definition, keymap: { ...saved, layout: [] } },
      [["error", "empty-list", "/keymap/layout"]],
    ],
    [
      "a Layer that isn't a list",
      { definition, keymap: { ...saved, layout: ["KC_A"] } },
      [["error", "invalid-type", "/keymap/layout/0"]],
    ],
    [
      "a Layer with a row too few",
      { definition, keymap: { ...saved, layout: [[["KC_A", "KC_B"]], []] } },
      [["error", "keymap-matrix-mismatch", "/keymap/layout/1"]],
    ],
    [
      "a Layer with a row too short",
      { definition, keymap: { ...saved, layout: [[["KC_A"]]] } },
      [["error", "keymap-matrix-mismatch", "/keymap/layout/0"]],
    ],
  ])("%s", (_, input, issues) => {
    const result = importVial(input as Parameters<typeof importVial>[0]);
    expect(result).toEqual({ ok: false, issues: expect.any(Array) });
    expect(found(result)).toEqual(issues);
  });

  test("options that aren't objects, from plain JavaScript, as none", () => {
    expect(importVial({ definition, keymap: saved }, null as unknown as VialOptions).ok).toBe(true);
  });
});
