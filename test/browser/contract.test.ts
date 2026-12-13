// Contract A, asserted on the DOM that render's string parses into.
import { describe, expect, test } from "vite-plus/test";

import { importVia } from "../../src/importers/via.ts";
import {
  check,
  render,
  validate,
  type BindingInput,
  type KeyInput,
  type KeymapInput,
  type LayoutInput,
} from "../../src/index.ts";
import { iso, numpad, numpadHolds, numpadNav, twin } from "../fixtures/index.ts";
import dilemmaSaved from "../fixtures/saved/dilemma_4x6_4.layout.json" with { type: "json" };
import dilemma from "../fixtures/via/dilemma_4x6_4.json" with { type: "json" };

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
  test("is a checked radio, then its tab, then the box its section scrolls in, in a grid sized for one Layer", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    const layers = board.querySelector(".chavi-layers")!;
    expect(style(layers, "--chavi-layers")).toBe("1");
    const [radio, tab, scroller] = [...layers.children] as HTMLElement[];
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

    expect(scroller!.matches("div.chavi-scroll[tabindex='-1']")).toBe(true);
    expect(scroller!.children).toHaveLength(1);
    const section = scroller!.firstElementChild as HTMLElement | null;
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

describe("several Layers", () => {
  test("each get a radio and a tab, then a section in one shared box, in Layer order, with only the base checked", () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    const layers = board.querySelector(".chavi-layers")!;
    expect(style(layers, "--chavi-layers")).toBe("3");
    expect(
      [...layers.children, ...layers.querySelector(".chavi-scroll")!.children].map((el) => {
        if (el instanceof HTMLInputElement) return `radio ${el.id} ${el.name} ${el.checked}`;
        if (el instanceof HTMLLabelElement) return `tab ${el.htmlFor} ${el.textContent}`;
        if (el.matches(".chavi-scroll")) return "scroll";
        return `${el.className} ${el.getAttribute("aria-labelledby")}`;
      }),
    ).toEqual([
      "radio numpad-nav-layer-base numpad-nav-layer true",
      "tab numpad-nav-layer-base Base",
      "radio numpad-nav-layer-nav numpad-nav-layer false",
      "tab numpad-nav-layer-nav Nav",
      "radio numpad-nav-layer-fn numpad-nav-layer false",
      "tab numpad-nav-layer-fn Fn",
      "scroll",
      "chavi-layer numpad-nav-layer-base-title",
      "chavi-layer numpad-nav-layer-nav-title",
      "chavi-layer numpad-nav-layer-fn-title",
    ]);
    expect([...board.querySelectorAll(".chavi-layer-title")].map((h) => h.textContent)).toEqual([
      "Base layer",
      "Nav layer",
      "Fn layer",
    ]);
  });

  test("the id option sets the anchor root every id grows from", () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap, { id: "pad-2" }));
    expect(board.id).toBe("pad-2");
    expect(board.getAttribute("aria-labelledby")).toBe("pad-2-title");
    expect(board.querySelector(".chavi-title")!.id).toBe("pad-2-title");
    const radios = [...board.querySelectorAll<HTMLInputElement>(".chavi-switch")];
    expect(radios.map((radio) => [radio.name, radio.id])).toEqual([
      ["pad-2-layer", "pad-2-layer-base"],
      ["pad-2-layer", "pad-2-layer-nav"],
      ["pad-2-layer", "pad-2-layer-fn"],
    ]);
    expect([...board.querySelectorAll(".chavi-tab")].map((tab) => tab.getAttribute("for"))).toEqual(
      radios.map((radio) => radio.id),
    );
    expect([...board.querySelectorAll(".chavi-tab")].map((tab) => tab.id)).toEqual([
      "pad-2-layer-base-tab",
      "pad-2-layer-nav-tab",
      "pad-2-layer-fn-tab",
    ]);
    expect([...board.querySelectorAll(".chavi-layer-title")].map((title) => title.id)).toEqual([
      "pad-2-layer-base-title",
      "pad-2-layer-nav-title",
      "pad-2-layer-fn-title",
    ]);
  });
});

describe("transparent and none Keys", () => {
  const keysOf = (layer: string) => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    return [...board.querySelectorAll(`.chavi-layer[data-layer=${layer}] .chavi-key`)];
  };
  /** Each Key as what it draws, its hidden text, and its data-binding and aria-hidden. */
  const described = (key: Element) => [
    key.querySelector(":scope > .chavi-tap")?.textContent ?? null,
    key.querySelector(":scope > .chavi-sr")?.textContent ?? null,
    key.getAttribute("data-binding"),
    key.getAttribute("aria-hidden"),
  ];

  test("a transparent Key is drawn as the base Binding it falls through to, hidden", () => {
    const keys = keysOf("nav");
    expect(described(keys[0]!)).toEqual(["Num", null, "transparent", "true"]);
    expect(described(keys[7]!)).toEqual(["+", null, "transparent", "true"]);
  });

  test("a none Key is empty and hidden", () => {
    expect(described(keysOf("nav")[9]!)).toEqual([null, null, "none", "true"]);
    expect(keysOf("nav")[9]!.childNodes).toHaveLength(0);
  });

  test("a transparent Key over a none base Key is empty too", () => {
    const layout: LayoutInput = {
      ...one,
      keys: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
    };
    const keymap: KeymapInput = {
      ...oneKeymap("A"),
      layers: [
        { id: "base", bindings: ["A", { none: true }] },
        { id: "fn", bindings: ["F1", null] },
      ],
    };
    const key = mount(render(layout, keymap)).querySelectorAll("[data-layer=fn] .chavi-key")[1]!;
    expect(described(key)).toEqual([null, null, "transparent", "true"]);
  });

  test("a keyed Layer draws as the same Layer written as a list", () => {
    const nav = numpadNav.keymap.layers[1]!.bindings as Record<string, BindingInput>;
    const listed: KeymapInput = {
      ...numpadNav.keymap,
      layers: [
        numpadNav.keymap.layers[0]!,
        {
          id: "nav",
          name: "Nav",
          bindings: numpadNav.layout.keys.map(({ id }) => (id! in nav ? nav[id!]! : null)),
        },
      ],
    };
    const board = mount(render(numpadNav.layout, listed));
    const keys = [...board.querySelectorAll(".chavi-layer[data-layer=nav] .chavi-key")];
    expect(keys.map((key) => key.outerHTML)).toEqual(keysOf("nav").map((key) => key.outerHTML));
  });

  test("a listed Layer mixes Labels, transparent and none", () => {
    expect(keysOf("fn").map(described)).toEqual([
      ["Esc", ", on Num", null, null],
      ["/", null, "transparent", "true"],
      ["*", null, "transparent", "true"],
      ["Bksp", ", on -", null, null],
      ...["7", "8", "9", "+", "4", "5", "6", "1", "2", "3"].map((tap) => [
        tap,
        null,
        "transparent",
        "true",
      ]),
      ["Tab", ", on Enter", null, null],
      [null, null, "none", "true"],
      [".", null, "transparent", "true"],
    ]);
  });
});

describe("a Binding with a value this package doesn't know", () => {
  test("shows its target Layer's name as a plain Label, with no link or mode, then its hold", () => {
    const keymap = {
      ...oneKeymap("A"),
      layers: [
        { id: "base", bindings: [{ tap: { layer: "fn", mode: "momentary" }, hold: "Ctrl" }] },
        { id: "fn", name: "Fn", bindings: ["F1"] },
      ],
    } as unknown as KeymapInput;
    const key = mount(render(one, keymap)).querySelector("[data-layer=base] .chavi-key")!;
    expect(key.querySelector(".chavi-tap")?.outerHTML).toBe('<span class="chavi-tap">Fn</span>');
    expect(key.querySelector(".chavi-hold")?.textContent).toBe(", hold: Ctrl");
  });
});

