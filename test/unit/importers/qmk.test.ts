// The QMK Importer from end to end: QMK's published board files (GPL, test
// input only), the shape `qmk info` prints built from them, and keymaps
// written by hand for these tests (MIT).
import { describe, expect, test } from "vite-plus/test";

import { importQmk, type QmkOptions } from "../../../src/importers/qmk.ts";
import { check, render, validate } from "../../../src/index.ts";
import type { TapHoldBinding } from "../../../src/types.ts";
import lily58Published from "../../fixtures/qmk/lily58-rev1.json" with { type: "json" };
import lily58Keymap from "../../fixtures/saved/lily58.keymap.json" with { type: "json" };

/** Each issue as its severity, code and path. */
const found = (result: { issues: { severity: string; code: string; path: string }[] }) =>
  result.issues.map(({ severity, code, path }) => [severity, code, path]);

/** Imports a board and proves that what came out validates, joins and renders. */
function importAndRender(info: unknown, keymap: unknown, options?: QmkOptions) {
  const result = importQmk({ info, keymap }, options);
  if (!result.ok) throw new Error(`import failed: ${JSON.stringify(result.issues)}`);
  const layout = validate(result.layout);
  const joined = layout.ok && layout.value.kind === "layout" && check(layout.value, result.keymap);
  expect(joined && joined.issues).toEqual([]);
  expect(render(result.layout, result.keymap)).toMatch(/^<section class="chavi"/);
  return result;
}

/** A board of three Keys in one row, as `qmk info` prints it. */
const trio = {
  keyboard_name: "Trio",
  matrix_size: { rows: 1, cols: 3 },
  layouts: {
    LAYOUT: {
      layout: [
        { matrix: [0, 0], x: 0, y: 0 },
        { matrix: [0, 1], x: 1, y: 0 },
        { matrix: [0, 2], x: 2, y: 0, w: 2 },
      ],
    },
  },
};

describe("import a small board from the shape `qmk info` prints", () => {
  const result = importAndRender(trio, {
    keyboard: "trio",
    layout: "LAYOUT",
    layers: [["KC_A", "KC_B", "KC_SPC"]],
  });

  test("silently", () => {
    expect(found(result)).toEqual([]);
  });

  test("with its Keys placed as QMK lists them", () => {
    expect(result.layout.keys).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0, w: 2 },
    ]);
  });

  test("named after the board", () => {
    expect([result.layout.id, result.layout.name, result.keymap.id]).toEqual([
      "trio",
      "Trio",
      "trio-keymap",
    ]);
  });

  test("with each Layer's keycodes on the layout's Keys, in order", () => {
    expect(result.keymap.layers).toEqual([
      {
        id: "layer-0",
        bindings: [
          { tap: "A", code: "KC_A" },
          { tap: "B", code: "KC_B" },
          { tap: "Space", code: "KC_SPC" },
        ],
      },
    ]);
  });
});

/**
 * The board `qmk info -kb <keyboard> -f json` prints, made from QMK's
 * published file as `_strip_api_content` in QMK's `lib/python/qmk/cli/info.py`
 * makes it: the board unwrapped, without the fields only the API serves,
 * and without `matrix_size` when the board lists its matrix pins.
 */
function qmkInfo(published: { keyboards: Record<string, unknown> }): Record<string, unknown> {
  const [board] = Object.values(published.keyboards) as Record<string, unknown>[];
  const {
    platform: _platform,
    platform_key: _platformKey,
    processor_type: _processorType,
    protocol: _protocol,
    config_h_features: _configHFeatures,
    keymaps: _keymaps,
    keyboard_folder: _keyboardFolder,
    parse_errors: _parseErrors,
    parse_warnings: _parseWarnings,
    ...info
  } = board!;
  const layouts = Object.entries(info.layouts as Record<string, Record<string, unknown>>).map(
    ([name, { filename: _filename, c_macro: _cMacro, json_layout: _jsonLayout, ...layout }]) => [
      name,
      layout,
    ],
  );
  info.layouts = Object.fromEntries(layouts);
  if ("matrix_pins" in info) delete info.matrix_size;
  for (const feature of ["rgb_matrix", "led_matrix"]) {
    const { layout: _layout, ...rest } = (info[feature] ?? {}) as Record<string, unknown>;
    if (feature in info) info[feature] = rest;
  }
  return info;
}

