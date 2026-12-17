import { describe, expect, test } from "vite-plus/test";

import type { BuiltKey } from "../../../src/importers/build.ts";
import { splitHalves } from "../../../src/importers/halves.ts";
import { builtKey } from "./built-key.ts";

/** A 1u Key wired to `row`, `col`, at `x`, `y`, with any other geometry given. */
const key = (row: number, col: number, x: number, y: number, more: Partial<BuiltKey> = {}) =>
  builtKey({ x, y, row, col, path: `/definition/layouts/keymap/${row}/${col}`, ...more });

const matrix = { rows: 4, cols: 2 };
const rowsPath = "/definition/matrix/rows";
const halves = (keys: BuiltKey[]) =>
  splitHalves(keys, matrix, rowsPath).keys.map(({ half }) => half);
const errors = (keys: BuiltKey[]) =>
  splitHalves(keys, matrix, rowsPath).issues.map(({ severity, code, path }) => [
    severity,
    code,
    path,
  ]);

describe("split a board by matrix row", () => {
  test("the first half of the rows is left and the rest right, in the order given", () => {
    const keys = [key(0, 0, 0, 0), key(2, 0, 4, 0), key(1, 1, 1, 1), key(3, 1, 3, 1)];
    expect(halves(keys)).toEqual(["left", "right", "left", "right"]);
    expect(errors(keys)).toEqual([]);
  });

  test("whatever the order of the columns on the right", () => {
    const keys = [key(0, 0, 0, 0), key(0, 1, 1, 0), key(2, 0, 4, 0), key(2, 1, 3, 0)];
    expect(halves(keys)).toEqual(["left", "left", "right", "right"]);
  });

  test("with Halves that touch, and no gap between them", () => {
    expect(halves([key(0, 0, 0, 0), key(2, 0, 1, 0)])).toEqual(["left", "right"]);
  });

  test("with Halves that overlap by no more than a millionth of a key unit", () => {
    expect(halves([key(0, 0, 0.000001, 0), key(2, 0, 1, 0)])).toEqual(["left", "right"]);
  });

  test("with an odd number of rows, the middle one left", () => {
    const keys = [key(0, 0, 0, 0), key(1, 0, 0, 1), key(2, 0, 0, 2), key(3, 0, 3, 0)];
    expect(splitHalves(keys, { rows: 5, cols: 1 }, rowsPath).keys.map(({ half }) => half)).toEqual([
      "left",
      "left",
      "left",
      "right",
    ]);
  });

  test("keeping everything else about each Key", () => {
    const left = key(0, 0, 0, 0, { w: 1.5 });
    const right = key(2, 0, 2, 0);
    expect(splitHalves([left, right], matrix, rowsPath).keys).toEqual([
      { ...left, half: "left" },
      { ...right, half: "right" },
    ]);
  });
});

describe("rows that don't separate left from right", () => {
  test("give no Halves and an error at the left Key reaching furthest right", () => {
    const keys = [key(0, 0, 0, 0), key(1, 0, 2.5, 0), key(2, 0, 3, 1), key(3, 0, 2, 1)];
    expect(halves(keys)).toEqual([undefined, undefined, undefined, undefined]);
    expect(errors(keys)).toEqual([
      ["error", "split-rows-overlap", "/definition/layouts/keymap/1/0"],
    ]);
    expect(splitHalves(keys, matrix, rowsPath).issues[0]!.message).toContain("3,0");
  });

  test("give an error once they overlap by more than a millionth of a key unit", () => {
    expect(errors([key(0, 0, 0.00001, 0), key(2, 0, 1, 0)])).toEqual([
      ["error", "split-rows-overlap", "/definition/layouts/keymap/0/0"],
    ]);
  });

  test("give no Halves and an error at the matrix's rows when one side holds no Keys", () => {
    const keys = [key(0, 0, 0, 0), key(1, 0, 1, 0)];
    expect(halves(keys)).toEqual([undefined, undefined]);
    expect(errors(keys)).toEqual([["error", "split-rows-overlap", "/definition/matrix/rows"]]);
    expect(splitHalves(keys, matrix, rowsPath).issues[0]!.message).toBe(
      "Every Key is wired to the first of matrix rows 0–1 and 2–3, so they don't part the board into a left and a right Half.",
    );
    expect(errors([key(2, 0, 0, 0)])).toEqual([
      ["error", "split-rows-overlap", "/definition/matrix/rows"],
    ]);
  });

  test("judged by each Key's outline once turned", () => {
    // Turned 45° about its top-left corner, a 1u Key reaches only 0.71 units
    // right, so it clears a Key starting 1 unit along it. Turned -45°, its
    // bottom-right corner reaches 1.41 units right.
    const right = key(2, 0, 1, 2);
    expect(halves([key(0, 0, 0, 0, { r: 45 }), right])).toEqual(["left", "right"]);
    expect(errors([key(0, 0, 0, 0, { r: -45 }), right])).toEqual([
      ["error", "split-rows-overlap", "/definition/layouts/keymap/0/0"],
    ]);
  });

  test("judged by both rectangles of a Key with two", () => {
    // An ISO Enter shape whose lower rectangle reaches a unit further right.
    const enter = key(0, 0, 0, 0, { w: 1, h: 2, x2: 0, y2: 0, w2: 2, h2: 1 });
    expect(errors([enter, key(2, 0, 1.5, 0)])).toEqual([
      ["error", "split-rows-overlap", "/definition/layouts/keymap/0/0"],
    ]);
  });
});
