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
  /** Rotation in clockwise degrees about `rx`, `ry`. Defaults to 0. */
  r?: number;
  /** The x of the point the Key turns about, in key units. Required when `r` is not 0. */
  rx?: number;
  /** The y of the point the Key turns about, in key units. Required when `r` is not 0. */
  ry?: number;
  /**
   * The x of a second rectangle, as KLE writes an ISO Enter: an offset from
   * the Key's `x`, in key units, turning with the Key. Defaults to 0 once
   * any of `x2`, `y2`, `w2` and `h2` is written.
   */
  x2?: number;
  /** The y of the second rectangle: an offset from the Key's `y`, in key units. Defaults to 0. */
  y2?: number;
  /** The width of the second rectangle, in key units. Defaults to the Key's `w`. */
  w2?: number;
  /** The height of the second rectangle, in key units. Defaults to the Key's `h`. */
  h2?: number;
  /**
   * The Half of a split keyboard the Key sits on. A Layout whose Keys name no
   * Half is one piece; once one Key names a Half, every Key must.
   */
  half?: Half;
  /**
   * The Line the Key is read in: a whole number from 0. A Half whose Keys
   * name Lines is read Line by Line, lowest first, gaps allowed, and each
   * Line left to right. Once one Key of a Half names a Line, every Key of
   * that Half must; on a one-piece Layout, every Key. A Half without Lines
   * is read by where its Keys sit. It never changes the Layout's Key order.
   */
  line?: number;
  /**
   * A handle unique within the Layout, such as `j` or `lthumb1`, that keyed
   * Bindings name the Key by. Any non-empty string; it never becomes an anchor.
   */
  id?: string;
}

/** The side of a split keyboard a Key sits on. */
export type Half = "left" | "right";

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
  /** Rotation in clockwise degrees about `rx`, `ry`; 0 when the Key is not rotated. */
  r: number;
  /** The x of the point the Key turns about, in key units. Always set when `r` is not 0. */
  rx?: number;
  /** The y of the point the Key turns about, in key units. Always set when `r` is not 0. */
  ry?: number;
  /**
   * The x of a second rectangle, such as an ISO Enter's: an offset from `x`,
   * in key units, turning with the Key. A Key has all four of `x2`, `y2`,
   * `w2` and `h2`, or none.
   */
  x2?: number;
  /** The y of the second rectangle: an offset from `y`, in key units. */
  y2?: number;
  /** The width of the second rectangle, in key units. */
  w2?: number;
  /** The height of the second rectangle, in key units. */
  h2?: number;
  /** The Half the Key sits on. Either every Key of a Layout has one, or none does. */
  half?: Half;
  /** The Line the Key is read in. Either every Key of a Half has one, or none does. */
  line?: number;
  /** A handle unique within the Layout, which keyed Bindings name the Key by. */
  id?: string;
}

/**
 * The physical geometry of one build of a keyboard, as written.
 *
 * `keys` is ordered, and that order is how every Keymap on the Layout
 * matches its Bindings to Keys.
 */
export interface LayoutInput {
  /** The JSON Schema the document is written against, for editors. Never read. */
  $schema?: string;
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

/**
 * A Binding as written. A bare string is the Label shown on a tap, short for
 * `{ tap: "…" }`. The object form adds what a hold does, a Role, a spoken
 * name and the firmware code it came from. `null` is transparent: the Key falls through to the
 * Layer below, and the board draws it as its base Binding. It is an error on
 * the base Layer. `{ none: true }` does nothing, and carries no other field.
 */
export type BindingInput = string | null | TapHoldBinding | NoneBinding;

/** What one Key does on one Layer: a tap, a hold or both, transparent, or none. */
export type Binding = TapHoldBinding | TransparentBinding | NoneBinding;

/**
 * A Binding that does something on a tap, on a hold, or both. It needs at
 * least one of `tap` and `hold`; with only a hold, the Key shows no tap.
 */
export interface TapHoldBinding {
  /** The Label shown for a tap, as plain text, or a Layer action. */
  tap?: string | LayerTap;
  /** What a hold does: a modifier's Label, such as `Shift`, or a Layer held active. */
  hold?: string | LayerHold;
  /**
   * The `id` of one of the Keymap's Roles. It wins over any {@link Role.match}.
   * In a Keymap {@link check} returns, it is the Role the Binding ends up
   * with, whichever way it got it.
   */
  role?: string;
  /**
   * The spoken name of the first Label the Key shows, for a Label that reads
   * badly aloud, such as `Play/Pause` for `⏯`. That is the tap's Label, or
   * for a Binding that only holds, the hold's. A screen reader hears it
   * instead of the Label. A Layer action reads as its Layer, so it never
   * takes this name.
   */
  name?: string;
  /** The firmware code the Binding came from, such as `KC_MPLY`. Never rendered. */
  code?: string;
}

/**
 * A Layer action on a tap. The Key is labelled with the target Layer's name,
 * and on the board it switches to that Layer when clicked.
 */
export interface LayerTap {
  /** The `id` of a Layer in the same Keymap. */
  layer: string;
  /**
   * `toggle` turns the Layer on until the Key is tapped again, `to` switches
   * to it and leaves it on, and `oneshot` keeps it on for the next key only.
   */
  mode: LayerMode;
}

/** How a tapped Layer action reaches its Layer. */
export type LayerMode = "toggle" | "to" | "oneshot";

/** A Layer action on a hold: it keeps the Layer active while the Key is held. */
export interface LayerHold {
  /** The `id` of a Layer in the same Keymap. */
  layer: string;
}

/** A Binding that falls through to the Layer below. Never on the base Layer. */
export interface TransparentBinding {
  transparent: true;
}

/** A Binding that does nothing. */
export interface NoneBinding {
  none: true;
}

/**
 * An owner-defined name for a kind of Binding, such as modifier or
 * navigation, that styling and the Legend select on. A Keymap's Roles, in order, are its
 * Legend.
 */
export interface Role {
  /** Unique within its Keymap: non-empty, with no whitespace. Keys carry it as `data-role`. */
  id: string;
  /** The text the Legend shows for the Role. Non-empty. */
  label: string;
  /**
   * Labels that give a Binding this Role, compared exactly with the first
   * Label the Binding shows: its tap's, or for a Binding that only holds, its
   * hold's. A Layer action has no Label of its own, so it is never matched. A
   * Binding's own `role` wins, and of two Roles listing one Label, the first
   * wins.
   */
  match?: string[];
}

/** A Layer as written. */
export interface LayerInput {
  /** Unique within its Keymap: non-empty, with no whitespace. */
  id: string;
  /** Shown on the Layer's tab and heading. Defaults to `id` there. */
  name?: string;
  /**
   * One Binding per Key in the Layout's key order, or an object keyed by Key
   * `id` in which every Key left out is transparent.
   */
  bindings: BindingInput[] | Record<string, BindingInput>;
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
  /** The JSON Schema the document is written against, for editors. Never read. */
  $schema?: string;
  kind: "keymap";
  /** The format's major version. */
  version: 1;
  /** A handle, and the default anchor root of the rendered board. */
  id: string;
  /** Human text, shown in the board's title. Defaults to `id` there. */
  name?: string;
  /** The `id` of the Layout this Keymap sits on. */
  layout: string;
  /** The Keymap's Roles, in the order the Legend lists them. */
  roles?: Role[];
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
  /** The Keymap's Roles, in the order the Legend lists them; empty when it declares none. */
  roles: Role[];
  /**
   * Every Layer; the first is the base. Each Binding carries the Role it
   * ends up with, given directly or through a `match`.
   */
  layers: Layer[];
}
