// The format's documents. Each glossary name is the strict normalised type;
// its `Input` twin is what an author may write.

/** A Key as written. Positions and sizes are in key units. */
export interface KeyInput {
  /** Distance from the Layout's left edge, in key units. */
  x: number;
  /** Distance from the Layout's top edge, in key units. */
  y: number;
  /** Width in key units. Defaults to 1. */
  w?: number;
  /** Height in key units. Defaults to 1. */
  h?: number;
}

/** One physical key on a Layout, with every default applied. */
export interface Key {
  /** Distance from the Layout's left edge, in key units. */
  x: number;
  /** Distance from the Layout's top edge, in key units. */
  y: number;
  /** Width in key units. */
  w: number;
  /** Height in key units. */
  h: number;
}

/**
 * The physical geometry of one build of a keyboard, as written.
 *
 * `keys` is ordered, and that order is how every Keymap on the Layout
 * matches its Bindings to Keys.
 */
export interface LayoutInput {
  kind: "layout";
  /** The format's major version. */
  version: 1;
  /** A handle Keymaps refer to: non-empty, with no whitespace. */
  id: string;
  /** Human text, shown in the board's title. Defaults to `id` there. */
  name?: string;
  /** At least one Key, in a fixed order. */
  keys: KeyInput[];
}

/** A Layout with every default applied, as {@link validate} returns it. */
export interface Layout {
  kind: "layout";
  /** The format's major version. */
  version: 1;
  /** The handle Keymaps refer to. */
  id: string;
  /** Human text, shown in the board's title. */
  name?: string;
  /** Every Key, in the order Keymaps match their Bindings to. */
  keys: Key[];
}

/** A Binding as written: a bare string is the Label shown on a tap. */
export type BindingInput = string;

/** What one Key does on one Layer. */
export interface Binding {
  /** The Label shown for a tap, as plain text. */
  tap: string;
}

/** A Layer as written. */
export interface LayerInput {
  /** Unique within its Keymap: non-empty, with no whitespace. */
  id: string;
  /** Shown on the Layer's tab and heading. Defaults to `id` there. */
  name?: string;
  /** One Binding per Key, in the Layout's key order. */
  bindings: BindingInput[];
}

/** A Layer with its Bindings normalised, as {@link check} returns it. */
export interface Layer {
  /** Unique within its Keymap. */
  id: string;
  /** Shown on the Layer's tab and heading. */
  name?: string;
  /** One Binding per Key, in the Layout's key order. */
  bindings: Binding[];
}

/**
 * An ordered set of named Layers placed on one Layout, as written.
 * The first Layer is the base.
 */
export interface KeymapInput {
  kind: "keymap";
  /** The format's major version. */
  version: 1;
  /** A handle, and the default anchor root of the rendered board. */
  id: string;
  /** Human text, shown in the board's title. Defaults to `id` there. */
  name?: string;
  /** The `id` of the Layout this Keymap sits on. */
  layout: string;
  /** At least one Layer; the first is the base. */
  layers: LayerInput[];
}

/** A Keymap joined to its Layout and normalised, as {@link check} returns it. */
export interface Keymap {
  kind: "keymap";
  /** The format's major version. */
  version: 1;
  /** A handle, and the default anchor root of the rendered board. */
  id: string;
  /** Human text, shown in the board's title. */
  name?: string;
  /** The `id` of the Layout this Keymap sits on. */
  layout: string;
  /** Every Layer; the first is the base. */
  layers: Layer[];
}
