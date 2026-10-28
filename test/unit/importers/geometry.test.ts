import { describe, expect, test } from "vite-plus/test";

import { readGeometry } from "../../../src/importers/geometry.ts";

const at = "/definition/layouts/keymap";
const matrix = { rows: 2, cols: 3 };

/** Each Key as its matrix position, layout option and where it is written. */
const read = (rows: unknown, size = matrix) => {
  const { keys, issues } = readGeometry(rows, at, size);
  return {
    keys: keys.map(({ row, col, option, path }) => ({ row, col, option, path })),
    issues: issues.map(({ severity, code, path }) => [severity, code, path]),
  };
};

describe("read each Key's matrix position and layout option from its legends", () => {
  test("row,col top left and group,option bottom right", () => {
    expect(
      read([
        ["0,0", "0,1\n\n\n2,1"],
        [{ x: 1 }, "1,2"],
      ]),
    ).toEqual({
      keys: [
        { row: 0, col: 0, option: undefined, path: `${at}/0/0` },
        { row: 0, col: 1, option: { group: 2, choice: 1 }, path: `${at}/0/1` },
        { row: 1, col: 2, option: undefined, path: `${at}/1/1` },
      ],
      issues: [],
    });
  });

  test("pairs with spaces or a full-width comma", () => {
    expect(read([["1, 2\n\n\n0，1"]]).keys).toEqual([
      { row: 1, col: 2, option: { group: 0, choice: 1 }, path: `${at}/0/0` },
    ]);
  });

  test("the geometry is KLE's", () => {
    const [key] = readGeometry([[{ r: 15, rx: 2, ry: 1, w: 1.5 }, "0,0"]], at, matrix).keys;
    expect(key).toMatchObject({ x: 2, y: 1, w: 1.5, h: 1, r: 15, rx: 2, ry: 1 });
  });
});

describe("leave out what has no place in the matrix", () => {
  test("a decal", () => {
    expect(read([[{ d: true }, "logo", "0,0"]]).keys).toEqual([
      { row: 0, col: 0, option: undefined, path: `${at}/0/2` },
    ]);
  });

  test("an encoder without a matrix position", () => {
    // Under no centring the centre legend is the tenth line.
    expect(read([["\n\n\n\n\n\n\n\n\ne0", "0,0"]]).keys).toHaveLength(1);
  });

  test("an encoder whose legend KLE's alignment centres", () => {
    // Centred across and down, the first line is the centre legend.
    expect(
      read([
        [{ a: 7 }, "e1"],
        [{ a: 4 }, "0,0"],
      ]).keys,
    ).toHaveLength(1);
  });

  test("but keep an encoder that is also a switch", () => {
    expect(read([["0,1\n\n\n\n\n\n\n\n\ne0"]]).keys).toEqual([
      { row: 0, col: 1, option: undefined, path: `${at}/0/0` },
    ]);
  });
});

describe("report what can't be read as an error, never a throw", () => {
  test("a Key with no matrix position", () => {
    expect(read([["0,0", "\nx"]])).toEqual({
      keys: [{ row: 0, col: 0, option: undefined, path: `${at}/0/0` }],
      issues: [["error", "invalid-value", `${at}/0/1`]],
    });
  });

  test("a Key whose matrix position is centred away from the top left", () => {
    expect(read([[{ a: 5 }, "0,0"]]).issues).toEqual([["error", "invalid-value", `${at}/0/1`]]);
  });

  test.each([["0"], ["0,x"], ["a,1"], ["0,1,2"]])("a matrix position of %j", (legend) => {
    expect(read([[legend]]).issues).toEqual([["error", "invalid-value", `${at}/0/0`]]);
  });

  test("a matrix position outside the matrix", () => {
    expect(read([["2,0", "0,3"]]).issues).toEqual([
      ["error", "invalid-value", `${at}/0/0`],
      ["error", "invalid-value", `${at}/0/1`],
    ]);
  });

  test("a layout option that isn't a pair", () => {
    expect(read([["0,0\n\n\n1"]]).issues).toEqual([["error", "invalid-value", `${at}/0/0`]]);
  });

  test("rotation after a row's first Key, which KLE refuses", () => {
    expect(read([["0,0", { r: 10 }, "0,1"]])).toEqual({
      keys: [],
      issues: [["error", "invalid-kle-row", `${at}/0/1`]],
    });
  });

  test("a row that is neither a list nor first-row metadata", () => {
    expect(read([["0,0"], "0,1"]).issues).toEqual([["error", "invalid-kle-row", `${at}/1`]]);
  });

  test("rows that aren't a list", () => {
    expect(read({ 0: ["0,0"] }).issues).toEqual([["error", "invalid-type", at]]);
  });
});
