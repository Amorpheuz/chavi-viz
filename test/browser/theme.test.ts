// theme.css, "Ink", asserted on the styles the browser computes from it. How
// it looks as a whole is judged by eye, from the screenshots CI uploads.
import "../../src/base.css";
import "../../src/theme.css";

import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { commands, page, server, userEvent } from "vite-plus/test/browser";

import baseCss from "../../src/base.css?raw";
import themeCss from "../../src/theme.css?raw";
import { render, type BindingInput, type KeymapInput, type LayoutInput } from "../../src/index.ts";
import { iso, numpad, numpadHolds, numpadNav, twin } from "../fixtures/index.ts";
import { nextFrames } from "./frames.ts";
import { box, expectTurnedKeysAt, numbered, onBoard, turned, type WrittenKey } from "./geometry.ts";

/** The page's ink in these tests: the theme draws only with it. */
const INK = "rgb(20, 30, 40)";

function mount(html: string, style = ""): HTMLElement {
  document.body.innerHTML = `<main style="color: ${INK}; ${style}">${html}</main>`;
  return document.body.querySelector(".chavi")!;
}

/** A colour as this browser serialises it, to find inside a gradient. */
function serialised(color: string): string {
  const probe = document.createElement("span");
  // Under forced colours the probe keeps the colour it is given, as a mark that opts out does.
  probe.style.forcedColorAdjust = "none";
  probe.style.color = color;
  document.body.append(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
}

/**
 * A computed colour by value, as 8-bit channels and alpha: a browser writes
 * a mixed colour as color(srgb …) and a plain one as rgb(), which are the
 * same colour.
 */
function value(color: string): string {
  const n = (color.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
  const [r = 0, g = 0, b = 0, a = 1] = n;
  const scale = color.startsWith("color(srgb") ? 255 : 1;
  if (a === 0) return "transparent";
  return [r, g, b].map((c) => Math.round(c * scale)).join(", ") + ` / ${a.toFixed(2)}`;
}

/** A colour as this browser computes it, by value. */
const computed = (color: string) => value(serialised(color));

/** `share` of the ink, over nothing. */
const ink = (share: number) => computed(`color-mix(in srgb, ${INK} ${share}%, transparent)`);

const TRANSPARENT = computed("transparent");

/** A border width as this browser computes it: some round it to whole device pixels. */
function width(length: string): string {
  const probe = document.createElement("span");
  probe.style.border = `${length} solid`;
  document.body.append(probe);
  const value = getComputedStyle(probe).borderTopWidth;
  probe.remove();
  return value;
}

beforeEach(async () => {
  await page.viewport(1024, 768);
});

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.style.fontSize = "";
});

/** A row of `n` 1u Keys, A, B, C…, with a Keymap whose bindings `bind` writes. */
function row(
  n: number,
  bind: (label: string, i: number) => BindingInput,
  roles: number,
): [LayoutInput, KeymapInput] {
  const keys = Array.from({ length: n }, (_, x) => ({ x, y: 0 }));
  return [
    { kind: "layout", version: 1, id: "row", keys },
    {
      kind: "keymap",
      version: 1,
      id: "row-main",
      layout: "row",
      roles: Array.from({ length: roles }, (_, i) => ({ id: `r${i + 1}`, label: `Role ${i + 1}` })),
      layers: [{ id: "base", bindings: keys.map((_, i) => bind(String.fromCharCode(65 + i), i)) }],
    },
  ];
}

/** Eight Roles, so slots 1 to 8, on Keys A to H; Key I has none. */
const slotted = () => row(9, (tap, i) => (i < 8 ? { tap, role: `r${i + 1}` } : tap), 8);

const keyIn = (board: Element, slot: number | null) =>
  board.querySelector<HTMLElement>(
    slot === null ? ".chavi-key:not([data-role-slot])" : `.chavi-key[data-role-slot="${slot}"]`,
  )!;
const swatchIn = (board: Element, slot: number) =>
  board.querySelector<HTMLElement>(`.chavi-legend-item[data-role-slot="${slot}"] > .chavi-swatch`)!;

/**
 * A Key's edge as drawn. Ink draws it on the Key's `::after`, which takes no
 * space, so a border never moves an ISO Enter's second rectangle.
 */
const edgeOf = (key: Element) => getComputedStyle(key, "::after");

/** An edge or swatch border as width, style and colour, top side standing for all four. */
const border = (style: CSSStyleDeclaration) => [
  style.borderTopWidth,
  style.borderTopStyle,
  value(style.borderTopColor),
];

/** A background's image layers, leaving out the empty ones, or "none". */
const pattern = (style: CSSStyleDeclaration) =>
  splitAtTopLevel(style.backgroundImage, ",")
    .map((layer) => layer.trim())
    .filter((layer) => layer !== "none")
    .join(", ") || "none";

/** What a mark paints: its edge, its fill and its pattern. */
function mark(fill: CSSStyleDeclaration, edge: CSSStyleDeclaration) {
  return { border: border(edge), fill: value(fill.backgroundColor), pattern: pattern(fill) };
}

/** A mark with its lengths left out: a swatch draws a Key's mark at its own size. */
const shapeOf = (m: ReturnType<typeof mark>) => ({
  ...m,
  pattern: m.pattern.replace(/[\d.]+px/g, "…"),
});
const keyMark = (key: HTMLElement) => mark(getComputedStyle(key), edgeOf(key));
const swatchMark = (swatch: HTMLElement) => {
  const style = getComputedStyle(swatch);
  return mark(style, style);
};

