import { describe, expect, test } from "vite-plus/test";

import { readBindings, type SourceLayer, type TapDance } from "../../../src/importers/bindings.ts";
import {
  keycodes,
  type KeycodeTable,
  type KeyLabel,
  type Labels,
} from "../../../src/importers/keycodes.ts";

/** One Key per code, in a one-row matrix, on as many Layers as `layerCount`. */
function bind(
  codes: unknown[],
  {
    layerCount = 4,
    layer = 1,
    table = keycodes,
    custom,
    labels,
    tapDances,
  }: {
    layerCount?: number;
    layer?: number;
    table?: KeycodeTable;
    custom?: readonly (KeyLabel | undefined)[];
    labels?: Labels;
    tapDances?: readonly (TapDance | undefined)[];
  } = {},
) {
  const keys = codes.map((_, col) => ({ row: 0, col }));
  const layers: SourceLayer[] = Array.from({ length: layerCount }, (_, l) => ({
    codes: [
      codes.map((code, col) => ({
        code: l === layer ? code : "KC_A",
        path: `/keymap/layers/${l}/${col}`,
      })),
    ],
  }));
  const result = readBindings(keys, layers, table, { custom, labels, tapDances });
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
    ["MT(MOD_LCTL | MOD_LSFT,KC_ESC)", "Esc", "Ctrl+Shift"],
    ["MT(MOD_LGUI|MOD_LALT,KC_B)", "B", "Alt+GUI"],
    ["LCTL_T(KC_A)", "A", "Ctrl"],
    ["RSFT_T(KC_ENT)", "Enter", "Shift"],
    ["MEH_T(KC_F)", "F", "Ctrl+Shift+Alt"],
    ["ALL_T(KC_G)", "G", "Ctrl+Shift+Alt+GUI"],
  ])("%s", (code, tap, hold) => {
    expect(one(code)).toEqual({ binding: { tap, hold, code }, issues: [] });
  });
});

describe("modified keys read as their modifiers and the key", () => {
  test.each([
    ["LCTL(KC_A)", "Ctrl+A"],
    ["C(KC_A)", "Ctrl+A"],
    ["RCTL(KC_A)", "Ctrl+A"],
    ["LSFT(LCTL(KC_A))", "Ctrl+Shift+A"],
    ["LCA(KC_DEL)", "Ctrl+Alt+Del"],
    ["SGUI(KC_4)", "Shift+GUI+4"],
    ["HYPR(KC_SPC)", "Ctrl+Shift+Alt+GUI+Space"],
  ])("%s reads %s", (code, tap) => {
    expect(one(code)).toEqual({ binding: { tap, code }, issues: [] });
  });

  test("up to 8 deep; deeper shows as written, and is read quickly however deep", () => {
    const nest = (depth: number) => "LCTL(".repeat(depth) + "KC_A" + ")".repeat(depth);
    expect(one(nest(8))).toEqual({ binding: { tap: "Ctrl+A", code: nest(8) }, issues: [] });
    expect(one(nest(9))).toEqual({
      binding: { tap: nest(9), code: nest(9) },
      issues: [["warning", "unknown-keycode", "/keymap/layers/1/0"]],
    });

    // About 1 MB: read in a time that grows with its length, not its square.
    const started = performance.now();
    const { issues } = one(nest(200_000));
    expect(performance.now() - started).toBeLessThan(1000);
    expect(issues).toEqual([["warning", "unknown-keycode", "/keymap/layers/1/0"]]);
  });

  test("a symbol keeps its spoken name, with the modifiers", () => {
    expect(one("LGUI(KC_UP)").binding).toEqual({
      tap: "GUI+↑",
      name: "GUI+Up",
      code: "LGUI(KC_UP)",
    });
  });
});

/** A warning about the one Key `one` reads, on the Layer it reads. */
const warned = (code: string) => [["warning", code, "/keymap/layers/1/0"]];

