// Contract A, asserted on the DOM that render's string parses into.
import { describe, expect, test } from "vite-plus/test";

import { render, type KeymapInput, type LayoutInput } from "../../src/index.ts";
import { numpad } from "../fixtures/index.ts";

function mount(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
}

const style = (el: Element, name: string) => (el as HTMLElement).style.getPropertyValue(name);

const one: LayoutInput = { kind: "layout", version: 1, id: "one", keys: [{ x: 0, y: 0 }] };
const oneKeymap = (label: string): KeymapInput => ({
  kind: "keymap",
  version: 1,
  id: "one-main",
  layout: "one",
  layers: [{ id: "base", bindings: [label] }],
});

describe("the board", () => {
  test("is a section named by its title, with the Keymap's id", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    expect(board.matches("section.chavi#numpad-main")).toBe(true);
    expect(board.getAttribute("aria-labelledby")).toBe("numpad-main-title");
    expect(board.children).toHaveLength(2);
  });

  test("its title holds the Layout name and Keymap name in separate spans", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    const title = board.firstElementChild!;
    expect(title.matches("h2.chavi-title#numpad-main-title")).toBe(true);
    expect(title.querySelector(".chavi-layout-name")?.textContent).toBe("Numpad");
    expect(title.querySelector(".chavi-keymap-name")?.textContent).toBe("Numbers");
    expect(title.textContent).toBe("Numpad Numbers");
  });

  test("names fall back to ids", () => {
    const board = mount(render(one, oneKeymap("A")));
    expect(board.querySelector(".chavi-title")?.textContent).toBe("one one-main");
    expect(board.querySelector(".chavi-tab")?.textContent).toBe("base");
    expect(board.querySelector(".chavi-layer-title")?.textContent).toBe("base layer");
  });

  test.each([1, 2, 3, 4, 5] as const)(
    "headingLevel %i sets the title, and the Layer heading sits one below",
    (level) => {
      const board = mount(render(numpad.layout, numpad.keymap, { headingLevel: level }));
      expect(board.querySelector(".chavi-title")?.tagName).toBe(`H${level}`);
      expect(board.querySelector(".chavi-layer-title")?.tagName).toBe(`H${level + 1}`);
    },
  );

  test("holds no style element, no style sheet and no script", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    expect(board.querySelectorAll("style, link, script")).toHaveLength(0);
  });
});

describe("the Layer", () => {
  test("is a checked radio, then its tab, then its section, in a grid sized for one Layer", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    const layers = board.querySelector(".chavi-layers")!;
    expect(style(layers, "--chavi-layers")).toBe("1");
    const [radio, tab, section] = [...layers.children] as HTMLElement[];
    expect(layers.children).toHaveLength(3);

    expect(radio).toBeInstanceOf(HTMLInputElement);
    const input = radio as HTMLInputElement;
    expect([input.className, input.type, input.name, input.id, input.value, input.checked]).toEqual(
      ["chavi-switch", "radio", "numpad-main-layer", "numpad-main-layer-base", "base", true],
    );

    expect(tab).toBeInstanceOf(HTMLLabelElement);
    expect(tab!.className).toBe("chavi-tab");
    expect((tab as HTMLLabelElement).htmlFor).toBe("numpad-main-layer-base");
    expect(tab!.textContent).toBe("Base");

    expect(section!.matches("section.chavi-layer[data-layer=base]")).toBe(true);
    expect(section!.tabIndex).toBe(0);
    expect(section!.getAttribute("aria-labelledby")).toBe("numpad-main-layer-base-title");
  });

  test("has a visually hidden heading naming it", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    const heading = board.querySelector(".chavi-layer > :first-child")!;
    expect(heading.matches("h3.chavi-layer-title#numpad-main-layer-base-title")).toBe(true);
    expect(heading.textContent).toBe("Base layer");
  });
});

