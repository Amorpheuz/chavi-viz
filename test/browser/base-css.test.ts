// base.css, asserted by the geometry the browser computes from it.
import "../../src/base.css";

import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render, type KeymapInput, type LayoutInput } from "../../src/index.ts";
import { numpad } from "../fixtures/index.ts";

function mount(html: string, style = ""): HTMLElement {
  document.body.innerHTML = `<div style="${style}">${html}</div>`;
  return document.body.querySelector(".chavi")!;
}

/** A one-piece board of `n` 1u Keys in a row, Labelled A, B, C… so no Label overflows a small Key. */
function row(n: number): [LayoutInput, KeymapInput] {
  const keys = Array.from({ length: n }, (_, x) => ({ x, y: 0 }));
  return [
    { kind: "layout", version: 1, id: "row", keys },
    {
      kind: "keymap",
      version: 1,
      id: "row-main",
      layout: "row",
      layers: [{ id: "base", bindings: keys.map((_, i) => String.fromCharCode(65 + i)) }],
    },
  ];
}

const box = (el: Element) => el.getBoundingClientRect();

/** Each Key's box relative to its list, against the Layout times the unit, inset by half the gap. */
function expectKeysAt(board: HTMLElement, layout: LayoutInput, unit: number, gap: number) {
  const list = box(board.querySelector(".chavi-half")!);
  const keys = [...board.querySelectorAll(".chavi-key")];
  expect(keys).toHaveLength(layout.keys.length);
  keys.forEach((key, i) => {
    const { x, y, w = 1, h = 1 } = layout.keys[i]!;
    const r = box(key);
    expect(r.left - list.left).toBeCloseTo(x * unit + gap / 2, 0);
    expect(r.top - list.top).toBeCloseTo(y * unit + gap / 2, 0);
    expect(r.width).toBeCloseTo(w * unit - gap, 0);
    expect(r.height).toBeCloseTo(h * unit - gap, 0);
  });
}

beforeEach(async () => {
  await page.viewport(1024, 768);
});

afterEach(() => {
  document.body.replaceChildren();
});

describe("Key geometry", () => {
  test("each Key's box is its Layout values × the 3rem key unit, less the gap", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    expectKeysAt(board, numpad.layout, 48, 4);
  });

  test("with no gap, each Key's box is exactly its Layout values × the unit", () => {
    const board = mount(render(numpad.layout, numpad.keymap), "--chavi-gap: 0px");
    expectKeysAt(board, numpad.layout, 48, 0);
  });

  test("a site sets the unit through --chavi-unit", () => {
    const board = mount(render(numpad.layout, numpad.keymap), "--chavi-unit: 2.5rem");
    expectKeysAt(board, numpad.layout, 40, 4);
  });

  test("the list is the board's size, and the board never grows past the unit", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    const list = box(board.querySelector(".chavi-half")!);
    expect(list.width).toBeCloseTo(4 * 48, 0);
    expect(list.height).toBeCloseTo(5 * 48, 0);
  });

  test("Keys expose the resolved unit as --chavi-u for themes", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    const probe = document.createElement("span");
    probe.style.cssText = "display: block; width: var(--chavi-u)";
    board.querySelector(".chavi-key")!.append(probe);
    expect(box(probe).width).toBeCloseTo(48, 0);
  });
});

describe("a board wider than its box", () => {
  test("scrolls inside its Layer while the page reflows", async () => {
    await page.viewport(320, 640);
    const board = mount(render(...row(16)));
    const layer = board.querySelector<HTMLElement>(".chavi-layer")!;
    expect(layer.scrollWidth).toBeGreaterThan(layer.clientWidth);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    layer.scrollLeft = 200;
    expect(layer.scrollLeft).toBeGreaterThan(0);
    expectKeysAt(board, row(16)[0], 48, 4);
  });

  test("shrinks to fit instead, when a site lowers --chavi-unit-min", async () => {
    await page.viewport(320, 640);
    const board = mount(render(...row(16)), "--chavi-unit-min: 1rem");
    const layer = board.querySelector<HTMLElement>(".chavi-layer")!;
    expect(layer.scrollWidth).toBeLessThanOrEqual(layer.clientWidth);
    const unit = box(board.querySelector(".chavi-half")!).width / 16;
    expect(unit).toBeGreaterThan(16);
    expect(unit).toBeLessThan(48);
    expectKeysAt(board, row(16)[0], unit, 4);
  });

  test("stops shrinking at --chavi-unit-min and scrolls", async () => {
    await page.viewport(320, 640);
    const board = mount(render(...row(16)), "--chavi-unit-min: 1.5rem");
    const layer = board.querySelector<HTMLElement>(".chavi-layer")!;
    expect(layer.scrollWidth).toBeGreaterThan(layer.clientWidth);
    expectKeysAt(board, row(16)[0], 24, 4);
  });

  test("a board that fits does not scroll", async () => {
    await page.viewport(320, 640);
    const layer = mount(render(numpad.layout, numpad.keymap)).querySelector(".chavi-layer")!;
    expect(layer.scrollWidth).toBe(layer.clientWidth);
  });
});

describe("the tab and Layer grid", () => {
  test("puts the tab above the chosen Layer", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    const tab = box(board.querySelector(".chavi-tab")!);
    const layer = box(board.querySelector(".chavi-layer")!);
    expect(tab.height).toBeGreaterThan(0);
    expect(tab.bottom).toBeLessThanOrEqual(layer.top + 0.5);
    expect(layer.height).toBeGreaterThan(0);
  });

  test("hides the radio and the Layer heading visually but keeps them in the page", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    for (const hidden of board.querySelectorAll(".chavi-switch, .chavi-layer-title")) {
      expect(getComputedStyle(hidden).display).not.toBe("none");
      expect(box(hidden).width).toBeLessThanOrEqual(1);
    }
  });
});

describe("base.css stays structural", () => {
  test("it sets no colour, font or border on any part of the board", () => {
    const sheet = [...document.styleSheets].find((s) =>
      [...s.cssRules].some(
        (rule) => rule instanceof CSSStyleRule && rule.selectorText === ".chavi-key",
      ),
    );
    expect(sheet).toBeDefined();
    const text = [...sheet!.cssRules].map((rule) => rule.cssText).join("\n");
    expect(text).not.toMatch(/\b(color|background|font|border|outline|box-shadow)\b[\w-]*\s*:/);
  });
});