/** An info of one layout, `LAYOUT`, of the Keys given, as `qmk info` prints it. */
const infoOf = (layout: unknown[], more: Record<string, unknown> = {}) => ({
  keyboard_name: "Small",
  layouts: { LAYOUT: { layout } },
  ...more,
});

/** A keymap on `LAYOUT` of the Layers given. */
const keymapOf = (...layers: unknown[][]) => ({ keyboard: "small", layout: "LAYOUT", layers });

/** The Labels a Layer shows on tap, in key order; a Layer action shows as its Layer. */
const taps = (bindings: unknown[]) =>
  bindings.map((binding) => {
    if (binding === null) return null;
    const { tap, hold } = binding as TapHoldBinding;
    if (typeof tap === "object") return `${tap.mode} ${tap.layer}`;
    return tap ?? `hold ${typeof hold === "object" ? hold.layer : hold}`;
  });

describe("import the Lily58 from QMK's published file, as one piece", () => {
  const result = importAndRender(lily58Published, lily58Keymap);

  test("with its 58 Keys in LAYOUT order, the left Half's first row and then the right's", () => {
    const { keys } = result.layout;
    expect(keys).toHaveLength(58);
    expect(keys.slice(0, 7)).toEqual([
      { x: 0, y: 0.5 },
      { x: 1, y: 0.375 },
      { x: 2, y: 0.125 },
      { x: 3, y: 0 },
      { x: 4, y: 0.125 },
      { x: 5, y: 0.25 },
      { x: 10.5, y: 0.25 },
    ]);
    // The two inner thumbs are 1.5u tall.
    expect(keys.filter(({ h }) => h !== undefined)).toEqual([
      { x: 6, y: 4.25, h: 1.5 },
      { x: 9.5, y: 4.25, h: 1.5 },
    ]);
    expect(keys.filter((key) => "half" in key || "line" in key)).toEqual([]);
  });

  test("named after the board, as the VIA import is", () => {
    expect([result.layout.id, result.layout.name, result.keymap.id]).toEqual([
      "lily58",
      "Lily58",
      "lily58-keymap",
    ]);
  });

  test("with each Layer's keycodes on the Keys in LAYOUT order", () => {
    const [base, nav] = result.keymap.layers;
    expect(taps(base!.bindings as unknown[]).slice(0, 13)).toEqual([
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
      "`",
      "Tab",
    ]);
    expect(taps(base!.bindings as unknown[]).slice(50)).toEqual([
      "Alt",
      "GUI",
      "hold layer-1",
      "Space",
      "Enter",
      "hold layer-1",
      "Bksp",
      "GUI",
    ]);
    expect((nav!.bindings as unknown[])[56]).toEqual({ tap: "Del", code: "KC_DEL" });
  });
});

describe("import the Lily58 from what `qmk info` prints", () => {
  const info = qmkInfo(lily58Published);

  test("which has no wrapper, and no matrix size beside its pins", () => {
    expect(info).toMatchObject({ keyboard_name: "Lily58" });
    expect(Object.keys(info)).not.toContain("keyboards");
    expect(Object.keys(info)).not.toContain("matrix_size");
  });

  test("to the same documents as from the published file", () => {
    const fromInfo = importAndRender(info, lily58Keymap);
    const fromPublished = importAndRender(lily58Published, lily58Keymap);
    expect(fromInfo).toEqual(fromPublished);
  });
});

describe("a board's geometry", () => {
  test("is moved so that the top-left corner of its outline, once turned, is at the origin", () => {
    // Turned 30° anticlockwise about its own top-left corner, the second
    // Key's top-right corner rises half a unit above that corner.
    const info = infoOf([
      { matrix: [0, 0], x: 1, y: 2 },
      { matrix: [0, 1], x: 2, y: 2, r: -30, rx: 2, ry: 2 },
    ]);
    const result = importAndRender(info, keymapOf(["KC_A", "KC_B"]));
    expect(result.layout.keys).toEqual([
      { x: 0, y: 0.5 },
      { x: 1, y: 0.5, r: -30, rx: 1, ry: 0.5 },
    ]);
  });

  test("keeps each Key's width and height", () => {
    const info = infoOf([
      { matrix: [0, 0], x: 0, y: 0, w: 1.5 },
      { matrix: [0, 1], x: 1.5, y: 0, h: 2 },
    ]);
    const result = importAndRender(info, keymapOf(["KC_A", "KC_B"]));
    expect(result.layout.keys).toEqual([
      { x: 0, y: 0, w: 1.5 },
      { x: 1.5, y: 0, h: 2 },
    ]);
  });
});