describe("the base Key beneath, on upper Layers", () => {
  test("each Key names the base Key it sits on by that Key's Label, in hidden text", () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    const nav = [...board.querySelectorAll("[data-layer=nav] .chavi-key:not([aria-hidden])")];
    expect(nav.map((key) => key.textContent)).toEqual([
      "Home, on 7",
      "↑, on 8",
      "PgUp, on 9",
      "←, on 4",
      "→, on 6",
      "End, on 1",
      "↓, on 2",
      "PgDn, on 3",
      "Ins, on 0",
      "Del, on .",
    ]);
    expect(nav[1]!.querySelector(".chavi-sr")?.textContent).toBe(", on 8");
  });

  test("base Keys say nothing more", () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    expect(board.querySelectorAll("[data-layer=base] .chavi-sr")).toHaveLength(0);
  });

  test("over a base Key that does nothing, a Key names its spot by the Key's id, else as empty", () => {
    const layout: LayoutInput = {
      ...one,
      keys: [
        { x: 0, y: 0 },
        { x: 1, y: 0, id: "n5" },
        { x: 2, y: 0 },
      ],
    };
    const keymap: KeymapInput = {
      ...oneKeymap("A"),
      layers: [
        { id: "base", bindings: ["A", { none: true }, { none: true }] },
        { id: "fn", bindings: ["F1", "F2", "F3"] },
      ],
    };
    const board = mount(render(layout, keymap));
    const fn = [...board.querySelectorAll("[data-layer=fn] .chavi-key")];
    expect(fn.map((key) => key.textContent)).toEqual([
      "F1, on A",
      "F2, on n5",
      "F3, on an empty Key",
    ]);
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
        { x: 1.1 + 0.2, y: 0, w: 1 / 3 },
      ],
    };
    const keymap = { ...oneKeymap("A"), layers: [{ id: "base", bindings: ["A", "B"] }] };
    const key = mount(render(layout, keymap)).querySelectorAll(".chavi-key")[1]!;
    expect([style(key, "--chavi-x"), style(key, "--chavi-w")]).toEqual(["1.3", "0.333"]);
  });
});

/** Each Key's tap Label, as a sighted visitor reads it. */
const taps = (list: Element) =>
  [...list.querySelectorAll(":scope > .chavi-key")].map((key) => {
    const tap = key.querySelector(":scope > .chavi-tap")!.cloneNode(true) as Element;
    tap.querySelectorAll(".chavi-sr").forEach((hidden) => hidden.remove());
    return tap.textContent;
  });

/** The geometry custom properties a Key carries, by name. */
const geometry = (key: Element) =>
  Object.fromEntries(
    ["x", "y", "w", "h", "r", "rx", "ry", "x2", "y2", "w2", "h2"].flatMap((name) => {
      const value = style(key, `--chavi-${name}`);
      return value === "" ? [] : [[name, Number(value)]];
    }),
  );

describe("a split board", () => {
  const base = () => mount(render(twin.layout, twin.keymap)).querySelector(".chavi-layer")!;

  test("renders each Half as its own named list, left then right, in its own box", () => {
    const halves = [...base().querySelectorAll(".chavi-board > ul")];
    expect(
      halves.map((half) => [
        half.className,
        half.getAttribute("data-half"),
        half.getAttribute("aria-label"),
        style(half, "--chavi-half-y"),
        style(half, "--chavi-half-w"),
        style(half, "--chavi-half-h"),
      ]),
    ).toEqual([
      ["chavi-half", "left", "Left half", "0", "6.398", "3.992"],
      ["chavi-half", "right", "Right half", "0", "6.398", "3.992"],
    ]);
  });

  test("the board carries its span and the real gap between its Halves", () => {
    const board = base().querySelector(".chavi-board")!;
    expect([style(board, "--chavi-span"), style(board, "--chavi-apart")]).toEqual(["14", "1.204"]);
  });

  test("each Half reads in rows by rotated centre, then left to right", () => {
    const [left, right] = [...base().querySelectorAll(".chavi-half")];
    expect(taps(left!)).toEqual([
      "Esc",
      "1",
      "2",
      "3",
      "4",
      "5",
      "Tab",
      "Q",
      "W",
      "E",
      "R",
      "T",
      "Alt",
      "Space",
      "⇧",
    ]);
    expect(taps(right!)).toEqual([
      "6",
      "7",
      "8",
      "9",
      "0",
      "Bksp",
      "Y",
      "U",
      "I",
      "O",
      "P",
      "Enter",
      "Nav",
      "Del",
      "AltGr",
    ]);
  });

  test('written in KLE order, it still never reads "2 3 4 5 6 7 8 9 Esc 1"', () => {
    // KLE writes a row at a time across the whole board, top to bottom, so
    // the raised 2 to 9 come before Esc and 1.
    const bindings = twin.keymap.layers[0]!.bindings as BindingInput[];
    const order = twin.layout.keys
      .map((key, k) => ({ key, k }))
      .toSorted((a, b) => a.key.y - b.key.y || a.key.x - b.key.x)
      .map(({ k }) => k);
    const kle = order.map((k) => bindings[k]!);
    expect(kle.slice(0, 10)).toEqual("2 3 4 5 6 7 8 9 Esc 1".split(" "));
    const board = mount(
      render(
        { ...twin.layout, keys: order.map((k) => twin.layout.keys[k]!) },
        {
          ...twin.keymap,
          layers: [{ ...twin.keymap.layers[0]!, bindings: kle }, twin.keymap.layers[1]!],
        },
      ),
    );
    const spoken = [...board.querySelectorAll("[data-layer=base] .chavi-key")].map(
      (key) => key.textContent,
    );
    expect(spoken.slice(0, 10).join(" ")).toBe("Esc 1 2 3 4 5 Tab Q W E");
  });

  test("an upper Layer reads in the same order", () => {
    const board = mount(render(twin.layout, twin.keymap));
    const right = board.querySelector("[data-layer=nav] [data-half=right]")!;
    expect(
      [...right.querySelectorAll(".chavi-key:not([aria-hidden])")].map((key) => key.textContent),
    ).toEqual(["Home, on 6", "End, on 9", "←, on Y", "↓, on U", "↑, on I", "→, on O"]);
  });

  test("Keys are placed from their Half's corner, and rotated Keys carry their rotation", () => {
    const [left, right] = [...base().querySelectorAll(".chavi-half")];
    const leftKeys = [...left!.querySelectorAll(".chavi-key")];
    const rightKeys = [...right!.querySelectorAll(".chavi-key")];
    expect(geometry(leftKeys[0]!)).toEqual({ x: 0, y: 0.5, w: 1, h: 1 });
    expect(geometry(leftKeys[12]!)).toEqual({
      x: 3.5,
      y: 2.25,
      w: 1,
      h: 1,
      r: 15,
      rx: 3.5,
      ry: 2.25,
    });
    expect(geometry(rightKeys[0]!)).toEqual({ x: 0.398, y: 0, w: 1, h: 1 });
    expect(geometry(rightKeys[12]!)).toEqual({
      x: -0.102,
      y: 2.25,
      w: 1,
      h: 1,
      r: -15,
      rx: 2.898,
      ry: 2.25,
    });
  });

  test("unrotated Keys carry no rotation", () => {
    const keys = [...base().querySelectorAll(".chavi-key")];
    expect(keys.filter((key) => style(key, "--chavi-r") !== "")).toHaveLength(6);
    expect(keys.filter((key) => style(key, "--chavi-rx") !== "")).toHaveLength(6);
  });

  test("the left Half comes first, whichever the Layout lists first", () => {
    const keys = [...twin.layout.keys.slice(15), ...twin.layout.keys.slice(0, 15)];
    const bindings = twin.keymap.layers[0]!.bindings as BindingInput[];
    const board = mount(
      render(
        { ...twin.layout, keys },
        {
          ...twin.keymap,
          layers: [
            {
              ...twin.keymap.layers[0]!,
              bindings: [...bindings.slice(15), ...bindings.slice(0, 15)],
            },
            twin.keymap.layers[1]!,
          ],
        },
      ),
    );
    expect(
      [...board.querySelectorAll("[data-layer=base] .chavi-half")].map((half) =>
        half.getAttribute("data-half"),
      ),
    ).toEqual(["left", "right"]);
    expect(board.querySelector("[data-layer=base]")!.innerHTML).toBe(base().innerHTML);
  });

  test("a Layout on one Half alone is one named list", () => {
    const layout: LayoutInput = {
      ...one,
      keys: [
        { x: 0, y: 0, half: "right" },
        { x: 1, y: 0, half: "right" },
      ],
    };
    const keymap = { ...oneKeymap("A"), layers: [{ id: "base", bindings: ["A", "B"] }] };
    const board = mount(render(layout, keymap));
    const lists = [...board.querySelectorAll(".chavi-board > ul")];
    expect(
      lists.map((list) => [list.getAttribute("data-half"), list.getAttribute("aria-label")]),
    ).toEqual([["right", "Right half"]]);
    expect(style(board.querySelector(".chavi-board")!, "--chavi-apart")).toBe("");
  });

  test("Halves whose boxes overlap carry the overlap as a negative gap", () => {
    const layout: LayoutInput = {
      ...one,
      keys: [
        { x: 0, y: 0, w: 2, half: "left" },
        { x: 1.5, y: 1, w: 2, half: "right" },
      ],
    };
    const keymap = { ...oneKeymap("A"), layers: [{ id: "base", bindings: ["A", "B"] }] };
    const board = mount(render(layout, keymap)).querySelector(".chavi-board")!;
    expect([style(board, "--chavi-span"), style(board, "--chavi-apart")]).toEqual(["3.5", "-0.5"]);
    expect(
      [...board.querySelectorAll(".chavi-half")].map((half) => style(half, "--chavi-half-y")),
    ).toEqual(["0", "1"]);
  });

  test("a Half whose box sits within the other's width spans the whole board", () => {
    const layout: LayoutInput = {
      ...one,
      keys: [
        { x: 0, y: 0, w: 4, half: "left" },
        { x: 1, y: 2, half: "right" },
      ],
    };
    const keymap = { ...oneKeymap("A"), layers: [{ id: "base", bindings: ["A", "B"] }] };
    const board = mount(render(layout, keymap)).querySelector(".chavi-board")!;
    expect([style(board, "--chavi-span"), style(board, "--chavi-apart")]).toEqual(["4", "-3"]);
  });

  test("Halves that touch carry no gap", () => {
    const layout: LayoutInput = {
      ...one,
      keys: [
        { x: 0, y: 0, half: "left" },
        { x: 1, y: 0, half: "right" },
      ],
    };
    const keymap = { ...oneKeymap("A"), layers: [{ id: "base", bindings: ["A", "B"] }] };
    const board = mount(render(layout, keymap)).querySelector(".chavi-board")!;
    expect([style(board, "--chavi-span"), style(board, "--chavi-apart")]).toEqual(["2", ""]);
  });
});

