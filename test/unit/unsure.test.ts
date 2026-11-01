// reading-order-unsure: validate's warning on a Half whose geometry reads it
// as a close call. Each threshold edge is pinned here by a board that sits on
// it, so that a change to any check shows up as a changed verdict or a
// changed set of named Keys.
import { describe, expect, test } from "vite-plus/test";

import {
  render,
  validate,
  type Issue,
  type KeyInput,
  type KeymapInput,
  type LayoutInput,
} from "../../src/index.ts";
import { closeCall, halvesOf } from "../../src/reading.ts";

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

/** A hard case's Layout without its Lines, as geometry reads it. */
function geometryOf(id: string): LayoutInput {
  const hardCase = hardCases.find((c) => c.id === id);
  if (hardCase === undefined) throw new Error(`no hard case ${id}`);
  return withoutLines(hardCase.layout);
}

const layoutOf = (keys: KeyInput[]): LayoutInput => ({
  kind: "layout",
  version: 1,
  id: "board",
  keys,
});

/** The reading-order-unsure warnings validate raises on a Layout. */
const unsure = (layout: LayoutInput): Issue[] =>
  validate(layout).issues.filter((issue) => issue.code === "reading-order-unsure");

/**
 * Each list's close call, by its Half or "whole": the Keys it names in
 * reading order, and why, or "quiet".
 */
function calls(layout: LayoutInput): Record<string, { keys: number[]; why: string[] } | "quiet"> {
  const result = validate(layout);
  if (!result.ok || result.value.kind !== "layout") throw new Error("expected a valid Layout");
  const { keys } = result.value;
  return Object.fromEntries(
    halvesOf(keys).map(({ half, members }) => {
      const call = closeCall(keys, members);
      const verdict =
        call === undefined
          ? ("quiet" as const)
          : { keys: call.keys, why: call.doubts.map((doubt) => doubt.kind) };
      return [half ?? "whole", verdict];
    }),
  );
}