// Each row of the spec's lossy-case table that the Bindings stage handles,
// named as the table names it; the catalogue test checks every row has one.
describe("lossy case: Unknown name, or any VIA hex", () => {
  test.each([["QK_UNHEARD_OF"], ["0x7E40"], ["0x0004"], ["LT(1,KC_NOPE)"], ["MT(MOD_BOGUS,KC_A)"]])(
    "%s shows as written",
    (code) => {
      expect(one(code)).toEqual({
        binding: { tap: code, code },
        issues: warned("unknown-keycode"),
      });
    },
  );

  test.each([
    ["MT(MOD_LCTL)"],
    ["LCTL(KC_NOPE)"],
    ["OSM(MOD_BOGUS)"],
    ["LM(1,MOD_BOGUS)"],
    ["DF(x)"],
    ["TT()"],
  ])("%s, a call chavi-viz can't read, shows as written", (code) => {
    expect(one(code)).toEqual({
      binding: { tap: code, code },
      issues: warned("unknown-keycode"),
    });
  });

  test("a keycode that isn't a string", () => {
    expect(one(5)).toEqual({ binding: { tap: "5", code: "5" }, issues: warned("unknown-keycode") });
  });
});

describe("lossy case: MACRO(n) / Mn", () => {
  test.each([
    ["MACRO(0)", "M0"],
    ["MACRO(12)", "M12"],
    ["M0", "M0"],
    ["M3", "M3"],
  ])("%s reads %s", (code, tap) => {
    expect(one(code)).toEqual({ binding: { tap, code }, issues: [] });
  });

  test("renamed through labels by its own spelling", () => {
    const labels = { "MACRO(1)": "Sign off", M2: "Paste plain" };
    expect(bind(["MACRO(1)", "M2"], { labels })).toEqual({
      bindings: [
        { tap: "Sign off", code: "MACRO(1)" },
        { tap: "Paste plain", code: "M2" },
      ],
      issues: [],
    });
  });
});

describe("lossy case: CUSTOM(n) / USERnn", () => {
  const custom = [{ label: "DPI+", name: "Default DPI Forward" }, undefined, { label: "Snipe" }];

  test.each([
    ["CUSTOM(0)", { tap: "DPI+", name: "Default DPI Forward" }],
    ["USER00", { tap: "DPI+", name: "Default DPI Forward" }],
    ["CUSTOM(2)", { tap: "Snipe" }],
    ["USER02", { tap: "Snipe" }],
  ])("%s takes its name from the definition", (code, binding) => {
    expect(one(code, { custom })).toEqual({ binding: { ...binding, code }, issues: [] });
  });

  test.each([["CUSTOM(1)"], ["USER01"], ["CUSTOM(3)"], ["USER07"]])(
    "%s, which the definition doesn't name, shows as written",
    (code) => {
      expect(one(code, { custom })).toEqual({
        binding: { tap: code, code },
        issues: warned("unknown-keycode"),
      });
    },
  );
});

describe("lossy case: LM(layer, mod)", () => {
  test("holds the Layer and drops the modifier", () => {
    expect(one("LM(2,MOD_LSFT)")).toEqual({
      binding: { hold: { layer: "layer-2" }, code: "LM(2,MOD_LSFT)" },
      issues: warned("layer-mod-dropped"),
    });
  });

  test("a Layer the saved keymap doesn't have keeps its code as the Label", () => {
    expect(one("LM(9, MOD_LCTL)")).toEqual({
      binding: { tap: "LM(9, MOD_LCTL)", code: "LM(9, MOD_LCTL)" },
      issues: warned("unknown-keycode"),
    });
  });
});

describe("lossy case: DF(n)", () => {
  test("reads DF n, as chavi-viz can't show a default Layer changing", () => {
    expect(one("DF(1)")).toEqual({
      binding: { tap: "DF 1", code: "DF(1)" },
      issues: warned("default-layer-unsupported"),
    });
  });
});

describe("lossy case: PDF(n)", () => {
  test("reads PDF n, as chavi-viz can't show a default Layer being saved", () => {
    expect(one("PDF(2)")).toEqual({
      binding: { tap: "PDF 2", code: "PDF(2)" },
      issues: warned("default-layer-unsupported"),
    });
  });
});

describe("lossy case: A Layer by C name", () => {
  // A keymap.c names its Layers, and `qmk c2json` keeps those names, but
  // nothing in the file says which Layer a name means.
  test.each([["MO(_NAV)"], ["LT(_RAISE, KC_SPC)"], ["TG(NAV)"], ["LM(_NAV, MOD_LSFT)"]])(
    "%s shows as written",
    (code) => {
      expect(one(code)).toEqual({
        binding: { tap: code, code },
        issues: warned("unknown-keycode"),
      });
    },
  );

  test("its message says to number the Layer", () => {
    const { issues } = readBindings(
      [{ row: 0, col: 0 }],
      [{ codes: [[{ code: "LT(_RAISE, KC_SPC)", path: "/keymap/layers/0/0" }]] }],
      keycodes,
    );
    expect(issues.map(({ message }) => message)).toEqual([
      "\"LT(_RAISE, KC_SPC)\" names its Layer _RAISE, and the file doesn't say which Layer that is, so the Key shows it as written. Give the Layer's number in its place.",
    ]);
  });
});