describe("reading order on a column-staggered Layout", () => {
  /** A Layout of rows of Keys one key unit wide, each column raised or lowered by its stagger. */
  function staggered(stagger: number[], rows: string[]): [LayoutInput, KeymapInput] {
    const keys = rows.flatMap((_, r) => stagger.map((dy, c) => ({ x: c, y: r + dy })));
    return [
      { ...one, keys },
      {
        ...oneKeymap("A"),
        layers: [{ id: "base", bindings: rows.flatMap((row) => row.split("")) }],
      },
    ];
  }
  const order = ([layout, keymap]: [LayoutInput, KeymapInput]) =>
    taps(mount(render(layout, keymap)).querySelector(".chavi-half")!).join("");

  test("keeps a column whose stagger crosses a half-unit line in its row", () => {
    expect(order(staggered([0.3, 0.2, -0.05, 0.2, 0.3], ["QWERT", "ASDFG"]))).toBe("QWERTASDFG");
  });

  test("follows a stagger of most of a key from column to column", () => {
    expect(
      order(staggered([0.75, 0.75, 0.25, 0, 0.25, 0.375], ["QWERTY", "ASDFGH", "ZXCVBN"])),
    ).toBe("QWERTYASDFGHZXCVBN");
  });

  // Like one Half of a Dilemma: the two outer columns sit most of a row
  // below the rest, so a row starting new beside them, and every Key below
  // slipping up one, once cost less than following their stagger.
  test("follows a stagger of most of a key that every Key of a tall column shares", () => {
    expect(
      order(staggered([0.9, 0.9, 0.3, 0, 0.2, 0.3], ["`12345", "QWERTY", "ASDFGH", "ZXCVBN"])),
    ).toBe("`12345QWERTYASDFGHZXCVBN");
  });

  test("of two Keys equally near one row, gives it to the upper", () => {
    const layout: LayoutInput = {
      ...one,
      keys: [
        { x: 0, y: 1 },
        { x: 1, y: 0.5 },
        { x: 1, y: 1.5 },
        { x: 2, y: 0.5 },
      ],
    };
    const keymap = { ...oneKeymap("A"), layers: [{ id: "base", bindings: ["A", "B", "C", "D"] }] };
    expect(order([layout, keymap])).toBe("ABDC");
  });

  // Each offset once tipped a 2u Key's tie with floating-point noise.
  test.each([0, 0.15, 0.2, 0.4, 0.45, 1.6, 2.4])(
    "puts a tall Key in the upper row it spans, moved down by %s",
    (dy) => {
      const keys = numpad.layout.keys.map((key) => ({ ...key, y: key.y + dy }));
      expect(order([{ ...numpad.layout, keys }, numpad.keymap])).toBe("Num/*-789+456123Enter0.");
    },
  );

  // Without the top row, + and Enter each sit half a row from the rows
  // beside them, so a stagger of half a row up or down fits the column
  // equally well, and only the tie decides.
  test("puts a tall Key in the upper row it spans, with no Key above it in its column", () => {
    const keys = numpad.layout.keys.slice(4).map((key) => ({ ...key, y: key.y - 1 }));
    const [base] = numpad.keymap.layers;
    const keymap = {
      ...numpad.keymap,
      layers: [{ ...base!, bindings: (base!.bindings as BindingInput[]).slice(4) }],
    };
    expect(order([{ ...numpad.layout, keys }, keymap])).toBe("789+456123Enter0.");
  });

  // - raised a quarter key would set a stagger that + and Enter, each half a
  // row from two rows, could follow down a row. A tall Key sets no stagger
  // and follows none, and one raised Key alone is no staggered column.
  test("keeps tall Keys in their upper rows under one raised Key above them", () => {
    const keys = numpad.layout.keys.map((key) => (key.id === "minus" ? { ...key, y: -0.25 } : key));
    expect(order([{ ...numpad.layout, keys }, numpad.keymap])).toBe("Num/*-789+456123Enter0.");
  });

  // b and c follow B and C 0.2 and 0.6 lower, a stagger under which a, 0.7
  // above A, is too far to join A's row. a still reaches A's row, so it
  // doesn't start a row of its own.
  test("never starts a row for a Key that a row the column leaves free reaches", () => {
    const layout: LayoutInput = {
      ...one,
      keys: [
        { x: 0, y: 0.7 },
        { x: 0, y: 1.7 },
        { x: 0, y: 2.7 },
        { x: 1, y: 0 },
        { x: 1, y: 1.9 },
        { x: 1, y: 3.3 },
      ],
    };
    const keymap = {
      ...oneKeymap("A"),
      layers: [{ id: "base", bindings: ["A", "B", "C", "a", "b", "c"] }],
    };
    expect(order([layout, keymap])).toBe("AaBbCc");
  });

  // x and y sit 0.5 and 0.6 above A and B, and y and z sit 0.6 and 0.4
  // below them. Following either stagger costs the same, so the upper Key,
  // x, takes A's row.
  test("of two Keys equally near one row in a staggered column, gives it to the upper", () => {
    const layout: LayoutInput = {
      ...one,
      keys: [
        { x: 0, y: 0.5 },
        { x: 0, y: 1.7 },
        { x: 1, y: 0 },
        { x: 1, y: 1.1 },
        { x: 1, y: 2.1 },
      ],
    };
    const keymap = {
      ...oneKeymap("A"),
      layers: [{ id: "base", bindings: ["A", "B", "x", "y", "z"] }],
    };
    expect(order([layout, keymap])).toBe("AxByz");
  });

  // a sits 0.6 below A and 0.4 above B, and b 0.4 below C and 0.6 above D.
  // A stagger 0.4 down puts them in A's and C's rows, and one 0.4 up in B's
  // and D's, for the same cost, so the upper Key, a, takes the upper row.
  test("of two staggers that cost the same, follows the one that gives the upper Key the upper row", () => {
    const layout: LayoutInput = {
      ...one,
      keys: [
        { x: 0, y: 0 },
        { x: 0, y: 1 },
        { x: 0, y: 2 },
        { x: 0, y: 3 },
        { x: 1, y: 0.6 },
        { x: 1, y: 2.4 },
      ],
    };
    const keymap = {
      ...oneKeymap("A"),
      layers: [{ id: "base", bindings: ["A", "B", "C", "D", "a", "b"] }],
    };
    expect(order([layout, keymap])).toBe("AaBCbD");
  });

  // a sits 0.375 above A, b level with B, c halfway between C and D, and the
  // tall d 0.125 above E. The stagger d would set, 0.125 up, would cost least
  // and tip c into D's row. A tall Key sets no stagger, so the column follows
  // none and c joins the upper row. Tall is measured as drawn: a 1.25u Key
  // turned 45° stands 1 unit tall as written but reaches across 1.59.
  test.each([
    ["1.5 units tall", { x: 1, y: 3.625, h: 1.5 }],
    [
      "turned to reach across 1.5 units",
      { x: 0.875, y: 3.875, w: 1.25, r: 45, rx: 1.5, ry: 4.375 },
    ],
  ])("lets no tall Key, %s, set a stagger that tips a halfway Key down a row", (_, d: KeyInput) => {
    const layout: LayoutInput = {
      ...one,
      keys: [
        { x: 0, y: 0 },
        { x: 0, y: 1 },
        { x: 0, y: 2 },
        { x: 0, y: 3 },
        { x: 0, y: 4 },
        { x: 1, y: -0.375 },
        { x: 1, y: 1 },
        { x: 1, y: 2.5 },
        d,
      ],
    };
    const keymap = {
      ...oneKeymap("A"),
      layers: [{ id: "base", bindings: ["A", "B", "C", "D", "E", "a", "b", "c", "d"] }],
    };
    expect(order([layout, keymap])).toBe("AaBbCcDEd");
  });
});

