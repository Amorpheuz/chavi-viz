import { describe, expect, test } from "vite-plus/test";

import { readBindings, type SourceLayer } from "../../../src/importers/bindings.ts";
import { keycodes, type KeycodeTable } from "../../../src/importers/keycodes.ts";

/** One Key per code, in a one-row matrix, on as many Layers as `layerCount`. */
function bind(codes: unknown[], { layerCount = 4, layer = 1, table = keycodes } = {}) {
  const keys = codes.map((_, col) => ({ row: 0, col }));
  const layers: SourceLayer[] = Array.from({ length: layerCount }, (_, l) => ({
    codes: [
      codes.map((code, col) => ({
        code: l === layer ? code : "KC_A",
        path: `/keymap/layers/${l}/${col}`,
      })),
    ],
  }));
  const result = readBindings(keys, layers, table);
  return {
    bindings: result.layers[layer],
    issues: result.issues.map(({ severity, code, path }) => [severity, code, path]),
  };
}

const one = (code: unknown, options?: Parameters<typeof bind>[1]) => {
  const { bindings, issues } = bind([code], options);
  return { binding: bindings?.[0], issues };
};

describe("translate a keycode into a Binding that remembers it", () => {
  test("a key's Label from the table", () => {
    expect(one("KC_A")).toEqual({ binding: { tap: "A", code: "KC_A" }, issues: [] });
  });

  test("a symbol with its spoken name", () => {
    expect(one("KC_UP").binding).toEqual({ tap: "↑", name: "Up", code: "KC_UP" });
  });

  test("transparent above the base Layer", () => {
    expect(one("KC_TRNS").binding).toBeNull();
  });

  test("transparent on the base Layer does nothing, as there is nothing to fall to", () => {
    expect(one("KC_TRNS", { layer: 0 }).binding).toEqual({ none: true });
  });

  test("no key", () => {
    expect(one("KC_NO").binding).toEqual({ none: true });
  });
});

describe("translate Layer keys into Layer actions", () => {
  test.each([
    ["MO(2)", { hold: { layer: "layer-2" } }],
    ["TG(2)", { tap: { layer: "layer-2", mode: "toggle" } }],
    ["TO(0)", { tap: { layer: "layer-0", mode: "to" } }],
    ["OSL(3)", { tap: { layer: "layer-3", mode: "oneshot" } }],
    ["LT(1,KC_SPC)", { tap: "Space", hold: { layer: "layer-1" } }],
    ["LT(1, KC_UP)", { tap: "↑", name: "Up", hold: { layer: "layer-1" } }],
  ])("%s", (code, binding) => {
    expect(one(code)).toEqual({ binding: { ...binding, code }, issues: [] });
  });

  test("a Layer the saved keymap doesn't have keeps its code as the Label", () => {
    expect(one("MO(4)")).toEqual({
      binding: { tap: "MO(4)", code: "MO(4)" },
      issues: [["warning", "unknown-keycode", "/keymap/layers/1/0"]],
    });
  });
});

describe("translate mod-taps into a tap and a modifier hold", () => {
  test.each([
    ["MT(MOD_LCTL,KC_A)", "A", "Ctrl"],
    // VIA names a right-hand modifier by its own name and its left twin's.
    ["MT(MOD_LSFT | MOD_RSFT,KC_ENT)", "Enter", "Shift"],
    ["MT(MOD_LCTL | MOD_LSFT,KC_ESC)", "Esc", "Ctrl+Shift"],
    ["MT(MOD_LGUI|MOD_LALT,KC_B)", "B", "Alt+GUI"],
  ])("%s", (code, tap, hold) => {
    expect(one(code)).toEqual({ binding: { tap, hold, code }, issues: [] });
  });
});

describe("keep what the table can't name, as written", () => {
  test.each([["QK_UNHEARD_OF"], ["LT(1,KC_NOPE)"], ["MT(MOD_LCTL)"], ["MT(MOD_BOGUS,KC_A)"]])(
    "%s",
    (code) => {
      expect(one(code)).toEqual({
        binding: { tap: code, code },
        issues: [["warning", "unknown-keycode", "/keymap/layers/1/0"]],
      });
    },
  );

  test("a keycode that isn't a string", () => {
    expect(one(5)).toEqual({
      binding: { tap: "5", code: "5" },
      issues: [["warning", "unknown-keycode", "/keymap/layers/1/0"]],
    });
  });
});

test("each Key takes the code at its matrix position, in key order", () => {
  const keys = [
    { row: 1, col: 0 },
    { row: 0, col: 1 },
    { row: 0, col: 1 },
  ];
  const codes = [
    ["KC_A", "KC_B"],
    ["KC_C", "KC_D"],
  ].map((row, r) => row.map((code, c) => ({ code, path: `/${r}/${c}` })));
  expect(readBindings(keys, [{ codes }], keycodes).layers).toEqual([
    [
      { tap: "C", code: "KC_C" },
      { tap: "B", code: "KC_B" },
      { tap: "B", code: "KC_B" },
    ],
  ]);
});

test("the keycode table can be swapped for another firmware's", () => {
  const zmk: KeycodeTable = new Map([["SPACE", { label: "Space" }]]);
  const alone = { table: zmk, layerCount: 1, layer: 0 };
  expect(one("SPACE", alone).binding).toEqual({ tap: "Space", code: "SPACE" });
  expect(one("KC_SPC", alone).issues).toEqual([
    ["warning", "unknown-keycode", "/keymap/layers/0/0"],
  ]);
});

describe("the keycode table", () => {
  test.each([
    ["KC_SPC", "KC_SPACE", "Space"],
    ["KC_ESC", "KC_ESCAPE", "Esc"],
    ["KC_BSPC", "KC_BSPACE", "Bksp"],
    ["KC_ENT", "KC_ENTER", "Enter"],
    ["KC_LCTL", "KC_LCTRL", "Ctrl"],
    ["KC_RCTL", "KC_RCTRL", "Ctrl"],
    ["KC_LGUI", "KC_LEFT_GUI", "GUI"],
    ["KC_SCLN", "KC_SCOLON", ";"],
    ["KC_LBRC", "KC_LBRACKET", "["],
    ["KC_NUBS", "KC_NONUS_BSLASH", "\\"],
    ["KC_SLCK", "KC_SCROLLLOCK", "ScrLk"],
    ["KC_PGDN", "KC_PGDOWN", "PgDn"],
    ["KC_P1", "KC_KP_1", "1"],
    ["KC_MPLY", "KC_MEDIA_PLAY_PAUSE", "⏯"],
  ])("%s and %s read %s", (via, vial, label) => {
    expect(keycodes.get(via)?.label).toBe(label);
    expect(keycodes.get(vial)).toEqual(keycodes.get(via));
  });

  test("letters are upper case", () => {
    expect(keycodes.get("KC_Q")?.label).toBe("Q");
  });

  test("holds about 230 core keycodes", () => {
    const entries = new Set(keycodes.values());
    expect(entries.size).toBeGreaterThanOrEqual(215);
    expect(entries.size).toBeLessThanOrEqual(250);
  });
});