describe("the Keys", () => {
  test("sit in one list with no Half, inside a board that carries its span", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    const layer = board.querySelector(".chavi-layer")!;
    const lists = layer.querySelectorAll("ul");
    expect(lists).toHaveLength(1);
    expect(lists[0]!.className).toBe("chavi-half");
    expect(lists[0]!.hasAttribute("data-half")).toBe(false);
    expect(lists[0]!.parentElement!.className).toBe("chavi-board");
    expect(style(lists[0]!.parentElement!, "--chavi-span")).toBe("4");
    expect(style(lists[0]!.parentElement!, "--chavi-apart")).toBe("");
    expect([
      style(lists[0]!, "--chavi-half-y"),
      style(lists[0]!, "--chavi-half-w"),
      style(lists[0]!, "--chavi-half-h"),
    ]).toEqual(["0", "4", "5"]);
  });

  test("carry their Layout geometry and show their Labels, in key order", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    const keys = [...board.querySelectorAll("li.chavi-key")];
    expect(
      keys.map((key) => [
        Number(style(key, "--chavi-x")),
        Number(style(key, "--chavi-y")),
        Number(style(key, "--chavi-w")),
        Number(style(key, "--chavi-h")),
      ]),
    ).toEqual(numpad.layout.keys.map(({ x, y, w = 1, h = 1 }) => [x, y, w, h]));
    expect(keys.map((key) => key.querySelector(":scope > .chavi-tap")?.textContent)).toEqual(
      numpad.keymap.layers[0]!.bindings,
    );
    expect(keys.every((key) => key.children.length === 1)).toBe(true);
  });

  test("are placed from the board's top-left corner", () => {
    const layout: LayoutInput = {
      ...one,
      keys: [
        { x: 2, y: -1 },
        { x: 3.25, y: 0.5, w: 1.5 },
      ],
    };
    const board = mount(
      render(layout, { ...oneKeymap("A"), layers: [{ id: "base", bindings: ["A", "B"] }] }),
    );
    const keys = [...board.querySelectorAll(".chavi-key")];
    expect(keys.map((key) => [style(key, "--chavi-x"), style(key, "--chavi-y")])).toEqual([
      ["0", "0"],
      ["1.25", "1.5"],
    ]);
    const list = board.querySelector(".chavi-half")!;
    expect([style(list, "--chavi-half-w"), style(list, "--chavi-half-h")]).toEqual(["2.75", "2.5"]);
  });

  test("round geometry to a thousandth of a key unit", () => {
    const layout: LayoutInput = {
      ...one,
      keys: [
        { x: 0, y: 0 },
        { x: 0.1 + 0.2, y: 0, w: 1 / 3 },
      ],
    };
    const keymap = { ...oneKeymap("A"), layers: [{ id: "base", bindings: ["A", "B"] }] };
    const key = mount(render(layout, keymap)).querySelectorAll(".chavi-key")[1]!;
    expect([style(key, "--chavi-x"), style(key, "--chavi-w")]).toEqual(["0.3", "0.333"]);
  });
});

describe("Labels", () => {
  test.each(["<script>alert(1)</script>", "&amp;", '"><img src=x onerror=alert(1)>', "A & B < C"])(
    "%s renders as text",
    (label) => {
      const board = mount(render(one, oneKeymap(label)));
      expect(board.querySelector(".chavi-tap")?.textContent).toBe(label);
      expect(board.querySelectorAll("script, img")).toHaveLength(0);
    },
  );

  test("names and ids are escaped too", () => {
    const layout: LayoutInput = { ...one, id: 'o"ne', name: "<b>One</b>" };
    const keymap: KeymapInput = {
      ...oneKeymap("A"),
      id: 'k"<',
      layout: 'o"ne',
      name: "&lt;",
      layers: [{ id: "<i>", name: "<u>", bindings: ["A"] }],
    };
    const board = mount(render(layout, keymap));
    expect(board.id).toBe('k"<');
    expect(board.querySelector(".chavi-title")?.textContent).toBe("<b>One</b> &lt;");
    expect(board.querySelector(".chavi-tab")?.textContent).toBe("<u>");
    expect((board.querySelector(".chavi-switch") as HTMLInputElement).value).toBe("<i>");
    expect(board.querySelectorAll("b, i, u")).toHaveLength(0);
  });
});