/** `text` split at each `separator` outside parentheses and quotes. */
function splitAtTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]!;
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(") depth += 1;
    else if (c === ")") depth -= 1;
    else if (c === separator && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.filter((part) => part.trim() !== "");
}

describe("colour", () => {
  /** Every declaration in theme.css, with the media condition it sits under, if any. */
  function declarations(): { media: string; property: string; value: string }[] {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(themeCss);
    const found: { media: string; property: string; value: string }[] = [];
    const walk = (rules: CSSRuleList, media: string) => {
      for (const rule of rules) {
        if (rule instanceof CSSMediaRule) walk(rule.cssRules, rule.conditionText);
        else if (rule instanceof CSSStyleRule) {
          // cssText keeps a shorthand that holds var() whole, where its longhands read empty.
          for (const declaration of splitAtTopLevel(rule.style.cssText, ";")) {
            const colon = declaration.indexOf(":");
            if (colon < 0) continue;
            found.push({
              media,
              property: declaration.slice(0, colon).trim(),
              value: declaration.slice(colon + 1).trim(),
            });
          }
          walk(rule.cssRules, media);
        }
      }
    };
    walk(sheet.cssRules, "");
    expect(found.length).toBeGreaterThan(0);
    return found;
  }

  /** The colours a value names: hex, colour functions, and keywords this browser takes as colours. */
  function namedColours(value: string): string[] {
    const bare = value.replace(/"[^"]*"|'[^']*'/g, "").replace(/--[\w-]+/g, "");
    const functions =
      bare.match(/#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi) ?? [];
    const keywords = (bare.match(/\b[a-z][a-z-]*\b/gi) ?? []).filter(
      (word) =>
        !["currentcolor", "transparent", "inherit", "initial", "unset", "revert"].includes(
          word.toLowerCase(),
        ) && CSS.supports("color", word),
    );
    return [...functions, ...keywords];
  }

  test("theme.css names no colours of its own: its one is --chavi-paper: Canvas", () => {
    const named = declarations()
      .filter(({ media }) => !media.includes("forced-colors"))
      // A mask only cuts what is drawn: its colours paint nothing.
      .filter(({ property }) => !property.startsWith("mask"))
      .flatMap(({ property, value }) => namedColours(value).map((name) => `${property}: ${name}`));
    expect(named).toEqual(["--chavi-paper: Canvas"]);
  });

  test("under forced colours it names only system colours, the user's own", () => {
    const forced = declarations().filter(({ media }) => media.includes("forced-colors"));
    expect(forced.length).toBeGreaterThan(0);
    for (const { property, value } of forced) {
      for (const name of namedColours(value)) {
        expect(`${property}: ${name}`).toMatch(/: (Canvas|CanvasText|Highlight|HighlightText)$/i);
      }
    }
  });

  test("it sets no color-scheme", () => {
    expect(declarations().filter(({ property }) => property === "color-scheme")).toEqual([]);
  });

  test("it draws over the page's ground, with no background behind the board", () => {
    const board = mount(render(...slotted()));
    for (const part of board.querySelectorAll(
      ".chavi, .chavi-layers, .chavi-board, .chavi-half, .chavi-legend",
    )) {
      const style = getComputedStyle(part);
      expect([value(style.backgroundColor), style.backgroundImage], part.className).toEqual([
        TRANSPARENT,
        "none",
      ]);
    }
  });

  test("it follows the page's ink, whatever it is", () => {
    const board = mount(render(...slotted()), "color: rgb(200, 100, 50)");
    expect(value(edgeOf(keyIn(board, null)).borderTopColor)).toBe(
      computed("color-mix(in srgb, rgb(200, 100, 50) 55%, transparent)"),
    );
  });
});

describe("Role slots", () => {
  test.each([1, 2, 3, 4, 5, 6])(
    "slot %i is drawn alike on its Keys and its Legend swatch",
    (slot) => {
      const board = mount(render(...slotted()));
      const key = keyMark(keyIn(board, slot));
      expect(shapeOf(key)).toEqual(shapeOf(swatchMark(swatchIn(board, slot))));
      expect(key).not.toEqual(keyMark(keyIn(board, null)));
    },
  );

  test("slot 1 is a 14% ink fill", () => {
    const board = mount(render(...slotted()));
    expect(keyMark(keyIn(board, 1))).toEqual({
      border: ["1px", "solid", ink(55)],
      fill: ink(14),
      pattern: "none",
    });
  });

  test("slot 2 is solid ink, with Labels in --chavi-paper", () => {
    const board = mount(render(...slotted()));
    const key = keyIn(board, 2);
    expect(keyMark(key)).toEqual({
      border: ["1px", "solid", computed(INK)],
      fill: computed(INK),
      pattern: "none",
    });
    expect(value(getComputedStyle(key.querySelector(".chavi-tap")!).color)).toBe(
      computed("Canvas"),
    );
  });

  test("slot 2's Labels follow --chavi-paper when a page sets it", () => {
    const board = mount(render(...slotted()), "--chavi-paper: rgb(250, 240, 230)");
    expect(value(getComputedStyle(keyIn(board, 2).querySelector(".chavi-tap")!).color)).toBe(
      computed("rgb(250, 240, 230)"),
    );
  });

  test("slot 3 is a 135° hatch at 22% ink", () => {
    const board = mount(render(...slotted()));
    const { border: edge, fill, pattern } = keyMark(keyIn(board, 3));
    expect([edge, fill]).toEqual([["1px", "solid", ink(55)], TRANSPARENT]);
    expect(pattern).toContain("135deg");
    expect(pattern).toContain(serialised(`color-mix(in srgb, ${INK} 22%, transparent)`));
  });

  test("slot 4 is a 2.5px ink border", () => {
    const board = mount(render(...slotted()));
    expect(keyMark(keyIn(board, 4))).toEqual({
      border: [width("2.5px"), "solid", computed(INK)],
      fill: TRANSPARENT,
      pattern: "none",
    });
  });

  test("slot 5 is a 1.5px dashed ink border", () => {
    const board = mount(render(...slotted()));
    expect(keyMark(keyIn(board, 5))).toEqual({
      border: [width("1.5px"), "dashed", computed(INK)],
      fill: TRANSPARENT,
      pattern: "none",
    });
  });

  test("slot 6 is a solid corner notch, top right", () => {
    const board = mount(render(...slotted()));
    const { border: edge, fill, pattern } = keyMark(keyIn(board, 6));
    expect([edge, fill]).toEqual([["1px", "solid", ink(55)], TRANSPARENT]);
    // 225° runs from the top-right corner, so the ink starts there.
    expect(pattern).toMatch(
      new RegExp(`^linear-gradient\\(225deg, ${serialised(INK).replace(/[()]/g, "\\$&")} 50%`),
    );
  });

  test("slots 7 and above are plain, on Keys and swatches", () => {
    const board = mount(render(...slotted()));
    const plain = keyMark(keyIn(board, null));
    expect(plain).toEqual({
      border: ["1px", "solid", ink(55)],
      fill: TRANSPARENT,
      pattern: "none",
    });
    for (const slot of [7, 8]) {
      expect(keyMark(keyIn(board, slot))).toEqual(plain);
      expect(swatchMark(swatchIn(board, slot))).toEqual(plain);
    }
  });

  test("only slot 2 changes a Label's ink", () => {
    const board = mount(render(...slotted()));
    for (const slot of [1, 3, 4, 5, 6, 7]) {
      expect(value(getComputedStyle(keyIn(board, slot).querySelector(".chavi-tap")!).color)).toBe(
        computed(INK),
      );
    }
  });
});

/** The ISO block, its Enter given slot `slot` of seven Roles. */
function isoWithEnterIn(slot: number | null): [LayoutInput, KeymapInput] {
  const layer = iso.keymap.layers[0]!;
  const bindings = (layer.bindings as string[]).map((tap) =>
    tap === "Enter" && slot !== null ? { tap, role: `r${slot}` } : tap,
  );
  return [
    iso.layout,
    {
      ...iso.keymap,
      roles: Array.from({ length: 7 }, (_, i) => ({ id: `r${i + 1}`, label: `Role ${i + 1}` })),
      layers: [{ ...layer, bindings }],
    },
  ];
}

const enterIn = (board: Element) =>
  board.querySelector<HTMLElement>('.chavi-key[data-shape="two-rectangles"]')!;

/** The box that holds both of a Key's rectangles, as a Key of its own turning about the same point. */
function holdingBox(key: WrittenKey): WrittenKey {
  const { x, y, w = 1, h = 1, x2 = 0, y2 = 0, w2 = w, h2 = h } = key;
  const left = Math.min(0, x2);
  const top = Math.min(0, y2);
  return {
    ...key,
    x: x + left,
    y: y + top,
    w: Math.max(w, x2 + w2) - left,
    h: Math.max(h, y2 + h2) - top,
  };
}

/** The Key's fill, its ::before, and its edge, its ::after. */
const drawn = (enter: HTMLElement) => ({
  fill: getComputedStyle(enter, "::before"),
  edge: edgeOf(enter),
});

describe("an ISO Enter", () => {
  test.each([1, 2, 3, 4, 5, 6])("is filled and edged like a 1u Key in slot %i", (slot) => {
    const key = keyIn(mount(render(...slotted())), slot);
    const own = getComputedStyle(key);
    const expected = {
      fill: value(own.backgroundColor),
      pattern: pattern(own),
      ink: value(edgeOf(key).borderTopColor),
    };
    const { fill, edge } = drawn(enterIn(mount(render(...isoWithEnterIn(slot)))));
    expect({
      fill: value(fill.backgroundColor),
      pattern: pattern(fill),
      ink: value(edge.backgroundColor),
    }).toEqual(expected);
    // The edge is a ring inset by the mark's own width, which the test page, at 1x, snaps as it
    // snaps a border: slot 4's 2.5px edge to 2px, slot 5's 1.5px to 1px.
    const width = { 4: 2, 5: 1 }[slot as 4 | 5] ?? 1;
    const probe = document.createElement("div");
    try {
      probe.style.width = edge.getPropertyValue("--_chavi-inset-1");
      document.body.append(probe);
      expect(Number.parseFloat(getComputedStyle(probe).width)).toBeCloseTo(width, 3);
    } finally {
      probe.remove();
    }
  });

  test("is one shape: one fill clipped to its outline, one ring for its edge, and nothing from the Key itself", () => {
    const enter = enterIn(mount(render(...isoWithEnterIn(1))));
    const { fill, edge } = drawn(enter);
    expect(fill.clipPath).toMatch(/^(shape|polygon)\(/);
    expect(edge.clipPath).toMatch(/^(shape|polygon)\(evenodd/);
    const own = getComputedStyle(enter);
    expect([value(own.backgroundColor), own.backgroundImage]).toEqual([TRANSPARENT, "none"]);
    // Translucent, like any Key: nothing behind it depends on the page's ground.
    expect(value(fill.backgroundColor)).toBe(ink(14));
  });

  test("its drawing covers the box holding both its rectangles, turned with it", () => {
    const layout: LayoutInput = {
      kind: "layout",
      version: 1,
      id: "two",
      keys: [
        { x: 0.25, y: 0, w: 1.25, h: 2, x2: -0.25, w2: 1.5, h2: 1 },
        { x: 2.75, y: 0, w: 1.5, h: 2, x2: -0.75, y2: 1, w2: 2.25, h2: 1 },
        { x: 5.75, y: 0, w: 1.25, h: 2, x2: -0.25, w2: 1.5, h2: 1, r: 20, rx: 6, ry: 1 },
      ],
    };
    const board = mount(render(layout, numbered(layout)));
    const expectBox = onBoard(board, layout, 48);
    for (const key of board.querySelectorAll<HTMLElement>(".chavi-key")) {
      const k = Number(key.textContent);
      for (const pseudo of ["::before", "::after"]) {
        const style = getComputedStyle(key, pseudo);
        // A pseudo-element has no box to measure, so a stand-in takes its place inside the Key.
        const standIn = document.createElement("span");
        standIn.style.cssText = `position: absolute; box-sizing: border-box; max-width: none; left: ${style.left}; top: ${style.top}; width: ${style.width}; height: ${style.height}`;
        key.append(standIn);
        const r = box(standIn);
        standIn.remove();
        expectBox(r, turned(holdingBox(layout.keys[k]!), 2 / 48), `Key ${k}${pseudo}`);
      }
    }
  });

  test("Ink leaves every Key where base.css puts it", () => {
    const board = mount(render(iso.layout, numbered(iso.layout)));
    expectTurnedKeysAt(board, iso.layout, 48, 4);
    const split = mount(render(twin.layout, numbered(twin.layout)), "--chavi-split-gap: 0px");
    expectTurnedKeysAt(split, twin.layout, 48, 4);
  });

  test("slot 6's notch is at the Key's own top-right corner", () => {
    const { fill } = drawn(enterIn(mount(render(...isoWithEnterIn(6)))));
    const layer = (list: string) => splitAtTopLevel(list, ",")[0]!.trim();
    expect(fill.backgroundImage).toMatch(/^linear-gradient\(225deg/);
    // The Key's right edge: 1.5 units across the holding box, less the gap and the notch.
    expect(Number.parseFloat(layer(fill.backgroundPositionX))).toBeCloseTo(
      1.5 * 48 - 4 - 0.22 * 48,
      1,
    );
    expect(layer(fill.backgroundPositionY)).toBe("0px");
  });

  test("its hatch tiles start at the Key's own corner, as a 1u Key's do", () => {
    const { fill } = drawn(enterIn(mount(render(...isoWithEnterIn(3)))));
    // The hatch is the second layer. A browser may write a list whose values all match as one.
    const hatch = (list: string) => {
      const layers = splitAtTopLevel(list, ",");
      return (layers[1] ?? layers[0]!).trim();
    };
    expect(hatch(fill.backgroundSize)).toBe("7px 7px");
    // The holding box starts 0.25 units left of the Key, so its tiles start 0.25 units in.
    expect([hatch(fill.backgroundPositionX), hatch(fill.backgroundPositionY)]).toEqual([
      "12px",
      "0px",
    ]);
  });

  test("a dashed edge, slot 5's, is the ring masked into dashes; a solid one isn't masked", () => {
    expect(drawn(enterIn(mount(render(...isoWithEnterIn(5))))).edge.maskImage).toContain(
      "repeating-linear-gradient",
    );
    expect(drawn(enterIn(mount(render(...isoWithEnterIn(4))))).edge.maskImage).toBe("none");
  });

  test("a transparent one is dotted and dimmed", async () => {
    const [layout, keymap] = isoWithEnterIn(null);
    keymap.layers.push({ id: "up", bindings: layout.keys.map(() => null) });
    const board = mount(render(layout, keymap));
    await choose(board, "up");
    const enter = enterIn(board.querySelector('.chavi-layer[data-layer="up"]')!);
    expect(enter.dataset.binding).toBe("transparent");
    expect(getComputedStyle(enter).opacity).toBe("0.35");
    const { edge } = drawn(enter);
    expect(value(edge.backgroundColor)).toBe(ink(55));
    expect(edge.maskImage).toContain("repeating-linear-gradient");
  });

  test("a none one has no edge and a 5% fill", async () => {
    const [layout, keymap] = isoWithEnterIn(null);
    keymap.layers.push({ id: "up", bindings: layout.keys.map(() => ({ none: true })) });
    const board = mount(render(layout, keymap));
    await choose(board, "up");
    const { fill, edge } = drawn(enterIn(board.querySelector('.chavi-layer[data-layer="up"]')!));
    expect(value(fill.backgroundColor)).toBe(ink(5));
    expect(value(edge.backgroundColor)).toBe(TRANSPARENT);
  });

  test("its outline is the union of its two rectangles, on the screen", async () => {
    // Solid ink on white, slot 2: inside the shape reads dark, outside it light.
    const layout: LayoutInput = {
      kind: "layout",
      version: 1,
      id: "shapes",
      keys: [
        { x: 0.25, y: 0, w: 1.25, h: 2, x2: -0.25, w2: 1.5, h2: 1 },
        { x: 2.75, y: 0, w: 1.5, h: 2, x2: -0.75, y2: 1, w2: 2.25, h2: 1 },
      ],
    };
    const keymap: KeymapInput = {
      kind: "keymap",
      version: 1,
      id: "shapes-main",
      layout: "shapes",
      roles: [
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ],
      layers: [{ id: "base", bindings: layout.keys.map(() => ({ tap: "", role: "b" })) }],
    };
    const html = `<!doctype html><meta charset="utf-8"><style>${baseCss}</style><style>${themeCss}</style><main style="background: #fff; color: #000; padding: 20px">${render(layout, keymap)}</main>`;
    const u = 48;
    // Each point in key units from the Key's own corner, and whether it lies in the shape.
    const probes: [string, number, number, boolean][] = [
      ["ISO Enter: the Key's own rectangle", 0.6, 1.5, true],
      ["ISO Enter: the upper part's overhang", -0.12, 0.5, true],
      ["ISO Enter: the corner under the overhang", -0.12, 1.5, false],
      ["big-ass Enter: the Key's own rectangle", 0.75, 0.5, true],
      ["big-ass Enter: the lower part's overhang", -0.4, 1.5, true],
      ["big-ass Enter: the corner over the overhang", -0.4, 0.5, false],
    ];
    const iso = probes.slice(0, 3).map(([, x, y]) => [x * u - 2, y * u - 2] as [number, number]);
    const bae = probes.slice(3).map(([, x, y]) => [x * u - 2, y * u - 2] as [number, number]);
    const read = async (nth: number, points: [number, number][]) =>
      commands.colorsAt(html, `.chavi-key >> nth=${nth}`, points);
    const seen = [...(await read(0, iso)), ...(await read(1, bae))];
    probes.forEach(([at, , , inside], i) => {
      const [r = 0] = seen[i]!;
      expect(r < 128, at).toBe(inside);
    });
  });

  describe.runIf(server.browser === "chromium")("at a real display scale", () => {
    // An ISO Enter beside two 1u Keys, one level with each of its rectangles' bottoms, so their
    // bottom edges fall on the same rows of pixels. The board starts off the pixel grid, as a
    // page may put it.
    const layout: LayoutInput = {
      kind: "layout",
      version: 1,
      id: "beside",
      keys: [
        { x: 0.25, y: 0, w: 1.25, h: 2, x2: -0.25, w2: 1.5, h2: 1 },
        { x: 2, y: 0 },
        { x: 2, y: 1 },
      ],
    };
    const keymap: KeymapInput = {
      kind: "keymap",
      version: 1,
      id: "beside-main",
      layout: "beside",
      layers: [{ id: "base", bindings: ["", "", ""] }],
    };
    const html = `<!doctype html><meta charset="utf-8"><style>${baseCss}</style><style>${themeCss}</style><main style="background: #fff; color: #000; padding: 20.3px 20px">${render(layout, keymap)}</main>`;
    const key = (nth: number) => `.chavi-key >> nth=${nth}`;

    test.each([1.25, 1.5, 1.75])(
      "at %sx, its edges sit on the screen's pixels as a 1u Key's do",
      async (scale) => {
        const [u, gap] = [48, 4];
        // A column down to just past a bottom edge, `bottom` CSS px down the Key's own box.
        const column = (nth: number, x: number, bottom: number) =>
          commands.columnAtScale(html, scale, key(nth), { x, from: bottom - 4, to: bottom + 1 });
        const oneKey = { middle: (u - gap) / 2, bottom: u - gap };
        // Its bottom, under the Key's own rectangle, against the lower 1u Key's.
        expect(await column(0, 0.6 * u, 2 * u - gap)).toEqual(
          await column(2, oneKey.middle, oneKey.bottom),
        );
        // The upper part's bottom, under its overhang left of the Key, against the upper 1u Key's.
        expect(await column(0, -0.12 * u, u - gap)).toEqual(
          await column(1, oneKey.middle, oneKey.bottom),
        );
      },
    );
  });

  test("its second rectangle is part of the Key, for the pointer", () => {
    const board = mount(render(...isoWithEnterIn(null)));
    const key = box(enterIn(board));
    // The middle of the upper part's quarter-unit overhang, left of the Key's own rectangle.
    expect(document.elementFromPoint(key.left - 6, key.top + 22)).toBe(enterIn(board));
  });

  test("slot 6's notch sits at the outline's top-right, where the Key lies inside its second rectangle", () => {
    const layout: LayoutInput = {
      kind: "layout",
      version: 1,
      id: "inside",
      keys: [{ x: 0.5, y: 0.5, w: 1, h: 1, x2: -0.5, y2: -0.5, w2: 2, h2: 2 }],
    };
    const keymap: KeymapInput = {
      kind: "keymap",
      version: 1,
      id: "inside-main",
      layout: "inside",
      roles: Array.from({ length: 6 }, (_, i) => ({ id: `r${i + 1}`, label: `Role ${i + 1}` })),
      layers: [{ id: "base", bindings: [{ tap: "A", role: "r6" }] }],
    };
    const { fill } = drawn(enterIn(mount(render(layout, keymap))));
    const layer = (list: string) => splitAtTopLevel(list, ",")[0]!.trim();
    // The holding box is 2 units wide: its right edge less the gap, less the notch.
    expect(Number.parseFloat(layer(fill.backgroundPositionX))).toBeCloseTo(
      2 * 48 - 4 - 0.22 * 48,
      1,
    );
    expect(Number.parseFloat(layer(fill.backgroundPositionY))).toBe(0);
  });

  test("it does not clip its drawing away", () => {
    expect(getComputedStyle(enterIn(mount(render(...isoWithEnterIn(null))))).overflow).toBe(
      "visible",
    );
  });
});
/** Shows a Layer by clicking its tab. */
async function choose(board: HTMLElement, layer: string): Promise<void> {
  await userEvent.click(board.querySelector<HTMLElement>(`.chavi-tab[for$="-layer-${layer}"]`)!);
}

describe("tabs", () => {
  test("are segmented boxes, the current one filled, in full ink and heavier", () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    const [current, other] = [...board.querySelectorAll<HTMLElement>(".chavi-tab")].map((tab) =>
      getComputedStyle(tab),
    );
    expect([
      value(current!.backgroundColor),
      value(current!.borderTopColor),
      current!.fontWeight,
    ]).toEqual([ink(14), computed(INK), "600"]);
    expect([value(other!.backgroundColor), border(other!), other!.fontWeight]).toEqual([
      TRANSPARENT,
      ["1px", "solid", ink(55)],
      "400",
    ]);
  });

  test("round only the outer ends of the row", () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    const radii = [...board.querySelectorAll(".chavi-tab")].map((tab) => {
      const style = getComputedStyle(tab);
      return [style.borderTopLeftRadius, style.borderTopRightRadius].map(
        (r) => Number.parseFloat(r) > 0,
      );
    });
    expect(radii).toEqual([
      [true, false],
      [false, false],
      [false, true],
    ]);
  });

  test("a lone tab is rounded at both ends", () => {
    const style = getComputedStyle(
      mount(render(numpad.layout, numpad.keymap)).querySelector(".chavi-tab")!,
    );
    expect(
      [style.borderTopLeftRadius, style.borderBottomRightRadius].map(
        (r) => Number.parseFloat(r) > 0,
      ),
    ).toEqual([true, true]);
  });

  test("show focus as a 2px ink outline", async () => {
    const board = mount(`<button>Before</button>${render(numpadNav.layout, numpadNav.keymap)}`);
    document.body.querySelector("button")!.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(board.querySelector(".chavi-switch"));
    const style = getComputedStyle(board.querySelector(".chavi-tab")!);
    expect([style.outlineWidth, style.outlineStyle, value(style.outlineColor)]).toEqual([
      "2px",
      "solid",
      computed(INK),
    ]);
  });
});

describe("Keys", () => {
  test("have a 55% ink edge, rounded at a tenth of a key unit", () => {
    const key = keyIn(mount(render(numpad.layout, numpad.keymap)), null);
    expect(border(edgeOf(key))).toEqual(["1px", "solid", ink(55)]);
    expect(Number.parseFloat(getComputedStyle(key).borderTopLeftRadius)).toBeCloseTo(4.8, 1);
    expect(edgeOf(key).borderTopLeftRadius).toBe(getComputedStyle(key).borderTopLeftRadius);
  });

  test("a transparent Key is at 35% opacity with a dotted edge", async () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    await choose(board, "fn");
    const key = board.querySelector<HTMLElement>(
      '.chavi-layer[data-layer="fn"] [data-binding="transparent"]',
    )!;
    expect(getComputedStyle(key).opacity).toBe("0.35");
    expect(border(edgeOf(key))).toEqual(["1px", "dotted", ink(55)]);
  });

  test("a none Key has no edge and a 5% fill", async () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    await choose(board, "nav");
    const key = board.querySelector<HTMLElement>(
      '.chavi-layer[data-layer="nav"] [data-binding="none"]',
    )!;
    expect(value(edgeOf(key).borderTopColor)).toBe(TRANSPARENT);
    expect(value(getComputedStyle(key).backgroundColor)).toBe(ink(5));
  });

  test("a transparent Key shows its Role's mark through, dimmed", async () => {
    const [layout, keymap] = row(2, (tap) => ({ tap, role: "r5" }), 5);
    keymap.layers.push({ id: "up", bindings: [null, "B"] });
    const board = mount(render(layout, keymap));
    await choose(board, "up");
    const key = board.querySelector<HTMLElement>(
      '.chavi-layer[data-layer="up"] [data-binding="transparent"]',
    )!;
    expect(key.dataset.roleSlot).toBe("5");
    expect(border(edgeOf(key))).toEqual([width("1.5px"), "dashed", computed(INK)]);
    expect(getComputedStyle(key).opacity).toBe("0.35");
  });
});

describe("Labels", () => {
  const tapOf = (board: Element, text: string) =>
    [...board.querySelectorAll<HTMLElement>(".chavi-tap")].find((tap) => tap.textContent === text)!;

  test("are a quarter of the key unit, centred on the Key", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    for (const tap of board.querySelectorAll<HTMLElement>(".chavi-tap")) {
      expect(getComputedStyle(tap).fontSize).toBe("12px");
      const label = tap.getBoundingClientRect();
      const key = tap.closest(".chavi-key")!.getBoundingClientRect();
      expect(label.left + label.width / 2).toBeCloseTo(key.left + key.width / 2, 0);
      expect(label.top + label.height / 2).toBeCloseTo(key.top + key.height / 2, 0);
    }
  });

  test("follow the unit a site sets", () => {
    const board = mount(render(numpad.layout, numpad.keymap), "--chavi-unit: 4rem");
    expect(getComputedStyle(board.querySelector(".chavi-tap")!).fontSize).toBe("16px");
  });

  test("a long Label wraps inside its Key", () => {
    const [layout, keymap] = row(2, (tap, i) => (i === 0 ? "Caps Word" : tap), 0);
    const board = mount(render(layout, keymap));
    const tap = tapOf(board, "Caps Word");
    const label = tap.getBoundingClientRect();
    const key = tap.closest(".chavi-key")!.getBoundingClientRect();
    expect(label.height).toBeGreaterThan(Number.parseFloat(getComputedStyle(tap).fontSize) * 1.5);
    expect(label.left).toBeGreaterThanOrEqual(key.left);
    expect(label.right).toBeLessThanOrEqual(key.right);
  });

  test("a hold is at 0.78em and 75% ink, under its tap", () => {
    const board = mount(render(numpadHolds.layout, numpadHolds.keymap));
    const hold = [...board.querySelectorAll<HTMLElement>(".chavi-hold")].find(
      (h) => h.previousElementSibling?.textContent !== "",
    )!;
    const style = getComputedStyle(hold);
    expect(Number.parseFloat(style.fontSize)).toBeCloseTo(12 * 0.78, 1);
    expect(value(style.color)).toBe(ink(75));
    expect(hold.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      hold.previousElementSibling!.getBoundingClientRect().bottom,
    );
  });

  test("a lone hold hides its empty tap and is the Label, at full size and ink", () => {
    const board = mount(render(numpadHolds.layout, numpadHolds.keymap));
    const tap = [...board.querySelectorAll<HTMLElement>(".chavi-tap")].find(
      (t) => t.textContent === "",
    )!;
    expect(getComputedStyle(tap).display).toBe("none");
    const style = getComputedStyle(tap.nextElementSibling!);
    expect([style.fontSize, value(style.color)]).toEqual(["12px", computed(INK)]);
  });
});

