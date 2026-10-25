// Test Layouts and Keymaps, written by hand for this repo and MIT like the rest of it.
// JSON loses the literal types of `kind` and `version`, hence the casts.
import type { KeymapInput, LayoutInput } from "../../src/index.ts";
import isoKeymap from "./iso/iso.keymap.json" with { type: "json" };
import isoLayout from "./iso/iso.layout.json" with { type: "json" };
import numpadHoldsKeymap from "./numpad/numpad-holds.keymap.json" with { type: "json" };
import numpadNavKeymap from "./numpad/numpad-nav.keymap.json" with { type: "json" };
import numpadKeymap from "./numpad/numpad.keymap.json" with { type: "json" };
import numpadLayout from "./numpad/numpad.layout.json" with { type: "json" };
import twinKeymap from "./twin/twin.keymap.json" with { type: "json" };
import twinLayout from "./twin/twin.layout.json" with { type: "json" };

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

/**
 * A split board of 30 Keys, each Half two staggered rows and a thumb cluster
 * of three Keys turned 15° outward about the cluster's outer corner. The
 * Layout lists Keys as a matrix would, with the right Half's columns from
 * the outside in, so its order is not reading order. Esc and 1 sit half a
 * Key below 2 to 9, so a board read by height alone starts "2 3 4 5 6 7 8 9
 * Esc 1". Base is a list with a Layer hold, a toggle and a named symbol;
 * Nav is keyed, with a none Key. Three Roles: modifiers and arrows marked by
 * `match`, and Layer keys marked on each Binding.
 */
export const twin: Fixture = {
  layout: twinLayout as LayoutInput,
  keymap: twinKeymap as KeymapInput,
};

/**
 * The ISO rows of a 65% board, shaped like the Kohaku's: from Tab to Shift,
 * with an ISO Enter written in the row of its upper part as KLE writes it, a
 * # beside its lower part, a split left Shift and a column of nav Keys. One
 * Layer.
 */
export const iso: Fixture = {
  layout: isoLayout as LayoutInput,
  keymap: isoKeymap as KeymapInput,
};
