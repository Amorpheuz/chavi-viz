// The hard-case suite: forty keyboards whose reading order a person checked
// Key by Key, from a picture of each Half or against QMK's LAYOUT order
// (`rowsFrom`, and `layoutDisagrees` for the Keys where LAYOUT and the
// person part). Each is read with the Lines that person gave it, which must
// read exactly as they do, and by geometry, which misreads the cases
// listed below. Each case is a file of its own, one Key to a line, each Key
// carrying the Line the person reads it in.
import { describe, expect, test } from "vite-plus/test";

import { render, validate, type KeymapInput, type LayoutInput } from "../../src/index.ts";

interface HardCase {
  /** A handle for the case, unique in the suite. */
  id: string;
  /** The keyboard, and the option or shape the case is about. */
  name: string;
  /** Where the Layout's geometry comes from. */
  source: string;
  /** Whether the human order was labelled from a picture, or is QMK's LAYOUT order checked by eye. */
  rowsFrom: "picture" | "qmk-layout";
  /** Why the person reads the Layout as they do, in a line. */
  why: string;
  /** The answer chosen where a person could read a Key either way. */
  pin?: string;
  /** The Layout, each Key given the Line the person reads it in. */
  layout: LayoutInput;
  /** Each list's Keys in the order a person reads them, as indexes into the Layout's Keys. */
  human: Partial<Record<"whole" | "left" | "right", number[]>>;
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

const cases = Object.values(
  import.meta.glob<HardCase>("../fixtures/hard-cases/*.json", { import: "default", eager: true }),
);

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

/** The case's Layout without its Lines, as geometry reads it. */
const withoutLines = ({ layout }: HardCase): LayoutInput => ({
  ...layout,
  keys: layout.keys.map(({ line: _line, ...key }) => key),
});

/**
 * How far each Half is moved, each its own way, in key units: a whole
 * number of thousandths, as reading order works in.
 */
const moves = { whole: [2.25, -1.5], left: [-0.375, 3.125], right: [4.5, -0.875] } as const;

/**
 * The Layout read with its Keys written in reverse and each Half moved by
 * its own {@link moves}, each list's order mapped back to the original
 * indexes.
 */
function readReversedAndMoved(layout: LayoutInput): Record<string, number[]> {
  const last = layout.keys.length - 1;
  const moved = layout.keys.toReversed().map(({ x, y, rx, ry, ...key }) => {
    const [dx, dy] = moves[key.half ?? "whole"];
    return {
      ...key,
      x: x + dx,
      y: y + dy,
      ...(rx === undefined ? {} : { rx: rx + dx }),
      ...(ry === undefined ? {} : { ry: ry + dy }),
    };
  });
  const orders = readOrder({ ...layout, keys: moved });
  return Object.fromEntries(
    Object.entries(orders).map(([list, order]) => [list, order.map((k) => last - k)]),
  );
}

describe.each(cases)("$name", (hardCase) => {
  const ambiguous = new Set(hardCase.ambiguous);
  const clear = (order: number[] | undefined) => order?.filter((k) => !ambiguous.has(k));

  test("with a person's Lines, reads as they do, with no warning", () => {
    expect(readOrder(hardCase.layout)).toEqual(hardCase.human);
    expect(validate(hardCase.layout).issues).toEqual([]);
  });

  test("with Lines, reads the same with its Keys written in reverse and each Half moved", () => {
    expect(readReversedAndMoved(hardCase.layout)).toEqual(hardCase.human);
  });

  test("by geometry, reads the same with its Keys written in reverse and each Half moved", () => {
    const geometry = withoutLines(hardCase);
    expect(readReversedAndMoved(geometry)).toEqual(readOrder(geometry));
  });

  const misread = misreadByGeometry.has(hardCase.id);
  test(`by geometry, ${misread ? "misreads it, as known" : "reads it as a person does"}`, () => {
    const read = readOrder(withoutLines(hardCase));
    const lists = Object.keys(hardCase.human) as (keyof HardCase["human"])[];
    const agrees = lists.every(
      (list) => JSON.stringify(clear(read[list])) === JSON.stringify(clear(hardCase.human[list])),
    );
    expect(agrees).toBe(!misread);
  });
});
