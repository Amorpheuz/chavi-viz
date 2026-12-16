// Lines from LAYOUT order: a Half's Keys, in the order QMK's LAYOUT lists
// them, give the Lines it is read in when that order passes the checks,
// every Key or none. The Redox comes from QMK's published file (GPL, test
// input only) with a keymap written by hand (MIT).
import { describe, expect, test } from "vite-plus/test";

import type { BuiltKey } from "../../../src/importers/build.ts";
import { layoutLines } from "../../../src/importers/layout-lines.ts";
import { importQmk } from "../../../src/importers/qmk.ts";
import { validate, type Layout, type LayoutInput } from "../../../src/index.ts";
import { readLines } from "../../../src/lines.ts";
import { halvesOf } from "../../../src/reading.ts";
import redoxPublished from "../../fixtures/qmk/redox-rev1-base.json" with { type: "json" };
import redoxKeymap from "../../fixtures/saved/redox.keymap.json" with { type: "json" };
import { builtKey } from "./built-key.ts";

/** A row of 1u Keys left to right from column `from`, at a height, with any fields given. */
const row = (y: number, cols: number, fields: Partial<BuiltKey> = {}, from = 0): BuiltKey[] =>
  Array.from({ length: cols }, (_, c) => builtKey({ x: from + c, y, ...fields }));

describe("a Half whose LAYOUT order passes", () => {
  test("gets a Line per Key, a new one wherever the next Key isn't to the right", () => {
    const keys = [...row(0, 4), ...row(1, 4), ...row(2, 3, {}, 1)];
    expect(layoutLines(keys)).toEqual({ ok: true, lines: [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2] });
  });
});

describe("centres are read as the renderer reads them", () => {
  test("a turned Key by its centre as turned", () => {
    // Written at the left, but turned half round to sit at the end of the first row.
    const turned = builtKey({ x: 0, y: 0, r: 180, rx: 2, ry: 0.5 });
    expect(layoutLines([...row(0, 3), turned, ...row(1, 4)])).toEqual({
      ok: true,
      lines: [0, 0, 0, 0, 1, 1, 1, 1],
    });
  });

  test("a Half turned as a whole as it was written", () => {
    // As turned, each row climbs 2.5u across its six Keys.
    const turned = { r: -30, rx: 0, ry: 0 };
    const keys = [...row(0, 6, turned), ...row(1, 6, turned)];
    expect(layoutLines(keys)).toEqual({
      ok: true,
      lines: [...Array(6).fill(0), ...Array(6).fill(1)],
    });
  });
});

describe("a tall Key, 1.5u or more", () => {
  test("is set aside, so a Line listed around it stays one Line", () => {
    // A numpad's +, listed between the 8 and the 9 of the row it starts in.
    const keys = [...row(0, 2), builtKey({ x: 3, y: 0, h: 2 }), builtKey({ x: 2, y: 0 })];
    expect(layoutLines([...keys, ...row(1, 3)])).toEqual({
      ok: true,
      lines: [0, 0, 0, 0, 1, 1, 1],
    });
  });

  test("goes to the Line nearest its centre, ties going to the upper one", () => {
    const between = (y: number) => [...row(0, 3), ...row(1, 3), builtKey({ x: 3, y, h: 2 })];
    expect(layoutLines(between(0))).toEqual({ ok: true, lines: [0, 0, 0, 1, 1, 1, 0] });
    expect(layoutLines(between(0.001))).toEqual({ ok: true, lines: [0, 0, 0, 1, 1, 1, 1] });
  });

  test("is measured to a Line's height at its own x, between the Keys either side", () => {
    // The upper Line falls 1.4u to its last Key, so at the tall Key it sits
    // at 1.2u, nearer the tall Key's centre than the lower Line, though its
    // average height, 0.85u, is further from it than the lower Line is.
    const keys = [
      ...row(0, 3),
      builtKey({ x: 4, y: 1.4 }),
      builtKey({ x: 3, y: 1.05, h: 2 }),
      ...row(2.5, 3),
    ];
    expect(layoutLines(keys)).toEqual({ ok: true, lines: [0, 0, 0, 0, 0, 1, 1, 1] });
  });

  test("leaves a Half of nothing but tall Keys without Lines", () => {
    const keys = row(0, 3, { h: 2 });
    expect(layoutLines(keys)).toEqual({ ok: false, refused: "only-tall" });
  });
});