describe("lossy case: OSM(mod)", () => {
  test.each([
    ["OSM(MOD_LSFT)", "Shift"],
    ["OSM(MOD_RCTL)", "Ctrl"],
    ["OSM(MOD_LCTL|MOD_LALT)", "Ctrl+Alt"],
  ])("%s taps %s", (code, tap) => {
    expect(one(code)).toEqual({ binding: { tap, code }, issues: [] });
  });
});

describe("lossy case: TT(n)", () => {
  test("toggles the Layer on a tap and holds it on a hold", () => {
    expect(one("TT(3)")).toEqual({
      binding: {
        tap: { layer: "layer-3", mode: "toggle" },
        hold: { layer: "layer-3" },
        code: "TT(3)",
      },
      issues: [],
    });
  });
});

describe("lossy case: VIA's doubled right-hand mod names", () => {
  // VIA names a right-hand modifier by its own name and its left twin's.
  test.each([
    ["MT(MOD_LSFT | MOD_RSFT,KC_ENT)", { tap: "Enter", hold: "Shift" }],
    ["MT(MOD_LCTL | MOD_RCTL | MOD_LALT | MOD_RALT,KC_X)", { tap: "X", hold: "Ctrl+Alt" }],
    ["OSM(MOD_LGUI | MOD_RGUI)", { tap: "GUI" }],
    ["LM(1,MOD_LSFT | MOD_RSFT)", { hold: { layer: "layer-1" } }],
  ])("%s ORs the masks", (code, binding) => {
    expect(one(code).binding).toEqual({ ...binding, code });
  });

  test("and reads the right-hand modifier's Label", () => {
    const labels = { KC_RSFT: "R⇧" };
    expect(one("MT(MOD_LSFT | MOD_RSFT,KC_ENT)", { labels }).binding).toEqual({
      tap: "Enter",
      hold: "R⇧",
      code: "MT(MOD_LSFT | MOD_RSFT,KC_ENT)",
    });
  });
});

describe("the owner's labels, by source spelling, come first", () => {
  const labels = {
    KC_LGUI: "⌘",
    KC_RGUI: "⌘",
    KC_LALT: { label: "⌥", name: "Option" },
    KC_UP: "Up",
    KC_HUH: "Huh",
    "LT(1,KC_SPC)": "Nav",
  };

  test.each([
    ["KC_LGUI", { tap: "⌘" }],
    // A Label of the owner's replaces the table's spoken name too.
    ["KC_UP", { tap: "Up" }],
    ["KC_LALT", { tap: "⌥", name: "Option" }],
    ["LGUI(KC_C)", { tap: "⌘+C" }],
    ["LALT(KC_A)", { tap: "⌥+A", name: "Option+A" }],
    ["MT(MOD_RGUI,KC_A)", { tap: "A", hold: "⌘" }],
    ["OSM(MOD_LALT)", { tap: "⌥", name: "Option" }],
    ["LT(2,KC_UP)", { tap: "Up", hold: { layer: "layer-2" } }],
    // A whole code's Label replaces what its tap shows, never what it does.
    ["LT(1,KC_SPC)", { tap: "Nav", hold: { layer: "layer-1" } }],
  ])("%s", (code, binding) => {
    expect(one(code, { labels })).toEqual({ binding: { ...binding, code }, issues: [] });
  });

  test("a Layer action reads as its Layer, whatever the labels say", () => {
    const actions = { "MO(1)": "Fn", "TT(2)": "Sym", "LM(1,MOD_LSFT)": "Shifted" };
    expect(bind(["MO(1)", "TT(2)", "LM(1,MOD_LSFT)"], { labels: actions })).toEqual({
      bindings: [
        { hold: { layer: "layer-1" }, code: "MO(1)" },
        { tap: { layer: "layer-2", mode: "toggle" }, hold: { layer: "layer-2" }, code: "TT(2)" },
        { hold: { layer: "layer-1" }, code: "LM(1,MOD_LSFT)" },
      ],
      issues: [["warning", "layer-mod-dropped", "/keymap/layers/1/2"]],
    });
  });

  test("what a labelled code loses is still reported", () => {
    expect(one("DF(1)", { labels: { "DF(1)": "Qwerty" } })).toEqual({
      binding: { tap: "Qwerty", code: "DF(1)" },
      issues: warned("default-layer-unsupported"),
    });
  });

  test("a code chavi-viz can't name, once labelled, is no longer lost", () => {
    expect(one("KC_HUH", { labels })).toEqual({
      binding: { tap: "Huh", code: "KC_HUH" },
      issues: [],
    });
  });

  test("but never transparent or none", () => {
    const blank = { KC_TRNS: "T", KC_NO: "N" };
    expect(bind(["KC_TRNS", "KC_NO"], { labels: blank }).bindings).toEqual([null, { none: true }]);
  });

  test("and a label for something else changes nothing", () => {
    expect(one("KC_LCTL", { labels: { constructor: "x", KC_A: "a" } }).binding).toEqual({
      tap: "Ctrl",
      code: "KC_LCTL",
    });
  });
});

