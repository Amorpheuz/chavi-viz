// The key-order check: whether an earlier Layout lists the board's Keys in
// another order than a fresh import, as one from another source can, so
// that carrying its ids and edits over by shape would land them on the
// wrong Keys.
import { describe, expect, test } from "vite-plus/test";

import { keyOrderBreak } from "../../../src/importers/key-order.ts";
import { importQmk } from "../../../src/importers/qmk.ts";
import { merge } from "../../../src/importers/shared.ts";
import { importVia } from "../../../src/importers/via.ts";
import type { KeyInput } from "../../../src/types.ts";
import lily58Published from "../../fixtures/qmk/lily58-rev1.json" with { type: "json" };
import lily58Keymap from "../../fixtures/saved/lily58.keymap.json" with { type: "json" };
import lily58Saved from "../../fixtures/saved/lily58.layout.json" with { type: "json" };
import lily58Via from "../../fixtures/via/lily58.json" with { type: "json" };
import mnk65Published from "../../fixtures/qmk/kopibeng-mnk65.json" with { type: "json" };
import mnk65Via from "../../fixtures/via/mnk65.json" with { type: "json" };

/** A Key at `x` on the top row, of a Half if given. */
const at = (x: number, half?: "left" | "right"): KeyInput => ({
  x,
  y: 0,
  ...(half === undefined ? {} : { half }),
});

/** Keys at each `x` in turn. */
const row = (...xs: number[]): KeyInput[] => xs.map((x) => at(x));

describe("keyOrderBreak", () => {
  test("finds nothing where the matched Keys come in the same order", () => {
    expect(keyOrderBreak(row(0, 1, 2, 3), row(0, 1, 2, 3))).toBeUndefined();
  });

  test("names the first previous Key whose match comes before the one matched just ahead of it", () => {
    // Previous Key 2 (x 3) is fresh Key 1, which comes before fresh Key 2
    // (x 2), the match of previous Key 1.
    expect(keyOrderBreak(row(0, 2, 3, 1), row(0, 3, 2, 1))).toEqual({
      previous: 2,
      fresh: 1,
      ahead: { previous: 1, fresh: 2 },
    });
  });

  describe("with repeated shapes", () => {
    test("matches Keys of one shape in order, so they never break order among themselves", () => {
      expect(keyOrderBreak(row(0, 0, 1, 1), row(0, 0, 1, 1))).toBeUndefined();
    });

    test("but a Key of another shape listed between them can", () => {
      // Previous Key 2, the second Key at x 0, is fresh Key 1, before the
      // fresh Key 2 that previous Key 1 at x 1 matches.
      expect(keyOrderBreak(row(0, 1, 0), row(0, 0, 1))).toEqual({
        previous: 2,
        fresh: 1,
        ahead: { previous: 1, fresh: 2 },
      });
    });
  });

  describe("on two Halves", () => {
    // The board's top row, x 0 to 3 on the left and 5 to 8 on the right.
    const onePiece = row(0, 1, 2, 3, 5, 6, 7, 8);

    test("matches Keys across the whole board, so a one-piece Layout is caught when the fresh import lists the Halves' rows in turn", () => {
      // Each Half's first two Keys, then each Half's last two.
      const split = [
        ...[0, 1].map((x) => at(x, "left")),
        ...[5, 6].map((x) => at(x, "right")),
        ...[2, 3].map((x) => at(x, "left")),
        ...[7, 8].map((x) => at(x, "right")),
      ];
      // The left Half's Keys come in order, at fresh 0, 1, 4 and 5; the
      // right Half's first, at x 5, is fresh Key 2.
      expect(keyOrderBreak(onePiece, split)).toEqual({
        previous: 4,
        fresh: 2,
        ahead: { previous: 3, fresh: 5 },
      });
    });

    test("finds nothing where only the Halves changed, not the order", () => {
      const split = onePiece.map((key) => ({ ...key, half: key.x < 4 ? "left" : "right" }));
      expect(keyOrderBreak(onePiece, split)).toBeUndefined();
      expect(keyOrderBreak(split, onePiece)).toBeUndefined();
    });
  });

  describe("with a Key added or taken away", () => {
    test("passes over a fresh Key that matches nothing, wherever it is listed", () => {
      expect(keyOrderBreak(row(0, 1, 2), row(9, 0, 1, 8, 2))).toBeUndefined();
    });

    test("passes over a previous Key that matches nothing", () => {
      expect(keyOrderBreak(row(0, 9, 1, 2), row(0, 1, 2))).toBeUndefined();
    });

    test("still finds a break among the Keys that match", () => {
      expect(keyOrderBreak(row(0, 1, 2), row(9, 0, 2, 1))).toEqual({
        previous: 2,
        fresh: 2,
        ahead: { previous: 1, fresh: 3 },
      });
    });
  });

  test("passes over previous Keys it can't read, without throwing", () => {
    const previous = [null, "key", 7, [], { x: "0", y: 0 }, { y: 0 }, at(1), at(0)];
    expect(keyOrderBreak(previous, row(0, 1))).toEqual({
      previous: 7,
      fresh: 0,
      ahead: { previous: 6, fresh: 1 },
    });
  });

  test("checks 200,000 Keys of one shape, or in reverse, quickly", { timeout: 5_000 }, () => {
    const n = 200_000;
    const same = Array.from({ length: n }, () => at(0));
    expect(keyOrderBreak(same, same)).toBeUndefined();
    const forward = Array.from({ length: n }, (_, x) => at(x));
    expect(keyOrderBreak(forward, forward.toReversed())).toEqual({
      previous: 1,
      fresh: n - 2,
      ahead: { previous: 0, fresh: n - 1 },
    });
  });
});

