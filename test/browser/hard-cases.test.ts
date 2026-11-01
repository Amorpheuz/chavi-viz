// The hard-case suite: forty boards whose reading order a person checked
// Key by Key, from a picture of each Half or against QMK's LAYOUT order
// (`rowsFrom`, and `layoutDisagrees` for the Keys where LAYOUT and the
// person part). Each is read with the Lines that person gave it, which must
// read exactly as they do, and by geometry, which misreads the boards
// listed below.
import { describe, expect, test } from "vite-plus/test";

import { render, validate, type KeymapInput, type LayoutInput } from "../../src/index.ts";
import suite from "../fixtures/hard-cases/hard-cases.json" with { type: "json" };

interface HardCase {
  /** A handle for the case, unique in the suite. */
  id: string;
  /** The board, and the option or shape the case is about. */
  name: string;
  /** Where the Layout's geometry comes from. */
  source: string;
  /** Whether the human order was labelled from a picture, or is QMK's LAYOUT order checked by eye. */
  rowsFrom: "picture" | "qmk-layout";
  /** Why the person reads the board as they do, in a line. */
  why: string;
  /** The answer chosen where a person could read a Key either way. */
  pin?: string;
  layout: LayoutInput;
  /** Each list's Keys in the order a person reads them, as indexes into the Layout's Keys. */
  human: Partial<Record<"whole" | "left" | "right", number[]>>;
  /** The Line each Key is read in, in the Layout's Key order. */
  lines: number[];
  /** Keys a person could place in another row, left out when geometry is judged. */
  ambiguous: number[];
  /**
   * Per list, where QMK's LAYOUT order and the person part: Keys LAYOUT puts
   * elsewhere, Keys it has no place for (so the person placed them), and
   * which of the first a person could read either way.
   */
  layoutDisagrees?: Partial<
    Record<
      "whole" | "left" | "right",
      { outOfPlace: number[]; noLayoutPosition: number[]; ambiguousToHumans: number[] }
    >
  >;
}

const cases = suite.entries as HardCase[];

/**
 * Boards geometry misreads, even leaving out the Keys a person could read
 * either way: a staggered column read by its nearest row rather than its
 * place in the column, or a thumb row read into the rows above.
 */
const misreadByGeometry = new Set([
  "kyria-both2u",
  "hillside48",
  "dilemma-max",
  "lunakey-mini",
  "lunakey-mini-qmk",
  "kyria-farleft2u-whole",
  "suika85ergo",
  "elora",
  "cradio",
  "ferris-sweep",
  "q-e",
]);

/** Each list of a Layout's board, by its Half or "whole", with its Keys as indexes in reading order. */
function readOrder(layout: LayoutInput): Record<string, number[]> {
  const keymap: KeymapInput = {
    kind: "keymap",
    version: 1,
    id: "indexes",
    layout: layout.id,
    layers: [{ id: "base", bindings: layout.keys.map((_, k) => String(k)) }],
  };
  document.body.innerHTML = render(layout, keymap);
  return Object.fromEntries(
    [...document.querySelectorAll(".chavi-board > ul")].map((list) => [
      list.getAttribute("data-half") ?? "whole",
      [...list.querySelectorAll(".chavi-tap")].map((tap) => Number(tap.textContent)),
    ]),
  );
}

/** The case's Layout with each Key given the Line the person reads it in. */
const withLines = ({ layout, lines }: HardCase): LayoutInput => ({
  ...layout,
  keys: layout.keys.map((key, k) => ({ ...key, line: lines[k]! })),
});

/**
 * The Layout read with its Keys written in reverse and moved by (dx, dy),
 * each list's order mapped back to the original indexes.
 */
function readMoved(layout: LayoutInput, dx: number, dy: number): Record<string, number[]> {
  const last = layout.keys.length - 1;
  const moved = layout.keys.toReversed().map(({ x, y, rx, ry, ...key }) => ({
    ...key,
    x: x + dx,
    y: y + dy,
    ...(rx === undefined ? {} : { rx: rx + dx }),
    ...(ry === undefined ? {} : { ry: ry + dy }),
  }));
  const orders = readOrder({ ...layout, keys: moved });
  return Object.fromEntries(
    Object.entries(orders).map(([list, order]) => [list, order.map((k) => last - k)]),
  );
}

describe.each(cases)("$name", (hardCase) => {
  const ambiguous = new Set(hardCase.ambiguous);
  const clear = (order: number[] | undefined) => order?.filter((k) => !ambiguous.has(k));

  test("numbered with a person's Lines, reads as they do, with no warning", () => {
    expect(readOrder(withLines(hardCase))).toEqual(hardCase.human);
    expect(validate(withLines(hardCase)).issues).toEqual([]);
  });

  test("numbered, reads the same with its Keys written in reverse and moved", () => {
    expect(readMoved(withLines(hardCase), 2.25, -1.5)).toEqual(hardCase.human);
  });

  test("by geometry, reads the same with its Keys written in reverse and moved", () => {
    expect(readMoved(hardCase.layout, 2.25, -1.5)).toEqual(readOrder(hardCase.layout));
  });

  const misread = misreadByGeometry.has(hardCase.id);
  test(`by geometry, ${misread ? "misreads it, as known" : "reads it as a person does"}`, () => {
    const read = readOrder(hardCase.layout);
    const lists = Object.keys(hardCase.human) as (keyof HardCase["human"])[];
    const agrees = lists.every(
      (list) => JSON.stringify(clear(read[list])) === JSON.stringify(clear(hardCase.human[list])),
    );
    expect(agrees).toBe(!misread);
  });
});
