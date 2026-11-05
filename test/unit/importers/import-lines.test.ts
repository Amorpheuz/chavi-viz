// Importing writes Lines for a Half whose matrix rows read as its Lines,
// and none for any other: VIA's own definitions (GPL, test input only), and
// a Cradio-like board made here from the Cradio's geometry.
import { describe, expect, test } from "vite-plus/test";

import { importVia, type ViaOptions } from "../../../src/importers/via.ts";
import { readLines } from "../../../src/lines.ts";
import { validate } from "../../../src/index.ts";
import type { Layout, TapHoldBinding } from "../../../src/types.ts";
import charybdis from "../../fixtures/via/charybdis_4x6.json" with { type: "json" };
import dilemma from "../../fixtures/via/dilemma_4x6_4.json" with { type: "json" };
import ergodox from "../../fixtures/via/ergodox_ez.json" with { type: "json" };
import iris from "../../fixtures/via/iris-rev6.json" with { type: "json" };
import kbd75 from "../../fixtures/via/kbd75hs.json" with { type: "json" };
import kyria from "../../fixtures/via/kyria.json" with { type: "json" };
import lily58 from "../../fixtures/via/lily58.json" with { type: "json" };
import lunakey from "../../fixtures/via/lunakey-mini.json" with { type: "json" };
import numpad from "../../fixtures/via/numpad.json" with { type: "json" };
import sinc from "../../fixtures/via/sinc-rev3.json" with { type: "json" };
import sofle from "../../fixtures/via/keyhive_sofle_rgb.json" with { type: "json" };

interface Definition {
  matrix: { rows: number; cols: number };
}

/**
 * Imports a board whose one saved Layer names each Key by its matrix
 * position, as `row,col`, and returns each Half's Lines as those
 * positions: `line: keys…`, the line `-` where geometry reads the Half.
 */
function lines(definition: Definition, options: ViaOptions = {}): Record<string, string[]> {
  const { rows, cols } = definition.matrix;
  const layer = Array.from(
    { length: rows * cols },
    (_, i) => `${Math.floor(i / cols)},${i % cols}`,
  );
  const result = importVia({ definition, keymap: { layers: [layer] } }, options);
  if (!result.ok) throw new Error(`import failed: ${JSON.stringify(result.issues)}`);
  const layout = validate(result.layout);
  if (!layout.ok) throw new Error(`invalid Layout: ${JSON.stringify(layout.issues)}`);
  const bindings = result.keymap.layers[0]!.bindings as TapHoldBinding[];
  return Object.fromEntries(
    readLines(layout.value as Layout).map(({ half, lines }) => [
      half,
      lines.map(
        ({ line, keys }) =>
          `${line ?? "-"}: ${keys.map((k) => bindings[k]!.tap as string).join(" ")}`,
      ),
    ]),
  );
}

/** Whether every Key of each Half has a Line, by Half. */
function numbered(definition: Definition, options: ViaOptions = {}): Record<string, boolean> {
  return Object.fromEntries(
    Object.entries(lines(definition, options)).map(([half, read]) => [
      half,
      read.every((line) => !line.startsWith("-")),
    ]),
  );
}

/**
 * A Cradio-like split board: three rows of five Keys a side, each column
 * staggered as the Cradio's are (its pinky column 0.96 units below its
 * ring finger), and two thumb Keys a side, wired as the Cradio is.
 */
function cradioLike(): Definition & { name: string; layouts: { keymap: unknown[] } } {
  const stagger = [1.27, 0.31, 0, 0.28, 0.42];
  const keys: [x: number, y: number, wired: string][] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 5; col++) {
      keys.push([col, row + stagger[col]!, `${row},${col}`]);
      keys.push([12 - col, row + stagger[col]!, `${row + 4},${col}`]);
    }
  }
  keys.push([4, 3.9, "3,0"], [5, 3.7, "3,1"], [7, 3.7, "7,0"], [8, 3.9, "7,1"]);
  return {
    name: "Cradio-like",
    matrix: { rows: 8, cols: 5 },
    // Each Key a KLE row of its own, placed by moving the cursor to it.
    layouts: { keymap: keys.map(([x, y, wired]) => [{ rx: x, ry: y }, wired]) },
  };
}

