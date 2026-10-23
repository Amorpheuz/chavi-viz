// Switching Layers: by tab, by keyboard, with JavaScript off, and with two
// boards on one page.
import "../../src/base.css";

import { afterEach, describe, expect, test } from "vite-plus/test";
import { commands, userEvent } from "vite-plus/test/browser";

import baseCss from "../../src/base.css?raw";
import { render } from "../../src/index.ts";
import { numpadNav } from "../fixtures/index.ts";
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

/**
 * The golden page as a page with JavaScript off can open: it links base.css
 * by a path relative to its file, so the sheet goes inline.
 */
function goldenPageInline(): string {
  const page = goldenNumpadNav.replace(
    /<link rel="stylesheet" href="[^"]*base\.css">/,
    () => `<style>${baseCss}</style>`,
  );
  if (!page.includes("<style>")) throw new Error("The golden page no longer links base.css.");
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

  test("switch Layers with JavaScript turned off, on the golden page", async () => {
    const steps = ["nav", "fn", "base"].map((layer) => ({
      click: `label.chavi-tab[for="numpad-nav-layer-${layer}"]`,
    }));
    expect(await commands.stepWithoutScripts(goldenPageInline(), steps)).toEqual([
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

describe("the keyboard", () => {
  test("Tab reaches the checked radio, arrow keys move through the Layers, and Tab reaches the Layer", async () => {
    document.body.innerHTML = `<button>Before</button>${render(numpadNav.layout, numpadNav.keymap)}`;
    const board = document.body.querySelector<HTMLElement>(".chavi")!;
    const radio = (layer: string) =>
      board.querySelector<HTMLInputElement>(`#numpad-nav-layer-${layer}`)!;
    document.body.querySelector("button")!.focus();

    await userEvent.tab();
    expect(document.activeElement).toBe(radio("base"));

    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(radio("nav"));
    expect(radio("nav").checked).toBe(true);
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
    expect(await commands.stepWithoutScripts(goldenPageInline(), steps)).toEqual([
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