describe("reading order with Keys turned together", () => {
  type Labelled = [label: string, key: KeyInput];
  /** The board for a Layout of these Keys, each bound to its Label. */
  function mountLabelled(labelled: Labelled[]): HTMLElement {
    const layout: LayoutInput = { ...one, keys: labelled.map(([, key]) => key) };
    const keymap = {
      ...oneKeymap("A"),
      layers: [{ id: "base", bindings: labelled.map(([label]) => label) }],
    };
    return mount(render(layout, keymap));
  }
  /** The Labels of a one-piece Layout's Keys, in reading order. */
  const labelsInOrder = (labelled: Labelled[]): string =>
    taps(mountLabelled(labelled).querySelector(".chavi-half")!).join(" ");
  /** Rows of Keys one key unit wide, their Labels split on spaces, from (dx, dy), each with `fields`. */
  const grid = (rows: string[], fields: Partial<KeyInput> = {}, dx = 0, dy = 0): Labelled[] =>
    rows.flatMap((row, r) =>
      row.split(" ").map((label, c): Labelled => [label, { x: dx + c, y: dy + r, ...fields }]),
    );

  // Ergodox-like: a staggered bottom row, then right of it a thumb cluster turned 30° clockwise.
  const stagger = [0.375, 0.125, 0, 0.125, 0.25];
  const bottom = stagger.map((dy, c): Labelled => [`b${c}`, { x: 0.5 + c, y: 4 + dy }]);
  const thumb = (label: string, x: number, y: number, h = 1, r = 30): Labelled => [
    label,
    { x, y, h, r, rx: 6.5, ry: 4.25 },
  ];
  const cluster = [
    thumb("t1", 7.5, 3.25),
    thumb("t2", 8.5, 3.25),
    thumb("BS", 6.5, 4.25, 2),
    thumb("Del", 7.5, 4.25, 2),
    thumb("t3", 8.5, 4.25),
  ];
  const ergodox: Labelled[] = [...bottom, ...cluster, thumb("t4", 8.5, 5.25)];

  test("puts the rows a thumb cluster was written in among the rows around it", () => {
    expect(labelsInOrder(ergodox)).toBe("b0 b1 b2 b3 b4 t1 t2 BS Del t3 t4");
  });

  test.each<[string, Labelled, string]>([
    ["an unturned Key below it", ["Fn", { x: 0, y: 6.5 }], "BS Del t3 Fn"],
    ["one of its Keys turned alone", thumb("t4", 8.5, 5.25, 1, 35), "BS Del t3 t4"],
  ])("reads a thumb cluster in its rows beside %s", (_, extra, last) => {
    expect(labelsInOrder([...bottom, ...cluster, extra])).toBe(`b0 b1 b2 b3 b4 t1 t2 ${last}`);
  });

  test("reads the rows of thumb clusters turned opposite ways across both", () => {
    // The Layout above mirrored about x = 10.5, with its Labels renamed.
    const renamed: Record<string, string> = { BS: "Ent", Del: "Spc" };
    const rename = (label: string) => renamed[label] ?? label.replace(/^b/, "d").replace(/^t/, "u");
    const mirrored = ergodox.map(([label, { x, w = 1, r, rx, ...key }]): Labelled => [
      rename(label),
      { ...key, x: 21 - x - w, ...(r === undefined ? {} : { r: -r, rx: 21 - rx! }) },
    ]);
    expect(labelsInOrder([...ergodox, ...mirrored])).toBe(
      "b0 b1 b2 b3 b4 t1 t2 u2 u1 d4 d3 d2 d1 d0 BS Del t3 u3 Spc Ent t4 u4",
    );
  });

  test("reads a Layout turned steeply as a whole in the rows it was written in", () => {
    const steep = grid(["Q W E R T", "A S D F G"], { r: 60, rx: 0, ry: 0 });
    expect(labelsInOrder(steep)).toBe("Q W E R T A S D F G");
  });

  // One Half of a Dilemma in 1.25u Keys, turned 45° as a whole. Each Key
  // reaches across 1.59 units as turned, but a Layout turned as a whole is
  // read as written, where each stands 1 unit tall, so its outer two columns'
  // stagger still holds their rows.
  test("measures how tall a Key is as written in a Layout turned as a whole", () => {
    const stagger = [0.9, 0.9, 0.3, 0, 0.2, 0.3];
    const dilemma = ["` 1 2 3 4 5", "Q W E R T Y", "A S D F G H", "Z X C V B N"].flatMap((row, r) =>
      row
        .split(" ")
        .map((label, c): Labelled => [
          label,
          { x: 1.25 * c, y: r + stagger[c]!, w: 1.25, r: 45, rx: 0, ry: 0 },
        ]),
    );
    expect(labelsInOrder(dilemma)).toBe("` 1 2 3 4 5 Q W E R T Y A S D F G H Z X C V B N");
  });

  // Alice-like: two groups each turned 12° the other way as a whole.
  const aliceLeft = grid(["1 2 3 4 5", "Q W E R T", "A S D F G"], { r: 12, rx: 3, ry: 1.5 }, 1);
  const aliceRight = grid(["6 7 8 9 0", "Y U I O P", "H J K L ;"], { r: -12, rx: 10, ry: 1.5 }, 8);
  test.each([
    [[], "1 2 3 4 5 6 7 8 9 0 Q W E R T Y U I O P A S D F G H J K L ;"],
    [["Esc"], "Esc 1 2 3 4 5 6 7 8 9 0 Q W E R T Y U I O P A S D F G H J K L ;"],
    [["Esc", "Tab"], "Esc 1 2 3 4 5 6 7 8 9 0 Tab Q W E R T Y U I O P A S D F G H J K L ;"],
    [
      ["Esc", "Tab", "Cap"],
      "Esc 1 2 3 4 5 6 7 8 9 0 Tab Q W E R T Y U I O P Cap A S D F G H J K L ;",
    ],
  ])("reads groups turned as wholes in shared rows, beside unturned Keys %j", (edge, read) => {
    expect(labelsInOrder([...grid(edge), ...aliceLeft, ...aliceRight])).toBe(read);
  });

  // Atreus-like: two groups turned ±10°, the left with one Key more at the end of its bottom row.
  const atreus: Labelled[] = [
    ...grid(["Q W E R T", "A S D F G", "Z X C V B"], { r: 10, rx: 5, ry: 0 }),
    ["Esc", { x: 5, y: 2, r: 10, rx: 5, ry: 0 }],
    ...grid(["Y U I O P", "H J K L ;", "N M , . /"], { r: -10, rx: 6, ry: 0 }, 6),
  ];
  test("reads groups turned as wholes in shared rows, with no Key unturned", () => {
    expect(labelsInOrder(atreus)).toBe(
      "Q W E R T Y U I O P A S D F G H J K L ; Z X C V B Esc N M , . /",
    );
  });

  test("reads groups turned as wholes in shared rows, under an unturned Key between them", () => {
    expect(labelsInOrder([["Fn", { x: 5.5, y: -0.6 }], ...atreus])).toMatch(
      /^Q W E R T Fn Y U I O P A S D F G H J K L ; /,
    );
  });

  test("keeps Keys turned together in rows shared with an unturned Key beside them", () => {
    const turned = grid(["Q W E R T", "A S D F G", "Z X C V B"], { r: 10, rx: 0, ry: 0 });
    expect(labelsInOrder([...turned, ["!", { x: 5.2, y: 1.9 }]])).toBe(
      "Q W E R T A S D F G ! Z X C V B",
    );
  });

  test("reads a thumb cluster below a group turned another way after its rows", () => {
    const turned = grid(["Q W E R T", "A S D F G", "Z X C V B"], { r: 15, rx: 0, ry: 0 });
    const thumbs = grid(["t1 t2 t3"], { r: 35, rx: 3, ry: 3.2 }, 3, 3.2);
    expect(labelsInOrder([...turned, ...thumbs])).toBe("Q W E R T A S D F G Z X C V B t1 t2 t3");
  });

  // Two rows turned together beside three unturned rows, steeply enough that each row's
  // Keys stand closer than half a key apart across the page.
  const unturned = grid(["Q W E R T", "A S D F G", "Z X C V B"]);
  const steepRows = (r: number, x: number, y = 3, rows = ["a1 a2 a3", "b1 b2 b3"]) =>
    grid(rows, { r, rx: x, ry: y }, x, y);
  test.each([61, 75, 90])("keeps each row of Keys turned %s° together whole", (r) => {
    expect(labelsInOrder([...unturned, ...steepRows(r, 5.5)])).toBe(
      "Q W E R T A S D F G Z X C V B a1 a2 a3 b1 b2 b3",
    );
  });

  test("keeps rows turned 180° together in the order they were written", () => {
    expect(labelsInOrder([...unturned, ...steepRows(180, 8)])).toBe(
      "Q W E R T A S D F G b1 b2 b3 Z X C V B a1 a2 a3",
    );
  });

  test("keeps rows turned -75° together whole beside the rows they reach into", () => {
    const rows = steepRows(-75, 5.5, 2, ["a1 a2", "b1 b2"]);
    expect(labelsInOrder([...unturned, ...rows])).toBe("Q W E R T A S D F G a1 a2 b1 b2 Z X C V B");
  });

  test("reads a Half turned as a whole as written, beside an unturned Half", () => {
    const halves = mountLabelled([
      ...grid(["Q W E", "A S D"], { r: 60, rx: 0, ry: 0, half: "left" }),
      ...grid(["U I O", "J K L"], { half: "right" }, 6),
    ]).querySelectorAll(".chavi-half");
    expect([...halves].map((half) => taps(half).join(" "))).toEqual(["Q W E A S D", "U I O J K L"]);
  });

  test("compares turns modulo 360°, in thousandths", () => {
    expect(
      labelsInOrder([
        ...grid(["Q W E R"]),
        ["a", { x: 0, y: 1.5, r: -30, rx: 0, ry: 1.5 }],
        ["b", { x: 1, y: 1.5, r: 330, rx: 0.0000001, ry: 1.5 }],
        ["c", { x: 0, y: 2.5, r: -30, rx: 0, ry: 1.5 }],
      ]),
    ).toBe("Q W E R a b c");
  });

  test("leaves a Key turned alone in the rows around it", () => {
    expect(
      labelsInOrder([
        ["A", { x: 0, y: 0 }],
        ["B", { x: 1, y: 0, r: 10, rx: 1, ry: 0 }],
        ["C", { x: 2, y: 0 }],
        ["D", { x: 0, y: 1 }],
      ]),
    ).toBe("A B C D");
  });
});

