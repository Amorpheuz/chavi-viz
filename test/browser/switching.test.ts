// Switching Layers: by tab, by keyboard, with JavaScript off, and with two
// boards on one page.
import "../../src/base.css";

import { afterEach, describe, expect, test } from "vite-plus/test";
import { commands, page, userEvent } from "vite-plus/test/browser";

import baseCss from "../../src/base.css?raw";
import themeCss from "../../src/theme.css?raw";
import { render, type KeymapInput, type LayoutInput } from "../../src/index.ts";
import { numpadHolds, numpadNav } from "../fixtures/index.ts";
import goldenNumpadHolds from "../golden/numpad-holds.html?raw";
import goldenNumpadNav from "../golden/numpad-nav.html?raw";

function mount(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body.querySelector(".chavi")!;
}

/** The `data-layer` of every Layer the board shows. */
const shown = (board: Element) =>
  [...board.querySelectorAll<HTMLElement>(".chavi-layer")]
    .filter((layer) => layer.checkVisibility())
    .map((layer) => layer.dataset.layer);

const tab = (board: Element, layer: string) =>
  board.querySelector<HTMLElement>(`.chavi-tab[for="${board.id}-layer-${layer}"]`)!;

const radio = (board: Element, layer: string) =>
  board.querySelector<HTMLInputElement>(`#${board.id}-layer-${layer}`)!;

/**
 * A golden page as a page with JavaScript off can open: it links base.css and
 * theme.css by paths relative to its file, so the sheets go inline.
 */
function goldenPageInline(golden: string): string {
  let page = golden;
  for (const [name, css] of [
    ["base", baseCss],
    ["theme", themeCss],
  ]) {
    const link = new RegExp(`<link rel="stylesheet" href="[^"]*${name}\\.css">`);
    if (!link.test(page)) throw new Error(`The golden page no longer links ${name}.css.`);
    page = page.replace(link, () => `<style>${css}</style>`);
  }
  return page;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("tabs", () => {
  test("show the base Layer first, and only that", () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    expect(shown(board)).toEqual(["base"]);
  });

  test("clicking a tab shows its Layer and hides the rest", async () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    await userEvent.click(tab(board, "fn"));
    expect(shown(board)).toEqual(["fn"]);
    await userEvent.click(tab(board, "nav"));
    expect(shown(board)).toEqual(["nav"]);
  });

  // VoiceOver presses a radio by clicking where it sits, as seen on a macOS runner.
  test("clicking where a radio sits switches to its Layer, as VO+Space does", async () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    for (const layer of ["nav", "base", "fn"]) {
      await userEvent.click(radio(board, layer));
      expect(shown(board)).toEqual([layer]);
    }
  });

  test("switch Layers with JavaScript turned off, on the golden page", async () => {
    const steps = ["nav", "fn", "base"].map((layer) => ({
      click: `label.chavi-tab[for="numpad-nav-layer-${layer}"]`,
    }));
    expect(await commands.stepWithoutScripts(goldenPageInline(goldenNumpadNav), steps)).toEqual([
      ["base"],
      ["nav"],
      ["fn"],
      ["base"],
    ]);
  });

  test("sit in one row, in Layer order, above the chosen Layer", async () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    await userEvent.click(tab(board, "fn"));
    const tabs = [...board.querySelectorAll(".chavi-tab")].map((t) => t.getBoundingClientRect());
    const layer = board.querySelector("[data-layer=fn]")!.getBoundingClientRect();
    expect(new Set(tabs.map((t) => Math.round(t.top))).size).toBe(1);
    expect(tabs.map((t) => t.left)).toEqual(tabs.map((t) => t.left).toSorted((a, b) => a - b));
    expect(tabs[0]!.left).toBeLessThan(tabs[1]!.left);
    expect(Math.max(...tabs.map((t) => t.bottom))).toBeLessThanOrEqual(layer.top + 0.5);
  });
});

