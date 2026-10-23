// The render tree: what a board shows, in key units and plain text, before
// any markup. HTML is one way to draw it; a later SVG renderer can reuse it.
// It is internal and never exported.
import type { Keymap, Layout } from "../types.ts";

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
  tap: string;
}

/** Rounds to a thousandth of a key unit, so floating-point noise never reaches the markup. */
const round = (n: number): number => Math.round(n * 1000) / 1000 || 0;

export function buildTree(layout: Layout, keymap: Keymap, headingLevel: HeadingLevel): BoardNode {
  const left = Math.min(...layout.keys.map((key) => key.x));
  const top = Math.min(...layout.keys.map((key) => key.y));
  const w = Math.max(...layout.keys.map((key) => key.x + key.w)) - left;
  const h = Math.max(...layout.keys.map((key) => key.y + key.h)) - top;

  return {
    id: keymap.id,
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
            tap: layer.bindings[k]!.tap,
          })),
        },
      ],
    })),
  };
}