/** The indexes 0 to n - 1 in an order set by `seed`: a seeded Fisher-Yates shuffle. */
function shuffled(n: number, seed: number): number[] {
  let state = seed;
  // mulberry32, so every run shuffles the same way.
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const order = Array.from({ length: n }, (_, k) => k);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/** Rows of 1u Keys from (dx, dy), `width` across and `height` down, each with `fields`. */
const grid = (width: number, height: number, fields: Partial<KeyInput> = {}, dx = 0, dy = 0) =>
  Array.from({ length: height }, (_, r) =>
    Array.from({ length: width }, (_, c): KeyInput => ({ x: dx + c, y: dy + r, ...fields })),
  ).flat();

/** A column of `n` 1u Keys at x, from y down. */
const column = (x: number, y: number, n: number): KeyInput[] =>
  Array.from({ length: n }, (_, i) => ({ x, y: y + i }));

/** A row of Keys at height y from x0: a positive number is a Key that wide, a negative one a gap. */
function row(y: number, x0: number, widths: number[]): KeyInput[] {
  let x = x0;
  return widths.flatMap((w) => {
    if (w < 0) {
      x -= w;
      return [];
    }
    const key: KeyInput = w === 1 ? { x, y } : { x, y, w };
    x += w;
    return [key];
  });
}

const ones = (n: number): number[] => Array.from({ length: n }, () => 1);

/**
 * A row-staggered board like the Wraith (a 75%), written for this test: an F-row, a
 * number row with a 2u Backspace, and a column of navigation Keys on the
 * right. Its row staggers line some Keys up a whole row apart, in "columns"
 * that stray a quarter unit across.
 */
const rowStaggered75 = [
  ...row(0, 0, [1, -0.25, ...ones(4), -0.25, ...ones(4), -0.25, ...ones(4), -0.25, 1]),
  ...row(1, 0, [...ones(13), 2, 1]),
  ...row(2, 0, [1.5, ...ones(12), 1.5, 1]),
  ...row(3, 0, [1.75, ...ones(11), 2.25, 1]),
  ...row(4, 0, [2.25, ...ones(10), 1.75, -0.25, 1, 1]),
  ...row(5, 0, [1.5, -0.75, 1.5, 7, 1.5, -0.75, 1, 1, 1]),
];

/** Keys at height y, each at `x` or `[x, w]`. */
const at = (y: number, xs: (number | [number, number])[]): KeyInput[] =>
  xs.map((x) => (Array.isArray(x) ? { x: x[0], y, w: x[1] } : { x, y }));

/**
 * An Alice-style board drawn flat, as QMK draws one, written for this test:
 * each hand's rows step in, so its "columns" stray a quarter unit or more
 * across.
 */
const aliceStyle = [
  ...at(0, [0.5, 1.75, 2.75, 3.75, 4.75, 5.75, 6.75, 7.75, 9.25, 10.25, 11.25, 12.25, 13.25]),
  ...at(0, [14.25, [15.25, 2]]),
  ...at(1, [0.25, [1.5, 1.5], 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15, [16, 1.5]]),
  ...at(2, [0, [1.25, 1.75], 3, 4, 5, 6, 7, 9.5, 10.5, 11.5, 12.5, 13.5, 14.5, [15.5, 2.25]]),
  ...at(3, [[1, 2.25], 3.25, 4.25, 5.25, 6.25, 7.25, 9.75, 10.75, 11.75, 12.75, 13.75, 14.75]),
  ...at(3, [15.75, [16.75, 1.25]]),
  ...at(4, [
    [1, 1.25],
    [2.25, 1.25],
    [4.75, 1.25],
    [6, 2.25],
    [9.75, 2.75],
    [12.5, 1.25],
  ]),
  ...at(4, [14.75, 15.75, 16.75]),
];

describe("reading-order-unsure", () => {
  test("names the Half, the Keys by index, the reason and the fix, at the first Key", () => {
    expect(unsure(geometryOf("cradio"))).toEqual([
      {
        severity: "warning",
        code: "reading-order-unsure",
        path: "/keys/1",
        message:
          "The left Half's reading order is a close call: Keys 1, 0, 11, 10, 21 and 20 could read in other rows, and their positions alone can't settle it, since the columns at x 0.5 and x 1.5 are staggered 0.96 units against each other, so their Keys could pair up by height or by place in the column. Give the left Half's Keys a `line` to fix the order.",
      },
      {
        severity: "warning",
        code: "reading-order-unsure",
        path: "/keys/8",
        message:
          "The right Half's reading order is a close call: Keys 8, 18, 9, 28, 19 and 29 could read in other rows, and their positions alone can't settle it, since the columns at x 11.5 and x 12.5 are staggered 0.96 units against each other, so their Keys could pair up by height or by place in the column. Give the right Half's Keys a `line` to fix the order.",
      },
    ]);
  });

  test("gives each reason, naming its Keys when they are not all the Keys named", () => {
    const [right] = unsure(geometryOf("elora")).slice(1);
    expect(right?.message).toBe(
      "The right Half's reading order is a close call: Keys 7, 11, 12, 13, 8, 9, 10, 35, 26, 27, 40, 41, 56 and 57 could read in other rows, and their positions alone can't settle it, since Keys 11, 12, 13, 26, 27, 40, 41, 56 and 57 read in other rows if a tie between two rows went to the lower; Keys 8, 9, 10 and 35 read in other rows if a column's shared stagger counted 0.5 or 1.5 times as much, or not at all; two rows sit 0 units apart, so either could be read first. Give the right Half's Keys a `line` to fix the order.",
    );
  });

  test("a one-piece Layout is told to give every Key a Line", () => {
    expect(unsure(layoutOf([...grid(3, 1), { x: 3, y: 0.75 }]))).toEqual([
      {
        severity: "warning",
        code: "reading-order-unsure",
        path: "/keys/3",
        message:
          "The Layout's reading order is a close call: Key 3 could read in another row, and its position alone can't settle it, since it sits exactly 0.75 units from the nearest row, where a new row starts. Give every Key a `line` to fix the order.",
      },
    ]);
  });

  test("never fires on a numbered Half", () => {
    const cradio = hardCases.find((c) => c.id === "cradio")!.layout;
    expect(unsure(cradio)).toEqual([]);
    // Numbering only the left Half leaves the right one warned.
    const leftNumbered = {
      ...cradio,
      keys: cradio.keys.map(({ line, ...key }) =>
        key.half === "left" && line !== undefined ? { ...key, line } : key,
      ),
    };
    expect(unsure(leftNumbered).map((issue) => issue.path)).toEqual(["/keys/8"]);
  });

  test("is never an error and never fails render", () => {
    const layout = geometryOf("cradio");
    const result = validate(layout);
    expect(result.ok).toBe(true);
    expect(result.issues.every((issue) => issue.severity === "warning")).toBe(true);
    const keymap: KeymapInput = {
      kind: "keymap",
      version: 1,
      id: "m",
      layout: layout.id,
      layers: [{ id: "base", bindings: layout.keys.map((_, k) => String(k)) }],
    };
    expect(() => render(layout, keymap)).not.toThrow();
  });

  test.each(hardCases.map(({ id }) => id))(
    "%s: the same verdict and Keys with its Keys shuffled, three ways",
    (id) => {
      const layout = geometryOf(id);
      for (const seed of [1, 2, 3]) {
        const order = shuffled(layout.keys.length, seed);
        const keys = order.map((k) => layout.keys[k]!);
        const back = (verdict: ReturnType<typeof calls>[string]) =>
          verdict === "quiet" ? verdict : { ...verdict, keys: verdict.keys.map((k) => order[k]!) };
        const read = Object.fromEntries(
          Object.entries(calls({ ...layout, keys })).map(([list, v]) => [list, back(v)]),
        );
        expect(read).toEqual(calls(layout));
      }
    },
  );

  test.each(hardCases.map(({ id }) => id))(
    "%s: the same verdict and Keys with its Keys written in reverse and moved",
    (id) => {
      const layout = geometryOf(id);
      const last = layout.keys.length - 1;
      const moved = layout.keys.toReversed().map(({ x, y, rx, ry, ...key }) => ({
        ...key,
        x: x + 3.125,
        y: y - 1.375,
        ...(rx === undefined ? {} : { rx: rx + 3.125 }),
        ...(ry === undefined ? {} : { ry: ry - 1.375 }),
      }));
      const back = (verdict: ReturnType<typeof calls>[string]) =>
        verdict === "quiet" ? verdict : { ...verdict, keys: verdict.keys.map((k) => last - k) };
      const reversed = Object.fromEntries(
        Object.entries(calls({ ...layout, keys: moved })).map(([list, v]) => [list, back(v)]),
      );
      expect(reversed).toEqual(calls(layout));
    },
  );
});

describe("contract: the boards that pin each threshold edge", () => {
  test("Cradio: a pinky column 0.96 lower splits a rank", () => {
    expect(calls(geometryOf("cradio"))).toEqual({
      left: { keys: [1, 0, 11, 10, 21, 20], why: ["rank-split"] },
      right: { keys: [8, 18, 9, 28, 19, 29], why: ["rank-split"] },
    });
  });

  test("Hillside 48: outer columns that line up from the top or the bottom split a rank", () => {
    expect(calls(geometryOf("hillside48"))).toEqual({
      left: { keys: [2, 1, 14, 13, 26, 25, 38], why: ["rank-split"] },
      right: { keys: [9, 21, 10, 35, 22, 47, 36], why: ["rank-split"] },
    });
  });

  test("Elora: the right Half's inner column ties, follows a stagger, and makes rows 0 apart", () => {
    expect(calls(geometryOf("elora")).right).toEqual({
      keys: [7, 11, 12, 13, 8, 9, 10, 35, 26, 27, 40, 41, 56, 57],
      why: ["tie", "stagger", "rows-close"],
    });
  });

  test("Lily58: the inner Key sits exactly halfway between two rows", () => {
    expect(calls(geometryOf("lily58"))).toEqual({
      left: { keys: [36], why: ["tie"] },
      right: { keys: [37], why: ["tie"] },
    });
  });

  test("a Key exactly 0.75 units from its nearest row, and one a thousandth nearer", () => {
    expect(calls(layoutOf([...grid(3, 1), { x: 3, y: 0.75 }]))).toEqual({
      whole: { keys: [3], why: ["boundary"] },
    });
    expect(calls(layoutOf([...grid(3, 1), { x: 3, y: 0.749 }]))).toEqual({ whole: "quiet" });
  });

  test("two rows under 0.4 units apart, and two 0.4 apart", () => {
    // Four columns of two Keys each, the lower `y` under the upper: one
    // column can't put both in one row, so they make two rows `y` apart.
    const pairs = (y: number) =>
      [0, 1, 2, 3].flatMap((x) => [
        { x, y: 0 },
        { x: x + 0.25, y },
      ]);
    expect(calls(layoutOf(pairs(0.399)))).toEqual({
      whole: { keys: [0, 2, 4, 6], why: ["rows-close"] },
    });
    expect(calls(layoutOf(pairs(0.4)))).toEqual({ whole: "quiet" });
  });

  test("a Key halfway between rows ties with a row partner less than 1.5 units across, not without", () => {
    // Rows at 0 and 1 end at x 2; the last Key sits halfway between them.
    const beside = (x: number) => layoutOf([...grid(3, 2), { x, y: 0.5 }]);
    expect(calls(beside(3.499))).toEqual({ whole: { keys: [6], why: ["tie"] } });
    expect(calls(beside(3.5))).toEqual({ whole: "quiet" });
  });

  test("a column 1.1 units below its neighbour splits a rank, and one 1.101 below doesn't", () => {
    expect(calls(layoutOf([...column(0, 0, 3), ...column(1, 1.1, 3)]))).toEqual({
      whole: { keys: [0, 1, 3, 2, 4, 5], why: ["rank-split"] },
    });
    expect(calls(layoutOf([...column(0, 0, 3), ...column(1, 1.101, 3)]))).toEqual({
      whole: "quiet",
    });
  });

  test("a rank split's columns stand straight: a Key may stray under 0.25 units across", () => {
    // The lower column's middle Key moved across, so the column strays that far.
    const strays = (dx: number) =>
      layoutOf([...column(0, 0, 3), { x: 1, y: 1.1 }, { x: 1 + dx, y: 2.1 }, { x: 1, y: 3.1 }]);
    expect(calls(strays(0.249))).toEqual({
      whole: { keys: [0, 1, 3, 2, 4, 5], why: ["rank-split"] },
    });
    expect(calls(strays(0.25))).toEqual({ whole: "quiet" });
  });

  test("a row partner stands less than a unit up or down", () => {
    // The Key at x 4.5 sits halfway between the grid's rows; the last Key,
    // 1.4 across from it, partners it only when less than a unit lower.
    const below = (dy: number) =>
      layoutOf([...grid(3, 2), { x: 4.5, y: 0.5 }, { x: 5.9, y: 0.5 + dy }]);
    expect(calls(below(0.999))).toEqual({ whole: { keys: [6], why: ["tie"] } });
    expect(calls(below(1))).toEqual({ whole: "quiet" });
  });

  test("a column one Key longer lines up either way only when both offsets are under 0.7", () => {
    // Three Keys 0.3 or 0.301 below the top of four: 0.7 or 0.699 above the bottom.
    expect(calls(layoutOf([...column(0, 0, 4), ...column(1, 0.301, 3)]))).toEqual({
      whole: { keys: [0, 4, 1, 5, 2, 6, 3], why: ["rank-split"] },
    });
    expect(calls(layoutOf([...column(0, 0, 4), ...column(1, 0.3, 3)]))).toEqual({
      whole: "quiet",
    });
  });

  test.each([
    ["mammoth20x", "Mammoth20x"],
    ["charybdis4x6", "Charybdis"],
    ["sinc", "Keebio Sinc"],
    ["kbd75", "KBD75"],
  ])("%s: %s is quiet", (id) => {
    expect(unsure(geometryOf(id))).toEqual([]);
  });

  test("a row-staggered 75% like the Wraith is quiet: its columns stray a quarter unit", () => {
    expect(unsure(layoutOf(rowStaggered75))).toEqual([]);
  });

  test("an Alice-style board is quiet: its columns stray a quarter unit or more", () => {
    expect(unsure(layoutOf(aliceStyle))).toEqual([]);
  });
});
