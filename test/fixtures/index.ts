// Test Layouts and Keymaps, written by hand for this repo and MIT like the rest of it.
// JSON loses the literal types of `kind` and `version`, hence the casts.
import type { KeymapInput, LayoutInput } from "../../src/index.ts";
import numpadNavKeymap from "./numpad/numpad-nav.keymap.json" with { type: "json" };
import numpadKeymap from "./numpad/numpad.keymap.json" with { type: "json" };
import numpadLayout from "./numpad/numpad.layout.json" with { type: "json" };

/** A Layout and a Keymap on it. */
export interface Fixture {
  layout: LayoutInput;
  keymap: KeymapInput;
}

/** A 17-key numpad: one piece, one Layer, with 2u-tall and 2u-wide Keys, each with an id. */
export const numpad: Fixture = {
  layout: numpadLayout as LayoutInput,
  keymap: numpadKeymap as KeymapInput,
};

/**
 * The numpad with three Layers: Base as a list, Nav keyed by Key id, and Fn
 * as a list of mostly transparent Keys. Each upper Layer has a none Key.
 */
export const numpadNav: Fixture = {
  layout: numpadLayout as LayoutInput,
  keymap: numpadNavKeymap as KeymapInput,
};
