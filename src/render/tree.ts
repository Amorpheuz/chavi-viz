// The render tree: what a board shows, in key units and plain text, before
// any markup. HTML is one way to draw it; a later SVG renderer can reuse it.
// It is internal and never exported.
import type { Binding, Key, Keymap, Layout } from "../types.ts";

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
  /** The Label drawn, if any. A transparent Key draws its base Binding's. */
  tap?: string;
  /**
   * On an upper Layer, what the base Key this one sits on is called: its
   * spoken base Label, else its id, else "an empty Key".
   */
  on?: string;
}

/** Rounds to a thousandth of a key unit, so floating-point noise never reaches the markup. */
const round = (n: number): number => Math.round(n * 1000) / 1000 || 0;

export function buildTree(
  layout: Layout,
  keymap: Keymap,
  { id, headingLevel }: Pick<BoardNode, "id" | "headingLevel">,
): BoardNode {
  const base = keymap.layers[0]!.bindings;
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
            ...face(layer.bindings[k]!, base[k]!, key, i > 0),
          })),
        },
      ],
    })),
  };
}

/**
 * What a Key shows on one Layer, given the base Binding beneath it. The base
 * Layer is never transparent, so a transparent Key draws the base Binding.
 */
function face(
  binding: Binding,
  base: Binding,
  key: Key,
  upper: boolean,
): Pick<KeyNode, "binding" | "tap" | "on"> {
  if ("none" in binding) return { binding: "none" };
  if ("transparent" in binding)
    return { binding: "transparent", ...("tap" in base ? { tap: base.tap } : {}) };
  return { tap: binding.tap, ...(upper ? { on: baseName(base, key) } : {}) };
}

/**
 * How an upper Layer's Key names the spot it sits on: by the base Label a
 * reader would see there, or when the base Key does nothing, by its id.
 */
const baseName = (base: Binding, key: Key): string =>
  "tap" in base ? base.tap : (key.id ?? "an empty Key");
