// Test Layouts and Keymaps, written by hand for this repo and MIT like the rest of it.
// JSON loses the literal types of `kind` and `version`, hence the casts.
import type { KeymapInput, LayoutInput } from "../../src/index.ts";
import numpadHoldsKeymap from "./numpad/numpad-holds.keymap.json" with { type: "json" };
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

/**
 * The numpad with holds and Layer actions on four Layers: on Base, a tap with
 * a modifier hold, a tap with a Layer hold, a hold-only Layer key, a toggle
 * and a one-shot; on Base, Nav and Media, symbols with spoken names (Media's
 * carrying their firmware codes, and its Mute sitting on Base's named ÷); on
 * Fn, a hold-only modifier with a spoken name and a `to` back to Base.
 */
export const numpadHolds: Fixture = {
  layout: numpadLayout as LayoutInput,
  keymap: numpadHoldsKeymap as KeymapInput,
};