describe("a board whose matrix rows read as its Lines imports numbered", () => {
  test("the Lunakey Mini, read in human order", () => {
    expect(lines(lunakey, { split: true })).toEqual({
      left: [
        "0: 0,0 0,1 0,2 0,3 0,4 0,5",
        "1: 1,0 1,1 1,2 1,3 1,4 1,5",
        "2: 2,0 2,1 2,2 2,3 2,4 2,5",
        "3: 3,2 3,3 3,4 3,5",
      ],
      right: [
        "0: 4,5 4,4 4,3 4,2 4,1 4,0",
        "1: 5,5 5,4 5,3 5,2 5,1 5,0",
        "2: 6,5 6,4 6,3 6,2 6,1 6,0",
        "3: 7,5 7,4 7,3 7,2",
      ],
    });
  });

  test("a Cradio-like board, its 0.96-unit stagger shared by every row", () => {
    expect(lines(cradioLike(), { split: true })).toEqual({
      left: [
        "0: 0,0 0,1 0,2 0,3 0,4",
        "1: 1,0 1,1 1,2 1,3 1,4",
        "2: 2,0 2,1 2,2 2,3 2,4",
        "3: 3,0 3,1",
      ],
      right: [
        "0: 4,4 4,3 4,2 4,1 4,0",
        "1: 5,4 5,3 5,2 5,1 5,0",
        "2: 6,4 6,3 6,2 6,1 6,0",
        "3: 7,0 7,1",
      ],
    });
  });

  test("the Keebio Sinc, whose F-row is wired last, numbered first", () => {
    const read = lines(sinc, { split: true });
    expect(read.left![0]).toBe("0: 5,0 5,2 5,3 5,4 5,5 5,6 5,7 5,8");
    expect(read.right![0]).toBe("0: 11,1 11,2 11,3 11,4 11,5 11,6 11,7 11,8");
    expect(numbered(sinc, { split: true })).toEqual({ left: true, right: true });
  });

  test("a numpad, whose + and Enter take the upper row they span", () => {
    expect(lines(numpad)).toEqual({
      whole: [
        "0: 0,0 0,1 0,2 0,3",
        "1: 1,0 1,1 1,2 6,3",
        "2: 2,0 2,1 2,2 3,3",
        "3: 3,0 3,1 3,2",
        "4: 4,0 4,1 4,2 5,3",
        "5: 5,0 5,2",
      ],
    });
  });
});

describe("a board whose matrix rows don't read as its Lines imports without Lines", () => {
  test.each([
    ["the Lily58", lily58, { split: true }, { left: false, right: false }],
    ["the Sofle RGB", sofle, { split: true }, { left: false, right: false }],
    // Its matrix rows don't part it into Halves, so it imports in one piece.
    ["the Kyria", kyria, {}, { whole: false }],
    ["the ErgoDox EZ", ergodox, { split: true }, { left: false, right: false }],
    ["the KBD75 hs", kbd75, {}, { whole: false }],
    ["the Iris", iris, { split: true }, { left: false, right: false }],
  ] as const)("%s", (_, definition, options, expected) => {
    expect(numbered(definition, options)).toEqual(expected);
  });

  test("the Charybdis 4x6's right Half, whose lower thumb is alone in its row", () => {
    expect(numbered(charybdis, { split: true })).toEqual({ left: true, right: false });
  });

  // Raised 0.01, the lower thumb row would pass a span check of "under one
  // unit" with interleaved thumbs; it still stands alone in its matrix row.
  test("the Charybdis 4x6's right Half, still, with its lower thumbs raised 0.01", () => {
    const keymap = structuredClone(charybdis.layouts.keymap) as unknown[][];
    keymap[keymap.length - 1]!.unshift({ y: -0.01 });
    const raised = { ...charybdis, layouts: { ...charybdis.layouts, keymap } };
    expect(numbered(raised, { split: true })).toEqual({ left: true, right: false });
  });

  test("the Dilemma Max's right Half, because of its thumb fan", () => {
    expect(numbered(dilemma, { split: true }).right).toBe(false);
  });
});
