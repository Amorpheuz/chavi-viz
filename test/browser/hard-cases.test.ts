// The hard-case suite: forty boards whose reading order a person checked
// Key by Key, from a picture of each Half or against QMK's LAYOUT order
// (`rowsFrom`). Each is read numbered with the Lines that person gave it,
// which must read exactly as they do, and by geometry, which misreads the
// boards listed below. The suite comes from the reading-order investigation
// behind PR #21 and the `line` field.
import { describe, expect, test } from "vite-plus/test";

import { render, validate, type KeymapInput, type LayoutInput } from "../../src/index.ts";
import suite from "../fixtures/hard-cases/hard-cases.json" with { type: "json" };

interface HardCase {
  id: string;
  name: string;
  /** Where the Layout's geometry comes from. */
  source: string;
  /** Whether the human order was labelled from a picture, or is QMK's LAYOUT order checked by eye. */
  rowsFrom: "picture" | "qmk-layout";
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

const numbered = ({ layout, lines }: HardCase): LayoutInput => ({
  ...layout,
  keys: layout.keys.map((key, k) => ({ ...key, line: lines[k]! })),
});

/** The Layout with its Keys written in reverse, and each list's order mapped back to the original indexes. */
function readReversed(layout: LayoutInput): Record<string, number[]> {
  const last = layout.keys.length - 1;
  const orders = readOrder({ ...layout, keys: layout.keys.toReversed() });
  return Object.fromEntries(
    Object.entries(orders).map(([list, order]) => [list, order.map((k) => last - k)]),
  );
}

describe.each(cases)("$name", (hardCase) => {
  const ambiguous = new Set(hardCase.ambiguous);
  const clear = (order: number[] | undefined) => order?.filter((k) => !ambiguous.has(k));

  test("numbered with a person's Lines, reads as they do, with no warning", () => {
    expect(readOrder(numbered(hardCase))).toEqual(hardCase.human);
    expect(validate(numbered(hardCase)).issues).toEqual([]);
  });

  test("numbered, reads the same with its Keys written in reverse", () => {
    expect(readReversed(numbered(hardCase))).toEqual(hardCase.human);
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
