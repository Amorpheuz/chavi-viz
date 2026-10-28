import { describe, expect, test } from "vite-plus/test";

import { relabel } from "../../../src/importers/shared.ts";
import { importVia } from "../../../src/importers/via.ts";
import type { KeymapInput } from "../../../src/types.ts";

const keymap = (bindings: KeymapInput["layers"][number]["bindings"]): KeymapInput => ({
  kind: "keymap",
  version: 1,
  id: "pair-keymap",
  layout: "pair",
  layers: [
    { id: "base", bindings },
    { id: "nav", name: "Nav", bindings: [null, null] },
  ],
});

describe("relabel renames Labels by the code each Binding came from", () => {
  test.each([
    ["a whole code", { tap: "GUI", code: "KC_LGUI" }, { tap: "⌘", code: "KC_LGUI" }],
    ["a modified key", { tap: "GUI+C", code: "LGUI(KC_C)" }, { tap: "⌘+C", code: "LGUI(KC_C)" }],
    [
      "a mod-tap's hold",
      { tap: "A", hold: "GUI", code: "MT(MOD_LGUI,KC_A)" },
      { tap: "A", hold: "⌘", code: "MT(MOD_LGUI,KC_A)" },
    ],
    [
      "a spoken name, replacing the table's",
      { tap: "↑", name: "Up", code: "KC_UP" },
      { tap: "Up arrow", code: "KC_UP" },
    ],
    [
      "with its own spoken name",
      { tap: "Alt", code: "KC_LALT" },
      { tap: "⌥", name: "Option", code: "KC_LALT" },
    ],
  ])("%s", (_, binding, renamed) => {
    const labels = { KC_LGUI: "⌘", KC_UP: "Up arrow", KC_LALT: { label: "⌥", name: "Option" } };
    expect(relabel(keymap([binding, null]), labels).layers[0]!.bindings).toEqual([renamed, null]);
  });

  test("keeping the Layer each Layer action names, and the Binding's Role", () => {
    const binding = { tap: "Space", hold: { layer: "nav" }, role: "thumb", code: "LT(1,KC_SPC)" };
    expect(relabel(keymap([binding, null]), { KC_SPC: "␣" }).layers[0]!.bindings).toEqual([
      { tap: "␣", hold: { layer: "nav" }, role: "thumb", code: "LT(1,KC_SPC)" },
      null,
    ]);
  });

  test("never changing what a Binding does, for a whole code's Label", () => {
    const bindings = [
      { tap: "Space", hold: { layer: "nav" }, code: "LT(1,KC_SPC)" },
      { hold: { layer: "nav" }, code: "MO(1)" },
    ];
    const labels = { "LT(1,KC_SPC)": "Thumb", "MO(1)": "Fn" };
    expect(relabel(keymap(bindings), labels).layers[0]!.bindings).toEqual([
      { tap: "Thumb", hold: { layer: "nav" }, code: "LT(1,KC_SPC)" },
      { hold: { layer: "nav" }, code: "MO(1)" },
    ]);
  });

  test("in Bindings keyed by Key id", () => {
    const renamed = relabel(keymap({ esc: { tap: "Esc", code: "KC_ESC" } }), { KC_ESC: "⎋" });
    expect(renamed.layers[0]!.bindings).toEqual({ esc: { tap: "⎋", code: "KC_ESC" } });
  });

  test("leaving alone a Binding the labels don't reach, even one edited by hand", () => {
    const bindings = ["Esc", { tap: "Bang", code: "KC_A" }, { tap: "B" }, { none: true }, null];
    expect(relabel(keymap(bindings), { KC_LGUI: "⌘" }).layers[0]!.bindings).toEqual(bindings);
  });

  test("and the Keymap passed in", () => {
    const before = keymap([{ tap: "GUI", code: "KC_LGUI" }, null]);
    const copy = structuredClone(before);
    relabel(before, { KC_LGUI: "⌘" });
    expect(before).toEqual(copy);
  });

  test("as importing with the same labels does", () => {
    const definition = {
      name: "Pair",
      matrix: { rows: 1, cols: 3 },
      layouts: { keymap: [["0,0", "0,1", "0,2"]] },
    };
    const saved = {
      layers: [
        ["LGUI(KC_C)", "LT(1,KC_UP)", "MACRO(0)"],
        ["OSM(MOD_LGUI)", "KC_TRNS", "MT(MOD_RGUI,KC_A)"],
      ],
    };
    const labels = {
      KC_LGUI: "⌘",
      KC_RGUI: "⌘",
      KC_UP: "Up",
      "MACRO(0)": "Sign off",
      "LT(1,KC_UP)": "Nav up",
    };
    const plain = importVia({ definition, keymap: saved });
    const named = importVia({ definition, keymap: saved }, { labels });
    if (!plain.ok || !named.ok) throw new Error("expected the board to import");
    expect(relabel(plain.keymap, labels)).toEqual(named.keymap);
  });
});