describe("Layer links", () => {
  test("are marked by a dotted edge under the Label, which runs its whole length", () => {
    const board = mount(render(numpadHolds.layout, numpadHolds.keymap));
    const link = board.querySelector<HTMLElement>(".chavi-layer-link")!;
    const style = getComputedStyle(link);
    expect(style.textDecorationLine).toBe("none");
    expect([style.borderBottomStyle, style.borderBottomWidth]).toEqual(["dotted", "1px"]);
    // A border runs the length of the Label's own box, the width of its text.
    const text = document.createRange();
    text.selectNodeContents(link.lastChild!);
    expect(link.getBoundingClientRect().width).toBeCloseTo(text.getBoundingClientRect().width, 0);
  });
});

describe("the font", () => {
  test("is the platform's UI face, then the symbol faces each OS ships", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    expect(getComputedStyle(board).fontFamily.replaceAll('"', "")).toBe(
      "system-ui, Segoe UI Symbol, Apple Symbols, Noto Sans Symbols 2, Noto Sans Math, DejaVu Sans, sans-serif",
    );
  });

  test("is the site's own through --chavi-font", () => {
    const board = mount(render(numpad.layout, numpad.keymap), "--chavi-font: Georgia, serif");
    expect(getComputedStyle(board.querySelector(".chavi-tap")!).fontFamily).toBe("Georgia, serif");
  });
});