describe("a Keymap of many Layers", () => {
  /** A one-Key board of `n` Layers, named L0, L1 and so on. */
  const stack = (n: number): HTMLElement =>
    mount(
      render(
        { kind: "layout", version: 1, id: "one", keys: [{ x: 0, y: 0 }] },
        {
          kind: "keymap",
          version: 1,
          id: "stack",
          layout: "one",
          layers: Array.from({ length: n }, (_, i) => ({ id: `L${i}`, bindings: [`${i}`] })),
        },
      ),
    );

  // base.css writes out a rule for each place, so check every one.
  test("each of 32 radios shows its own Layer alone", () => {
    const board = stack(32);
    for (let i = 0; i < 32; i += 1) {
      radio(board, `L${i}`).checked = true;
      expect(shown(board)).toEqual([`L${i}`]);
    }
  });

  test("past 32, a radio shows every later Layer, so none is out of reach", () => {
    const board = stack(34);
    for (const layer of ["L32", "L33"]) {
      radio(board, layer).checked = true;
      expect(shown(board)).toEqual(["L32", "L33"]);
    }
    radio(board, "L31").checked = true;
    expect(shown(board)).toEqual(["L31"]);
  });
});

describe("Layer links on the board", () => {
  /** A Layer link on the shown Layer of a board, by the Layer it switches to. */
  const link = (board: Element, layer: string) =>
    [
      ...board.querySelectorAll<HTMLElement>(`.chavi-layer-link[for="${board.id}-layer-${layer}"]`),
    ].find((el) => el.checkVisibility())!;

  test("clicking one switches its board to that Layer, and leaves another board alone", async () => {
    document.body.innerHTML =
      render(numpadHolds.layout, numpadHolds.keymap, { id: "first" }) +
      render(numpadHolds.layout, numpadHolds.keymap, { id: "second" });
    const [first, second] = [...document.body.querySelectorAll<HTMLElement>(".chavi")];

    await userEvent.click(link(first!, "nav"));
    expect([shown(first!), shown(second!)]).toEqual([["nav"], ["base"]]);

    await userEvent.click(link(first!, "base"));
    expect([shown(first!), shown(second!)]).toEqual([["base"], ["base"]]);

    await userEvent.click(link(second!, "media"));
    expect([shown(first!), shown(second!)]).toEqual([["base"], ["media"]]);
  });

  test("switch Layers with JavaScript turned off, on the golden page", async () => {
    // Each click is on a Layer link on the Layer shown, by its spot and target.
    const steps = [
      ["base", "hold", "nav"],
      ["nav", "tap", "base"],
      ["base", "tap", "fn"],
      ["fn", "tap", "base"],
      ["base", "tap", "media"],
    ].map(([on, part, to]) => ({
      click: `[data-layer=${on}] .chavi-${part} > label.chavi-layer-link[for="numpad-holds-layer-${to}"]`,
    }));
    expect(await commands.stepWithoutScripts(goldenPageInline(goldenNumpadHolds), steps)).toEqual([
      ["base"],
      ["nav"],
      ["base"],
      ["fn"],
      ["base"],
      ["media"],
    ]);
  });
});

describe("the keyboard", () => {
  test("Tab reaches the checked radio, arrow keys move through the Layers, and Tab reaches the Layer", async () => {
    document.body.innerHTML = `<button>Before</button>${render(numpadNav.layout, numpadNav.keymap)}`;
    const board = document.body.querySelector<HTMLElement>(".chavi")!;
    document.body.querySelector("button")!.focus();

    await userEvent.tab();
    expect(document.activeElement).toBe(radio(board, "base"));

    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(radio(board, "nav"));
    expect(radio(board, "nav").checked).toBe(true);
    expect(shown(board)).toEqual(["nav"]);

    await userEvent.keyboard("{ArrowRight}");
    expect(shown(board)).toEqual(["fn"]);
    await userEvent.keyboard("{ArrowLeft}");
    expect(shown(board)).toEqual(["nav"]);

    await userEvent.tab();
    expect(document.activeElement).toBe(board.querySelector("[data-layer=nav]"));
  });
  test("arrow keys switch Layers with JavaScript turned off, on the golden page", async () => {
    // Clicking a tab checks and focuses its radio, so the arrows start there.
    const steps = [
      { click: 'label.chavi-tab[for="numpad-nav-layer-base"]' },
      { press: "ArrowRight" },
      { press: "ArrowRight" },
      { press: "ArrowLeft" },
    ];
    expect(await commands.stepWithoutScripts(goldenPageInline(goldenNumpadNav), steps)).toEqual([
      ["base"],
      ["base"],
      ["nav"],
      ["fn"],
      ["nav"],
    ]);
  });
});