describe("reading order by Line", () => {
  type Lined = [label: string, key: KeyInput];
  /** The board for a Layout of these Keys, each bound to its Label. */
  function mountLined(lined: Lined[]): HTMLElement {
    const layout: LayoutInput = { ...one, keys: lined.map(([, key]) => key) };
    const keymap = {
      ...oneKeymap("A"),
      layers: [{ id: "base", bindings: lined.map(([label]) => label) }],
    };
    return mount(render(layout, keymap));
  }
  /** Each list's Labels in reading order, joined by spaces. */
  const lists = (board: HTMLElement): string[] =>
    [...board.querySelectorAll("[data-layer=base] .chavi-board > ul")].map((list) =>
      taps(list).join(" "),
    );
  /** Rows of Keys one key unit wide, their Labels split on spaces, from (dx, dy), each with `fields`. */
  const grid = (rows: string[], fields: Partial<KeyInput> = {}, dx = 0, dy = 0): Lined[] =>
    rows.flatMap((row, r) =>
      row.split(" ").map((label, c): Lined => [label, { x: dx + c, y: dy + r, ...fields }]),
    );
  /** Gives the Keys of each row `lines[r]`, row by row, with `width` Keys a row. */
  const numberRows = (lined: Lined[], width: number, lines: number[]): Lined[] =>
    lined.map(([label, key], i) => [label, { ...key, line: lines[Math.floor(i / width)]! }]);

  describe("the Dilemma Max's right Half", () => {
    // A saved keymap whose keycode at each matrix position is that position,
    // so each Key shows its matrix row and column, as "5,4".
    const { matrix } = dilemma as { matrix: { rows: number; cols: number } };
    const positions = Array.from({ length: matrix.rows * matrix.cols }, (_, i) =>
      [Math.floor(i / matrix.cols), i % matrix.cols].join(","),
    );
    const result = importVia(
      { definition: dilemma, keymap: { ...dilemmaSaved, layers: [positions] } },
      { options: { "Left Encoder": false, "Right Encoder": false }, split: true },
    );
    if (!result.ok) throw new Error(`import failed: ${JSON.stringify(result.issues)}`);
    const { layout, keymap } = result;
    const position = (k: number) => (keymap.layers[0]!.bindings as { tap: string }[])[k]!.tap;
    const right = (board: HTMLElement) => taps(board.querySelector("[data-half=right]")!).join(" ");

    test("given each Key's matrix row as its Line, reads its rows as its owner does", () => {
      const keys = layout.keys.map((key, k) =>
        key.half === "right" ? { ...key, line: Number(position(k).split(",")[0]) } : key,
      );
      expect(right(mount(render({ ...layout, keys }, keymap)))).toBe(
        [
          "5,5 5,4 5,3 5,2 5,1 5,0",
          "6,5 6,4 6,3 6,2 6,1 6,0",
          "7,5 7,4 7,3 7,2 7,1 7,0",
          "8,5 8,4 8,3 8,2 8,1 8,0",
          "9,4 9,2 9,1 9,3",
        ].join(" "),
      );
    });

    // Its two outer columns, 0.6 lower, still fall into the rows below, the
    // misread the golden page records.
    test("without Lines, still reads by geometry", () => {
      expect(right(mount(render(layout, keymap)))).toBe(
        [
          "5,5 5,4 5,3 5,2",
          "6,5 6,4 6,3 6,2 5,1 5,0",
          "7,5 7,4 7,3 7,2 6,1 6,0",
          "8,5 8,4 8,3 8,2 7,1 7,0",
          "9,4 9,2 9,1 9,3 8,1 8,0",
        ].join(" "),
      );
    });
  });

  // The middle column sits 0.6 low and has no top Key, which geometry misreads.
  test("reads the q . e / a s d / z x c Half by its Lines", () => {
    const keys: Lined[] = [
      ["q", { x: 0, y: 0, line: 0 }],
      ["e", { x: 2, y: 0, line: 0 }],
      ["a", { x: 0, y: 1, line: 1 }],
      ["s", { x: 1, y: 1.6, line: 1 }],
      ["d", { x: 2, y: 1, line: 1 }],
      ["z", { x: 0, y: 2, line: 2 }],
      ["x", { x: 1, y: 2.6, line: 2 }],
      ["c", { x: 2, y: 2, line: 2 }],
    ];
    expect(lists(mountLined(keys))).toEqual(["q e a s d z x c"]);
  });

  test("reads Lines numbered 0, 10 and 20 like 0, 1 and 2", () => {
    const rows = grid(["Q W E", "A S D", "Z X C"]);
    const html = (lines: number[]) => mountLined(numberRows(rows, 3, lines)).innerHTML;
    expect(html([0, 10, 20])).toBe(html([0, 1, 2]));
  });

  test("reads Lines lowest first, wherever they sit", () => {
    const rows = numberRows(grid(["Q W E", "A S D", "Z X C"]), 3, [2, 0, 1]);
    expect(lists(mountLined(rows))).toEqual(["A S D Z X C Q W E"]);
  });

  test("reads each Line left to right, then top to bottom", () => {
    const keys: Lined[] = [
      ["c", { x: 2, y: 0.4, line: 0 }],
      ["b", { x: 1, y: 0.8, line: 0 }],
      ["a2", { x: 0, y: 0.6, line: 0 }],
      ["a1", { x: 0, y: 0, w: 1, line: 0 }],
    ];
    expect(lists(mountLined(keys))).toEqual(["a1 a2 b c"]);
  });

  test.each([180, 90, -90])("reads a Half turned %s° as a whole in its Lines as written", (r) => {
    const rows = numberRows(grid(["Q W E", "A S D"], { r, rx: 0, ry: 0 }), 3, [0, 1]);
    expect(lists(mountLined(rows))).toEqual(["Q W E A S D"]);
    const layout = { ...one, keys: rows.map(([, key]) => key) };
    expect(validate(layout).issues).toEqual([]);
  });

  // Three Keys written on one spot, each turned further about a point below
  // them, as a thumb fan is: only their centres as turned tell them apart.
  test("reads a Line holding a thumb fan by the Keys' centres as turned", () => {
    const fan = (label: string, r: number): Lined => [
      label,
      { x: 0, y: 0, r, rx: 0, ry: 4, line: 1 },
    ];
    const keys: Lined[] = [
      ...numberRows(grid(["Q W E"], {}, -3, 0), 3, [0]),
      fan("t3", 40),
      fan("t1", 0),
      fan("t2", 20),
    ];
    expect(lists(mountLined(keys))).toEqual(["Q W E t1 t2 t3"]);
  });

  // Without Lines, a row turned 180° together keeps the order it was written
  // in, "a b"; in a Line, only where each Key sits once turned counts.
  test("reads Keys turned together by where each sits as turned, not as written", () => {
    const keys: Lined[] = [
      ["Q", { x: -3, y: 0 }],
      ["a", { x: 0, y: 0, r: 180, rx: 1, ry: 0.5 }],
      ["b", { x: 1, y: 0, r: 180, rx: 1, ry: 0.5 }],
    ];
    expect(lists(mountLined(numberRows(keys, 3, [0])))).toEqual(["Q b a"]);
    expect(lists(mountLined(keys))).toEqual(["Q a b"]);
  });

  test("reads each Line of an Alice-style one-piece Layout across both hands", () => {
    const hand = (rows: string[], r: number, rx: number, dx: number) =>
      numberRows(grid(rows, { r, rx, ry: 1.5 }, dx), 5, [0, 1, 2]);
    const keys = [
      ...hand(["1 2 3 4 5", "Q W E R T", "A S D F G"], 12, 3, 1),
      ...hand(["6 7 8 9 0", "Y U I O P", "H J K L ;"], -12, 10, 8),
    ];
    expect(lists(mountLined(keys))).toEqual([
      "1 2 3 4 5 6 7 8 9 0 Q W E R T Y U I O P A S D F G H J K L ;",
    ]);
  });

  describe("on the Twin", () => {
    /** Each Half's Keys, as written: rows of six, then three thumbs. */
    const lineOf = (k: number) => Math.floor((k % 15) / 6);
    const withLines = (half?: "left" | "right"): LayoutInput => ({
      ...twin.layout,
      keys: twin.layout.keys.map((key, k) =>
        half === undefined || key.half === half ? { ...key, line: lineOf(k) } : key,
      ),
    });
    const bindings = twin.keymap.layers[0]!.bindings as BindingInput[];

    test('written in KLE order with Lines, reads by them, never "2 3 4 5 6 7 8 9 Esc 1"', () => {
      const layout = withLines();
      const order = layout.keys
        .map((key, k) => ({ key, k }))
        .toSorted((a, b) => a.key.y - b.key.y || a.key.x - b.key.x)
        .map(({ k }) => k);
      const shuffled: LayoutInput = { ...layout, keys: order.map((k) => layout.keys[k]!) };
      const keymap: KeymapInput = {
        ...twin.keymap,
        layers: [
          { ...twin.keymap.layers[0]!, bindings: order.map((k) => bindings[k]!) },
          twin.keymap.layers[1]!,
        ],
      };
      const valid = validate(shuffled);
      expect(valid.ok && valid.value.kind === "layout" && check(valid.value, keymap).ok).toBe(true);
      expect(lists(mount(render(shuffled, keymap)))).toEqual([
        "Esc 1 2 3 4 5 Tab Q W E R T Alt Space ⇧",
        "6 7 8 9 0 Bksp Y U I O P Enter Nav Del AltGr",
      ]);
    });

    test("numbers each Half on its own, the other read by geometry", () => {
      const layout = withLines("left");
      const reversed: LayoutInput = {
        ...layout,
        keys: layout.keys.map((key) =>
          key.line === undefined ? key : { ...key, line: 2 - key.line },
        ),
      };
      expect(lists(mount(render(reversed, twin.keymap)))).toEqual([
        "Alt Space ⇧ Tab Q W E R T Esc 1 2 3 4 5",
        "6 7 8 9 0 Bksp Y U I O P Enter Nav Del AltGr",
      ]);
    });

    test("an upper Layer reads by the Lines too", () => {
      const right = mount(render(withLines("right"), twin.keymap)).querySelector(
        "[data-layer=nav] [data-half=right]",
      )!;
      expect(
        [...right.querySelectorAll(".chavi-key:not([aria-hidden])")].map((key) => key.textContent),
      ).toEqual(["Home, on 6", "End, on 9", "←, on Y", "↓, on U", "↑, on I", "→, on O"]);
    });
  });
});

