import { describe, expect, test } from "vite-plus/test";

import { buildKeys, chooseOptions, type PlacementRule } from "../../../src/importers/build.ts";
import { readGeometry } from "../../../src/importers/geometry.ts";
import { vialPlacement } from "../../../src/importers/vial-placement.ts";
import { viaPlacement } from "../../../src/importers/via-placement.ts";
import optionMove from "../../fixtures/option-move/option-move.json" with { type: "json" };

const labelsAt = "/definition/layouts/labels";
const labels = optionMove.layouts.labels;

describe("choose a build by the definition's own labels", () => {
  test("a toggle by true and a list by its choice", () => {
    expect(chooseOptions(labels, { "Split Space": true, Enter: "ISO" }, labelsAt)).toEqual({
      choices: new Map([
        [0, 1],
        [1, 1],
        [2, 0],
      ]),
      issues: [],
    });
  });

  test("an option left unnamed takes its first choice", () => {
    expect(chooseOptions(labels, { Enter: "ISO" }, labelsAt).choices).toEqual(
      new Map([
        [0, 0],
        [1, 1],
        [2, 0],
      ]),
    );
  });

  test("a definition without labels has no options", () => {
    expect(chooseOptions(undefined, undefined, labelsAt)).toEqual({
      choices: new Map(),
      issues: [],
    });
  });

  const errors = (given: Record<string, boolean | string>, from: unknown = labels) =>
    chooseOptions(from, given, labelsAt).issues.map(({ severity, code, path }) => [
      severity,
      code,
      path,
    ]);

  test("an unknown option is an error", () => {
    expect(errors({ "Split Shift": true })).toEqual([["error", "unknown-layout-option", labelsAt]]);
    expect(errors({ ISO: true }, undefined)).toEqual([
      ["error", "unknown-layout-option", labelsAt],
    ]);
  });

  // A toggle written out takes the words git takes for a boolean, so a
  // command line can turn it off as well as on.
  test.each([
    ["true", 1],
    ["Yes", 1],
    ["on", 1],
    ["1", 1],
    ["false", 0],
    ["NO", 0],
    ["off", 0],
    ["0", 0],
    ["", 0],
  ])("a toggle set by %j", (word, choice) => {
    expect(chooseOptions(labels, { "Split Space": word }, labelsAt)).toEqual({
      choices: new Map([
        [0, choice],
        [1, 0],
        [2, 0],
      ]),
      issues: [],
    });
  });

  test.each([
    ["a choice the list lacks", { Enter: "JIS" }, `${labelsAt}/1`],
    ["a list set by true", { Enter: true }, `${labelsAt}/1`],
    ["a toggle set by a choice", { "Split Space": "ISO" }, `${labelsAt}/0`],
    ["a toggle word with a space before it", { "Split Space": " true" }, `${labelsAt}/0`],
    ["a name with a space after it", { "Split Space ": true }, labelsAt],
  ])("%s is an error", (_, given, path) => {
    expect(errors(given)).toEqual([["error", "unknown-layout-option", path]]);
  });

  // Plain JavaScript can pass a number, which the words don't stand for.
  test("a toggle set by a number is an error that lists the words as strings", () => {
    const [issue] = chooseOptions(labels, { "Split Space": 1 } as never, labelsAt).issues;
    expect(issue?.message).toBe(
      '"Split Space" is on or off, not 1; it takes true or false, or one of the words "true", "yes", "on", "1", "false", "no", "off", "0", "".',
    );
  });

  // A list's choices are only ever names, even ones that read as toggle words.
  test("a list's choices match by name, as written", () => {
    const knob = ["Split Space", ["Knob", "None", "1", "On"]];
    expect(chooseOptions(knob, { Knob: "1" }, labelsAt).choices.get(1)).toBe(1);
    expect(chooseOptions(knob, { Knob: "On" }, labelsAt).choices.get(1)).toBe(2);
    expect(errors({ Knob: "on" }, knob)).toEqual([
      ["error", "unknown-layout-option", `${labelsAt}/1`],
    ]);
  });

  test("labels that aren't names and lists of names", () => {
    expect(errors({}, ["Split Space", ["Enter"], 3])).toEqual([
      ["error", "invalid-type", `${labelsAt}/1`],
      ["error", "invalid-type", `${labelsAt}/2`],
    ]);
  });
});