describe("the layout and the name", () => {
  const pair = [
    { matrix: [0, 0], x: 0, y: 0 },
    { matrix: [0, 1], x: 1, y: 0 },
  ];

  test("the keymap's layout is found through the info's layout aliases", () => {
    const info = {
      keyboard_name: "Small",
      layouts: { LAYOUT_two: { layout: pair }, LAYOUT_one: { layout: pair.slice(0, 1) } },
      layout_aliases: { LAYOUT: "LAYOUT_two" },
    };
    const result = importAndRender(info, keymapOf(["KC_A", "KC_B"]));
    expect(result.layout.keys).toHaveLength(2);
  });

  test("a board the info doesn't name takes its name from the keymap's keyboard", () => {
    const info = { layouts: { LAYOUT: { layout: pair } } };
    const keymap = { ...keymapOf(["KC_A", "KC_B"]), keyboard: "handwired/pair" };
    const result = importAndRender(info, keymap);
    expect([result.layout.id, result.layout.name]).toEqual(["handwired-pair", "handwired/pair"]);
  });
});

describe("Layers Configurator saved as []", () => {
  const pair = [
    { matrix: [0, 0], x: 0, y: 0 },
    { matrix: [0, 1], x: 1, y: 0 },
  ];

  test("keep their place, so the Layers after them keep their numbers", () => {
    const result = importAndRender(
      infoOf(pair),
      keymapOf(["KC_A", "MO(2)"], [], ["KC_B", "KC_TRNS"]),
    );
    expect(found(result)).toEqual([]);
    expect(result.keymap.layers.map(({ id }) => id)).toEqual(["layer-0", "layer-2"]);
    expect(taps(result.keymap.layers[0]!.bindings as unknown[])).toEqual(["A", "hold layer-2"]);
    expect(taps(result.keymap.layers[1]!.bindings as unknown[])).toEqual(["B", null]);
  });

  test("are all transparent, and stay when a Key turns them on", () => {
    const result = importAndRender(infoOf(pair), keymapOf(["KC_A", "MO(1)"], []));
    expect(found(result)).toEqual([]);
    expect(result.keymap.layers[1]).toEqual({ id: "layer-1", bindings: [null, null] });
  });

  test("do nothing on every Key when the base Layer is one, as transparent does there", () => {
    const result = importAndRender(infoOf(pair), keymapOf([]));
    expect(found(result)).toEqual([]);
    expect(result.keymap.layers[0]).toEqual({
      id: "layer-0",
      bindings: [{ none: true }, { none: true }],
    });
  });
});

