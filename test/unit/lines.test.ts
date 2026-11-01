// How each Half reads, Line by Line, and numbering a Half with the Lines it
// is read in now: what `chavi lines` prints and writes.
import { describe, expect, test } from "vite-plus/test";

import { validate, type KeyInput, type Layout, type LayoutInput } from "../../src/index.ts";
import { numberHalf, readLines } from "../../src/lines.ts";

/** A hard-case fixture's Layout. */
interface HardCase {
  id: string;
  layout: LayoutInput;
}

const hardCases = Object.values(
  import.meta.glob<HardCase>("../fixtures/hard-cases/*.json", { import: "default", eager: true }),
);

const withoutLines = (layout: LayoutInput): LayoutInput => ({
  ...layout,
  keys: layout.keys.map(({ line: _line, ...key }) => key),
});

/** Each Half's Keys in reading order, by Half. */
const orders = (layout: LayoutInput): Record<string, number[]> =>
  Object.fromEntries(
    readLines(normalised(layout)).map(({ half, lines }) => [
      half,
      lines.flatMap((line) => line.keys),
    ]),
  );

const layoutOf = (keys: KeyInput[]): LayoutInput => ({
  kind: "layout",
  version: 1,
  id: "board",
  keys,
});

/** A Layout as validate normalises it. */
function normalised(layout: LayoutInput): Layout {
  const result = validate(layout);
  if (!result.ok || result.value.kind !== "layout") throw new Error("expected a valid Layout");
  return result.value;
}

describe("readLines", () => {
  test("a one-piece Layout without Lines reads as geometry's rows, top first, left to right", () => {
    const layout = normalised(
      layoutOf([
        { x: 1, y: 1 },
        { x: 0, y: 0 },
        { x: 0, y: 1 },
        { x: 1, y: 0 },
      ]),
    );
    expect(readLines(layout)).toEqual([
      {
        half: "whole",
        lines: [{ keys: [1, 3] }, { keys: [2, 0] }],
        unsure: [],
      },
    ]);
  });

  test("each Half reads on its own, left first: by the Lines it names, gaps kept, or by geometry", () => {
    const layout = normalised(
      layoutOf([
        // The right Half, by geometry: Key 2 sits 0.75 below its row, a close call.
        { x: 5, y: 0, half: "right" },
        { x: 6, y: 0, half: "right" },
        { x: 7, y: 0.75, half: "right" },
        // The left Half, by its Lines, whatever its heights say.
        { x: 1, y: 0, half: "left", line: 4 },
        { x: 0, y: 1, half: "left", line: 1 },
        { x: 0, y: 0, half: "left", line: 4 },
      ]),
    );
    expect(readLines(layout)).toEqual([
      {
        half: "left",
        lines: [
          { line: 1, keys: [4] },
          { line: 4, keys: [5, 3] },
        ],
        unsure: [],
      },
      {
        half: "right",
        lines: [{ keys: [0, 1] }, { keys: [2] }],
        unsure: [2],
      },
    ]);
  });

  test("a row geometry reads out of left-to-right order splits into Lines that keep its order", () => {
    // Keys 0 and 1 turn together by 45°. Geometry reads them in one row with
    // Key 2, in the order they were written; as turned, Key 1 is left of Key 0.
    // One Line reads left to right, so it would put Key 1 first.
    const layout = normalised(
      layoutOf([
        { x: 3.5, y: 2.5, r: 45, rx: 4, ry: 8.175 },
        { x: 3.5, y: 3.5, r: 45, rx: 4, ry: 8.175 },
        { x: 0, y: 4.5 },
      ]),
    );
    expect(readLines(layout)[0]!.lines).toEqual([{ keys: [2, 0] }, { keys: [1] }]);
  });
});

/** The Lines a Layout's Half reads in now. */
function linesOf(layout: LayoutInput, half: string) {
  const found = readLines(normalised(layout)).find((lines) => lines.half === half);
  if (found === undefined) throw new Error(`no ${half} Half`);
  return found;
}

describe("numberHalf", () => {
  test("gives each Key of a Half read by geometry its row's place, from 0, and leaves the rest as written", () => {
    const doc = {
      $schema: "https://example.com/mine.json",
      kind: "layout",
      version: 1,
      id: "board",
      colour: "red",
      keys: [
        { x: 5, y: 0, half: "right", id: "y" },
        { half: "right", x: 6, y: 0, w: 1 },
        { x: 7, y: 0.75, half: "right", glow: true },
        { x: 0, y: 0, half: "left" },
      ],
    };
    const written = JSON.stringify(doc);
    expect(JSON.stringify(numberHalf(doc, linesOf(doc as LayoutInput, "right")))).toBe(
      JSON.stringify({
        $schema: "https://example.com/mine.json",
        kind: "layout",
        version: 1,
        id: "board",
        colour: "red",
        keys: [
          { x: 5, y: 0, half: "right", id: "y", line: 0 },
          { half: "right", x: 6, y: 0, w: 1, line: 0 },
          { x: 7, y: 0.75, half: "right", glow: true, line: 1 },
          { x: 0, y: 0, half: "left" },
        ],
      }),
    );
    expect(JSON.stringify(doc)).toBe(written);
  });

  test("leaves a Half that names its Lines as written", () => {
    const dilemma = hardCases.find((c) => c.id === "dilemma-max")!.layout;
    const doc = dilemma as unknown as Record<string, unknown>;
    expect(numberHalf(doc, linesOf(dilemma, "right"))).toEqual(dilemma);
  });

  test.each(hardCases.map((c) => [c.id, c.layout] as const))(
    "%s: a Half numbered as geometry reads it reads in the same order",
    (_id, layout) => {
      const geometry = withoutLines(layout);
      const before = orders(geometry);
      for (const lines of readLines(normalised(geometry))) {
        const numbered = numberHalf(geometry as unknown as Record<string, unknown>, lines);
        const result = validate(numbered);
        expect(result.ok).toBe(true);
        expect(orders(numbered as unknown as LayoutInput)).toEqual(before);
      }
    },
  );
});
