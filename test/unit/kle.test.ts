// chavi-viz's KLE deserializer against an MIT oracle, @kcf-hub/kle-serial,
// which places rotated Keys exactly where KLE's own serial.js does. Only the
// test uses it; the package never does.
/// <reference types="vite-plus/client" />
import { deserialize as oracle } from "@kcf-hub/kle-serial";
import { describe, expect, test } from "vite-plus/test";

import { deserialize, type KleRow } from "../../src/importers/kle.ts";
import { randomRows } from "../kle-rows.ts";

/** A VIA definition, as far as this test reads it. */
interface Definition {
  layouts: { keymap: KleRow[] };
}

// Every VIA fixture, so one added later is compared too.
const fixtures = Object.fromEntries(
  Object.entries(
    import.meta.glob<Definition>("../fixtures/via/*.json", { eager: true, import: "default" }),
  ).map(([path, definition]) => [path.slice(path.lastIndexOf("/") + 1), definition]),
);

/** What each fixture is here for, by file name. A fixture with no line is still compared. */
const exercises: Record<string, string> = {
  "hybrid_enso_e_1_1_0.json": "rx without ry, ry without rx keeping r, ±10°",
  "dilemma_4x6_4.json": "rotated split thumbs",
  "city42.json": "eight rotation origins",
  "scylla.json": "the cursor reset without rotation",
};

/**
 * Where each Key sits, its shape and how it turns, as chavi-viz places it
 * and as the oracle does.
 */
function placements(rows: KleRow[]): { ours: object[]; theirs: object[] } {
  return {
    ours: deserialize(rows).map(({ x, y, w, h, x2, y2, w2, h2, r, rx, ry }) => ({
      x,
      y,
      w,
      h,
      x2,
      y2,
      w2,
      h2,
      r,
      rx,
      ry,
    })),
    theirs: oracle(rows).keys.map((key) => ({
      x: key.x,
      y: key.y,
      w: key.width,
      h: key.height,
      x2: key.x2,
      y2: key.y2,
      w2: key.width2,
      h2: key.height2,
      r: key.rotation_angle,
      rx: key.rotation_x,
      ry: key.rotation_y,
    })),
  };
}

describe("place Keys where KLE does", () => {
  const named = Object.entries(fixtures).map(
    ([file, definition]) =>
      [exercises[file] === undefined ? file : `${file}: ${exercises[file]}`, definition] as const,
  );
  test.each(named)("%s", (_, definition) => {
    const { ours, theirs } = placements(definition.layouts.keymap);
    expect(ours).toEqual(theirs);
  });

  test("each fixture described here is in the folder", () => {
    expect(Object.keys(fixtures)).toEqual(expect.arrayContaining(Object.keys(exercises)));
  });
});

// Every seed is a fresh layout; a failure names its seed, and randomRows
// rebuilds that layout to read.
test("place random rotated rows where KLE does", () => {
  for (let seed = 1; seed <= 1000; seed++) {
    const { ours, theirs } = placements(randomRows(seed));
    expect(ours, `seed ${seed}`).toEqual(theirs);
  }
});

describe("refuse what KLE refuses", () => {
  test.each([
    ["rotation after a row's first Key", [["a", { r: 10 }, "b"]]],
    ["metadata after the first row", [["a"], { name: "late" }]],
    ["a row that is neither a list nor metadata", [["a"], "b"]],
    ["a first row that is text", ["Pair", ["a"]]],
    ["a first row that is null", [null, ["a"]]],
  ])("%s", (_, rows) => {
    expect(() => oracle(rows)).toThrow();
    expect(() => deserialize(rows)).toThrow();
  });

  test("metadata as the first row is skipped", () => {
    expect(deserialize([{ name: "Pair" }, ["a", "b"]]).map(({ text }) => text)).toEqual(["a", "b"]);
  });
});

// KLE reads any item in a row that isn't a Key as an object of changes, so
// one with none of the fields changes nothing.
test("ignore items in a row that are neither Keys nor changes, as KLE does", () => {
  const { ours, theirs } = placements([
    ["a", 7, "b", true],
    [["c"], "d"],
  ] as KleRow[]);
  expect(ours).toHaveLength(3);
  expect(ours).toEqual(theirs);
});

// KLE reads an explicit null as a field left out.
describe("read null as unset, as KLE does", () => {
  test.each([
    [
      "rx: null in a later row",
      [
        [{ r: 10, rx: 1, ry: 1 }, "a"],
        [{ rx: null }, "b"],
      ],
    ],
    ["r: null", [[{ r: null }, "a"]]],
    ["rx: null after a row's first Key", [["a", { rx: null }, "b"]]],
  ])("%s", (_, rows) => {
    const { ours, theirs } = placements(rows as KleRow[]);
    expect(ours).toEqual(theirs);
  });
});