// Spelled as VIA 3 saved them from a real board, typed into its Any key.
describe("keycodes as VIA saves them", () => {
  test.each([
    ["MACRO(0)", { tap: "M0" }],
    ["TT(1)", { tap: { layer: "layer-1", mode: "toggle" }, hold: { layer: "layer-1" } }],
    ["DF(1)", { tap: "DF 1" }],
    ["LM(1,MOD_LSFT)", { hold: { layer: "layer-1" } }],
    ["OSM(MOD_LSFT)", { tap: "Shift" }],
    ["OSM(MOD_LCTL | MOD_RCTL)", { tap: "Ctrl" }],
    ["C(KC_C)", { tap: "Ctrl+C" }],
    ["C(S(KC_C))", { tap: "Ctrl+Shift+C" }],
    ["MEH(KC_A)", { tap: "Ctrl+Shift+Alt+A" }],
    ["MAGIC_TOGGLE_ALT_GUI", { tap: "Alt⇄GUI", name: "Swap Alt and GUI" }],
    ["MAGIC_TOGGLE_GUI", { tap: "GUI Lock" }],
  ])("%s", (code, binding) => {
    expect(one(code).binding).toEqual({ ...binding, code });
  });
});

// Spelled as Vial saves them: its layer-taps name the Layer in the function.
describe("keycodes as Vial saves them", () => {
  test.each([
    ["LT1(KC_SPACE)", { tap: "Space", hold: { layer: "layer-1" } }],
    ["LT0(KC_ESCAPE)", { tap: "Esc", hold: { layer: "layer-0" } }],
    ["LCG_T(KC_A)", { tap: "A", hold: "Ctrl+GUI" }],
    ["RCG_T(KC_B)", { tap: "B", hold: "Ctrl+GUI" }],
    ["C_S(KC_C)", { tap: "Ctrl+Shift+C" }],
    ["OSM(MOD_LCTL|MOD_LSFT)", { tap: "Ctrl+Shift" }],
    ["USER00", { tap: "USER00" }],
  ])("%s", (code, binding) => {
    expect(one(code).binding).toEqual({ ...binding, code });
  });

  test("a layer-tap to a Layer the keymap doesn't have keeps its code", () => {
    expect(one("LT9(KC_A)")).toEqual({
      binding: { tap: "LT9(KC_A)", code: "LT9(KC_A)" },
      issues: warned("unknown-keycode"),
    });
  });
});

