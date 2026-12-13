// base.css, asserted by the geometry the browser computes from it, with no
// theme. test/browser/theme.test.ts checks that Ink keeps every Key there.
import "../../src/base.css";

import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import baseCss from "../../src/base.css?raw";
import { render, type KeymapInput, type LayoutInput } from "../../src/index.ts";
import { iso, numpad, twin } from "../fixtures/index.ts";
import { focusLayer } from "./boards.ts";
import { nextFrames } from "./frames.ts";
import {
  box,
  expectTurnedKeysAt,
  hasSecondRectangle,
  numbered,
  onBoard,
  secondRectangle,
  turned,
} from "./geometry.ts";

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
  test("scrolls inside its own box while the page reflows", async () => {
    await page.viewport(320, 640);
    const board = mount(render(...row(16)));
    const scroller = board.querySelector<HTMLElement>(".chavi-scroll")!;
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    scroller.scrollLeft = 200;
    expect(scroller.scrollLeft).toBeGreaterThan(0);
    expectKeysAt(board, row(16)[0], 48, 4);
  });

  test("shrinks to fit instead, when a site lowers --chavi-unit-min", async () => {
    await page.viewport(320, 640);
    const board = mount(render(...row(16)), "--chavi-unit-min: 1rem");
    const scroller = board.querySelector<HTMLElement>(".chavi-scroll")!;
    expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
    const unit = box(board.querySelector(".chavi-half")!).width / 16;
    expect(unit).toBeGreaterThan(16);
    expect(unit).toBeLessThan(48);
    expectKeysAt(board, row(16)[0], unit, 4);
  });

  test("stops shrinking at --chavi-unit-min and scrolls", async () => {
    await page.viewport(320, 640);
    const board = mount(render(...row(16)), "--chavi-unit-min: 1.5rem");
    const scroller = board.querySelector<HTMLElement>(".chavi-scroll")!;
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
    expectKeysAt(board, row(16)[0], 24, 4);
  });

  test("a board that fits does not scroll", async () => {
    await page.viewport(320, 640);
    const scroller = mount(render(numpad.layout, numpad.keymap)).querySelector(".chavi-scroll")!;
    expect(scroller.scrollWidth).toBe(scroller.clientWidth);
  });
});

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

  test("Halves stay side by side and the board scrolls when they don't fit", () => {
    const board = mount(twinNumbered(), `--chavi-split-gap: 20px; width: ${sideBySide(20) - 4}px`);
    const [left, right] = [...board.querySelectorAll(".chavi-half")].map(box);
    expect(right!.top).toBeCloseTo(left!.top, 0);
    const scroller = board.querySelector(".chavi-scroll")!;
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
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
    const scroller = board.querySelector(".chavi-scroll")!;
    expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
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
    const scroller = board.querySelector(".chavi-scroll")!;
    expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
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

  test("at half the viewport, the page reflows while the board scrolls in its box", async () => {
    await page.viewport(512, 768);
    const board = mount(twinNumbered());
    const scroller = board.querySelector<HTMLElement>(".chavi-scroll")!;
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    scroller.scrollLeft = 200;
    expect(scroller.scrollLeft).toBeGreaterThan(0);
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

describe("the focused Layer", () => {
  test("shows the browser's focus ring on the box around it, which would clip its own", async () => {
    await page.viewport(320, 640);
    const scroller = await focusLayer(mount(render(...row(16))));
    expect(getComputedStyle(scroller).outlineStyle).toBe("auto");
    expect(getComputedStyle(document.activeElement!).outlineStyle).toBe("none");
  });

  test.each([
    ["one-piece", () => render(...row(16)), ""],
    ["split", () => render(twin.layout, twin.keymap), "--chavi-split-gap: 20px"],
    [
      "stacked",
      () => render(twin.layout, twin.keymap),
      "--chavi-split-gap: 20px; --chavi-wrap: wrap",
    ],
  ])("leaves a %s board where it was scrolled to", async (_, html, style) => {
    await page.viewport(240, 640);
    const board = mount(html(), style);
    const scroller = board.querySelector<HTMLElement>(".chavi-scroll")!;
    const most = scroller.scrollWidth - scroller.clientWidth;
    expect(most).toBeGreaterThan(40);
    for (const at of [0, Math.round(most / 2), most]) {
      scroller.scrollLeft = at;
      await focusLayer(board);
      await nextFrames();
      expect(scroller.scrollLeft).toBeCloseTo(at, 0);
    }
  });

  test("scrolls with the arrow keys", async () => {
    await page.viewport(320, 640);
    const scroller = await focusLayer(mount(render(...row(16))));
    await userEvent.keyboard("{ArrowRight}");
    await expect.poll(() => scroller.scrollLeft).toBeGreaterThan(0);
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
  test("it sets no colour, font or border, and only moves the focus outline", () => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(baseCss);
    expect(sheet.cssRules.length).toBeGreaterThan(0);
    const rules = [...sheet.cssRules].map((rule) => rule.cssText);
    const text = rules.join("\n");
    expect(text).not.toMatch(/\b(color|background|font|border|box-shadow)\b[\w-]*\s*:/);
    const outlined = rules.filter((rule) => /\boutline\b[\w-]*\s*:/.test(rule));
    expect(outlined).toHaveLength(2);
    for (const rule of outlined) expect(rule).toContain(":focus-visible");
  });
});
