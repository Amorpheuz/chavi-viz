// Geometry the browser draws, against the Layout it was rendered from: shared
// by base.css's tests and the theme's, which checks Ink leaves Keys in place.
import { expect } from "vite-plus/test";

import type { KeymapInput, LayoutInput } from "../../src/index.ts";

export const box = (el: Element): DOMRect => el.getBoundingClientRect();

/** A Keymap on `layout` whose base Layer Labels each Key with its place in the Layout. */
export function numbered(layout: LayoutInput): KeymapInput {
  return {
    kind: "keymap",
    version: 1,
    id: `${layout.id}-numbered`,
    layout: layout.id,
    layers: [{ id: "base", bindings: layout.keys.map((_, i) => String(i)) }],
  };
}

/** A Key's corners as turned, in key units. Written apart from the renderer's, on purpose. */
export function turned(key: LayoutInput["keys"][number], inset = 0): [number, number][] {
  const { x, y, w = 1, h = 1, r = 0, rx = 0, ry = 0 } = key;
  const a = (r * Math.PI) / 180;
  return [
    [x + inset, y + inset],
    [x + w - inset, y + inset],
    [x + inset, y + h - inset],
    [x + w - inset, y + h - inset],
  ].map(([px, py]) => [
    rx + (px! - rx) * Math.cos(a) - (py! - ry) * Math.sin(a),
    ry + (px! - rx) * Math.sin(a) + (py! - ry) * Math.cos(a),
  ]);
}

export type WrittenKey = LayoutInput["keys"][number];

/** A Key's second rectangle as a Key of its own, turning about the same point, as KLE defines it. */
export const secondRectangle = (key: WrittenKey): WrittenKey => ({
  ...key,
  x: key.x + (key.x2 ?? 0),
  y: key.y + (key.y2 ?? 0),
  w: key.w2 ?? key.w ?? 1,
  h: key.h2 ?? key.h ?? 1,
});

export const hasSecondRectangle = (key: WrittenKey): boolean =>
  [key.x2, key.y2, key.w2, key.h2].some((field) => field !== undefined);

/** Every corner of every Key's rectangles as turned, in key units. */
export const allCorners = (layout: LayoutInput): [number, number][] =>
  layout.keys.flatMap((key) => [
    ...turned(key),
    ...(hasSecondRectangle(key) ? turned(secondRectangle(key)) : []),
  ]);

/**
 * Checks drawn boxes against the Layout on one board, within half a pixel:
 * a box against some corners as turned, in key units, times the unit, from
 * the corner of the board that holds every Key's rectangles as turned. The
 * right Half's boxes sit `shift` pixels further right.
 */
export function onBoard(board: HTMLElement, layout: LayoutInput, unit: number) {
  const all = allCorners(layout);
  const left = Math.min(...all.map(([x]) => x));
  const top = Math.min(...all.map(([, y]) => y));
  const origin = box(board.querySelector(".chavi-board")!);
  return (r: DOMRect, corners: [number, number][], at: string, shift = 0): void => {
    const xs = corners.map(([x]) => x);
    const ys = corners.map(([, y]) => y);
    expect(r.left - origin.left, at).toBeCloseTo((Math.min(...xs) - left) * unit + shift, 0);
    expect(r.top - origin.top, at).toBeCloseTo((Math.min(...ys) - top) * unit, 0);
    expect(r.right - origin.left, at).toBeCloseTo((Math.max(...xs) - left) * unit + shift, 0);
    expect(r.bottom - origin.top, at).toBeCloseTo((Math.max(...ys) - top) * unit, 0);
  };
}

/**
 * Each Key's box, as the browser draws it turned, against the Layout: its
 * corners turned about its origin, times the unit, from the board's
 * top-left corner. The right Half's Keys sit `splitGap` further right.
 */
export function expectTurnedKeysAt(
  board: HTMLElement,
  layout: LayoutInput,
  unit: number,
  gap: number,
  splitGap = 0,
): void {
  const expectBox = onBoard(board, layout, unit);
  const keys = [...board.querySelectorAll<HTMLElement>(".chavi-key")];
  expect(keys).toHaveLength(layout.keys.length);
  for (const key of keys) {
    const k = Number(key.textContent);
    const written = layout.keys[k]!;
    const corners = turned(written, gap / 2 / unit);
    const shift = written.half === "right" ? splitGap : 0;
    const r = box(key);
    const at = `Key ${k}`;
    expectBox(r, corners, at, shift);
    const rotate = getComputedStyle(key).rotate;
    expect(rotate === "none" ? 0 : Number.parseFloat(rotate), at).toBeCloseTo(written.r ?? 0, 3);
  }
}