describe("a rotated Key on a one-piece board", () => {
  test("widens the board's box to hold the Key as turned", () => {
    const layout: LayoutInput = {
      ...one,
      keys: [
        { x: 0, y: 0 },
        { x: 0, y: 0, w: 2, r: 90, rx: 0, ry: 0 },
      ],
    };
    const keymap = { ...oneKeymap("A"), layers: [{ id: "base", bindings: ["A", "B"] }] };
    const board = mount(render(layout, keymap));
    const list = board.querySelector(".chavi-half")!;
    expect(list.hasAttribute("data-half")).toBe(false);
    expect([style(list, "--chavi-half-w"), style(list, "--chavi-half-h")]).toEqual(["2", "2"]);
    expect([...list.querySelectorAll(".chavi-key")].map(geometry)).toEqual([
      { x: 1, y: 0, w: 2, h: 1, r: 90, rx: 1, ry: 0 },
      { x: 1, y: 0, w: 1, h: 1 },
    ]);
  });

  test("reads by where it sits once turned, not where it starts", () => {
    const layout: LayoutInput = {
      ...one,
      keys: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 2, y: 0, r: 180, rx: 2, ry: 0 },
      ],
    };
    const keymap = { ...oneKeymap("A"), layers: [{ id: "base", bindings: ["A", "B", "C"] }] };
    expect(taps(mount(render(layout, keymap)).querySelector(".chavi-half")!)).toEqual([
      "C",
      "A",
      "B",
    ]);
  });
});