// Keys VIA and Vial save under their own, older names, which a QMK keymap
// spells by QMK's short alias or its full name. Each reads alike whichever
// spelling the file uses.
describe("keycodes VIA, Vial and QMK share", () => {
  test.each([
    [
      "NK_TOGG",
      "QK_MAGIC_TOGGLE_NKRO",
      "MAGIC_TOGGLE_NKRO",
      { tap: "NKRO", name: "N-key rollover on/off" },
    ],
    [
      "AG_SWAP",
      "QK_MAGIC_SWAP_ALT_GUI",
      "MAGIC_SWAP_ALT_GUI",
      { tap: "Alt⇄GUI On", name: "Swap Alt and GUI on" },
    ],
    [
      "AG_NORM",
      "QK_MAGIC_UNSWAP_ALT_GUI",
      "MAGIC_UNSWAP_ALT_GUI",
      { tap: "Alt⇄GUI Off", name: "Swap Alt and GUI off" },
    ],
    // Tri-layer keys: which Layers they reach is set in the firmware, not
    // the keymap, so they read as keys of their own, not Layer actions.
    ["TL_LOWR", "QK_TRI_LAYER_LOWER", "FN_MO13", { tap: "Lower", name: "Tri-layer lower" }],
    ["TL_UPPR", "QK_TRI_LAYER_UPPER", "FN_MO23", { tap: "Upper", name: "Tri-layer upper" }],
  ])("%s, %s and VIA's %s", (qmk, full, via, binding) => {
    for (const code of [qmk, full, via]) {
      expect(one(code)).toEqual({ binding: { ...binding, code }, issues: [] });
    }
  });

  // RGB modes: VIA and Vial save QMK's short alias, so the alias is the VIA
  // spelling too. VIA has no test or twinkle key, and Vial no twinkle.
  test.each([
    ["RGB_M_P", "RGB_MODE_PLAIN", { tap: "RGB Plain", name: "Plain RGB mode" }],
    ["RGB_M_B", "RGB_MODE_BREATHE", { tap: "RGB Breathe", name: "Breathing RGB mode" }],
    ["RGB_M_R", "RGB_MODE_RAINBOW", { tap: "RGB Rainbow", name: "Rainbow RGB mode" }],
    ["RGB_M_SW", "RGB_MODE_SWIRL", { tap: "RGB Swirl", name: "Swirl RGB mode" }],
    ["RGB_M_SN", "RGB_MODE_SNAKE", { tap: "RGB Snake", name: "Snake RGB mode" }],
    ["RGB_M_K", "RGB_MODE_KNIGHT", { tap: "RGB Knight", name: "Knight Rider RGB mode" }],
    ["RGB_M_X", "RGB_MODE_XMAS", { tap: "RGB Xmas", name: "Christmas RGB mode" }],
    ["RGB_M_G", "RGB_MODE_GRADIENT", { tap: "RGB Gradient", name: "Gradient RGB mode" }],
    ["RGB_M_T", "RGB_MODE_RGBTEST", { tap: "RGB Test", name: "RGB test mode" }],
    ["RGB_M_TW", "RGB_MODE_TWINKLE", { tap: "RGB Twinkle", name: "Twinkle RGB mode" }],
  ])("%s, also VIA's spelling, and %s", (alias, full, binding) => {
    for (const code of [alias, full]) {
      expect(one(code)).toEqual({ binding: { ...binding, code }, issues: [] });
    }
  });

  // Space Cadet Shift: a parenthesis on a tap, Shift on a hold, as a mod-tap reads.
  test.each([
    ["SC_LSPO", "QK_SPACE_CADET_LEFT_SHIFT_PARENTHESIS_OPEN", "KC_LSPO", "("],
    ["SC_RSPC", "QK_SPACE_CADET_RIGHT_SHIFT_PARENTHESIS_CLOSE", "KC_RSPC", ")"],
  ])("%s, %s and VIA's %s", (qmk, full, via, tap) => {
    for (const code of [qmk, full, via]) {
      expect(one(code)).toEqual({ binding: { tap, hold: "Shift", code }, issues: [] });
    }
  });

  test("Space Cadet reads the owner's Labels for its parenthesis and its Shift", () => {
    const labels = { KC_LPRN: "Open", KC_LSFT: "⇧", KC_RSFT: "R⇧" };
    expect(one("SC_LSPO", { labels }).binding).toEqual({ tap: "Open", hold: "⇧", code: "SC_LSPO" });
    expect(one("SC_RSPC", { labels }).binding).toEqual({ tap: ")", hold: "R⇧", code: "SC_RSPC" });
  });
});