/** Each issue as its severity, code and path. */
const found = (result: { issues: { severity: string; code: string; path: string }[] }) =>
  result.issues.map(({ severity, code, path }) => [severity, code, path]);

describe("importQmk over an earlier import", () => {
  test("of the Lily58 from VIA, in one piece, stops with key-order-changed at the first previous Key out of order", () => {
    const via = importVia({ definition: lily58Via, keymap: lily58Saved });
    if (!via.ok) throw new Error("expected the Lily58 to import from VIA");
    const result = importQmk(
      { info: lily58Published, keymap: lily58Keymap },
      { previous: { layout: via.layout, keymap: via.keymap } },
    );
    // VIA lists the top row's highest Keys first, x 3 and then x 12.5, so
    // its third Key, at x 2, is QMK's third, before QMK's ninth at x 12.5.
    expect(result.ok).toBe(false);
    expect(found(result)).toEqual([["error", "key-order-changed", "/previous/layout/keys/2"]]);
    expect(result.issues[0]!.message).toContain(
      "its Key 2 (at x 2, y 0.125, 1 key unit wide) comes after its Key 1 (at x 12.5, y 0, 1 key unit wide), but this layout lists the two the other way round.",
    );
    expect(result.issues[0]!.message).toContain(
      "Import into an empty folder, or under another `id`.",
    );
  });

  test("is the only one checked: merge lays the same QMK import over the same VIA one without it", () => {
    const via = importVia({ definition: lily58Via, keymap: lily58Saved });
    const qmk = importQmk({ info: lily58Published, keymap: lily58Keymap });
    if (!via.ok || !qmk.ok) throw new Error("expected the Lily58 to import");
    const result = merge(
      { layout: via.layout, keymap: via.keymap },
      { layout: qmk.layout, keymap: qmk.keymap },
    );
    expect(result.issues.map(({ code }) => code)).not.toContain("key-order-changed");
  });

  describe("of the MNK65, whose QMK layout lists its Keys in VIA's order", () => {
    const { layouts } = mnk65Published.keyboards["kopibeng/mnk65"];
    /** A keymap of one Layer for a QMK layout of the MNK65, KC_A on every Key. */
    const keymapFor = (layout: keyof typeof layouts) => ({
      keyboard: "kopibeng/mnk65",
      layout,
      layers: [layouts[layout].layout.map(() => "KC_A")],
    });
    /** An import with an id on every Key, as an owner names them. */
    const named = <T extends { layout: { keys: KeyInput[] } }>(result: T): T => ({
      ...result,
      layout: {
        ...result.layout,
        keys: result.layout.keys.map((key, k) => ({ ...key, id: `k${k}` })),
      },
    });

    test("imported from VIA with its default options, then from QMK's ANSI blocker layout, goes through with every id", () => {
      const cells = mnk65Via.matrix.rows * mnk65Via.matrix.cols;
      const via = importVia({
        definition: mnk65Via,
        keymap: { layers: [Array.from({ length: cells }, () => "KC_A")] },
      });
      if (!via.ok) throw new Error("expected the MNK65 to import from VIA");
      const previous = named(via);
      const result = importQmk(
        { info: mnk65Published, keymap: keymapFor("LAYOUT_65_ansi_blocker") },
        { previous: { layout: previous.layout, keymap: previous.keymap } },
      );
      if (!result.ok) throw new Error(`re-import failed: ${JSON.stringify(result.issues)}`);
      expect(found(result)).toEqual([]);
      expect(result.layout.keys.map(({ id }) => id)).toEqual(
        previous.layout.keys.map(({ id }) => id),
      );
    });

    test("imported from QMK, then from a layout that splits Backspace into two Keys, goes through, the new Keys without ids", () => {
      const first = importQmk({
        info: mnk65Published,
        keymap: keymapFor("LAYOUT_65_ansi_blocker"),
      });
      if (!first.ok) throw new Error("expected the MNK65 to import from QMK");
      const previous = named(first);
      const result = importQmk(
        { info: mnk65Published, keymap: keymapFor("LAYOUT_65_ansi_blocker_split_bs") },
        { previous: { layout: previous.layout, keymap: previous.keymap } },
      );
      if (!result.ok) throw new Error(`re-import failed: ${JSON.stringify(result.issues)}`);
      // The 2u Backspace, k13, is dropped with its Binding, and two Keys
      // come in its place, each with a Line guessed from the Keys beside it.
      expect(found(result)).toEqual([
        ["warning", "key-unmatched", "/previous/layout/keys/13"],
        ["warning", "lines-guessed", "/keys/13/line"],
        ["warning", "lines-guessed", "/keys/14/line"],
      ]);
      const ids = result.layout.keys.map(({ id }) => id);
      expect(ids).toHaveLength(previous.layout.keys.length + 1);
      expect(ids.filter((id) => id === undefined)).toHaveLength(2);
      expect(ids.filter((id) => id !== undefined)).toEqual(
        previous.layout.keys.flatMap(({ id }) => (id === "k13" ? [] : [id])),
      );
    });
  });
});