describe("issues", () => {
  const pair = [
    { matrix: [0, 0], x: 0, y: 0 },
    { matrix: [0, 1], x: 1, y: 0 },
  ];
  const errors = (info: unknown, keymap: unknown, options?: QmkOptions) => {
    const result = importQmk({ info, keymap }, options);
    expect(result.ok).toBe(false);
    return found(result);
  };

  test("a keycode chavi-viz can't name is shown as written, at its place in the keymap", () => {
    const result = importAndRender(
      infoOf(pair),
      keymapOf(["KC_A", "MO(1)"], ["KC_TRNS", "MU_TOGG"]),
    );
    expect(found(result)).toEqual([["warning", "unknown-keycode", "/keymap/layers/1/1"]]);
    expect((result.keymap.layers[1]!.bindings as unknown[])[1]).toEqual({
      tap: "MU_TOGG",
      code: "MU_TOGG",
    });
  });

  test("what a Binding can't show is warned about as for VIA", () => {
    const result = importAndRender(
      trio,
      keymapOf(["LM(1,MOD_LSFT)", "DF(1)", "KC_SPC"], ["KC_TRNS", "KC_TRNS", "KC_B"]),
    );
    expect(found(result)).toEqual([
      ["warning", "layer-mod-dropped", "/keymap/layers/0/0"],
      ["warning", "default-layer-unsupported", "/keymap/layers/0/1"],
    ]);
  });

  test("a Key without its matrix position, pointed at inside the published file's wrapper", () => {
    const published = {
      last_updated: "2026-12-15 09:57:36 GMT",
      keyboards: { "handwired/pair": infoOf([pair[0], { x: 1, y: 0 }]) },
    };
    expect(errors(published, keymapOf(["KC_A", "KC_B"]))).toEqual([
      ["error", "missing-field", "/info/keyboards/handwired~1pair/layouts/LAYOUT/layout/1/matrix"],
    ]);
  });

  test("a layout the info doesn't have, naming those it has", () => {
    const keymap = { ...keymapOf(["KC_A", "KC_B"]), layout: "LAYOUT_split_3x5_2" };
    const result = importQmk({ info: infoOf(pair), keymap });
    expect(found(result)).toEqual([["error", "unknown-layout", "/keymap/layout"]]);
    expect(result.issues[0]!.message).toContain('"LAYOUT"');
  });

  test("a Layer with more or fewer keycodes than the layout has Keys", () => {
    const result = importQmk({ info: infoOf(pair), keymap: keymapOf(["KC_A", "KC_B"], ["KC_A"]) });
    expect(found(result)).toEqual([["error", "keymap-count-mismatch", "/keymap/layers/1"]]);
    expect(result.issues[0]!.message).toContain("1 keycode, but the layout has 2 Keys");
    expect(errors(infoOf(pair), keymapOf(["KC_A", "KC_B"], ["KC_A", "KC_B", "KC_C"]))).toEqual([
      ["error", "keymap-count-mismatch", "/keymap/layers/1"],
    ]);
  });

  test("a keymap without Layers, which only settings beside a keymap.c have", () => {
    const result = importQmk({
      info: infoOf(pair),
      keymap: { keyboard: "small", layout: "LAYOUT" },
    });
    expect(found(result)).toEqual([["error", "missing-field", "/keymap/layers"]]);
    expect(result.issues[0]!.message).toContain("qmk c2json");
  });

  test("a keymap without its layout", () => {
    expect(errors(infoOf(pair), { layers: [["KC_A", "KC_B"]] })).toEqual([
      ["error", "missing-field", "/keymap/layout"],
    ]);
  });

  test("Layers that aren't a list of lists, or none", () => {
    expect(errors(infoOf(pair), { layout: "LAYOUT", layers: {} })).toEqual([
      ["error", "invalid-type", "/keymap/layers"],
    ]);
    expect(errors(infoOf(pair), { layout: "LAYOUT", layers: [] })).toEqual([
      ["error", "empty-list", "/keymap/layers"],
    ]);
    expect(errors(infoOf(pair), { layout: "LAYOUT", layers: [["KC_A", "KC_B"], "KC_C"] })).toEqual([
      ["error", "invalid-type", "/keymap/layers/1"],
    ]);
  });

  test("files that aren't objects", () => {
    expect(found(importQmk(null as never))).toEqual([["error", "invalid-type", ""]]);
    expect(errors([], [])).toEqual([
      ["error", "invalid-type", "/info"],
      ["error", "invalid-type", "/keymap"],
    ]);
  });

  test("an info without layouts", () => {
    expect(errors({ keyboard_name: "Small" }, keymapOf(["KC_A"]))).toEqual([
      ["error", "missing-field", "/info/layouts"],
    ]);
  });

  test("a layout that isn't a list of Keys", () => {
    const info = { keyboard_name: "Small", layouts: { LAYOUT: { layout: {} } } };
    expect(errors(info, keymapOf(["KC_A"]))).toEqual([
      ["error", "invalid-type", "/info/layouts/LAYOUT/layout"],
    ]);
  });

  test("a Key whose matrix position or place can't be read", () => {
    const info = infoOf([
      { matrix: [0, -1], x: 0, y: 0 },
      { matrix: [0, 1], y: 0 },
      { matrix: [0, 2], x: 2, y: "0" },
      "KC_A",
    ]);
    expect(errors(info, keymapOf(["KC_A", "KC_B", "KC_C", "KC_D"]))).toEqual([
      ["error", "invalid-value", "/info/layouts/LAYOUT/layout/0/matrix"],
      ["error", "missing-field", "/info/layouts/LAYOUT/layout/1/x"],
      ["error", "invalid-type", "/info/layouts/LAYOUT/layout/2/y"],
      ["error", "invalid-type", "/info/layouts/LAYOUT/layout/3"],
    ]);
  });

  test("two Keys wired to one matrix position", () => {
    const info = infoOf([pair[0], { ...pair[1], matrix: [0, 0] }]);
    expect(errors(info, keymapOf(["KC_A", "KC_B"]))).toEqual([
      ["error", "invalid-value", "/info/layouts/LAYOUT/layout/1/matrix"],
    ]);
  });

  test("a board neither file names", () => {
    const info = { layouts: { LAYOUT: { layout: pair } } };
    expect(errors(info, { layout: "LAYOUT", layers: [["KC_A", "KC_B"]] })).toEqual([
      ["error", "missing-field", "/info/keyboard_name"],
    ]);
  });

  test("a published file holding more than one board", () => {
    const published = { keyboards: { "pair/a": infoOf(pair), "pair/b": infoOf(pair) } };
    expect(errors(published, keymapOf(["KC_A", "KC_B"]))).toEqual([
      ["error", "invalid-value", "/info/keyboards"],
    ]);
  });

  test("a published file whose one board isn't an object", () => {
    expect(errors({ keyboards: { "pair/a": [] } }, keymapOf(["KC_A", "KC_B"]))).toEqual([
      ["error", "invalid-type", "/info/keyboards/pair~1a"],
    ]);
  });

  test("a layout with no Keys, pointed at in the info", () => {
    expect(errors(infoOf([]), keymapOf([]))).toEqual([
      ["error", "empty-list", "/info/layouts/LAYOUT/layout"],
    ]);
  });

  test("a Key whose width or height isn't above 0, pointed at in the info", () => {
    const info = infoOf([
      { ...pair[0], w: 0 },
      { ...pair[1], h: -1 },
    ]);
    expect(errors(info, keymapOf(["KC_A", "KC_B"]))).toEqual([
      ["error", "invalid-value", "/info/layouts/LAYOUT/layout/0/w"],
      ["error", "invalid-value", "/info/layouts/LAYOUT/layout/1/h"],
    ]);
  });

  test("a layout too long to spread into one call still comes back as issues", () => {
    const keys = Array.from({ length: 200_000 }, (_, k) => ({ matrix: [k, 0], x: 0, y: k }));
    expect(errors(infoOf(keys), keymapOf(["KC_A"]))).toEqual([
      ["error", "keymap-count-mismatch", "/keymap/layers/0"],
    ]);
  });
});