describe("a Half whose LAYOUT order doesn't pass gets no Lines", () => {
  test("when a Key sits more than 1u above the one before it in its Line", () => {
    const climbing = (by: number) => [...row(0, 3), builtKey({ x: 3, y: -by }), ...row(1, 4)];
    expect(layoutLines(climbing(1.001))).toEqual({ ok: false, refused: "key-climbs" });
    expect(layoutLines(climbing(1))).toEqual({ ok: true, lines: [0, 0, 0, 0, 1, 1, 1, 1] });
  });

  test("when a Line spans more than 2u in height, centre to centre", () => {
    const falling = (to: number) => [
      ...[0, 0.9, 1.8, to].map((y, x) => builtKey({ x, y })),
      ...row(3, 4),
    ];
    expect(layoutLines(falling(2.001))).toEqual({ ok: false, refused: "line-too-tall" });
    expect(layoutLines(falling(2))).toEqual({ ok: true, lines: [0, 0, 0, 0, 1, 1, 1, 1] });
  });

  test("when a Line doesn't sit lower than the one before, by average height", () => {
    // The right-hand Keys listed first, then the left-hand ones at the same height.
    const sideBySide = (by: number) => [...row(0, 3, {}, 4), ...row(by, 3)];
    expect(layoutLines(sideBySide(0))).toEqual({ ok: false, refused: "line-not-lower" });
    expect(layoutLines(sideBySide(-0.5))).toEqual({ ok: false, refused: "line-not-lower" });
    expect(layoutLines(sideBySide(0.001))).toEqual({ ok: true, lines: [0, 0, 0, 1, 1, 1] });
  });

  test("when two Keys of a Line make a column, as validation would warn", () => {
    // The third Key falls 0.9u, as a stagger may, but stands only 0.3u right of the second.
    const keys = [...row(0, 2), builtKey({ x: 1.3, y: 0.9 }), ...row(2, 3)];
    expect(layoutLines(keys)).toEqual({ ok: false, refused: "column-in-line" });
  });

  test("when a tall Key leaves a Line out of order, as validation would warn", () => {
    // The upper Line ends below the lower one, so a tall Key far below it,
    // past both their ends, is nearer the upper Line and pulls it down.
    const keys = [
      builtKey({ x: 0, y: 0 }),
      builtKey({ x: 5, y: 2 }),
      ...row(1.5, 2),
      builtKey({ x: 7, y: 20, h: 2 }),
    ];
    expect(layoutLines(keys)).toEqual({ ok: false, refused: "lines-out-of-order" });
  });
});

/** A hard-case fixture: a Layout whose Keys a person put in reading order, Half by Half. */
interface HardCase {
  id: string;
  layout: LayoutInput;
  human: Record<string, number[]>;
}

const hardCases = import.meta.glob<HardCase>("../../fixtures/hard-cases/*.json", {
  import: "default",
  eager: true,
});

/**
 * The hard cases whose geometry is QMK's own, each Key listed in its
 * LAYOUT order, and whose reading order a person checked against it.
 */
const fromQmk = [
  "cradio",
  "dinkey32",
  "elora",
  "ferris-qmk",
  "hillside48",
  "kbd75",
  "lunakey-mini-qmk",
  "sinc",
  "suika85ergo-qmk",
].map((id) => hardCases[`../../fixtures/hard-cases/${id}.json`]!);

describe.each(fromQmk)("the hard case $id, read in LAYOUT order", ({ layout, human }) => {
  test("reads each Half as the person does", () => {
    const result = validate({ ...layout, keys: layout.keys.map(({ line: _line, ...key }) => key) });
    if (!result.ok || result.value.kind !== "layout") throw new Error("expected a valid Layout");
    const keys = [...result.value.keys];
    for (const { members } of halvesOf(keys)) {
      const half = layoutLines(members.map((k) => keys[k]!));
      expect(half).toMatchObject({ ok: true });
      if (!half.ok) continue;
      members.forEach((k, place) => (keys[k] = { ...keys[k]!, line: half.lines[place]! }));
    }
    const read = readLines({ ...result.value, keys } satisfies Layout);
    expect(
      Object.fromEntries(read.map(({ half, lines }) => [half, lines.flatMap((line) => line.keys)])),
    ).toEqual(human);
  });
});

describe("the Redox, whose Halves the rule judges apart", () => {
  test("passes its left Half and refuses its right, whose outer thumb is listed below the row after it", () => {
    // Imported from QMK's published file and keymap, then judged again
    // without the Lines the import wrote, so the refusal can be named.
    const result = importQmk({ info: redoxPublished, keymap: redoxKeymap });
    if (!result.ok) throw new Error(`import failed: ${JSON.stringify(result.issues)}`);
    const valid = validate(result.layout);
    if (!valid.ok || valid.value.kind !== "layout") throw new Error("expected a valid Layout");
    const keys = valid.value.keys.map(({ line: _line, ...key }) => key);
    const verdicts = halvesOf(keys).map(({ half, members }) => {
      const verdict = layoutLines(members.map((k) => keys[k]!));
      return [half, verdict.ok || verdict.refused];
    });
    expect(verdicts).toEqual([
      ["left", true],
      ["right", "key-climbs"],
    ]);
  });
});