/** Each built Key's matrix position and geometry, to a millionth of a key unit. */
function built(choices: Map<number, number>, rule: PlacementRule = viaPlacement) {
  const { keys } = readGeometry(optionMove.layouts.keymap, "", optionMove.matrix);
  const round = (n: number) => Math.round(n * 1e6) / 1e6;
  return buildKeys(keys, choices, rule).map(({ row, col, x, y, w, r, rx, ry, x2 }) => ({
    at: `${row},${col}`,
    x: round(x),
    y: round(y),
    w,
    r,
    rx: round(rx),
    ry: round(ry),
    x2,
  }));
}

// The expected positions are what VIA's own reader, @the-via/reader 1.14,
// gives for this board, which is what VIA's Design tab draws.
describe("move a chosen option onto option 0's place by VIA's rule", () => {
  // Every Key is moved so that the default build's turned outlines start at
  // 0, 0. The 3u space bar, turned 10° about its top-left corner, reaches
  // furthest left.
  const fixed = [
    { at: "0,0", x: 0.173648, y: 0, w: 1, r: 0, rx: -0.826352, ry: 0, x2: 0 },
    { at: "0,1", x: 1.173648, y: 0, w: 1, r: 0, rx: -0.826352, ry: 0, x2: 0 },
    { at: "1,3", x: 3.173648, y: 2, w: 1, r: 10, rx: 0.173648, ry: 2, x2: 0 },
    { at: "2,0", x: 0.173648, y: 5, w: 1, r: 0, rx: -0.826352, ry: 0, x2: 0 },
    { at: "2,1", x: 1.173648, y: 5, w: 1, r: 0, rx: -0.826352, ry: 0, x2: 0 },
  ];

  test("the first choices stay where they are drawn", () => {
    const space = { at: "1,0", x: 0.173648, y: 2, w: 3, r: 10, rx: 0.173648, ry: 2, x2: 0 };
    const enter = { at: "0,2", x: 2.173648, y: 0, w: 2.25, r: 0, rx: -0.826352, ry: 0, x2: 0 };
    expect(
      built(
        new Map([
          [0, 0],
          [1, 0],
        ]),
      ),
    ).toEqual([fixed.slice(0, 2), enter, space, fixed.slice(2)].flat());
  });

  // The split space bar is drawn below its 3u choice, in the same turned
  // group, so it moves up in the group's own frame and turns with it. The ISO
  // Enter's top-left corner is its upper rectangle's, a quarter key left of
  // the Key's x, and that corner lands on the ANSI Enter's.
  test("other choices move by their top-left Key, in the frame they turn in", () => {
    const space = [
      { at: "1,0", x: 0.173648, y: 2, w: 1.5, r: 10, rx: 0.173648, ry: 2, x2: 0 },
      { at: "1,1", x: 1.673648, y: 2, w: 1.5, r: 10, rx: 0.173648, ry: 2, x2: 0 },
    ];
    const enter = { at: "0,2", x: 2.423648, y: 0, w: 1.25, r: 0, rx: -0.826352, ry: 0, x2: -0.25 };
    expect(
      built(
        new Map([
          [0, 1],
          [1, 1],
        ]),
      ),
    ).toEqual([fixed.slice(0, 2), enter, fixed[2], space, fixed.slice(3)].flat());
  });

  test("a group without a choice is left out", () => {
    expect(built(new Map([[1, 0]])).map(({ at }) => at)).toEqual([
      "0,0",
      "0,1",
      "0,2",
      "1,3",
      "2,0",
      "2,1",
    ]);
  });
});

