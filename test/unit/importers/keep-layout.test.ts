// Keeping a corrected Layout: an owner who turned Keys by hand, as QMK
// lists nearly every turned Key flat, imports each new keymap onto that
// Layout instead of the one QMK's info gives.
import { describe, expect, test } from "vite-plus/test";

import { keepWith } from "../../../src/importers/merge.ts";
import { importQmk } from "../../../src/importers/qmk.ts";
import { importVia } from "../../../src/importers/via.ts";
import { keptLayoutIssues } from "../../../src/importers/key-order.ts";
import type { BindingInput, KeyInput, KeymapInput, LayoutInput } from "../../../src/types.ts";
import lily58Published from "../../fixtures/qmk/lily58-rev1.json" with { type: "json" };
import lily58Keymap from "../../fixtures/saved/lily58.keymap.json" with { type: "json" };
import lily58Saved from "../../fixtures/saved/lily58.layout.json" with { type: "json" };
import lily58Via from "../../fixtures/via/lily58.json" with { type: "json" };
import { withVersion0 } from "../../steps.ts";

/** Each issue as its severity, code and path. */
const found = (result: { issues: { severity: string; code: string; path: string }[] }) =>
  result.issues.map(({ severity, code, path }) => [severity, code, path]);

/** The Lily58 as QMK gives it, split as its info declares. */
const first = importQmk({ info: lily58Published, keymap: lily58Keymap });
if (!first.ok) throw new Error(`expected the Lily58 to import: ${JSON.stringify(first.issues)}`);

/** The tall inner thumbs, which QMK lists flat. */
const thumbs = [53, 54];

/**
 * The first import with its tall inner thumbs turned toward each other by
 * hand and given ids, as an owner corrects a board QMK lists flat.
 */
const corrected: LayoutInput = {
  ...first.layout,
  keys: first.layout.keys.map((key, k): KeyInput => {
    if (k === 53) return { ...key, id: "left-thumb", r: 15, rx: 6.5, ry: 5 };
    if (k === 54) return { ...key, id: "right-thumb", r: -15, rx: 10, ry: 5 };
    return key;
  }),
};

/**
 * The first import's Keymap as the owner edited it since: its base Layer
 * renamed, a Label on Esc and one on the left turned thumb, each keeping
 * the code it came from.
 */
const edited: KeymapInput = {
  ...first.keymap,
  name: "Mine",
  layers: first.keymap.layers.map((layer, place) =>
    place !== 0
      ? layer
      : {
          ...layer,
          id: "base",
          name: "Base",
          bindings: (layer.bindings as BindingInput[]).map((binding, k) => {
            if (k === 0) return { tap: "Escape", code: "KC_ESC" };
            if (k === 53) return { tap: "␣", code: "KC_SPC" };
            return binding;
          }),
        },
  ),
};

/** The same keymap with one keycode changed since: Esc is now Caps Lock. */
const newer = {
  ...lily58Keymap,
  layers: [["KC_CAPS", ...lily58Keymap.layers[0]!.slice(1)], ...lily58Keymap.layers.slice(1)],
};