describe("settings", () => {
  const setting = (el: Element, name: string) => getComputedStyle(el).getPropertyValue(name).trim();

  test("Ink sets a 0.25rem gap and a 1.5rem split gap", () => {
    const board = mount(render(twin.layout, twin.keymap));
    expect([setting(board, "--chavi-gap"), setting(board, "--chavi-split-gap")]).toEqual([
      "0.25rem",
      "1.5rem",
    ]);
  });

  test("a page sets any of them on an ancestor of the board", () => {
    const board = mount(
      render(twin.layout, twin.keymap),
      "--chavi-gap: 2px; --chavi-split-gap: 3px; --chavi-line: red",
    );
    expect([
      setting(board, "--chavi-gap"),
      setting(board, "--chavi-split-gap"),
      setting(board, "--chavi-line"),
    ]).toEqual(["2px", "3px", "red"]);
  });

  test("it sets no key unit of its own", () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    expect(setting(board, "--chavi-unit")).toBe("");
    expect(setting(board, "--chavi-unit-max")).toBe("");
  });
});

describe("the scroll cue", () => {
  const hasScrollTimelines = CSS.supports("animation-timeline: scroll()");

  /** Scrolls the Layer to `at`, a share of its scroll from its start, and reads each shade's width. */
  async function shades(layer: HTMLElement, at: number): Promise<[string, string]> {
    // A right-to-left Layer scrolls from 0 towards negative offsets.
    const towardsEnd = getComputedStyle(layer).direction === "rtl" ? -1 : 1;
    layer.scrollLeft = (layer.scrollWidth - layer.clientWidth) * at * towardsEnd;
    await nextFrames();
    const style = getComputedStyle(layer);
    return [
      style.getPropertyValue("--_chavi-cue-start").trim(),
      style.getPropertyValue("--_chavi-cue-end").trim(),
    ];
  }

  /** Where a background layer sits across the Layer: 0% at its left, 100% at its right. */
  const across = (layer: HTMLElement, index: number) =>
    splitAtTopLevel(getComputedStyle(layer).backgroundPositionX, ",")[index]!.trim();

  const longRow = () => render(...row(16, (tap) => tap, 0));
  const layerIn = (root: ParentNode) => root.querySelector<HTMLElement>(".chavi-layer")!;

  test.runIf(hasScrollTimelines)("shades only an edge with more to scroll", async () => {
    await page.viewport(320, 640);
    const layer = layerIn(mount(longRow()));
    expect(await shades(layer, 0)).toEqual(["0px", "16px"]);
    expect(await shades(layer, 0.5)).toEqual(["16px", "16px"]);
    expect(await shades(layer, 1)).toEqual(["16px", "0px"]);
    // The start shade is the first layer, at the left; the end shade the second, at the right.
    expect([across(layer, 0), across(layer, 1)]).toEqual(["0%", "100%"]);
  });

  test.runIf(hasScrollTimelines)("grows with the first rem of scrolling", async () => {
    await page.viewport(320, 640);
    const layer = layerIn(mount(longRow()));
    const [start] = await shades(layer, 8 / (layer.scrollWidth - layer.clientWidth));
    expect(Number.parseFloat(start)).toBeCloseTo(8, 0);
  });

  test.runIf(hasScrollTimelines)("draws nothing on a board that fits", async () => {
    const layer = layerIn(mount(render(numpad.layout, numpad.keymap)));
    expect(await shades(layer, 0)).toEqual(["0px", "0px"]);
  });

  test.runIf(hasScrollTimelines)(
    "starts from the right edge on a page written right to left",
    async () => {
      await page.viewport(320, 640);
      mount(longRow());
      document.querySelector("main")!.dir = "rtl";
      const layer = layerIn(document);
      expect(await shades(layer, 0)).toEqual(["0px", "16px"]);
      expect(await shades(layer, 1)).toEqual(["16px", "0px"]);
      // Mirrored: the start shade at the right, the end shade at the left.
      expect([across(layer, 0), across(layer, 1)]).toEqual(["100%", "0%"]);
    },
  );

  test.runIf(hasScrollTimelines)(
    "keeps its place through a page's reset that pauses or offsets animations",
    async () => {
      await page.viewport(320, 640);
      const reset = document.createElement("style");
      reset.textContent =
        "* { animation-delay: -1ms !important; animation-duration: 1ms !important; animation-play-state: paused !important; }";
      document.head.append(reset);
      try {
        const layer = layerIn(mount(longRow()));
        expect(await shades(layer, 0)).toEqual(["0px", "16px"]);
        expect(await shades(layer, 1)).toEqual(["16px", "0px"]);
      } finally {
        reset.remove();
      }
    },
  );

  test("needs no ground colour, so it never paints the page's ground", () => {
    const layer = layerIn(mount(longRow()));
    expect(getComputedStyle(layer).backgroundImage).not.toContain(serialised("Canvas"));
    expect(value(getComputedStyle(layer).backgroundColor)).toBe(TRANSPARENT);
  });

  test.skipIf(hasScrollTimelines)("is left out where scroll timelines aren't supported", () => {
    expect(getComputedStyle(layerIn(mount(longRow()))).backgroundImage).toBe("none");
  });
});