// VIA moves a chosen Key by its top-left corner along its group's own axes;
// on the Tall Key, turned 20°, that lines up the two choices' top-left
// corners, as VIA's reader does for the turned split space bar above.
test("VIA lines up a turned group's choices by their top-left corners", () => {
  const tall = built(
    new Map([
      [0, 0],
      [1, 0],
      [2, 1],
    ]),
  ).find(({ at }) => at === "2,2");
  expect(tall).toEqual({ at: "2,2", x: 5.173648, y: 5, w: 1, r: 20, rx: 5.173648, ry: 5, x2: 0 });
});

// Vial's rule, from vial-gui's KeyboardWidget.place_widgets at aef8222:
// each choice's Keys are boxed once turned, both rectangles of each Key, and
// the chosen ones move across the page, after turning, by the distance
// between the left edges of the two choices' boxes and between their top
// edges, each on its own. Then the build chosen is moved to start at 0, 0.
// These positions were worked out by hand from that code; vial-gui draws
// each cap 0.2/3.4 of a key short, which moves the whole board a hundredth
// of a key on its Layout tab but cancels out of every shift here.
//
// Checked on Vial's Layout tab with this board loaded as a dummy keyboard
// (2026-11-01), at about 31 px a key: with Tall Key off and on, the turned
// key's left edge stays 145–146 px right of key 2,0's (VIA's rule would
// move it 11 px left), and its top stays level with 2,0's. The ISO Enter's
// box and the split space bar's start where the ANSI Enter's and the 3u
// bar's do, to the pixel.
describe("move a chosen option onto option 0's place by Vial's rule", () => {
  const vial = (choices: [number, number][]) => built(new Map(choices), vialPlacement);

  test("the first choices stay where they are drawn, as VIA has them", () => {
    expect(
      vial([
        [0, 0],
        [1, 0],
        [2, 0],
      ]),
    ).toEqual(
      built(
        new Map([
          [0, 0],
          [1, 0],
          [2, 0],
        ]),
      ),
    );
  });

  // The split space bar's box and the 3u one's share their left edge's
  // lower corner and their top-left corner, so the split bar lands where
  // VIA puts it. It moves across the page, though, so its rotation point
  // moves with it. The ISO Enter's box starts at its upper rectangle, as
  // VIA's corner does.
  test("the split space bar and the ISO Enter land where VIA puts them", () => {
    const moved = vial([
      [0, 1],
      [1, 1],
    ]);
    expect(moved.filter(({ at }) => ["1,0", "1,1", "0,2"].includes(at))).toEqual([
      // Unturned, its rotation point moves with it to no effect.
      { at: "0,2", x: 2.423648, y: 0, w: 1.25, r: 0, rx: -3.326352, ry: 0, x2: -0.25 },
      { at: "1,0", x: 0.43412, y: 2.022788, w: 1.5, r: 10, rx: 0.43412, ry: 0.522788, x2: 0 },
      { at: "1,1", x: 1.93412, y: 2.022788, w: 1.5, r: 10, rx: 0.43412, ry: 0.522788, x2: 0 },
    ]);
  });

  // Turned 20° clockwise, a Key's box starts at its top-left corner across
  // and its bottom-left corner down the page; the Tall Key's bottom-left
  // corner reaches sin 20° further left than the 1u Key's. Vial lines up the
  // boxes, so the Tall Key sits sin 20° (0.342) right of where VIA puts it.
  test("a turned group's choices line up by their boxes, not their corners", () => {
    const tall = vial([
      [0, 0],
      [1, 0],
      [2, 1],
    ]).find(({ at }) => at === "2,2");
    expect(tall).toEqual({
      at: "2,2",
      x: 6.199709,
      y: 5.120615,
      w: 1,
      r: 20,
      rx: 6.199709,
      ry: 3.120615,
      x2: 0,
    });
  });

  test("the origin is the corner of the build chosen", () => {
    // Without the turned space bar, the leftmost Key is 0,0, drawn at x 1.
    const keys = vial([[1, 0]]);
    expect(keys.find(({ at }) => at === "0,0")).toMatchObject({ x: 0, y: 0 });
  });
});
