// base.css, asserted by the geometry the browser computes from it. theme.css
// is linked too, so a theme's edges can't move a Key or its second rectangle
// unnoticed.
import "../../src/base.css";
import "../../src/theme.css";

import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import baseCss from "../../src/base.css?raw";
import { render, type KeymapInput, type LayoutInput } from "../../src/index.ts";
import { iso, numpad, twin } from "../fixtures/index.ts";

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
    // Placed out of the Key's flow, so a theme's layout of its Labels can't size it.
    probe.style.cssText = "position: absolute; max-width: none; width: var(--chavi-u)";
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

/** A Keymap on `layout` whose base Layer Labels each Key with its place in the Layout. */
function numbered(layout: LayoutInput): KeymapInput {
  return {
    kind: "keymap",
    version: 1,
    id: `${layout.id}-numbered`,
    layout: layout.id,
    layers: [{ id: "base", bindings: layout.keys.map((_, i) => String(i)) }],
  };
}

/** A Key's corners as turned, in key units. Written apart from the renderer's, on purpose. */
function turned(key: LayoutInput["keys"][number], inset = 0): [number, number][] {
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

type WrittenKey = LayoutInput["keys"][number];

/** A Key's second rectangle as a Key of its own, turning about the same point, as KLE defines it. */
const secondRectangle = (key: WrittenKey): WrittenKey => ({
  ...key,
  x: key.x + (key.x2 ?? 0),
  y: key.y + (key.y2 ?? 0),
  w: key.w2 ?? key.w ?? 1,
  h: key.h2 ?? key.h ?? 1,
});

const hasSecondRectangle = (key: WrittenKey) =>
  [key.x2, key.y2, key.w2, key.h2].some((field) => field !== undefined);

/** Every corner of every Key's rectangles as turned, in key units. */
const allCorners = (layout: LayoutInput) =>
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
function onBoard(board: HTMLElement, layout: LayoutInput, unit: number) {
  const all = allCorners(layout);
  const left = Math.min(...all.map(([x]) => x));
  const top = Math.min(...all.map(([, y]) => y));
  const origin = box(board.querySelector(".chavi-board")!);
  return (r: DOMRect, corners: [number, number][], at: string, shift = 0) => {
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
function expectTurnedKeysAt(
  board: HTMLElement,
  layout: LayoutInput,
  unit: number,
  gap: number,
  splitGap = 0,
) {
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

describe("rotated Keys and split Halves", () => {
  const twinNumbered = () => render(twin.layout, numbered(twin.layout));
  /** The board's width in pixels with its Halves side by side at the 3rem unit. */
  const sideBySide = (splitGap: number) => 14 * 48 + splitGap;

  test("every Key's box and rotation match the Layout", () => {
    const board = mount(twinNumbered(), "--chavi-split-gap: 0px");
    expectTurnedKeysAt(board, twin.layout, 48, 4);
  });

  test("with no gap, every Key's box and rotation match it exactly", () => {
    const board = mount(twinNumbered(), "--chavi-split-gap: 0px; --chavi-gap: 0px");
    expectTurnedKeysAt(board, twin.layout, 48, 0);
  });

  test("a rotated Key on a one-piece board turns about its origin", () => {
    const layout: LayoutInput = {
      kind: "layout",
      version: 1,
      id: "alice",
      keys: [
        { x: 0, y: 0, w: 1.5 },
        { x: 1.5, y: 0.2, w: 2.25, r: 12, rx: 1.5, ry: 1 },
        { x: 4, y: 0, r: -8, rx: 5, ry: 1.5 },
      ],
    };
    const board = mount(render(layout, numbered(layout)));
    expectTurnedKeysAt(board, layout, 48, 4);
  });

  test("the split gap sits between the Halves, and only there", () => {
    const board = mount(twinNumbered(), "--chavi-split-gap: 20px");
    expectTurnedKeysAt(board, twin.layout, 48, 4, 20);
    const [left, right] = [...board.querySelectorAll(".chavi-half")].map(box);
    expect(left!.left).toBeCloseTo(box(board.querySelector(".chavi-board")!).left, 0);
    expect(right!.left - left!.right).toBeCloseTo(1.204 * 48 + 20, 0);
  });

  test("a one-piece board ignores the split gap", () => {
    const board = mount(render(numpad.layout, numpad.keymap), "--chavi-split-gap: 20px");
    expectKeysAt(board, numpad.layout, 48, 4);
    const list = box(board.querySelector(".chavi-half")!);
    expect(list.left).toBeCloseTo(box(board.querySelector(".chavi-board")!).left, 0);
  });

  test("Halves stay side by side and the Layer scrolls when they don't fit", () => {
    const board = mount(twinNumbered(), `--chavi-split-gap: 20px; width: ${sideBySide(20) - 4}px`);
    const [left, right] = [...board.querySelectorAll(".chavi-half")].map(box);
    expect(right!.top).toBeCloseTo(left!.top, 0);
    const layer = board.querySelector(".chavi-layer")!;
    expect(layer.scrollWidth).toBeGreaterThan(layer.clientWidth);
  });

  test("--chavi-wrap: wrap stacks the Halves once they don't fit side by side", () => {
    const board = mount(
      twinNumbered(),
      `--chavi-split-gap: 20px; --chavi-wrap: wrap; width: ${sideBySide(20) - 4}px`,
    );
    const [left, right] = [...board.querySelectorAll(".chavi-half")].map(box);
    const origin = box(board.querySelector(".chavi-board")!);
    expect(right!.left).toBeCloseTo(origin.left, 0);
    expect(right!.top - left!.bottom).toBeCloseTo(24, 0);
    expect([left!.width, right!.width].map((w) => w / 6.398)).toEqual([
      expect.closeTo(48, 0),
      expect.closeTo(48, 0),
    ]);
    const layer = board.querySelector(".chavi-layer")!;
    expect(layer.scrollWidth).toBeLessThanOrEqual(layer.clientWidth);
  });

  test("but keeps them side by side while the board fits, with no breakpoint", () => {
    const board = mount(
      twinNumbered(),
      `--chavi-split-gap: 20px; --chavi-wrap: wrap; width: ${sideBySide(20) + 4}px`,
    );
    expectTurnedKeysAt(board, twin.layout, 48, 4, 20);
  });

  test("shrinks Halves to fit together, split gap included, when a site lowers --chavi-unit-min", () => {
    const width = 480;
    const board = mount(
      twinNumbered(),
      `--chavi-split-gap: 20px; --chavi-unit-min: 1rem; width: ${width}px`,
    );
    const layer = board.querySelector(".chavi-layer")!;
    expect(layer.scrollWidth).toBeLessThanOrEqual(layer.clientWidth);
    const unit = (width - 1 - 20) / 14;
    const [left, right] = [...board.querySelectorAll(".chavi-half")].map(box);
    expect(right!.top).toBeCloseTo(left!.top, 0);
    expect(right!.left - left!.right).toBeCloseTo(1.204 * unit + 20, 0);
    // The 1px of slack is shared between the Halves, so each may grow by half of it.
    for (const half of [left!, right!]) {
      expect(half.width).toBeGreaterThanOrEqual(6.398 * unit - 0.01);
      expect(half.width).toBeLessThanOrEqual(6.398 * unit + 0.51);
    }
  });

  describe("Halves whose boxes overlap", () => {
    // The left thumb cluster reaches under the right Half's rows: no Keys
    // collide, but the boxes overlap by about 0.65 units.
    const row = (x0: number, y: number, half: "left" | "right") =>
      [0, 1, 2, 3, 4].map((i) => ({ x: x0 + i, y, half }));
    const lapped: LayoutInput = {
      kind: "layout",
      version: 1,
      id: "lap",
      keys: [
        ...row(0, 0, "left"),
        ...[3.5, 4.5, 5.5].map((x) => ({
          x,
          y: 1.2,
          r: 15,
          rx: 3.5,
          ry: 1.2,
          half: "left" as const,
        })),
        ...row(5.75, 0, "right"),
        ...[7.5, 8.5].map((x) => ({ x, y: 1.2, r: -15, rx: 9.5, ry: 1.2, half: "right" as const })),
      ],
    };

    test("sit in their real arrangement", () => {
      const board = mount(render(lapped, numbered(lapped)), "--chavi-split-gap: 0px");
      expectTurnedKeysAt(board, lapped, 48, 4);
    });

    test("keep the split gap between them", () => {
      const board = mount(render(lapped, numbered(lapped)), "--chavi-split-gap: 20px");
      expectTurnedKeysAt(board, lapped, 48, 4, 20);
    });

    test("still stack under --chavi-wrap: wrap, the right Half at the board's edge", () => {
      const board = mount(
        render(lapped, numbered(lapped)),
        "--chavi-split-gap: 20px; --chavi-wrap: wrap; width: 400px",
      );
      const [left, right] = [...board.querySelectorAll(".chavi-half")].map(box);
      expect(right!.left).toBeCloseTo(box(board.querySelector(".chavi-board")!).left, 0);
      expect(right!.top).toBeGreaterThan(left!.bottom);
    });
  });

  test("at half the viewport, the page reflows while the board scrolls in its Layer", async () => {
    await page.viewport(512, 768);
    const board = mount(twinNumbered());
    const layer = board.querySelector<HTMLElement>(".chavi-layer")!;
    expect(layer.scrollWidth).toBeGreaterThan(layer.clientWidth);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    layer.scrollLeft = 200;
    expect(layer.scrollLeft).toBeGreaterThan(0);
  });
});

/**
 * Each second rectangle as the browser draws it turned, against the Layout,
 * as {@link expectTurnedKeysAt} checks Keys. A pseudo-element has no box to
 * measure, so a stand-in takes its used position and size inside the Key,
 * turns with the Key as it does, and is measured instead.
 */
function expectSecondRectanglesAt(
  board: HTMLElement,
  layout: LayoutInput,
  unit: number,
  gap: number,
) {
  const expectBox = onBoard(board, layout, unit);
  let measured = 0;
  for (const key of board.querySelectorAll<HTMLElement>(".chavi-key")) {
    const k = Number(key.textContent);
    const written = layout.keys[k]!;
    const drawn = getComputedStyle(key, "::before");
    const at = `Key ${k}`;
    if (!hasSecondRectangle(written)) {
      expect(drawn.content, at).toBe("none");
      continue;
    }
    measured += 1;
    // A pseudo-element's used box resolves even when it isn't drawn, so its content is checked first.
    expect(drawn.content, at).toBe('""');
    expect(drawn.position, at).toBe("absolute");
    const standIn = document.createElement("span");
    // max-width: none, since a theme may cap the Key's children, its Labels, at the Key's width.
    standIn.style.cssText = `position: absolute; box-sizing: border-box; max-width: none; left: ${drawn.left}; top: ${drawn.top}; width: ${drawn.width}; height: ${drawn.height}`;
    key.append(standIn);
    const r = box(standIn);
    standIn.remove();
    const corners = turned(secondRectangle(written), gap / 2 / unit);
    expectBox(r, corners, at);
  }
  expect(measured).toBeGreaterThan(0);
}

describe("an ISO Enter", () => {
  const isoNumbered = () => render(iso.layout, numbered(iso.layout));

  test("its second rectangle is drawn where the Layout puts it", () => {
    const board = mount(isoNumbered());
    expectTurnedKeysAt(board, iso.layout, 48, 4);
    expectSecondRectanglesAt(board, iso.layout, 48, 4);
  });

  test("with no gap, its second rectangle meets the Keys around it exactly", () => {
    const board = mount(isoNumbered(), "--chavi-gap: 0px");
    expectSecondRectanglesAt(board, iso.layout, 48, 0);
  });

  test("its second rectangle turns with it", () => {
    const layout: LayoutInput = {
      kind: "layout",
      version: 1,
      id: "turned-iso",
      keys: [
        { x: 0, y: 0, w: 1.5 },
        { x: 1.75, y: 0, w: 1.25, h: 2, x2: -0.25, w2: 1.5, h2: 1, r: 20, rx: 1.5, ry: 0 },
        { x: 0, y: 1, w: 1.75 },
        { x: 4, y: 0, w: 1.5, h: 2, x2: -0.75, y2: 1, w2: 2.25, h2: 1, r: -12, rx: 5, ry: 1 },
      ],
    };
    const board = mount(render(layout, numbered(layout)));
    expectTurnedKeysAt(board, layout, 48, 4);
    expectSecondRectanglesAt(board, layout, 48, 4);
  });

  test("its second rectangle is part of the Key, under its Label", () => {
    const board = mount(render(iso.layout, iso.keymap));
    const label = [...board.querySelectorAll(".chavi-tap")].find(
      (tap) => tap.textContent === "Enter",
    )!;
    const r = box(label);
    expect(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)).toBe(label);
    // The middle of the upper part's quarter-unit overhang, left of the lower part.
    const key = box(label.closest(".chavi-key")!);
    expect(document.elementFromPoint(key.left - 6, key.top + 22)).toBe(label.closest(".chavi-key"));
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
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(baseCss);
    expect(sheet.cssRules.length).toBeGreaterThan(0);
    const text = [...sheet.cssRules].map((rule) => rule.cssText).join("\n");
    expect(text).not.toMatch(/\b(color|background|font|border|outline|box-shadow)\b[\w-]*\s*:/);
  });
});