describe("WCAG", () => {
  test("Labels double from 12px to 24px when the root font size doubles (1.4.4)", () => {
    const board = mount(render(numpadHolds.layout, numpadHolds.keymap));
    const tap = board.querySelector<HTMLElement>(".chavi-tap:not(:empty)")!;
    expect(getComputedStyle(tap).fontSize).toBe("12px");
    document.documentElement.style.fontSize = "32px";
    expect(getComputedStyle(tap).fontSize).toBe("24px");
  });

  test("Keys and Layer tabs are at least 24×24px (2.5.8)", () => {
    const [layout, keymap] = row(3, (tap) => tap, 0);
    keymap.layers.push({ id: "f", name: "F", bindings: ["1", "2", "3"] });
    for (const [l, k] of [
      [layout, keymap],
      [twin.layout, twin.keymap],
    ] as const) {
      const board = mount(render(l, k));
      const targets = [...board.querySelectorAll<HTMLElement>(".chavi-key, .chavi-tab")].filter(
        (t) => t.checkVisibility(),
      );
      expect(targets.length).toBeGreaterThan(0);
      for (const target of targets) {
        expect(target.offsetWidth, target.textContent!).toBeGreaterThanOrEqual(24);
        expect(target.offsetHeight, target.textContent!).toBeGreaterThanOrEqual(24);
      }
    }
  });
});

