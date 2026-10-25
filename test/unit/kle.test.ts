// chavi-viz's KLE deserializer against an MIT oracle, @kcf-hub/kle-serial,
// which places rotated Keys exactly where KLE's own serial.js does. Only the
// test uses it; the package never does.
import { deserialize as oracle } from "@kcf-hub/kle-serial";
import { describe, expect, test } from "vite-plus/test";

import { deserialize, type KleRow } from "../../src/importers/kle.ts";
import { randomRows } from "../kle-rows.ts";
import city42 from "../fixtures/via/city42.json" with { type: "json" };
import dilemmaMax from "../fixtures/via/dilemma_4x6_4.json" with { type: "json" };
import ensoE from "../fixtures/via/hybrid_enso_e_1_1_0.json" with { type: "json" };
import scylla from "../fixtures/via/scylla.json" with { type: "json" };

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
  test.each([
    ["Hybrid Enso-E: rx without ry, ry without rx keeping r, ±10°", ensoE],
    ["Dilemma Max: rotated split thumbs", dilemmaMax],
    ["City42: eight rotation origins", city42],
    ["Scylla, VIA's own: the cursor reset without rotation", scylla],
  ])("%s", (_, definition) => {
    const { ours, theirs } = placements(definition.layouts.keymap as KleRow[]);
    expect(ours).toEqual(theirs);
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
