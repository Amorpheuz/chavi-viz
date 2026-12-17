// Lines from matrix rows: a Half numbered from its matrix rows when they
// check out as its Lines, every Key or none.
import { describe, expect, test } from "vite-plus/test";

import type { BuiltKey } from "../../../src/importers/build.ts";
import { matrixLines, nearestLine } from "../../../src/importers/matrix-lines.ts";
import { builtKey } from "./built-key.ts";

/** A grid row of 1u Keys wired to one matrix row, from column `from`, at a height, with any fields given. */
const row = (
  wired: number,
  y: number,
  cols: number,
  fields: Partial<BuiltKey> = {},
  from = 0,
): BuiltKey[] =>
  Array.from({ length: cols }, (_, c) =>
    builtKey({ x: from + c, y, row: wired, col: from + c, ...fields }),
  );

/** Keys with the third column, wired to column 2, moved down by `by` units: a staggered column. */
const thirdColumnLower = (by: number, keys: BuiltKey[]): BuiltKey[] =>
  keys.map((key) => (key.col === 2 ? { ...key, y: key.y + by } : key));

describe("a Half whose matrix rows read as its Lines", () => {
  test("is numbered by the rows' heights, top first", () => {
    const keys = [...row(0, 0, 4), ...row(1, 1, 4), ...row(2, 2, 4)];
    expect(matrixLines(keys)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2]);
  });

  test("is numbered by height, never by matrix row, so an F-row wired last comes first", () => {
    const keys = [...row(0, 1, 4), ...row(1, 2, 4), ...row(2, 0, 4)];
    expect(matrixLines(keys)).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 0, 0, 0, 0]);
  });

  test("passes with columns staggered alike in every row", () => {
    // The third column sits 0.6 units lower in both rows: a stagger, not a Key from the next row.
    const keys = thirdColumnLower(0.6, [...row(0, 0, 4), ...row(1, 1.7, 4)]);
    expect(matrixLines(keys)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
  });

  test("merges matrix rows that stand side by side", () => {
    // A duplex matrix: each Line is wired as two matrix rows, left and right.
    const keys = [...row(0, 0, 3), ...row(1, 0, 3, {}, 3), ...row(2, 1, 3), ...row(3, 1, 3, {}, 3)];
    expect(matrixLines(keys)).toEqual([0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1]);
  });

  test("merges a Key wired alone into the row it stands beside", () => {
    const keys = [...row(0, 0, 4), ...row(1, 1, 4), builtKey({ x: 4, y: 1.2, row: 2 })];
    expect(matrixLines(keys)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 1]);
  });

  test("splits a matrix row where it holds stacked Keys", () => {
    // Matrix row 2 holds both the bottom row and a thumb row below it.
    const keys = [...row(0, 0, 4), ...row(1, 1, 4), ...row(2, 2, 4), ...row(2, 3, 3, {}, 1)];
    expect(matrixLines(keys)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3]);
  });

  test("gives a tall Key the upper row it spans, whatever row it is wired to", () => {
    // A numpad's + and Enter, each wired to the lower row it spans.
    const keys = [
      ...row(0, 0, 3),
      ...row(1, 1, 3),
      builtKey({ x: 3, y: 0, h: 2, row: 1, col: 3 }),
      ...row(2, 2, 3),
      ...row(3, 3, 3),
      builtKey({ x: 3, y: 2, h: 2, row: 3, col: 3 }),
    ];
    const lines = matrixLines(keys);
    expect(lines[6]).toBe(0);
    expect(lines[13]).toBe(2);
    expect(lines.filter((line) => line === undefined)).toEqual([]);
  });

  test("is numbered Half by Half", () => {
    const left = [...row(0, 0, 3, { half: "left" }), ...row(1, 1, 3, { half: "left" })];
    const right = [...row(2, 1, 3, { half: "right" }, 4), ...row(3, 0, 3, { half: "right" }, 4)];
    expect(matrixLines([...left, ...right])).toEqual([0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0]);
  });
});

describe("a Half whose matrix rows don't read as its Lines gets no Lines", () => {
  test("when a Key is alone in its matrix row", () => {
    const keys = [...row(0, 0, 4), ...row(1, 1, 4), builtKey({ x: 4, y: 2.2, row: 2 })];
    expect(matrixLines(keys)).toEqual(Array(9).fill(undefined));
  });

  test("when a Key is split off on its own from a matrix row", () => {
    // An inner Key wired into the thumb row, as on a Lily58.
    const keys = [
      ...row(0, 0, 4),
      ...row(1, 1, 4),
      ...row(2, 2.5, 3),
      builtKey({ x: 3, y: 1.5, row: 2, col: 3 }),
    ];
    expect(matrixLines(keys)).toEqual(Array(12).fill(undefined));
  });

  test("when a row climbs by a step no other row shares", () => {
    // A Key wired into the row below its own, which climbs 0.6 units to reach it.
    const keys = [...row(0, 0, 4), ...row(1, 1, 4), builtKey({ x: 4, y: 0.4, row: 1, col: 4 })];
    expect(matrixLines(keys)).toEqual(Array(9).fill(undefined));
  });

  test("when a shared step is 0.97 units or more", () => {
    const shaped = (by: number) => thirdColumnLower(by, [...row(0, 0, 4), ...row(1, 2, 4)]);
    expect(matrixLines(shaped(0.97))).toEqual(Array(8).fill(undefined));
    expect(matrixLines(shaped(0.969))).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
  });

  test("when two overlapping rows stand less than 0.5 units apart", () => {
    const keys = [...row(0, 0, 4), ...row(1, 0.45, 4, {}, 0.5)];
    expect(matrixLines(keys)).toEqual(Array(8).fill(undefined));
  });

  test("while the other Half still passes", () => {
    const left = [...row(0, 0, 3, { half: "left" }), ...row(1, 0.4, 3, { half: "left" }, 0.5)];
    const right = [...row(2, 0, 3, { half: "right" }, 5), ...row(3, 1, 3, { half: "right" }, 5)];
    expect(matrixLines([...left, ...right])).toEqual([
      ...Array(6).fill(undefined),
      0,
      0,
      0,
      1,
      1,
      1,
    ]);
  });
});

describe("the Line a tall Key reads in", () => {
  test("is found among 200,000 Lines, as a Half read in LAYOUT order can have a Line per Key", () => {
    // One Key a Line, each 1u lower; the tall Key's centre is level with the
    // gap between the 4th and 5th, so it goes to the upper one.
    const lines = Array.from({ length: 200_000 }, (_, n) => [
      { k: n, x: 500, y: n * 1000 + 500, tall: false },
    ]);
    expect(nearestLine(lines, { k: 200_000, x: 500, y: 4000, tall: true })).toBe(3);
  });
});