describe("importQmk with keepLayout", () => {
  describe("a Layout from an earlier QMK import with its thumbs turned by hand", () => {
    const result = importQmk(
      { info: lily58Published, keymap: lily58Keymap },
      { keepLayout: corrected, previous: { keymap: edited } },
    );
    if (!result.ok) throw new Error(`expected the import: ${JSON.stringify(result.issues)}`);
    const bindings = (place: number) => result.keymap.layers[place]!.bindings as BindingInput[];

    test("comes back unchanged, with no issue", () => {
      expect(result.layout).toEqual(corrected);
      expect(found(result)).toEqual([]);
    });

    test("with a Keymap that names it", () => {
      expect([result.keymap.id, result.keymap.layout]).toEqual(["lily58-keymap", "lily58"]);
    });

    test("keeping the earlier Keymap's edits, the turned thumb's among them", () => {
      expect(result.keymap.name).toBe("Mine");
      expect(result.keymap.layers[0]).toMatchObject({ id: "base", name: "Base" });
      expect(bindings(0)[0]).toEqual({ tap: "Escape", code: "KC_ESC" });
      expect(bindings(0)[thumbs[0]!]).toEqual({ tap: "␣", code: "KC_SPC" });
    });
  });

  test("imports the keymap fresh", () => {
    const result = importQmk(
      { info: lily58Published, keymap: newer },
      { keepLayout: corrected, previous: { keymap: edited } },
    );
    if (!result.ok) throw new Error(`expected the import: ${JSON.stringify(result.issues)}`);
    const base = result.keymap.layers[0]!.bindings as BindingInput[];
    // Esc's Label was an edit, but its code changed since, so the fresh Binding wins.
    expect(base[0]).toEqual({ tap: "Caps", code: "KC_CAPS" });
    expect(found(result)).toEqual([["warning", "binding-replaced", "/layers/0/bindings/0"]]);
  });

  test("refuses a Layout of another Key count, naming both", () => {
    const result = importQmk(
      { info: lily58Published, keymap: lily58Keymap },
      { keepLayout: { ...corrected, keys: corrected.keys.slice(1) } },
    );
    expect(result.ok).toBe(false);
    expect(found(result)).toEqual([["error", "kept-layout-count-mismatch", "/keepLayout/keys"]]);
    expect(result.issues[0]!.message).toContain(
      "The kept Layout has 57 Keys, but this layout has 58 Keys.",
    );
  });

  test("refuses a Layout whose Keys are one place off, though the order still goes up", () => {
    // Its Keys from the second on, then one more off the board: each would
    // take the keycode of the Key before it.
    const keys = first.layout.keys;
    const shifted = { ...first.layout, keys: [...keys.slice(1), { ...keys[0]!, x: 20, y: 20 }] };
    const result = importQmk(
      { info: lily58Published, keymap: lily58Keymap },
      { keepLayout: shifted },
    );
    expect(found(result)).toEqual([["error", "key-order-changed", "/keepLayout/keys/0"]]);
    const { message } = result.issues[0]!;
    expect(message).toContain("The kept Layout isn't in this layout's `LAYOUT` order");
    expect(message).toContain(
      "its Key 0 (at x 1, y 0.375, 1 key unit wide) is this layout's Key 1.",
    );
  });

  describe("refuses a VIA Layout of the same board, whose Keys match but out of LAYOUT order", () => {
    test.each([
      ["as one piece", false],
      ["split", true],
    ])("%s", (_, split) => {
      const via = importVia({ definition: lily58Via, keymap: lily58Saved }, { split });
      if (!via.ok) throw new Error("expected the Lily58 to import from VIA");
      const result = importQmk(
        { info: lily58Published, keymap: lily58Keymap },
        { keepLayout: via.layout },
      );
      expect(result.ok).toBe(false);
      // VIA lists the top row's highest Keys first, so its first Key, at
      // x 3, is QMK's fourth.
      expect(found(result)).toEqual([["error", "key-order-changed", "/keepLayout/keys/0"]]);
      const { message } = result.issues[0]!;
      expect(message).toContain("The kept Layout isn't in this layout's `LAYOUT` order");
      expect(message).toContain("its Key 0 (at x 3, y 0, 1 key unit wide) is this layout's Key 3.");
      expect(message).not.toContain("empty folder");
    });
  });

  describe("on a Layout whose order can't be checked", () => {
    /** A board of three Keys in one row, as `qmk info` prints it. */
    const trio = {
      keyboard_name: "Trio",
      layouts: {
        LAYOUT: {
          layout: [
            { matrix: [0, 0], x: 0, y: 0 },
            { matrix: [0, 1], x: 1, y: 0 },
            { matrix: [0, 2], x: 2, y: 0 },
          ],
        },
      },
    };
    const keymap = { keyboard: "trio", layout: "LAYOUT", layers: [["KC_A", "KC_B", "KC_C"]] };
    /** Another board's Layout of three Keys, its first `same` where the trio's are. */
    const other = (same: number): LayoutInput => ({
      kind: "layout",
      version: 1,
      id: "column",
      name: "Column",
      keys: [0, 1, 2].map((k) => (k < same ? { x: k, y: 0 } : { x: 5, y: k })),
    });

    test("another board's, under half its Keys matching, imports with kept-layout-unchecked", () => {
      const result = importQmk({ info: trio, keymap }, { keepLayout: other(1) });
      if (!result.ok) throw new Error(`expected the import: ${JSON.stringify(result.issues)}`);
      expect(found(result)).toEqual([["warning", "kept-layout-unchecked", "/keepLayout/keys"]]);
      expect(result.issues[0]!.message).toContain("Only 1 of the kept Layout's 3 Keys matches");
      expect(result.layout).toEqual(other(1));
      expect(result.keymap.layout).toBe("column");
    });

    test("one moved as a whole, none matching, the same", () => {
      const moved = {
        ...corrected,
        keys: corrected.keys.map((key) => ({ ...key, x: key.x + 0.25, y: key.y + 0.25 })),
      };
      const result = importQmk(
        { info: lily58Published, keymap: lily58Keymap },
        { keepLayout: moved },
      );
      expect(found(result)).toEqual([["warning", "kept-layout-unchecked", "/keepLayout/keys"]]);
      expect(result.issues[0]!.message).toContain("Only 0 of the kept Layout's 58 Keys match");
    });

    test("split is ignored, even where the board's rows couldn't part it", () => {
      const result = importQmk({ info: trio, keymap }, { keepLayout: other(3), split: true });
      if (!result.ok) throw new Error(`expected the import: ${JSON.stringify(result.issues)}`);
      expect(found(result)).toEqual([]);
      expect(result.layout).toEqual(other(3));
    });

    test("but half its Keys matching is enough", () => {
      expect(keptLayoutIssues(other(2).keys, trio.layouts.LAYOUT.layout)).toEqual([]);
    });
  });

  test("wins over previous.layout, which isn't checked or merged", () => {
    const via = importVia({ definition: lily58Via, keymap: lily58Saved });
    if (!via.ok) throw new Error("expected the Lily58 to import from VIA");
    const result = importQmk(
      { info: lily58Published, keymap: lily58Keymap },
      { keepLayout: corrected, previous: { layout: via.layout, keymap: edited } },
    );
    if (!result.ok) throw new Error(`expected the import: ${JSON.stringify(result.issues)}`);
    expect(found(result)).toEqual([]);
    expect(result.layout).toEqual(corrected);
    expect((result.keymap.layers[0]!.bindings as BindingInput[])[thumbs[0]!]).toEqual({
      tap: "␣",
      code: "KC_SPC",
    });
  });

  test("ignores split and id.layout; id.keymap still names the Keymap, and labels work", () => {
    const result = importQmk(
      { info: lily58Published, keymap: lily58Keymap },
      {
        keepLayout: corrected,
        split: false,
        id: { layout: "other", keymap: "mine" },
        labels: { KC_ESC: "⎋" },
      },
    );
    if (!result.ok) throw new Error(`expected the import: ${JSON.stringify(result.issues)}`);
    expect(found(result)).toEqual([]);
    expect(result.layout).toEqual(corrected);
    expect([result.keymap.id, result.keymap.layout]).toEqual(["mine", "lily58"]);
    expect((result.keymap.layers[0]!.bindings as BindingInput[])[0]).toEqual({
      tap: "⎋",
      code: "KC_ESC",
    });
  });

  describe("reports issues in the kept Layout under /keepLayout", () => {
    test("Validate's, an error stopping the import", () => {
      const keys = corrected.keys.map((key, k) => (k === 3 ? { ...key, w: 0 } : key));
      const result = importQmk(
        { info: lily58Published, keymap: lily58Keymap },
        { keepLayout: { ...corrected, keys, colour: "red" } },
      );
      expect(result.ok).toBe(false);
      expect(found(result)).toEqual([
        ["warning", "unknown-field", "/keepLayout/colour"],
        ["error", "invalid-value", "/keepLayout/keys/3/w"],
      ]);
      expect(result.issues.every((issue) => !("document" in issue))).toBe(true);
    });

    test("its version's, before anything else is checked", () => {
      const result = importQmk(
        { info: lily58Published, keymap: lily58Keymap },
        { keepLayout: { ...corrected, version: 2 } },
      );
      expect(found(result)).toEqual([["error", "unsupported-version", "/keepLayout/version"]]);
    });

    test("a Keymap in its place", () => {
      const result = importQmk(
        { info: lily58Published, keymap: lily58Keymap },
        { keepLayout: first.keymap },
      );
      expect(found(result)).toEqual([["error", "wrong-kind", "/keepLayout/kind"]]);
    });

    test.each([
      ["null", null, [["error", "invalid-type", "/keepLayout"]]],
      ["text", "lily58.layout.json", [["error", "invalid-type", "/keepLayout"]]],
      ["a list", [], [["error", "invalid-type", "/keepLayout"]]],
      [
        "a Layout whose Keys aren't a list",
        { ...first.layout, keys: { 0: { x: 0, y: 0 } } },
        [["error", "invalid-type", "/keepLayout/keys"]],
      ],
      [
        "a Layout whose Keys can't be read",
        { ...first.layout, keys: first.layout.keys.map((key, k) => (k === 7 ? "Q" : key)) },
        [["error", "invalid-type", "/keepLayout/keys/7"]],
      ],
    ])("%s, without throwing", (_, keepLayout, issues) => {
      const result = importQmk({ info: lily58Published, keymap: lily58Keymap }, { keepLayout });
      expect(result.ok).toBe(false);
      expect(found(result)).toEqual(issues);
    });

    test("a huge one, quickly", { timeout: 5_000 }, () => {
      const keys = Array.from({ length: 300_000 }, (_, k) => ({ x: k, y: 0 }));
      const result = importQmk(
        { info: lily58Published, keymap: lily58Keymap },
        { keepLayout: { ...corrected, keys } },
      );
      expect(found(result)).toEqual([["error", "kept-layout-count-mismatch", "/keepLayout/keys"]]);
    });
  });
});

describe("keepWith", () => {
  test("upgrades the kept Layout to the newest version first", () => {
    // Version 0 spelled a Key's h as height.
    const old = {
      ...corrected,
      version: 0,
      keys: corrected.keys.map(({ h, ...key }) => (h === undefined ? key : { ...key, height: h })),
    };
    const fresh = importQmk({ info: lily58Published, keymap: lily58Keymap });
    if (!fresh.ok) throw new Error("expected the Lily58 to import");
    const result = keepWith(old, undefined, fresh, withVersion0, keptLayoutIssues);
    if (!result.ok) throw new Error(`expected the import: ${JSON.stringify(result.issues)}`);
    expect(found(result)).toEqual([]);
    expect(result.layout).toEqual(corrected);
  });
});