describe("two boards on one page", () => {
  test("switching a Layer on one leaves the other alone", async () => {
    document.body.innerHTML =
      render(numpadNav.layout, numpadNav.keymap, { id: "first" }) +
      render(numpadNav.layout, numpadNav.keymap, { id: "second" });
    const [first, second] = [...document.body.querySelectorAll<HTMLElement>(".chavi")];

    await userEvent.click(tab(first!, "nav"));
    expect([shown(first!), shown(second!)]).toEqual([["nav"], ["base"]]);

    await userEvent.click(tab(second!, "fn"));
    expect([shown(first!), shown(second!)]).toEqual([["nav"], ["fn"]]);
  });
});

describe("a board scrolled sideways on a phone", () => {
  /** A row of 16 Keys whose second-to-last Key holds each Layer's way to the other. */
  function phoneBoard(): HTMLElement {
    const keys = Array.from({ length: 16 }, (_, x) => ({ x, y: 0 }));
    const layout: LayoutInput = { kind: "layout", version: 1, id: "wide", keys };
    const keymap: KeymapInput = {
      kind: "keymap",
      version: 1,
      id: "wide-main",
      layout: "wide",
      layers: [
        {
          id: "base",
          bindings: keys.map((_, i) => (i === 14 ? { hold: { layer: "fn" } } : `${i}`)),
        },
        {
          id: "fn",
          bindings: keys.map((_, i) =>
            i === 14 ? { tap: { layer: "base", mode: "to" } } : `F${i}`,
          ),
        },
      ],
    };
    return mount(render(layout, keymap));
  }
  const layerKey = (board: Element, layer: string) =>
    board.querySelectorAll<HTMLElement>(`[data-layer=${layer}] .chavi-key`)[14]!;
  const left = (el: Element) => el.getBoundingClientRect().left;
  const places = (board: Element) => [...board.querySelectorAll(".chavi-tab")].map(left);

  /** Scrolls until the Layer key is in view, as a swipe would. */
  function swipeToLayerKey(board: HTMLElement): void {
    layerKey(board, "base").scrollIntoView({ inline: "end", block: "nearest" });
    expect(left(layerKey(board, "base"))).toBeGreaterThan(0);
  }

  function expectInView(key: HTMLElement): void {
    const { left: from, right: to, width } = key.getBoundingClientRect();
    expect(width).toBeGreaterThan(0);
    expect(from).toBeGreaterThanOrEqual(0);
    expect(to).toBeLessThanOrEqual(window.innerWidth);
  }

  const ways: [string, (board: HTMLElement) => Promise<void>][] = [
    ["a Layer key", (board) => userEvent.click(layerKey(board, "base").querySelector("label")!)],
    ["a tab", (board) => userEvent.click(tab(board, "fn"))],
    [
      "an arrow key",
      async (board) => {
        radio(board, "base").focus();
        await userEvent.keyboard("{ArrowRight}");
      },
    ],
  ];

  test.each(ways)("keeps its place when %s switches Layers", async (_, switchToFn) => {
    await page.viewport(390, 640);
    const board = phoneBoard();
    const tabs = places(board);
    swipeToLayerKey(board);
    expect(places(board)).toEqual(tabs);
    const before = left(layerKey(board, "base"));

    await switchToFn(board);
    expect(shown(board)).toEqual(["fn"]);
    expectInView(layerKey(board, "fn"));
    expect(left(layerKey(board, "fn"))).toBeCloseTo(before, 0);
    expect(places(board)).toEqual(tabs);
  });
});
