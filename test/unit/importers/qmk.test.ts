// The QMK Importer from end to end: QMK's published board files (GPL, test
// input only), the shape `qmk info` prints built from them, and keymaps
// written by hand for these tests (MIT).
import { describe, expect, test } from "vite-plus/test";

import { importQmk, type QmkOptions } from "../../../src/importers/qmk.ts";
import { importVia } from "../../../src/importers/via.ts";
import { check, render, validate } from "../../../src/index.ts";
import { readLines } from "../../../src/lines.ts";
import type { KeymapInput, LayoutInput, TapHoldBinding } from "../../../src/types.ts";
import eavePublished from "../../fixtures/qmk/swagkeys-eave.json" with { type: "json" };
import lily58Published from "../../fixtures/qmk/lily58-rev1.json" with { type: "json" };
import redoxPublished from "../../fixtures/qmk/redox-rev1-base.json" with { type: "json" };
import lily58Keymap from "../../fixtures/saved/lily58.keymap.json" with { type: "json" };
import lily58Saved from "../../fixtures/saved/lily58.layout.json" with { type: "json" };
import redoxKeymap from "../../fixtures/saved/redox.keymap.json" with { type: "json" };
import lily58Via from "../../fixtures/via/lily58.json" with { type: "json" };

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

/** Keys as placed, without the Lines they are read in. */
const shapes = (keys: readonly { line?: number }[]) => keys.map(({ line: _line, ...key }) => key);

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

  test("with its Keys placed as QMK lists them, read in one Line", () => {
    expect(result.layout.keys).toEqual([
      { x: 0, y: 0, line: 0 },
      { x: 1, y: 0, line: 0 },
      { x: 2, y: 0, w: 2, line: 0 },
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
 * published file as `_strip_api_content` makes it (`lib/python/qmk/cli/info.py`,
 * lines 21–44 at qmk_firmware 261e936): the board unwrapped, without the
 * fields only the API serves, and without `matrix_size` when the board lists
 * its matrix pins. QMK made that `matrix_size` from the pins, doubling their
 * rows on a split board (`_matrix_size` in `lib/python/qmk/info.py`, lines
 * 856–872), so the Importer has to count them again.
 */
function qmkInfo(published: { keyboards: Record<string, unknown> }): Record<string, unknown> {
  const [board] = Object.values(published.keyboards) as Record<string, unknown>[];
  const {
    platform: _platform,
    platform_key: _platformKey,
    processor_type: _processorType,
    protocol: _protocol,
    keymaps: _keymaps,
    keyboard_folder: _keyboardFolder,
    parse_errors: _parseErrors,
    parse_warnings: _parseWarnings,
    ...info
  } = structuredClone(board!);
  const layouts = Object.entries(info.layouts as Record<string, Record<string, unknown>>).map(
    ([name, { filename: _filename, c_macro: _cMacro, json_layout: _jsonLayout, ...layout }]) => [
      name,
      layout,
    ],
  );
  info.layouts = Object.fromEntries(layouts);
  if ("matrix_pins" in info) delete info.matrix_size;
  for (const feature of ["rgb_matrix", "led_matrix"]) {
    const lit = info[feature] as Record<string, unknown> | undefined;
    if (lit !== undefined && pythonTruthy(lit.layout)) delete lit.led_count;
  }
  return info;
}

/** Whether Python takes a JSON value as true: empty lists, objects and text are false, as are 0 and null. */
const pythonTruthy = (value: unknown): boolean =>
  Array.isArray(value)
    ? value.length > 0
    : typeof value === "object" && value !== null
      ? Object.keys(value).length > 0
      : Boolean(value);

/** An info of one layout, `LAYOUT`, of the Keys given, as `qmk info` prints it. */
const infoOf = (layout: unknown[], more: Record<string, unknown> = {}) => ({
  keyboard_name: "Small",
  layouts: { LAYOUT: { layout } },
  ...more,
});

/**
 * One Key on each matrix row of a Ferris Sweep-like board, a split board
 * wired directly: rows 0–3 on the left, 4–7 on the right, a thumb on each
 * side's last row.
 */
const ferrisKeys = [
  { matrix: [0, 0], x: 0, y: 0 },
  { matrix: [1, 0], x: 0, y: 1 },
  { matrix: [2, 0], x: 0, y: 2 },
  { matrix: [3, 0], x: 3, y: 3.5 },
  { matrix: [3, 1], x: 4, y: 3.5 },
  { matrix: [4, 0], x: 11, y: 0 },
  { matrix: [5, 0], x: 11, y: 1 },
  { matrix: [6, 0], x: 11, y: 2 },
  { matrix: [7, 0], x: 7, y: 3.5 },
  { matrix: [7, 1], x: 8, y: 3.5 },
];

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
  // Its info says it is split; split: false turns that off.
  const result = importAndRender(lily58Published, lily58Keymap, { split: false });

  test("with its 58 Keys in LAYOUT order, the left Half's first row and then the right's", () => {
    const { keys } = result.layout;
    expect(keys).toHaveLength(58);
    expect(shapes(keys.slice(0, 7))).toEqual([
      { x: 0, y: 0.5 },
      { x: 1, y: 0.375 },
      { x: 2, y: 0.125 },
      { x: 3, y: 0 },
      { x: 4, y: 0.125 },
      { x: 5, y: 0.25 },
      { x: 10.5, y: 0.25 },
    ]);
    // The two inner thumbs are 1.5u tall.
    expect(keys.filter(({ h }) => h !== undefined)).toMatchObject([
      { x: 6, y: 4.25, h: 1.5 },
      { x: 9.5, y: 4.25, h: 1.5 },
    ]);
    expect(keys.filter((key) => "half" in key)).toEqual([]);
  });

  test("read in LAYOUT order, each Line running across the whole board", () => {
    // Four rows of 12, the third from the bottom with [ and ] between the
    // Halves, then the 8 thumb Keys, the tall inner ones among them.
    const lines = [12, 12, 12, 14, 8].flatMap((keys, line) => Array(keys).fill(line));
    expect(result.layout.keys.map(({ line }) => line)).toEqual(lines);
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

describe("a board whose info says it is split", () => {
  test("is split by matrix row without being asked, in either shape of the info", () => {
    for (const info of [lily58Published, qmkInfo(lily58Published)]) {
      const { keys } = importAndRender(info, lily58Keymap).layout;
      expect(keys.filter(({ half }) => half === "left")).toHaveLength(29);
      expect(keys.filter(({ half }) => half === "right")).toHaveLength(29);
      expect(keys.slice(5, 7).map(({ half }) => half)).toEqual(["left", "right"]);
    }
  });

  test("whose matrix_pins.direct gives its rows, as on the Ferris Sweep, is split by them doubled", () => {
    // As `qmk info` prints a board of directly wired switches: 4 rows of
    // pins a side (two of each row's five here), so QMK counts 8 rows, the
    // right Half's from row 4. The info says split, so no option is needed.
    const sweep = infoOf(ferrisKeys, {
      matrix_pins: {
        direct: [
          ["E6", "F7"],
          ["B1", "B3"],
          ["D1", "D0"],
          ["B4", "B5"],
        ],
      },
      split: { enabled: true },
    });
    const keymap = keymapOf(ferrisKeys.map(() => "KC_A"));
    const { keys } = importAndRender(sweep, keymap).layout;
    expect(keys.map(({ half }) => half)).toEqual([
      ...Array<string>(5).fill("left"),
      ...Array<string>(5).fill("right"),
    ]);
  });

  describe("whose rows don't part the board", () => {
    // Two Keys a side, the left row's second Key reaching past the right row's first.
    const crossedKeys = [
      { matrix: [0, 0], x: 0, y: 0 },
      { matrix: [0, 1], x: 1, y: 0, w: 2 },
      { matrix: [1, 0], x: 2.5, y: 1 },
      { matrix: [1, 1], x: 3.5, y: 1 },
    ];
    const uncounted = infoOf(crossedKeys, { split: { enabled: true } });
    const crossed = { ...uncounted, matrix_size: { rows: 2, cols: 2 } };
    const keymap = keymapOf(["KC_A", "KC_B", "KC_C", "KC_D"]);

    test("stays one piece with a split-ignored warning at the Key reaching furthest right", () => {
      const result = importAndRender(crossed, keymap);
      expect(result.layout.keys.filter((key) => "half" in key)).toEqual([]);
      expect(found(result)).toEqual([
        ["warning", "split-ignored", "/info/layouts/LAYOUT/layout/1"],
      ]);
      expect(result.issues[0]!.message).toBe(
        "The board's files say it is split, but the Key wired to 0,1 reaches right of the Key wired to 1,0, so matrix rows 0 and 1 don't part the board into a left and a right Half; it is imported as one piece.",
      );
    });

    test("stays one piece with split-ignored when the info gives no row count", () => {
      const result = importAndRender(uncounted, keymap);
      expect(found(result)).toEqual([["warning", "split-ignored", "/info/matrix_size"]]);
      expect(result.issues[0]!.message).toBe(
        "The board's files say it is split, but the matrix's row count isn't given, so its rows can't part the board into a left and a right Half; it is imported as one piece.",
      );
    });

    test.each([
      ["matrix_pins.rows without cols, which QMK doesn't count", { rows: ["B1"] }],
      ["an empty matrix_pins.direct", { direct: [], rows: ["B1"], cols: ["F6"] }],
      ["an empty matrix_pins.rows", { rows: [], cols: ["F6"] }],
    ])("stays one piece with split-ignored when the info's only row count is %s", (_, pins) => {
      const result = importAndRender({ ...uncounted, matrix_pins: pins }, keymap);
      expect(found(result)).toEqual([["warning", "split-ignored", "/info/matrix_size"]]);
    });

    test("counts a huge matrix_pins.rows by its length alone, quickly", () => {
      const pins = { rows: Array<string>(1_000_000).fill("B1"), cols: ["F6"] };
      const started = performance.now();
      const result = importAndRender({ ...uncounted, matrix_pins: pins }, keymap);
      expect(performance.now() - started).toBeLessThan(1000);
      expect(found(result)).toEqual([["warning", "split-ignored", "/info/matrix_pins/rows"]]);
      expect(result.issues[0]!.message).toContain("matrix rows 0–999999 and 1000000–1999999");
    });

    test("stops with split-rows-overlap when asked for with split: true", () => {
      const result = importQmk({ info: crossed, keymap }, { split: true });
      expect(found(result)).toEqual([
        ["error", "split-rows-overlap", "/info/layouts/LAYOUT/layout/1"],
      ]);
    });
  });

  test("stays one piece with split: false, which differs from leaving split out", () => {
    const { keys } = importAndRender(lily58Published, lily58Keymap, { split: false }).layout;
    expect(keys.filter((key) => "half" in key)).toEqual([]);
  });
});

describe("a board whose info doesn't say it is split", () => {
  // The Lily58's published file without its split section: matrix_size still gives 10 rows.
  const unsplit = structuredClone(lily58Published) as {
    keyboards: Record<string, { split?: unknown }>;
  };
  delete unsplit.keyboards["lily58/rev1"]!.split;

  test("is one piece unless asked", () => {
    const { keys } = importAndRender(unsplit, lily58Keymap).layout;
    expect(keys.filter((key) => "half" in key)).toEqual([]);
  });

  test("is split by matrix row with split: true, as for VIA", () => {
    const { keys } = importAndRender(unsplit, lily58Keymap, { split: true }).layout;
    expect(keys.filter(({ half }) => half === "left")).toHaveLength(29);
    expect(keys.filter(({ half }) => half === "right")).toHaveLength(29);
  });
});

/**
 * Each Half's Lines as a reader hears them, each Key by what its base
 * Layer's Binding shows on tap: `line: keys…`, the line `-` where geometry
 * reads the Half.
 */
function heard({ layout, keymap }: { layout: unknown; keymap: KeymapInput }) {
  const valid = validate(layout);
  if (!valid.ok || valid.value.kind !== "layout") throw new Error("expected a valid Layout");
  const shown = taps(keymap.layers[0]!.bindings as unknown[]);
  return Object.fromEntries(
    readLines(valid.value).map(({ half, lines }) => [
      half,
      lines.map(({ line, keys }) => `${line ?? "-"}: ${keys.map((k) => shown[k]).join(" ")}`),
    ]),
  );
}

/** The keycode naming each Key of a layout by its matrix position, as `row,col`. */
const positionCode = ([row, col]: number[]) => `${row},${col}`;

/**
 * Each Key of an import by its matrix position, as named by an import of
 * the same board whose one Layer names each Key `row,col`: its shape and
 * Half, and its Binding on each Layer.
 */
function byPosition(
  result: { layout: LayoutInput; keymap: KeymapInput },
  named: { keymap: KeymapInput },
) {
  const names = taps(named.keymap.layers[0]!.bindings as unknown[]);
  return Object.fromEntries(
    result.layout.keys.map(({ line: _line, ...key }, k) => [
      names[k],
      { key, bindings: result.keymap.layers.map(({ bindings }) => (bindings as unknown[])[k]) },
    ]),
  );
}

describe("Lines from LAYOUT order", () => {
  test("the Redox's left Half is read in its LAYOUT order, and its right Half, whose order fails, by geometry", () => {
    // On the right, the outer thumb Key is listed before the rest of the
    // bottom row, which sits 1.25u above it. On the left, the tall Keys,
    // PgUp and two thumbs, join the Line nearest them.
    const result = importAndRender(redoxPublished, redoxKeymap);
    const { keys } = result.layout;
    expect(keys.filter(({ half }) => half === "left").every((key) => key.line !== undefined)).toBe(
      true,
    );
    expect(keys.filter((key) => key.half === "right" && key.line !== undefined)).toEqual([]);
    expect(heard(result).left).toEqual([
      "0: ` 1 2 3 4 5",
      "1: Tab Q W E R T [",
      "2: Esc A S D F G PgUp",
      "3: Shift Z X C V B Home End",
      "4: Ctrl GUI Alt hold layer-1 Ctrl Space Bksp",
    ]);
  });

  test("the Lily58 imports from QMK as from VIA, but read in its LAYOUT order, where VIA's import can't be sure of it", () => {
    // The VIA keymap was written to hold the QMK keymap's keycodes at the
    // same matrix positions.
    const fromQmk = importAndRender(lily58Published, lily58Keymap);
    const fromVia = importVia({ definition: lily58Via, keymap: lily58Saved }, { split: true });
    if (!fromVia.ok) throw new Error(`import failed: ${JSON.stringify(fromVia.issues)}`);
    const { layout } = lily58Published.keyboards["lily58/rev1"].layouts.LAYOUT;
    const qmkNamed = importAndRender(lily58Published, {
      ...lily58Keymap,
      layers: [layout.map(({ matrix }) => positionCode(matrix))],
    });
    const { rows, cols } = lily58Via.matrix;
    const viaNamed = importVia(
      {
        definition: lily58Via,
        keymap: {
          layers: [
            Array.from({ length: rows * cols }, (_, i) =>
              positionCode([Math.floor(i / cols), i % cols]),
            ),
          ],
        },
      },
      { split: true },
    );
    if (!viaNamed.ok) throw new Error(`import failed: ${JSON.stringify(viaNamed.issues)}`);
    const qmk = byPosition(fromQmk, qmkNamed);
    expect(Object.keys(qmk)).toHaveLength(58);
    expect(qmk).toEqual(byPosition(fromVia, viaNamed));
    expect(fromQmk.layout.id).toBe(fromVia.layout.id);
    const unsure = (result: Parameters<typeof found>[0]) =>
      found(result).filter(([, code]) => code === "reading-order-unsure");
    expect(unsure(fromQmk)).toEqual([]);
    // VIA's import can't tell which row the [ and ] between the Halves read in.
    expect(unsure(fromVia)).toEqual([
      ["warning", "reading-order-unsure", "/keys/36"],
      ["warning", "reading-order-unsure", "/keys/37"],
    ]);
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
    expect(shapes(result.layout.keys)).toEqual([
      { x: 0, y: 0.5 },
      { x: 1, y: 0.5, r: -30, rx: 1, ry: 0.5 },
    ]);
  });

  test("draws a Key turned without a point to turn about unturned", () => {
    // QMK doesn't say what point an `r` alone turns about, so the Key lies flat.
    const info = infoOf([
      { matrix: [0, 0], x: 0, y: 0 },
      { matrix: [0, 1], x: 1, y: 0, r: 15 },
    ]);
    const result = importAndRender(info, keymapOf(["KC_A", "KC_B"]));
    expect(shapes(result.layout.keys)).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ]);
    expect(result.issues).toEqual([]);
  });

  describe("an ISO Enter, which QMK lists as a plain tall rectangle", () => {
    // `]` above-left of the Enter, `#` below-left, as on an ISO board.
    const iso = (bracket: { x: number; w?: number }) =>
      infoOf([
        { matrix: [0, 0], y: 0, ...bracket },
        { matrix: [0, 1], x: 1.25, y: 0, w: 1.25, h: 2 },
        { matrix: [1, 0], x: 0.25, y: 1 },
      ]);
    const keymap = keymapOf(["KC_RBRC", "KC_ENT", "KC_NUHS"]);

    test("gets its second rectangle, 0.25u further left over its upper half, where that space is free", () => {
      const result = importAndRender(iso({ x: 0 }), keymap);
      expect(result.layout.keys).toEqual([
        { x: 0, y: 0 },
        { x: 1.25, y: 0, w: 1.25, h: 2, x2: -0.25, y2: 0, w2: 1.5, h2: 1 },
        { x: 0.25, y: 1 },
      ]);
      expect(result.issues).toEqual([]);
    });

    test("stays a plain rectangle where another Key fills that space", () => {
      // A 1.25u `]` reaches the Enter, so the space is the `]`'s.
      const result = importAndRender(iso({ x: 0, w: 1.25 }), keymap);
      expect(result.layout.keys).toEqual([
        { x: 0, y: 0, w: 1.25 },
        { x: 1.25, y: 0, w: 1.25, h: 2 },
        { x: 0.25, y: 1 },
      ]);
      expect(result.issues).toEqual([]);
    });

    test("is completed over a Key that reaches into that space by 0.1 square units or less", () => {
      // A `]` 0.05u too wide shares 0.05 square units: a slip, as for overlaps.
      const result = importAndRender(iso({ x: 0, w: 1.05 }), keymap);
      expect(result.layout.keys[1]).toEqual({
        x: 1.25,
        y: 0,
        w: 1.25,
        h: 2,
        x2: -0.25,
        y2: 0,
        w2: 1.5,
        h2: 1,
      });
    });

    test("sets the board's origin from its outline once completed", () => {
      // The Enter is the leftmost Key, and its second rectangle reaches 0.25u further left.
      const info = infoOf([
        { matrix: [0, 0], x: 0, y: 0, w: 1.25, h: 2 },
        { matrix: [1, 0], x: 1.25, y: 1 },
      ]);
      const result = importAndRender(info, keymapOf(["KC_ENT", "KC_A"]));
      expect(shapes(result.layout.keys)).toEqual([
        { x: 0.25, y: 0, w: 1.25, h: 2, x2: -0.25, y2: 0, w2: 1.5, h2: 1 },
        { x: 1.5, y: 1 },
      ]);
    });

    test("isn't added to a turned Key, or to a Key of another size", () => {
      const info = infoOf([
        { matrix: [0, 0], x: 1, y: 0, w: 1.25, h: 2, r: 10, rx: 1, ry: 0 },
        { matrix: [0, 1], x: 3, y: 0, w: 1, h: 2 },
        { matrix: [0, 2], x: 5, y: 0, w: 1.5, h: 2 },
      ]);
      const result = importAndRender(info, keymapOf(["KC_ENT", "KC_PPLS", "KC_A"]));
      expect(result.layout.keys.some((key) => "x2" in key)).toBe(false);
    });
  });

  test("places a numpad's tall Keys, each read in the upper Line it spans", () => {
    // The bottom two rows of a numpad: `+` and Enter 2u tall, `0` 2u wide.
    const info = infoOf([
      { matrix: [0, 0], x: 0, y: 0 },
      { matrix: [0, 1], x: 1, y: 0 },
      { matrix: [0, 2], x: 2, y: 0 },
      { matrix: [0, 3], x: 3, y: 0, h: 2 },
      { matrix: [1, 0], x: 0, y: 1 },
      { matrix: [1, 1], x: 1, y: 1 },
      { matrix: [1, 2], x: 2, y: 1 },
      { matrix: [2, 0], x: 0, y: 2 },
      { matrix: [2, 1], x: 1, y: 2 },
      { matrix: [2, 2], x: 2, y: 2 },
      { matrix: [2, 3], x: 3, y: 2, h: 2 },
      { matrix: [3, 0], x: 0, y: 3, w: 2 },
      { matrix: [3, 2], x: 2, y: 3 },
    ]);
    const codes = ["7", "8", "9", "PLS", "4", "5", "6", "1", "2", "3", "ENT", "0", "DOT"];
    const result = importAndRender(info, keymapOf(codes.map((code) => `KC_P${code}`)));
    expect(result.layout.keys).toEqual([
      { x: 0, y: 0, line: 0 },
      { x: 1, y: 0, line: 0 },
      { x: 2, y: 0, line: 0 },
      { x: 3, y: 0, h: 2, line: 0 },
      { x: 0, y: 1, line: 1 },
      { x: 1, y: 1, line: 1 },
      { x: 2, y: 1, line: 1 },
      { x: 0, y: 2, line: 2 },
      { x: 1, y: 2, line: 2 },
      { x: 2, y: 2, line: 2 },
      { x: 3, y: 2, h: 2, line: 2 },
      { x: 0, y: 3, w: 2, line: 3 },
      { x: 2, y: 3, line: 3 },
    ]);
    expect(result.issues).toEqual([]);
  });

  test("keeps each Key's width and height", () => {
    const info = infoOf([
      { matrix: [0, 0], x: 0, y: 0, w: 1.5 },
      { matrix: [0, 1], x: 1.5, y: 0, h: 2 },
    ]);
    const result = importAndRender(info, keymapOf(["KC_A", "KC_B"]));
    expect(shapes(result.layout.keys)).toEqual([
      { x: 0, y: 0, w: 1.5 },
      { x: 1.5, y: 0, h: 2 },
    ]);
  });
});

describe("Keys drawn over each other", () => {
  /** The `keys-overlap` issues alone, as severity, code and path. */
  const overlapsIn = (result: Parameters<typeof found>[0]) =>
    found(result).filter(([, code]) => code === "keys-overlap");

  test("the Eave's are imported as listed, with one warning at the layout's Key list naming them", () => {
    // Its LAYOUT_65_ansi lists a 2u Backspace and, over it, a split one
    // of two 1u Keys, the left one half a unit right of where it fits.
    const keymap = {
      keyboard: "swagkeys/eave",
      layout: "LAYOUT_65_ansi",
      layers: [Array.from({ length: 69 }, () => "KC_A")],
    };
    const result = importAndRender(eavePublished, keymap);
    const overlaps = result.issues.filter(({ code }) => code === "keys-overlap");
    expect(overlapsIn(result)).toEqual([
      ["warning", "keys-overlap", "/info/keyboards/swagkeys~1eave/layouts/LAYOUT_65_ansi/layout"],
    ]);
    expect(overlaps[0]?.message).toBe(
      "The layout draws Keys over each other: 13 (matrix 0,13), 14 (matrix 0,14) and 15 (matrix 0,15), counting from 0 in its order. Each is imported as listed, as the info doesn't say which are fitted.",
    );
    expect(result.layout.keys).toHaveLength(69);
    expect(result.layout.keys.slice(13, 16)).toEqual([
      { x: 13.5, y: 0 },
      { x: 13, y: 0, w: 2 },
      { x: 14, y: 0 },
    ]);
  });

  test("names two Keys alone, in an info of the shape `qmk info` prints", () => {
    const info = infoOf([
      { matrix: [0, 0], x: 0, y: 0, w: 2 },
      { matrix: [0, 1], x: 1, y: 0 },
      { matrix: [0, 2], x: 2, y: 0 },
    ]);
    const result = importAndRender(info, keymapOf(["KC_A", "KC_B", "KC_C"]));
    expect(overlapsIn(result)).toEqual([
      ["warning", "keys-overlap", "/info/layouts/LAYOUT/layout"],
    ]);
    expect(result.issues.find(({ code }) => code === "keys-overlap")?.message).toMatch(
      /^The layout draws Keys over each other: 0 \(matrix 0,0\) and 1 \(matrix 0,1\), counting/,
    );
  });

  test("doesn't count Keys sharing 0.1 square units or less, or a turned Key", () => {
    const info = infoOf([
      { matrix: [0, 0], x: 0, y: 0 },
      // A tenth of a unit over the Key before it: a slip.
      { matrix: [0, 1], x: 0.9, y: 0 },
      // Turned about its own corner, over the Key before it as listed.
      { matrix: [0, 2], x: 0.9, y: 0, r: 10, rx: 0.9, ry: 0 },
    ]);
    const result = importAndRender(info, keymapOf(["KC_A", "KC_B", "KC_C"]));
    expect(overlapsIn(result)).toEqual([]);
  });

  test("counts a Key turned without a point, as it is drawn unturned", () => {
    const info = infoOf([
      { matrix: [0, 0], x: 0, y: 0 },
      { matrix: [0, 1], x: 0.5, y: 0, r: 10 },
    ]);
    const result = importAndRender(info, keymapOf(["KC_A", "KC_B"]));
    expect(overlapsIn(result)).toEqual([
      ["warning", "keys-overlap", "/info/layouts/LAYOUT/layout"],
    ]);
  });

  test("measures an ISO Enter as QMK lists it, before its second rectangle", () => {
    // The `]` fills the space the Enter's second rectangle would take, and
    // shares nothing with the Enter as listed.
    const info = infoOf([
      { matrix: [0, 0], x: 0, y: 0, w: 1.25 },
      { matrix: [0, 1], x: 1.25, y: 0, w: 1.25, h: 2 },
    ]);
    const result = importAndRender(info, keymapOf(["KC_RBRC", "KC_ENT"]));
    expect(overlapsIn(result)).toEqual([]);
  });

  describe("on a layout too large to measure every pair", () => {
    const tooMany =
      "The layout has too many Keys to measure every pair, so some may be drawn over each other, and ISO Enters are left as QMK lists them.";

    // Each of these would hang past its timeout if every one of their 1.25
    // billion pairs were measured; the budget takes about half a second.
    describe("of 50,000 Keys, stops measuring", { timeout: 20_000 }, () => {
      // A one-keycode Layer stops the import at keymap-count-mismatch, after
      // the Keys are measured.
      const measure = (place: (k: number) => object) => {
        const layout = Array.from({ length: 50_000 }, (_, k) => ({ matrix: [0, k], ...place(k) }));
        const result = importQmk({ info: infoOf(layout), keymap: keymapOf(["KC_A"]) });
        return result.issues
          .filter(({ code }) => code === "keys-overlap")
          .map(({ message }) => message);
      };

      test("in one column, none over another, and says so", () => {
        expect(measure((k) => ({ x: 0, y: k }))).toEqual([tooMany]);
      });

      test("all in one place, naming those found", () => {
        const [message] = measure(() => ({ x: 0, y: 0 }));
        expect(message).toMatch(/^The layout draws Keys over each other: 0 \(matrix 0,0\), 1 /);
        expect(message).toMatch(
          /so others may overlap too, and ISO Enters are left as QMK lists them\.$/,
        );
      });

      test("all ISO Enters, in one place", () => {
        const [message] = measure(() => ({ x: 0.25, y: 0, w: 1.25, h: 2 }));
        expect(message).toMatch(
          /too many Keys to measure every pair, so others may overlap too, and ISO Enters are left as QMK lists them\.$/,
        );
      });

      test("ISO Enters and the Keys filling their space, in turn", () => {
        expect(
          measure((k) =>
            k % 2 === 0 ? { x: k, y: 0, w: 1.25, h: 2 } : { x: k - 1.25, y: 0, w: 0.25 },
          ),
        ).toEqual([tooMany]);
      });
    });

    describe("of 6,000 Keys, where checking ISO Enters' space spends what's left", () => {
      // 6,000 Keys make 18 million pairs; 400 ISO Enters, each checked
      // against every Key, take it past 20 million. 100 don't.
      // With `overlapping`, the last Key sits half over the one before it.
      const board = (enters: number, overlapping = false) =>
        Array.from({ length: 6_000 }, (_, k) =>
          k < enters
            ? { matrix: [0, k], x: 2 * k + 0.25, y: 0, w: 1.25, h: 2 }
            : {
                matrix: [1 + Math.floor(k / 100), k % 100],
                x: overlapping && k === 5_999 ? 98.5 : k % 100,
                y: 3 + Math.floor(k / 100),
              },
        );
      const unchecked =
        "The layout has too many Keys to check each ISO Enter's space, so ISO Enters are left as QMK lists them.";
      const imported = (layout: unknown[]) => {
        const result = importQmk({
          info: infoOf(layout),
          keymap: keymapOf(layout.map(() => "KC_A")),
        });
        if (!result.ok) throw new Error(JSON.stringify(result.issues.slice(0, 3)));
        return {
          completed: result.layout.keys.filter((key) => key.x2 !== undefined).length,
          overlaps: result.issues
            .filter(({ code }) => code === "keys-overlap")
            .map(({ message }) => message),
        };
      };

      test("leaves every ISO Enter plain, and says only that", () => {
        expect(imported(board(400))).toEqual({ completed: 0, overlaps: [unchecked] });
      });

      test("names the Keys found over each other, every pair measured, and leaves ISO Enters plain", () => {
        expect(imported(board(400, true))).toEqual({
          completed: 0,
          overlaps: [
            `The layout draws Keys over each other: 5998 (matrix 60,98) and 5999 (matrix 60,99), counting from 0 in its order. Each is imported as listed, as the info doesn't say which are fitted. ${unchecked}`,
          ],
        });
      });

      test("completes them all within the budget", () => {
        expect(imported(board(100))).toEqual({ completed: 100, overlaps: [] });
      });
    });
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

  test("a published file holding several boards gives the one the keymap names", () => {
    const published = {
      keyboards: {
        "pair/a": infoOf(pair, { keyboard_name: "Pair A" }),
        small: infoOf([...pair, { matrix: [0, 2], x: 2, y: 0 }]),
        "pair/b": infoOf(pair, { keyboard_name: "Pair B" }),
      },
    };
    const result = importAndRender(published, keymapOf(["KC_A", "KC_B", "KC_C"]));
    expect(found(result)).toEqual([]);
    expect([result.layout.name, result.layout.keys.length]).toEqual(["Small", 3]);
  });

  describe("a keymap made for another board", () => {
    const mismatch = (info: unknown, keymap: unknown) => {
      const result = importAndRender(info, keymap);
      return { found: found(result), message: result.issues[0]?.message ?? "" };
    };

    test("is warned about when the published file's board has another name", () => {
      const published = { keyboards: { "pair/a": infoOf(pair) } };
      const { found, message } = mismatch(published, keymapOf(["KC_A", "KC_B"]));
      expect(found).toEqual([["warning", "keymap-board-mismatch", "/keymap/keyboard"]]);
      expect(message).toContain('"small"');
      expect(message).toContain('"pair/a"');
      expect(message).toContain("renamed");
    });

    test("is warned about when the info's keyboard_folder is another board", () => {
      const info = infoOf(pair, { keyboard_folder: "pair/a" });
      const { found, message } = mismatch(info, keymapOf(["KC_A", "KC_B"]));
      expect(found).toEqual([["warning", "keymap-board-mismatch", "/keymap/keyboard"]]);
      expect(message).toContain('"pair/a"');
    });

    test("is never judged by keyboard_name, which is a name for people", () => {
      const info = infoOf(pair, { keyboard_name: "Pair A", keyboard_folder: "small" });
      expect(mismatch(info, keymapOf(["KC_A", "KC_B"])).found).toEqual([]);
    });

    test("can't be told from what `qmk info` prints, which names no folder", () => {
      const keymap = { ...keymapOf(["KC_A", "KC_B"]), keyboard: "pair/b" };
      expect(mismatch(infoOf(pair), keymap).found).toEqual([]);
    });

    test("can't be told when the keymap names no board, or a blank one", () => {
      const published = { keyboards: { "pair/a": infoOf(pair) } };
      const keymap = { layout: "LAYOUT", layers: [["KC_A", "KC_B"]] };
      expect(mismatch(published, keymap).found).toEqual([]);
      for (const keyboard of ["", " \t"]) {
        expect(mismatch(published, { ...keymap, keyboard }).found).toEqual([]);
      }
    });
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

  describe("a ZMK editor's keymap.json", () => {
    test("of bindings written as text is ZMK's, at its first binding", () => {
      const result = importQmk({
        info: infoOf(pair),
        keymap: keymapOf(["&kp A", "&kp B"], ["&trans", "&mo 1"]),
      });
      expect(found(result)).toEqual([["error", "invalid-value", "/keymap/layers/0/0"]]);
      expect(result.issues[0]!.message).toContain("ZMK");
      expect(result.issues[0]!.message).toContain('"&kp A"');
    });

    test("of bindings written as objects is ZMK's, at the first whose value is one", () => {
      const binding = (value: string, ...params: string[]) => ({
        value,
        params: params.map((param) => ({ value: param, params: [] })),
      });
      const result = importQmk({
        info: infoOf(pair),
        keymap: keymapOf([], [{ value: 7 }, binding("&kp", "A")]),
      });
      expect(found(result)).toEqual([["error", "invalid-value", "/keymap/layers/1/1"]]);
      expect(result.issues[0]!.message).toContain('"&kp"');
    });

    test("is found before anything else is checked", () => {
      const keymap = { layers: [["&kp A"]], encoders: [[{ ccw: "KC_VOLD", cw: "KC_VOLU" }]] };
      expect(found(importQmk({ info: [], keymap }))).toEqual([
        ["error", "invalid-value", "/keymap/layers/0/0"],
      ]);
      const published = { keyboards: { "pair/a": infoOf(pair), "pair/b": infoOf(pair) } };
      expect(found(importQmk({ info: published, keymap }))).toEqual([
        ["error", "invalid-value", "/keymap/layers/0/0"],
      ]);
    });

    test("is told from a QMK keymap by the & alone", () => {
      const result = importAndRender(infoOf(pair), keymapOf(["KC_AMPR", "S(KC_7)"]));
      expect(found(result)).toEqual([]);
      const odd = importQmk({
        info: infoOf(pair),
        keymap: keymapOf([{ value: "KC_A" }, " &kp A"]),
      });
      expect(found(odd).map(([, code]) => code)).not.toContain("invalid-value");
    });
  });

  test("encoders that send something are warned about once, and the board imports", () => {
    // QMK's keymap schema: "encoders" is a list per Layer of { ccw, cw } per encoder.
    const encoders = [
      [{ ccw: "KC_TRNS", cw: "KC_NO" }],
      [
        { ccw: "_______", cw: "XXXXXXX" },
        { ccw: "KC_VOLD", cw: "KC_VOLU" },
      ],
    ];
    const result = importAndRender(infoOf(pair), { ...keymapOf(["KC_A", "KC_B"]), encoders });
    expect(found(result)).toEqual([["warning", "encoders-ignored", "/keymap/encoders"]]);
  });

  test("encoders that send nothing, or can't be read, raise nothing", () => {
    for (const encoders of [
      [],
      [[{ ccw: "KC_TRNS", cw: "KC_NO" }], []],
      [[{ ccw: "", cw: "_______" }]],
      "KC_VOLU",
      [["KC_VOLU"], null, [{ ccw: 7, cw: ["KC_VOLU"] }]],
      { ccw: "KC_VOLD", cw: "KC_VOLU" },
    ]) {
      const result = importAndRender(infoOf(pair), { ...keymapOf(["KC_A", "KC_B"]), encoders });
      expect(found(result)).toEqual([]);
    }
  });

  test("a Key without its matrix position, pointed at inside the published file's wrapper", () => {
    const published = {
      last_updated: "2026-12-15 09:57:36 GMT",
      keyboards: { "handwired/pair": infoOf([pair[0], { x: 1, y: 0 }]) },
    };
    const keymap = { ...keymapOf(["KC_A", "KC_B"]), keyboard: "handwired/pair" };
    expect(errors(published, keymap)).toEqual([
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

  test("a published file holding several boards, none of them the one the keymap names", () => {
    const published = { keyboards: { "pair/a": infoOf(pair), "pair/b": infoOf(pair) } };
    const result = importQmk({ info: published, keymap: keymapOf(["KC_A", "KC_B"]) });
    expect(found(result)).toEqual([["error", "unknown-keyboard", "/keymap/keyboard"]]);
    expect(result.issues[0]!.message).toContain('"small"');
    expect(result.issues[0]!.message).toContain('"pair/a", "pair/b"');
    const nameless = { layout: "LAYOUT", layers: [["KC_A", "KC_B"]] };
    expect(errors(published, nameless)).toEqual([
      ["error", "unknown-keyboard", "/keymap/keyboard"],
    ]);
    for (const keyboard of ["", "  "]) {
      const blank = importQmk({ info: published, keymap: { ...nameless, keyboard } });
      expect(found(blank)).toEqual([["error", "unknown-keyboard", "/keymap/keyboard"]]);
      expect(blank.issues[0]!.message).toContain('names no "keyboard"');
    }
    expect(result.issues[0]!.message).toContain("renamed");
  });

  test("a published file holding no boards, pointed at in the info", () => {
    expect(errors({ keyboards: {} }, keymapOf(["KC_A", "KC_B"]))).toEqual([
      ["error", "empty-list", "/info/keyboards"],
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
      ["warning", "keys-overlap", "/info/layouts/LAYOUT/layout"],
      ["error", "keymap-count-mismatch", "/keymap/layers/0"],
    ]);
  });
});

describe("QMK's own keycodes", () => {
  /** A board of as many Keys in one row as codes, imported with them on its one Layer. */
  const row = (codes: unknown[], options?: QmkOptions, more: Record<string, unknown> = {}) =>
    importAndRender(
      infoOf(codes.map((_, k) => ({ matrix: [0, k], x: k, y: 0 }))),
      { ...keymapOf(codes), ...more },
      options,
    );
  const bindings = (result: ReturnType<typeof row>) => result.keymap.layers[0]!.bindings;

  test("macros, QK_MACRO_n and MC_n, read Mn and can be renamed with labels", () => {
    const result = row(["QK_MACRO_0", "MC_12", "QK_MACRO_3", "MC_4"], {
      labels: { QK_MACRO_3: "Sign off", MC_4: "Paste plain" },
    });
    expect(found(result)).toEqual([]);
    expect(bindings(result)).toEqual([
      { tap: "M0", code: "QK_MACRO_0" },
      { tap: "M12", code: "MC_12" },
      { tap: "Sign off", code: "QK_MACRO_3" },
      { tap: "Paste plain", code: "MC_4" },
    ]);
  });

  test("macros past QMK's 32, or written with leading zeros, show as written", () => {
    const result = row(["QK_MACRO_31", "MC_31", "QK_MACRO_32", "MC_99", "MC_007", "QK_MACRO_01"]);
    expect(taps(bindings(result) as unknown[])).toEqual([
      "M31",
      "M31",
      "QK_MACRO_32",
      "MC_99",
      "MC_007",
      "QK_MACRO_01",
    ]);
    expect(found(result)).toEqual(
      [2, 3, 4, 5].map((k) => ["warning", "unknown-keycode", `/keymap/layers/0/${k}`]),
    );
  });

  test("ANY(x), as Configurator wraps a code it has no button for, reads as x", () => {
    const result = row(["ANY(KC_A)", "ANY(LCTL(KC_C))", "ANY(LSFT_T(KC_SPC))", "ANY(KC_TRNS)"]);
    expect(found(result)).toEqual([]);
    expect(bindings(result)).toEqual([
      { tap: "A", code: "ANY(KC_A)" },
      { tap: "Ctrl+C", code: "ANY(LCTL(KC_C))" },
      { tap: "Space", hold: "Shift", code: "ANY(LSFT_T(KC_SPC))" },
      { none: true },
    ]);
  });

  test("ANY(x) takes labels by x or by the whole text", () => {
    const result = row(["ANY(KC_LGUI)", "ANY(LGUI(KC_C))", "ANY(KC_B)", "ANY(QK_SECRET)"], {
      labels: { KC_LGUI: "⌘", "ANY(KC_B)": "Beta", QK_SECRET: "Shh" },
    });
    expect(found(result)).toEqual([]);
    expect(taps(bindings(result) as unknown[])).toEqual(["⌘", "⌘+C", "Beta", "Shh"]);
  });

  test("ANY(x) raises what x raises, shown as written when x can't be read", () => {
    const result = row(["ANY(DF(1))", "ANY(QK_UNHEARD_OF)", "ANY()", "ANY(KC_A, KC_B)"]);
    expect(found(result)).toEqual([
      ["warning", "default-layer-unsupported", "/keymap/layers/0/0"],
      ["warning", "unknown-keycode", "/keymap/layers/0/1"],
      ["warning", "unknown-keycode", "/keymap/layers/0/2"],
      ["warning", "unknown-keycode", "/keymap/layers/0/3"],
    ]);
    expect(bindings(result)).toEqual([
      { tap: "DF 1", code: "ANY(DF(1))" },
      { tap: "ANY(QK_UNHEARD_OF)", code: "ANY(QK_UNHEARD_OF)" },
      { tap: "ANY()", code: "ANY()" },
      { tap: "ANY(KC_A, KC_B)", code: "ANY(KC_A, KC_B)" },
    ]);
  });

  test("ANY(x) that can't be read is named in its warning as the Key shows it", () => {
    const result = importQmk(
      { info: infoOf([{ matrix: [0, 0], x: 0, y: 0 }]), keymap: keymapOf(["ANY(((KC_A)))"]) },
      {},
    );
    expect(result.issues.map(({ message }) => message)).toEqual([
      'chavi-viz can\'t name the keycode "ANY(((KC_A)))", so the Key shows it as written.',
    ]);
  });

  test("ANY(x) reads up to 8 wrappers deep; deeper shows as written, read quickly", () => {
    const nest = (depth: number) => "ANY(".repeat(depth) + "KC_A" + ")".repeat(depth);
    const result = row([nest(8), nest(9)]);
    expect(taps(bindings(result) as unknown[])).toEqual(["A", nest(9)]);
    expect(found(result)).toEqual([["warning", "unknown-keycode", "/keymap/layers/0/1"]]);

    // About 1 MB: read in a time that grows with its length, not its square.
    const started = performance.now();
    const deep = importQmk(
      { info: infoOf([{ matrix: [0, 0], x: 0, y: 0 }]), keymap: keymapOf([nest(200_000)]) },
      {},
    );
    expect(performance.now() - started).toBeLessThan(1000);
    expect(found(deep)).toEqual([["warning", "unknown-keycode", "/keymap/layers/0/0"]]);
  });

  describe("a code declared in the keymap's keycodes", () => {
    // QMK's keymap schema: each entry needs its `key`; `label` and `aliases` are optional.
    const keycodes = [
      { key: "QK_SAFE", label: "Safe", aliases: ["SAFE"] },
      { key: "QK_PLAIN" },
      { key: "QK_TWO", aliases: ["TWO", "DOS"] },
    ];

    test("shows its label, else its key, also under its aliases", () => {
      const codes = ["QK_SAFE", "SAFE", "QK_PLAIN", "QK_TWO", "TWO", "DOS", "ANY(SAFE)"];
      const result = row(codes, {}, { keycodes });
      expect(found(result)).toEqual([]);
      expect(bindings(result)).toEqual([
        { tap: "Safe", code: "QK_SAFE" },
        { tap: "Safe", code: "SAFE" },
        { tap: "QK_PLAIN", code: "QK_PLAIN" },
        { tap: "QK_TWO", code: "QK_TWO" },
        { tap: "QK_TWO", code: "TWO" },
        { tap: "QK_TWO", code: "DOS" },
        { tap: "Safe", code: "ANY(SAFE)" },
      ]);
    });

    test("is renamed by labels, as any code is", () => {
      const result = row(["QK_SAFE", "SAFE"], { labels: { SAFE: "S" } }, { keycodes });
      expect(taps(bindings(result) as unknown[])).toEqual(["Safe", "S"]);
    });

    test("is skipped when its entry can't be read, leaving the code unknown", () => {
      const result = row(
        ["QK_A", "QK_B", "QK_C"],
        {},
        {
          keycodes: [5, { label: "No key" }, { key: "QK_C", label: 7, aliases: "C" }],
        },
      );
      expect(found(result)).toEqual([
        ["warning", "unknown-keycode", "/keymap/layers/0/0"],
        ["warning", "unknown-keycode", "/keymap/layers/0/1"],
      ]);
      expect(taps(bindings(result) as unknown[])).toEqual(["QK_A", "QK_B", "QK_C"]);
    });
  });
});

// chavi-viz gives audio, music and MIDI codes no Labels, so each shows as written.
describe("lossy case: Audio, music and MIDI codes", () => {
  const codes = [
    ["AU_TOGG", "QK_AUDIO_ON", "AU_PREV"],
    ["CK_TOGG", "CK_UP", "QK_AUDIO_CLICKY_RESET"],
    ["MU_TOGG", "MU_NEXT", "QK_MUSIC_ON"],
    ["MI_C", "MI_Cs1", "MI_Bb5"],
    ["MI_OCTU", "MI_TRN6", "MI_VL10"],
    ["MI_CH16", "MI_SUST", "QK_MIDI_PITCH_BEND_UP"],
  ];

  test.each(codes)("%s, %s and %s show as written", (...three) => {
    const result = importAndRender(trio, keymapOf(three));
    expect(found(result)).toEqual(
      three.map((_, k) => ["warning", "unknown-keycode", `/keymap/layers/0/${k}`]),
    );
    expect(result.keymap.layers[0]!.bindings).toEqual(three.map((code) => ({ tap: code, code })));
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

  test("split, which counts rows by matrix_pins.rows where `qmk info` leaves matrix_size out, doubled only on a split board, as QMK does", () => {
    // The Lily58 has 5 row pins a side, and QMK doubles them to 10 because
    // its info says split.enabled. Without that, 5 rows cut the board
    // between rows 2 and 3, a quarter of the way through its real rows.
    const { split: _split, ...unsplit } = qmkInfo(lily58Published);
    const result = importQmk({ info: unsplit, keymap: lily58Keymap }, { split: true });
    expect(found(result)[0]).toEqual([
      "error",
      "split-rows-overlap",
      "/info/layouts/LAYOUT/layout/5",
    ]);
    expect(result.issues[0]!.message).toContain("matrix rows 0–2 and 3–4");
  });

  test("split, which stops when the info gives no matrix_size or matrix_pins to count rows by", () => {
    const pair = infoOf([
      { matrix: [0, 0], x: 0, y: 0 },
      { matrix: [1, 0], x: 2, y: 0 },
    ]);
    const result = importQmk({ info: pair, keymap: keymapOf(["KC_A", "KC_B"]) }, { split: true });
    expect(found(result)).toEqual([["error", "split-rows-overlap", "/info/matrix_size"]]);
    expect(result.issues[0]!.message).toBe(
      "The matrix's row count isn't given, so its rows can't part the board into a left and a right Half.",
    );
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