describe("an ISO Enter", () => {
  /** An ISO Enter whose upper part reaches past its lower part on the left, and a Key below it. */
  const enter = { x: 0.25, y: 0, w: 1.25, h: 2, x2: -0.25, w2: 1.5, h2: 1 };
  const layout: LayoutInput = { ...one, keys: [enter, { x: 0.25, y: 2, w: 1.25 }] };
  /** The ISO Enter's geometry as its markup carries it, with its second rectangle defaulted. */
  const enterGeometry = { x: 0.25, y: 0, w: 1.25, h: 2, x2: -0.25, y2: 0, w2: 1.5, h2: 1 };
  const keymap = { ...oneKeymap("A"), layers: [{ id: "base", bindings: ["Enter", "B"] }] };

  test("carries its second rectangle, and the board's box holds both", () => {
    const list = mount(render(layout, keymap)).querySelector(".chavi-half")!;
    expect([style(list, "--chavi-half-w"), style(list, "--chavi-half-h")]).toEqual(["1.5", "3"]);
    expect([...list.querySelectorAll(".chavi-key")].map(geometry)).toEqual([
      enterGeometry,
      { x: 0.25, y: 2, w: 1.25, h: 1 },
    ]);
  });

  test("is marked as two rectangles for styling, and other Keys carry no shape", () => {
    const keys = [...mount(render(layout, keymap)).querySelectorAll(".chavi-key")];
    expect(keys.map((key) => key.getAttribute("data-shape"))).toEqual(["two-rectangles", null]);
  });

  test.each([
    ["transparent", null],
    ["none", { none: true }],
  ] as const)("keeps its shape on an upper Layer where it is %s", (binding, written) => {
    const layered = {
      ...keymap,
      layers: [...keymap.layers, { id: "fn", bindings: [written, "C"] }],
    };
    const key = mount(render(layout, layered)).querySelector('[data-layer="fn"] .chavi-key')!;
    expect(key.getAttribute("data-binding")).toBe(binding);
    expect(key.getAttribute("data-shape")).toBe("two-rectangles");
    expect(geometry(key)).toEqual(enterGeometry);
  });

  test("turns its second rectangle with it", () => {
    const quarterTurned: LayoutInput = {
      ...one,
      keys: [
        { ...enter, x: 0, r: 90, rx: 0, ry: 0 },
        { x: -2, y: 1.25, w: 2 },
      ],
    };
    const list = mount(render(quarterTurned, keymap)).querySelector(".chavi-half")!;
    // Turned a quarter, the second rectangle reaches a quarter above the first.
    expect([style(list, "--chavi-half-w"), style(list, "--chavi-half-h")]).toEqual(["2", "2.5"]);
    expect(geometry(list.querySelector(".chavi-key")!)).toEqual({
      x: 2,
      y: 0.25,
      w: 1.25,
      h: 2,
      r: 90,
      rx: 2,
      ry: 0.25,
      x2: -0.25,
      y2: 0,
      w2: 1.5,
      h2: 1,
    });
  });

  test("reads in the row its upper part sits in, before the Key beside its lower part", () => {
    const board = mount(render(iso.layout, iso.keymap));
    expect(taps(board.querySelector(".chavi-half")!).join(" ")).toBe(
      "Tab Q W E R T Y U I O P [ ] Enter PgUp " +
        "Caps A S D F G H J K L ; ' # PgDn " +
        "Shift \\ Z X C V B N M , . / Shift ↑ End",
    );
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

describe("holds and Layer actions", () => {
  /** The Keys of one Layer of the holds fixture, in key order. */
  const keysOf = (layer: string, options?: { id: string }) => {
    const board = mount(render(numpadHolds.layout, numpadHolds.keymap, options));
    return [...board.querySelectorAll(`.chavi-layer[data-layer=${layer}] .chavi-key`)];
  };
  /** What a screen reader hears from an element: its text, less anything aria-hidden. */
  const spoken = (el: Element) => {
    const copy = el.cloneNode(true) as Element;
    copy.querySelectorAll("[aria-hidden=true]").forEach((hidden) => hidden.remove());
    return copy.textContent;
  };
  /** Text a sighted visitor sees: everything but the hidden `.chavi-sr` text. */
  const seen = (el: Element) => {
    const copy = el.cloneNode(true) as Element;
    copy.querySelectorAll(".chavi-sr").forEach((hidden) => hidden.remove());
    return copy.textContent;
  };

  test("a hold shows after the tap in .chavi-hold, spoken after a comma", () => {
    const minus = keysOf("base")[3]!;
    expect([...minus.children].map((child) => child.className)).toEqual([
      "chavi-tap",
      "chavi-hold",
    ]);
    const hold = minus.querySelector(":scope > .chavi-hold")!;
    expect(hold.hasAttribute("data-mode")).toBe(false);
    expect(hold.querySelector(".chavi-sr")?.textContent).toBe(", hold: ");
    expect([seen(hold), spoken(minus)]).toEqual(["Ctrl", "-, hold: Ctrl"]);
  });

  test("a held Layer is a label for its Layer's radio, named by the Layer", () => {
    const enter = keysOf("base")[14]!;
    const hold = enter.querySelector(":scope > .chavi-hold")!;
    expect(hold.getAttribute("data-mode")).toBe("hold");
    const link = hold.querySelector(":scope > label.chavi-layer-link") as HTMLLabelElement;
    expect(link.htmlFor).toBe("numpad-holds-layer-nav");
    expect([seen(link), spoken(enter)]).toEqual(["Nav", "Enter, hold: Nav"]);
  });

  test("a hold-only Binding has an empty .chavi-tap, and its hold reads without a comma", () => {
    const n0 = keysOf("base")[15]!;
    expect(n0.querySelector(":scope > .chavi-tap")?.childNodes).toHaveLength(0);
    expect(spoken(n0)).toBe("hold: Nav");
    expect(spoken(keysOf("fn")[3]!)).toBe("hold: Alt, on -");
  });

  test.each([
    ["base", 0, "toggle", "media", "Toggle Media"],
    ["base", 16, "oneshot", "fn", "One-shot Fn"],
    ["nav", 0, "to", "base", "Switch to Base, on the Media key"],
    ["fn", 16, "to", "base", "Switch to Base, on the Fn key"],
  ])("on %s, Key %i taps to %s the Layer %s, read as %j", (layer, k, mode, target, words) => {
    const key = keysOf(layer)[k]!;
    const tap = key.querySelector(":scope > .chavi-tap")!;
    expect(tap.getAttribute("data-mode")).toBe(mode);
    const link = tap.querySelector(":scope > label.chavi-layer-link") as HTMLLabelElement;
    expect(link.htmlFor).toBe(`numpad-holds-layer-${target}`);
    expect(seen(link)).toBe(target === "base" ? "Base" : target === "fn" ? "Fn" : "Media");
    expect(spoken(key)).toBe(words);
  });

  test("each Layer radio is named by its tab alone, though Layer links label it too", () => {
    const board = mount(render(numpadHolds.layout, numpadHolds.keymap));
    const radios = [...board.querySelectorAll<HTMLInputElement>(".chavi-switch")];
    expect(radios.map((radio) => radio.labels!.length)).toEqual([3, 3, 2, 2]);
    expect(
      radios.map((radio) => {
        const tab = board.querySelector(`#${radio.getAttribute("aria-labelledby")}`);
        return [tab?.className, (tab as HTMLLabelElement | null)?.htmlFor, tab?.id];
      }),
    ).toEqual(
      ["base", "nav", "media", "fn"].map((layer) => [
        "chavi-tab",
        `numpad-holds-layer-${layer}`,
        `numpad-holds-layer-${layer}-tab`,
      ]),
    );
  });

  test("Layer links grow from the id option", () => {
    const links = keysOf("base", { id: "pad" }).flatMap((key) => [
      ...key.querySelectorAll<HTMLLabelElement>("label.chavi-layer-link"),
    ]);
    expect(links.map((link) => link.htmlFor)).toEqual([
      "pad-layer-media",
      "pad-layer-nav",
      "pad-layer-nav",
      "pad-layer-fn",
    ]);
  });

  test("a Layer action is labelled with the Layer's id when it has no name", () => {
    const keymap: KeymapInput = {
      ...oneKeymap("A"),
      layers: [
        { id: "base", bindings: [{ tap: "A", hold: { layer: "sym" } }] },
        { id: "sym", bindings: [{ tap: { layer: "base", mode: "to" } }] },
      ],
    };
    const board = mount(render(one, keymap));
    expect([...board.querySelectorAll(".chavi-layer-link")].map((link) => seen(link))).toEqual([
      "sym",
      "base",
    ]);
  });

  test("a symbol with a spoken name is hidden beside its name", () => {
    const n5 = keysOf("media")[9]!;
    const tap = n5.querySelector(":scope > .chavi-tap")!;
    expect([...tap.children].map((child) => child.outerHTML)).toEqual([
      '<span aria-hidden="true">⏯</span>',
      '<span class="chavi-sr">Play/Pause</span>',
    ]);
    expect(spoken(n5)).toBe("Play/Pause, on 5");
  });

  test("an upper Layer names its spot by what the base Key says first", () => {
    const keymap: KeymapInput = {
      ...oneKeymap("A"),
      layers: [
        {
          id: "base",
          bindings: [
            { tap: "⌫", name: "Backspace", hold: "⇧" },
            { tap: { layer: "fn", mode: "toggle" } },
            { tap: { layer: "fn", mode: "oneshot" }, name: "Sticky" },
            { hold: "Ctrl" },
            { hold: "⇧", name: "Shift" },
            { hold: { layer: "fn" }, name: "Fn key" },
          ],
        },
        { id: "fn", name: "Function", bindings: ["F1", "F2", "F3", "F4", "F5", "F6"] },
      ],
    };
    const layout: LayoutInput = { ...one, keys: [0, 1, 2, 3, 4, 5].map((x) => ({ x, y: 0 })) };
    const fn = [...mount(render(layout, keymap)).querySelectorAll("[data-layer=fn] .chavi-key")];
    expect(fn.map(spoken)).toEqual([
      "F1, on Backspace",
      "F2, on the Function key",
      "F3, on the Function key",
      "F4, on Ctrl",
      "F5, on Shift",
      "F6, on the Function key",
    ]);
  });

  test("a hold-only Binding's spoken name is its hold's", () => {
    const keymap: KeymapInput = {
      ...oneKeymap("A"),
      layers: [{ id: "base", bindings: [{ hold: "⇧", name: "Shift" }] }],
    };
    const key = mount(render(one, keymap)).querySelector(".chavi-key")!;
    expect(key.querySelector(":scope > .chavi-tap")?.childNodes).toHaveLength(0);
    expect(
      [...key.querySelector(":scope > .chavi-hold")!.children].map((el) => el.outerHTML),
    ).toEqual([
      '<span class="chavi-sr">hold: </span>',
      '<span aria-hidden="true">⇧</span>',
      '<span class="chavi-sr">Shift</span>',
    ]);
    expect(spoken(key)).toBe("hold: Shift");
  });

  test("a Layer action reads as its Layer, whatever the Binding's name", () => {
    const keymap: KeymapInput = {
      ...oneKeymap("A"),
      layers: [
        { id: "base", bindings: [{ tap: { layer: "fn", mode: "toggle" }, name: "Fn lock" }] },
        { id: "fn", bindings: [{ hold: { layer: "fn" }, name: "Fn key" }] },
      ],
    };
    const keys = [...mount(render(one, keymap)).querySelectorAll(".chavi-key")];
    expect(keys.map(spoken)).toEqual(["Toggle fn", "hold: fn, on the fn key"]);
  });

  test("a transparent Key draws the Binding beneath it, with no Layer link", () => {
    const num = keysOf("media")[0]!;
    expect(num.getAttribute("data-binding")).toBe("transparent");
    expect(num.getAttribute("aria-hidden")).toBe("true");
    const tap = num.querySelector(":scope > .chavi-tap")!;
    expect([tap.getAttribute("data-mode"), seen(tap)]).toEqual(["toggle", "Media"]);
    expect(num.querySelectorAll("label")).toHaveLength(0);
    const enter = keysOf("media")[14]!;
    expect(seen(enter)).toBe("EnterNav");
    expect(enter.querySelector(".chavi-hold")?.getAttribute("data-mode")).toBe("hold");
    expect(enter.querySelectorAll("label")).toHaveLength(0);
  });

  test("a Binding's firmware code is never rendered", () => {
    const html = render(numpadHolds.layout, numpadHolds.keymap);
    expect(html).not.toContain("KC_");
  });

  test("Layer names, holds and spoken names are escaped", () => {
    const keymap: KeymapInput = {
      ...oneKeymap("A"),
      layers: [
        { id: "base", bindings: [{ tap: "<s>", name: "<i>", hold: "<b>" }] },
        { id: "up", name: "<u>", bindings: [{ tap: { layer: "up", mode: "to" } }] },
      ],
    };
    const board = mount(render(one, keymap));
    expect(spoken(board.querySelector("[data-layer=base] .chavi-key")!)).toBe("<i>, hold: <b>");
    expect(seen(board.querySelector(".chavi-layer-link")!)).toBe("<u>");
    expect(board.querySelectorAll("s, i, b, u")).toHaveLength(0);
  });
});

describe("Roles", () => {
  /** The Keys of one Layer of the rotated split board, in reading order. */
  const keysOf = (layer: string, options?: { legend: boolean }) => {
    const board = mount(render(twin.layout, twin.keymap, options));
    return [...board.querySelectorAll(`.chavi-layer[data-layer=${layer}] .chavi-key`)];
  };
  /** Each Key with a Role as its tap's text, its Role and its slot. */
  const marked = (keys: Element[]) =>
    keys
      .filter((key) => key.hasAttribute("data-role"))
      .map((key) => [
        key.querySelector(":scope > .chavi-tap")!.textContent,
        key.getAttribute("data-role"),
        key.getAttribute("data-role-slot"),
      ]);

  test("Keys carry their Role's id and its 1-based place in the Legend", () => {
    expect(marked(keysOf("base"))).toEqual([
      ["Alt", "mod", "1"],
      ["Space", "layer", "2"],
      ["⇧Shift", "mod", "1"],
      ["Toggle Nav", "layer", "2"],
      ["AltGr", "mod", "1"],
    ]);
  });

  test("a Key with no Role carries neither attribute", () => {
    const unmarked = keysOf("base").filter((key) => !key.hasAttribute("data-role"));
    expect(unmarked).toHaveLength(25);
    expect(unmarked.filter((key) => key.hasAttribute("data-role-slot"))).toEqual([]);
  });

  test("a transparent Key carries the Role of the base Binding it draws, and a none Key none", () => {
    const keys = keysOf("nav");
    expect(marked(keys)).toEqual([
      ["Switch to Base", "layer", "2"],
      ["Alt", "mod", "1"],
      ["Space", "layer", "2"],
      ["⇧Shift", "mod", "1"],
      ["Home", "nav", "3"],
      ["End", "nav", "3"],
      ["←", "nav", "3"],
      ["↓", "nav", "3"],
      ["↑", "nav", "3"],
      ["→", "nav", "3"],
      ["Toggle Nav", "layer", "2"],
      ["AltGr", "mod", "1"],
    ]);
    const transparent = keys.filter((key) => key.getAttribute("data-binding") === "transparent");
    expect(marked(transparent).map(([tap]) => tap)).toEqual([
      "Alt",
      "Space",
      "⇧Shift",
      "Toggle Nav",
      "AltGr",
    ]);
    const none = keys.find((key) => key.getAttribute("data-binding") === "none")!;
    expect(none.hasAttribute("data-role")).toBe(false);
  });

  test("a Role's attributes follow the class and come before every other", () => {
    const space = keysOf("nav").find(
      (key) =>
        key.getAttribute("data-binding") === "transparent" && key.textContent?.startsWith("Space"),
    )!;
    expect(space.getAttributeNames()).toEqual([
      "class",
      "data-role",
      "data-role-slot",
      "data-binding",
      "aria-hidden",
      "style",
    ]);
  });

  test("an ISO Enter with a Role carries its shape too", () => {
    const keymap: KeymapInput = {
      ...iso.keymap,
      roles: [{ id: "edit", label: "Editing", match: ["Enter"] }],
    };
    const enter = [...mount(render(iso.layout, keymap)).querySelectorAll(".chavi-key")].find(
      (key) => key.textContent === "Enter",
    )!;
    expect(enter.getAttributeNames()).toEqual([
      "class",
      "data-role",
      "data-role-slot",
      "data-shape",
      "style",
    ]);
    expect([enter.getAttribute("data-role"), enter.getAttribute("data-shape")]).toEqual([
      "edit",
      "two-rectangles",
    ]);
  });

  test("slots keep counting past the six a theme marks", () => {
    const layout: LayoutInput = {
      ...one,
      keys: Array.from({ length: 8 }, (_, x) => ({ x, y: 0 })),
    };
    const labels = ["A", "B", "C", "D", "E", "F", "G", "H"];
    const keymap: KeymapInput = {
      ...oneKeymap("A"),
      roles: labels.map((label) => ({ id: label.toLowerCase(), label, match: [label] })),
      layers: [{ id: "base", bindings: labels }],
    };
    const keys = [...mount(render(layout, keymap)).querySelectorAll(".chavi-key")];
    expect(keys.map((key) => key.getAttribute("data-role-slot"))).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
    ]);
  });
});

describe("the Legend", () => {
  test("follows the Layers as a list labelled Legend, one item per Role in order", () => {
    const board = mount(render(twin.layout, twin.keymap));
    expect(board.children).toHaveLength(3);
    const legend = board.lastElementChild!;
    expect(legend.matches("ul.chavi-legend")).toBe(true);
    expect(legend.previousElementSibling!.matches(".chavi-layers")).toBe(true);
    expect(legend.getAttribute("aria-label")).toBe("Legend");
    expect(
      [...legend.children].map((item) => [
        item.className,
        item.getAttribute("data-role"),
        item.getAttribute("data-role-slot"),
        item.textContent,
      ]),
    ).toEqual([
      ["chavi-legend-item", "mod", "1", "Modifier"],
      ["chavi-legend-item", "layer", "2", "Layer key"],
      ["chavi-legend-item", "nav", "3", "Navigation"],
    ]);
  });

  test("each item starts with a swatch hidden from a screen reader", () => {
    const board = mount(render(twin.layout, twin.keymap));
    for (const item of board.querySelectorAll(".chavi-legend-item")) {
      const swatch = item.firstElementChild!;
      expect(swatch.matches("span.chavi-swatch[aria-hidden=true]")).toBe(true);
      expect(swatch.childNodes).toHaveLength(0);
    }
  });

  test("lists a Role no Binding uses", () => {
    const keymap: KeymapInput = {
      ...oneKeymap("A"),
      roles: [{ id: "spare", label: "Spare" }],
    };
    const legend = mount(render(one, keymap)).querySelector(".chavi-legend")!;
    expect(legend.textContent).toBe("Spare");
  });

  test("legend: false leaves it out, and Keys keep their Roles", () => {
    const board = mount(render(twin.layout, twin.keymap, { legend: false }));
    expect(board.children).toHaveLength(2);
    expect(board.querySelectorAll(".chavi-legend")).toHaveLength(0);
    expect(board.querySelectorAll(".chavi-key[data-role]").length).toBeGreaterThan(0);
  });

  test("a Keymap with no Roles has none", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    expect(board.querySelectorAll(".chavi-legend")).toHaveLength(0);
  });

  test("Role ids and labels are escaped", () => {
    const keymap: KeymapInput = {
      ...oneKeymap("A"),
      roles: [{ id: 'm"<', label: "<b>Mod</b>", match: ["A"] }],
    };
    const board = mount(render(one, keymap));
    expect(board.querySelector(".chavi-key")!.getAttribute("data-role")).toBe('m"<');
    const item = board.querySelector(".chavi-legend-item")!;
    expect([item.getAttribute("data-role"), item.textContent]).toEqual(['m"<', "<b>Mod</b>"]);
    expect(board.querySelectorAll("b")).toHaveLength(0);
  });
});