describe("lossy case: Vial TD(n)", () => {
  // As a .vil saves each tap dance: on tap, on hold, on double tap, on tap
  // and hold, then its tapping term.
  const dance = (tap: string, hold: string, doubleTap = "KC_NO", tapHold = "KC_NO"): TapDance => ({
    tap,
    hold,
    doubleTap,
    tapHold,
  });
  const tapDances = [
    dance("KC_A", "KC_LCTL"),
    dance("KC_ESC", "MO(2)"),
    dance("KC_A", "KC_NO", "KC_B"),
    dance("KC_NO", "KC_NO", "KC_NO", "KC_C"),
    dance("KC_NO", "KC_NO"),
    dance("KC_HUH", "KC_NO"),
    dance("KC_LEFT", "TG(1)"),
    dance("KC_NO", "LM(1,MOD_LSFT)"),
    dance("LSFT_T(KC_A)", "KC_NO"),
  ];
  const td = (n: number, labels: Labels = {}) => one(`TD(${n})`, { tapDances, labels });

  test("maps the tap slot to the tap and the hold slot to the hold", () => {
    expect(td(0)).toEqual({ binding: { tap: "A", hold: "Ctrl", code: "TD(0)" }, issues: [] });
    expect(td(1).binding).toEqual({ tap: "Esc", hold: { layer: "layer-2" }, code: "TD(1)" });
  });

  test("warns that a double tap or a tap and hold isn't shown", () => {
    expect(td(2)).toEqual({
      binding: { tap: "A", code: "TD(2)" },
      issues: warned("tap-dance-partial"),
    });
  });

  test("with only a double tap or a tap and hold, shows its code", () => {
    expect(td(3)).toEqual({
      binding: { tap: "TD(3)", code: "TD(3)" },
      issues: warned("tap-dance-partial"),
    });
  });

  test("with nothing in any slot, does nothing", () => {
    expect(td(4)).toEqual({ binding: { none: true }, issues: [] });
  });

  test("a slot chavi-viz can't name, or a tap dance the file lacks, shows its code", () => {
    expect(td(5)).toEqual({
      binding: { tap: "TD(5)", code: "TD(5)" },
      issues: warned("unknown-keycode"),
    });
    expect(td(9)).toEqual({
      binding: { tap: "TD(9)", code: "TD(9)" },
      issues: warned("unknown-keycode"),
    });
    // VIA has no tap dances to read.
    expect(one("TD(0)").issues).toEqual(warned("unknown-keycode"));
  });

  test("a hold slot that does more than hold is left out as partial", () => {
    expect(td(6)).toEqual({
      binding: { tap: "←", name: "Left", code: "TD(6)" },
      issues: warned("tap-dance-partial"),
    });
  });

  test("a tap slot's own hold is left out as partial", () => {
    expect(td(8)).toEqual({
      binding: { tap: "A", code: "TD(8)" },
      issues: warned("tap-dance-partial"),
    });
  });

  test("what a slot loses is warned about as it would be on its own", () => {
    expect(td(7)).toEqual({
      binding: { hold: { layer: "layer-1" }, code: "TD(7)" },
      issues: warned("layer-mod-dropped"),
    });
  });

  test("the owner's labels reach its slots, and the whole code", () => {
    expect(td(0, { KC_LCTL: "⌃" }).binding).toEqual({ tap: "A", hold: "⌃", code: "TD(0)" });
    expect(td(0, { "TD(0)": "A/⌃" }).binding).toEqual({
      tap: "A/⌃",
      hold: "Ctrl",
      code: "TD(0)",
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
    ["MAGIC_TOGGLE_GUI", "GU_TOGG", "GUI Lock"],
  ])("%s and %s read %s", (via, vial, label) => {
    expect(keycodes.get(via)?.label).toBe(label);
    expect(keycodes.get(vial)).toEqual(keycodes.get(via));
  });

  test("left and right modifiers read alike", () => {
    for (const [left, right] of [
      ["KC_LCTL", "KC_RCTL"],
      ["KC_LSFT", "KC_RSFT"],
      ["KC_LALT", "KC_RALT"],
      ["KC_LGUI", "KC_RGUI"],
    ] as const) {
      expect(keycodes.get(right)).toEqual(keycodes.get(left));
    }
  });

  test("names no platform's glyphs, which come only from labels", () => {
    const labels = [...keycodes.values()].map(({ label }) => label).join("");
    expect(labels).not.toMatch(/[⌘⌥⌃⇧❖⊞◆]/u);
  });

  test("arrows and media are symbols with a spoken name", () => {
    for (const code of [
      "KC_LEFT",
      "KC_RGHT",
      "KC_UP",
      "KC_DOWN",
      "KC_MUTE",
      "KC_VOLU",
      "KC_MNXT",
    ]) {
      const entry = keycodes.get(code);
      expect(entry?.label).toMatch(/^\P{L}+$/u);
      expect(entry?.name).toMatch(/\p{L}/u);
    }
  });

  test("letters are upper case", () => {
    expect(keycodes.get("KC_Q")?.label).toBe("Q");
  });

  test("holds between 215 and 275 distinct keycode entries", () => {
    const entries = new Set(keycodes.values());
    expect(entries.size).toBeGreaterThanOrEqual(215);
    expect(entries.size).toBeLessThanOrEqual(275);
  });
});