describe("the options every Importer takes", () => {
  test("split, which splits by matrix row in either shape of the info", () => {
    for (const info of [lily58Published, qmkInfo(lily58Published)]) {
      const { keys } = importAndRender(info, lily58Keymap, { split: true }).layout;
      expect(keys.filter(({ half }) => half === "left")).toHaveLength(29);
      expect(keys.filter(({ half }) => half === "right")).toHaveLength(29);
      expect(keys.slice(5, 7).map(({ half }) => half)).toEqual(["left", "right"]);
    }
  });

  test("split, which stops at the matrix's row count when its rows don't part the board", () => {
    const result = importQmk(
      { info: trio, keymap: keymapOf(["KC_A", "KC_B", "KC_C"]) },
      {
        split: true,
      },
    );
    expect(found(result)).toEqual([["error", "split-rows-overlap", "/info/matrix_size/rows"]]);
  });

  test("id and labels", () => {
    const result = importAndRender(trio, keymapOf(["KC_A", "KC_LGUI", "LGUI(KC_C)"]), {
      id: { layout: "my-trio" },
      labels: { KC_LGUI: "⌘" },
    });
    expect([result.layout.id, result.keymap.id, result.keymap.layout]).toEqual([
      "my-trio",
      "my-trio-keymap",
      "my-trio",
    ]);
    expect(taps(result.keymap.layers[0]!.bindings as unknown[])).toEqual(["A", "⌘", "⌘+C"]);
  });

  test("previous, whose Key ids and edited Bindings carry over", () => {
    const keymap = keymapOf(["KC_A", "KC_B", "KC_SPC"]);
    const first = importAndRender(trio, keymap);
    const layout = {
      ...first.layout,
      keys: first.layout.keys.map((key, k) => ({ ...key, id: `k${k}` })),
    };
    const edited = structuredClone(first.keymap);
    (edited.layers[0]!.bindings as unknown[])[2] = { tap: "␣", name: "Space", code: "KC_SPC" };
    const again = importAndRender(trio, keymap, { previous: { layout, keymap: edited } });
    expect(found(again)).toEqual([]);
    expect(again.layout.keys.map(({ id }) => id)).toEqual(["k0", "k1", "k2"]);
    expect((again.keymap.layers[0]!.bindings as unknown[])[2]).toEqual({
      tap: "␣",
      name: "Space",
      code: "KC_SPC",
    });
  });
});
