// The render tree: what a board shows, in key units and plain text, before
// any markup. HTML is one way to draw it; a later SVG renderer can reuse it.
// It is internal and never exported.
import type { Binding, Key, Keymap, LayerTap, Layout, TapHoldBinding } from "../types.ts";

export interface BoardNode {
  /** The anchor root every id on the board grows from. */
  id: string;
  headingLevel: HeadingLevel;
  layoutName: string;
  keymapName: string;
  layers: LayerNode[];
}

export type HeadingLevel = 1 | 2 | 3 | 4 | 5;

export interface LayerNode {
  id: string;
  name: string;
  checked: boolean;
  /** The width the board's groups need side by side, in key units. */
  span: number;
  groups: GroupNode[];
}

/** A Half, or the whole of a one-piece board. */
export interface GroupNode {
  /** The group's box: its offset from the board's top and its size. */
  y: number;
  w: number;
  h: number;
  keys: KeyNode[];
}

export interface KeyNode {
  /** Placed from its group's top-left corner. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Set on a Key that falls through or does nothing; such a Key is hidden from a screen reader. */
  binding?: "transparent" | "none";
  /**
   * What a tap shows, whenever the Key draws a Binding; empty for a Binding
   * that only holds. A transparent Key draws its base Binding's.
   */
  tap?: LabelNode;
  /** What a hold shows, after the tap. */
  hold?: LabelNode;
  /**
   * On an upper Layer, what the base Key this one sits on is called: its
   * spoken base Label, else its id, else "an empty Key".
   */
  on?: string;
}

/** One Label on a Key: a tap's or a hold's. */
export interface LabelNode {
  /** The text drawn. A change of Layer draws the target Layer's name. */
  text: string;
  /** Hidden words read before the text, such as "Toggle " or ", hold: ". */
  before?: string;
  /** Hidden words read instead of the text, which is then hidden from a screen reader. */
  spoken?: string;
  /** Set on a change of Layer: how the Key reaches the Layer. */
  mode?: LayerTap["mode"] | "hold";
  /** The id of the Layer a click on this Label switches the board to. */
  link?: string;
}

/** Rounds to a thousandth of a key unit, so floating-point noise never reaches the markup. */
const round = (n: number): number => Math.round(n * 1000) / 1000 || 0;

export function buildTree(
  layout: Layout,
  keymap: Keymap,
  { id, headingLevel }: Pick<BoardNode, "id" | "headingLevel">,
): BoardNode {
  const base = keymap.layers[0]!.bindings;
  const names = new Map(keymap.layers.map((layer) => [layer.id, layer.name ?? layer.id]));
  const left = Math.min(...layout.keys.map((key) => key.x));
  const top = Math.min(...layout.keys.map((key) => key.y));
  const w = Math.max(...layout.keys.map((key) => key.x + key.w)) - left;
  const h = Math.max(...layout.keys.map((key) => key.y + key.h)) - top;

  return {
    id,
    headingLevel,
    layoutName: layout.name ?? layout.id,
    keymapName: keymap.name ?? keymap.id,
    layers: keymap.layers.map((layer, i) => ({
      id: layer.id,
      name: layer.name ?? layer.id,
      checked: i === 0,
      span: round(w),
      groups: [
        {
          y: 0,
          w: round(w),
          h: round(h),
          keys: layout.keys.map((key, k) => ({
            x: round(key.x - left),
            y: round(key.y - top),
            w: round(key.w),
            h: round(key.h),
            ...face(layer.bindings[k]!, base[k]!, key, i > 0, names),
          })),
        },
      ],
    })),
  };
}

/** A Layer's name by its id: its `name`, else its id. */
type LayerNames = ReadonlyMap<string, string>;

const doesSomething = (binding: Binding): binding is TapHoldBinding =>
  !("none" in binding) && !("transparent" in binding);

/**
 * What a Key shows on one Layer, given the base Binding beneath it. The base
 * Layer is never transparent, so a transparent Key draws the base Binding,
 * though not as a link: it is hidden from a screen reader, and dimmed.
 */
function face(
  binding: Binding,
  base: Binding,
  key: Key,
  upper: boolean,
  names: LayerNames,
): Pick<KeyNode, "binding" | "tap" | "hold" | "on"> {
  if ("none" in binding) return { binding: "none" };
  if ("transparent" in binding)
    return { binding: "transparent", ...(doesSomething(base) ? labels(base, names, false) : {}) };
  return { ...labels(binding, names, true), ...(upper ? { on: baseName(base, key, names) } : {}) };
}

const modeWords: Record<LayerTap["mode"], string> = {
  toggle: "Toggle ",
  to: "Switch to ",
  oneshot: "One-shot ",
};

/**
 * A Binding's tap and hold Labels, with the words a screen reader hears for
 * each. The Binding's spoken name belongs to the first Label it shows: the
 * tap's, or for a Binding that only holds, the hold's. A change of Layer is
 * already spoken as its Layer's name, so it never takes one.
 */
function labels(
  binding: TapHoldBinding,
  names: LayerNames,
  link: boolean,
): Pick<KeyNode, "tap" | "hold"> {
  const { tap, hold, name } = binding;
  const named = name === undefined ? {} : { spoken: name };
  const layerLabel = (
    layer: string,
    mode: NonNullable<LabelNode["mode"]>,
    before: string,
  ): LabelNode => ({
    text: names.get(layer)!,
    before,
    mode,
    ...(link ? { link: layer } : {}),
  });
  const tapLabel: LabelNode =
    tap === undefined
      ? { text: "" }
      : typeof tap === "string"
        ? { text: tap, ...named }
        : layerLabel(tap.layer, tap.mode, modeWords[tap.mode]);
  if (hold === undefined) return { tap: tapLabel };
  // After a tap the hold reads as a second phrase; alone it needs no comma.
  const before = tap === undefined ? "hold: " : ", hold: ";
  return {
    tap: tapLabel,
    hold:
      typeof hold === "string"
        ? { text: hold, before, ...(tap === undefined ? named : {}) }
        : layerLabel(hold.layer, "hold", before),
  };
}

/**
 * How an upper Layer's Key names the spot it sits on: by what a reader hears
 * first from the base Key there, its first Label or that Label's spoken name.
 * A Layer key is "the Nav key", so it never reads as a Layer. When the base
 * Key does nothing, the spot is named by the Key's id.
 */
function baseName(base: Binding, key: Key, names: LayerNames): string {
  if (doesSomething(base)) {
    // validate makes sure a Binding has a tap or a hold.
    const first = base.tap ?? base.hold!;
    return typeof first === "string" ? (base.name ?? first) : `the ${names.get(first.layer)!} key`;
  }
  return key.id ?? "an empty Key";
}