/**
 * What a part still paints once forced colours take over. The browser forces
 * colours and drops background images and shadows, but keeps edge widths and
 * styles. A part that opts out with `forced-color-adjust: none` keeps
 * everything, and is drawn in the user's system colours. This models the
 * forcing, so the checks hold whatever a browser reports for the colours it
 * forced.
 */
function kept(style: CSSStyleDeclaration): string[] {
  const edge = ["Top", "Right", "Bottom", "Left"].map(
    (side) =>
      `${style.getPropertyValue(`border-${side.toLowerCase()}-width`)} ${style.getPropertyValue(`border-${side.toLowerCase()}-style`)}`,
  );
  // A clip and a mask shape what is drawn, and forced colours keep both.
  const shape = [style.clipPath, style.maskImage];
  if (style.forcedColorAdjust !== "none") return [...edge, ...shape];
  return [...edge, ...shape, style.backgroundColor, style.backgroundImage, style.color];
}
const keptOnKey = (key: HTMLElement) => [
  ...kept(getComputedStyle(key)),
  ...kept(edgeOf(key)),
  ...kept(getComputedStyle(key, "::before")),
];
const keptOnSwatch = (swatch: HTMLElement) => kept(getComputedStyle(swatch));

describe("under forced colours", () => {
  // WebKit has no forced colours mode to emulate. Anywhere else, emulation
  // that stops working fails here rather than skipping every check.
  beforeEach(async (context) => {
    if (server.browser === "webkit") context.skip("WebKit has no forced colours mode");
    await commands.emulateForcedColors(true);
    expect(matchMedia("(forced-colors: active)").matches).toBe(true);
  });

  afterEach(async () => {
    if (server.browser !== "webkit") await commands.emulateForcedColors(false);
  });

  /** Expects every entry to differ from `plain` and from each other. */
  function expectDistinct(marks: Map<string, string[]>, plain: string[]) {
    const seen = [...marks.values()].map((m) => JSON.stringify(m));
    for (const [slot, m] of marks) expect(m, slot).not.toEqual(plain);
    expect(new Set(seen).size).toBe(seen.length);
  }

  test("every Role mark stays visible on Keys and swatches, each its own", () => {
    const board = mount(render(...slotted()));
    const slots = [1, 2, 3, 4, 5, 6];
    expectDistinct(
      new Map(slots.map((s) => [`Key ${s}`, keptOnKey(keyIn(board, s))])),
      keptOnKey(keyIn(board, null)),
    );
    expectDistinct(
      new Map(slots.map((s) => [`swatch ${s}`, keptOnSwatch(swatchIn(board, s))])),
      keptOnSwatch(swatchIn(board, 7)),
    );
  });

  test("every Role mark stays visible on an ISO Enter, each its own", () => {
    const plain = keptOnKey(enterIn(mount(render(...isoWithEnterIn(null)))));
    const marks = new Map<string, string[]>();
    for (const slot of [1, 2, 3, 4, 5, 6]) {
      marks.set(`slot ${slot}`, keptOnKey(enterIn(mount(render(...isoWithEnterIn(slot))))));
    }
    expectDistinct(marks, plain);
  });

  test("a none ISO Enter keeps its outline, as a 1u none Key does", async () => {
    const [layout, keymap] = isoWithEnterIn(null);
    keymap.layers.push({ id: "up", bindings: layout.keys.map(() => ({ none: true })) });
    const board = mount(render(layout, keymap));
    await choose(board, "up");
    const edge = edgeOf(enterIn(board.querySelector('.chavi-layer[data-layer="up"]')!));
    expect(value(edge.backgroundColor)).toBe(computed("CanvasText"));
  });

  test("an ISO Enter's edge stays drawn, in the user's text colour", () => {
    const edge = edgeOf(enterIn(mount(render(...isoWithEnterIn(null)))));
    expect(edge.forcedColorAdjust).toBe("none");
    expect(value(edge.backgroundColor)).toBe(computed("CanvasText"));
  });

  test("Labels on a solid-ink Key stay in the ground's colour", () => {
    const key = keyIn(mount(render(...slotted())), 2);
    const style = getComputedStyle(key.querySelector(".chavi-tap")!);
    expect(style.forcedColorAdjust).toBe("none");
    expect(value(style.color)).toBe(computed("Canvas"));
    expect(value(getComputedStyle(key).backgroundColor)).toBe(computed("CanvasText"));
  });

  test("the scroll cue draws in the user's colours, and the board inside is forced as usual", () => {
    const layer = mount(render(numpad.layout, numpad.keymap)).querySelector<HTMLElement>(
      ".chavi-layer",
    )!;
    expect(getComputedStyle(layer).forcedColorAdjust).toBe("none");
    expect(getComputedStyle(layer.querySelector(".chavi-board")!).forcedColorAdjust).toBe("auto");
    expect(getComputedStyle(layer.querySelector(".chavi-key")!).forcedColorAdjust).toBe("auto");
  });

  test("the Layer keeps the user's colours, its focus outline included, whatever the page sets", () => {
    const layer = mount(
      render(numpad.layout, numpad.keymap),
      "color: rgb(200, 0, 0)",
    ).querySelector<HTMLElement>(".chavi-layer")!;
    layer.style.backgroundColor = "rgb(0, 200, 0)";
    const style = getComputedStyle(layer);
    expect(value(style.color)).toBe(computed("CanvasText"));
    expect(value(style.outlineColor)).toBe(computed("CanvasText"));
  });

  test("a transparent Key drops its dimming and keeps its dotted edge", async () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    await choose(board, "fn");
    const key = board.querySelector<HTMLElement>(
      '.chavi-layer[data-layer="fn"] [data-binding="transparent"]',
    )!;
    expect(getComputedStyle(key).opacity).toBe("1");
    expect(edgeOf(key).borderTopStyle).toBe("dotted");
  });

  test("the current tab stays visible", () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    const [current, other] = [...board.querySelectorAll<HTMLElement>(".chavi-tab")].map((tab) =>
      kept(getComputedStyle(tab)),
    );
    expect(current).not.toEqual(other);
  });
});
