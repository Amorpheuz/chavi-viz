import { expect } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import type { BindingInput, KeymapInput, LayoutInput } from "../../src/index.ts";
import { iso } from "../fixtures/index.ts";

/** Puts `html` in the page, in a `<main>` with `style`, and returns the board. */
export function mount(html: string, style = ""): HTMLElement {
  document.body.innerHTML = `<main style="${style}">${html}</main>`;
  return document.body.querySelector(".chavi")!;
}

/** Roles `r1` to `r<count>`, so slots 1 to `count`. */
const roles = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `r${i + 1}`, label: `Role ${i + 1}` }));

/** A row of `n` 1u Keys, A, B, C…, with a Keymap whose bindings `bind` writes. */
export function row(
  n: number,
  bind: (label: string, i: number) => BindingInput,
  roleCount: number,
): [LayoutInput, KeymapInput] {
  const keys = Array.from({ length: n }, (_, x) => ({ x, y: 0 }));
  return [
    { kind: "layout", version: 1, id: "row", keys },
    {
      kind: "keymap",
      version: 1,
      id: "row-main",
      layout: "row",
      roles: roles(roleCount),
      layers: [{ id: "base", bindings: keys.map((_, i) => bind(String.fromCharCode(65 + i), i)) }],
    },
  ];
}

/** The ISO block, its Enter given slot `slot` of seven Roles. */
export function isoWithEnterIn(slot: number | null): [LayoutInput, KeymapInput] {
  const layer = iso.keymap.layers[0]!;
  const bindings = (layer.bindings as string[]).map((tap) =>
    tap === "Enter" && slot !== null ? { tap, role: `r${slot}` } : tap,
  );
  return [iso.layout, { ...iso.keymap, roles: roles(7), layers: [{ ...layer, bindings }] }];
}

export const keyIn = (board: Element, slot: number | null): HTMLElement =>
  board.querySelector<HTMLElement>(
    slot === null ? ".chavi-key:not([data-role-slot])" : `.chavi-key[data-role-slot="${slot}"]`,
  )!;

export const swatchIn = (board: Element, slot: number): HTMLElement =>
  board.querySelector<HTMLElement>(`.chavi-legend-item[data-role-slot="${slot}"] > .chavi-swatch`)!;

export const enterIn = (board: Element): HTMLElement =>
  board.querySelector<HTMLElement>('.chavi-key[data-shape="two-rectangles"]')!;

/** Focuses the shown Layer from the keyboard, by Tab from its radio, and returns the box it scrolls in. */
export async function focusLayer(board: Element): Promise<HTMLElement> {
  board.querySelector<HTMLElement>(".chavi-switch:checked")!.focus();
  await userEvent.tab();
  const scroller = board.querySelector<HTMLElement>(".chavi-scroll")!;
  const shown = [...scroller.children].find((layer) => layer.checkVisibility());
  expect(document.activeElement).toBe(shown);
  return scroller;
}
