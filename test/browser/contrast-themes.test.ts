// Ink under each of Windows 11's contrast themes: every Role mark and the
// current tab stay clear of what's behind them in the theme's own colours.
// theme.test.ts checks that forced colours keep each mark its own shape; this
// checks that the colours a theme gives those shapes still show.
//
// A browser here can't take a theme's colours, so this file loads theme.css
// with each system colour swapped for a stand-in no other colour shares, and
// reads which one a part paints. A part that opts out of forced colours paints
// its stand-in. A part that doesn't is forced, and the browser draws it in the
// user's colours, which this models rather than reads, as theme.test.ts does:
// text and edges in CanvasText, fills in Canvas, gradients dropped.
import "../../src/base.css";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vite-plus/test";
import { commands, server } from "vite-plus/test/browser";

import themeCss from "../../src/theme.css?raw";
import { render, type KeymapInput, type LayoutInput } from "../../src/index.ts";
import { iso, numpadNav } from "../fixtures/index.ts";

type Keyword = "Canvas" | "CanvasText" | "Highlight" | "HighlightText";

/**
 * The four Windows 11 contrast themes, as their `.theme` files in
 * `C:\Windows\Resources\Ease of Access Themes\` set them under
 * `[Control Panel\Colors]` (read on Windows 11, build 26300): Canvas is
 * Window, CanvasText WindowText, Highlight Hilight, and HighlightText
 * HilightText. theme.test.ts holds forced colours to these four keywords; a
 * fifth needs its colour added here from the same files.
 */
const THEMES: Record<string, Record<Keyword, string>> = {
  // hcblack.theme
  Aquatic: {
    Canvas: "#202020",
    CanvasText: "#ffffff",
    Highlight: "#8ee3f0",
    HighlightText: "#263b50",
  },
  // hcwhite.theme
  Desert: {
    Canvas: "#fffaef",
    CanvasText: "#3d3d3d",
    Highlight: "#903909",
    HighlightText: "#fff5e3",
  },
  // hc1.theme
  Dusk: {
    Canvas: "#2d3236",
    CanvasText: "#ffffff",
    Highlight: "#a1bfde",
    HighlightText: "#212d3b",
  },
  // hc2.theme
  "Night sky": {
    Canvas: "#000000",
    CanvasText: "#ffffff",
    Highlight: "#d6b4fd",
    HighlightText: "#2b2b2b",
  },
};

/** Each keyword's stand-in, a colour nothing else in the theme paints. */
const STAND_INS: Record<Keyword, [number, number, number]> = {
  Canvas: [11, 22, 33],
  CanvasText: [44, 55, 66],
  Highlight: [77, 88, 99],
  HighlightText: [111, 122, 133],
};

/** theme.css with every system colour keyword in it swapped for its stand-in. */
const standInCss = themeCss.replace(
  /(?<![\w-])(CanvasText|Canvas|HighlightText|Highlight)(?![\w-])/gi,
  (word) => {
    const keyword = (Object.keys(STAND_INS) as Keyword[]).find(
      (k) => k.toLowerCase() === word.toLowerCase(),
    )!;
    return `rgb(${STAND_INS[keyword].join(", ")})`;
  },
);

/** A keyword, and how much of it shows over what's behind. */
type Ink = { keyword: Keyword; alpha: number };

/** Every colour in a computed value, as channels and alpha. */
function coloursIn(text: string): [number, number, number, number][] {
  const found: [number, number, number, number][] = [];
  for (const [, fn, args] of text.matchAll(/(rgba?|color)\(([^)]*)\)/g)) {
    const n = (args!.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
    const scale = fn === "color" ? 255 : 1;
    const [r = 0, g = 0, b = 0, a = 1] = n;
    found.push([r * scale, g * scale, b * scale, a]);
  }
  return found;
}

/** The keyword a colour stands in for. `where` names the part for a failure. */
function inkOf([r, g, b, a]: [number, number, number, number], where: string): Ink | undefined {
  if (a === 0) return undefined;
  const keyword = (Object.keys(STAND_INS) as Keyword[]).find((k) =>
    STAND_INS[k].every((c, i) => Math.abs(c - [r, g, b][i]!) < 1),
  );
  if (keyword === undefined) {
    throw new Error(`${where} paints rgb(${r}, ${g}, ${b}), which is not a system colour`);
  }
  return { keyword, alpha: a };
}

const alphaOf = (color: string) => coloursIn(color)[0]?.[3] ?? 0;

const SIDES = ["top", "right", "bottom", "left"] as const;

/** The edges a part draws: each side with a width and a style. */
const drawnSides = (style: CSSStyleDeclaration) =>
  SIDES.filter(
    (side) =>
      Number.parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0 &&
      !["none", "hidden"].includes(style.getPropertyValue(`border-${side}-style`)),
  );

/** What a part paints under forced colours, by what it is. */
type Paint = { fill: Ink | undefined; edges: Ink[]; pattern: Ink[]; text: Ink | undefined };

function paint(style: CSSStyleDeclaration, where: string): Paint {
  if (style.forcedColorAdjust !== "none") {
    // Forced: the browser keeps a fill's alpha and drops gradients.
    const alpha = alphaOf(style.backgroundColor);
    return {
      fill: alpha > 0 ? { keyword: "Canvas", alpha } : undefined,
      edges: drawnSides(style).map(() => ({ keyword: "CanvasText", alpha: 1 })),
      pattern: [],
      text: { keyword: "CanvasText", alpha: alphaOf(style.color) },
    };
  }
  const one = (color: string, part: string) => {
    const [first] = coloursIn(color);
    return first === undefined ? undefined : inkOf(first, `${where}'s ${part}`);
  };
  return {
    fill: one(style.backgroundColor, "fill"),
    edges: drawnSides(style).flatMap((side) => {
      const ink = one(style.getPropertyValue(`border-${side}-color`), `${side} edge`);
      return ink === undefined ? [] : [ink];
    }),
    pattern: coloursIn(style.backgroundImage).flatMap((c) => {
      const ink = inkOf(c, `${where}'s pattern`);
      return ink === undefined ? [] : [ink];
    }),
    text: one(style.color, "text"),
  };
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** `ink` laid over `behind`, in a theme's colours, as #rrggbb. */
function over(ink: Ink, behind: string, colours: Record<Keyword, string>): string {
  const [top, under] = [colours[ink.keyword], behind].map((hex) =>
    [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)),
  );
  return `#${top!
    .map((c, i) => Math.round(c * ink.alpha + under![i]! * (1 - ink.alpha)))
    .map((c) => c.toString(16).padStart(2, "0"))
    .join("")}`;
}

/** WCAG's contrast ratio between two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/**
 * One thing to see against what's behind it, by keyword: an Ink that is the
 * same keyword as its ground draws nothing there, so it isn't a mark.
 */
type Seen = { what: string; ink: Ink; behind: Ink; text: boolean };

/** The ground under the page and under every part that draws no fill. */
const PAGE: Ink = { keyword: "Canvas", alpha: 1 };

/**
 * What a mark shows: its fill, edges and pattern against the page, and its
 * Labels against its fill. `part` is the element that holds the fill, and
 * its ::before and ::after draw against the page too.
 */
function seenOn(part: HTMLElement, what: string, labels: Iterable<HTMLElement>): Seen[] {
  const seen: Seen[] = [];
  const own = paint(getComputedStyle(part), what);
  const solid = own.fill !== undefined && own.fill.alpha >= 1 ? own.fill : undefined;
  for (const [name, style] of [
    [what, getComputedStyle(part)],
    [`${what}::before`, getComputedStyle(part, "::before")],
    [`${what}::after`, getComputedStyle(part, "::after")],
  ] as const) {
    if (name !== what && style.content === "none") continue;
    const p = paint(style, name);
    if (p.fill) seen.push({ what: `${name} fill`, ink: p.fill, behind: PAGE, text: false });
    for (const ink of p.edges) seen.push({ what: `${name} edge`, ink, behind: PAGE, text: false });
    // A pattern sits on the part's own fill.
    for (const ink of p.pattern) {
      seen.push({ what: `${name} pattern`, ink, behind: solid ?? PAGE, text: false });
    }
  }
  for (const label of labels) {
    const p = paint(getComputedStyle(label), `${what}'s Label`);
    const ground = p.fill !== undefined && p.fill.alpha >= 1 ? p.fill : (solid ?? PAGE);
    if (p.text) {
      seen.push({
        what: `${what}'s Label "${label.textContent}"`,
        ink: p.text,
        behind: ground,
        text: true,
      });
    }
  }
  return seen;
}

/**
 * Expects every mark in `seen` to clear its ground in every theme: 3:1 for a
 * mark (WCAG 1.4.11) and 4.5:1 for text (1.4.3). Text must always show; a
 * fill, edge or pattern in its ground's keyword draws nothing, so it's left
 * out, and `what` must still show something.
 */
function expectClear(seen: Seen[], what: string) {
  const marks = seen.filter((s) => s.text || s.ink.keyword !== s.behind.keyword);
  expect(
    marks.filter((s) => !s.text),
    `${what} draws nothing that differs from its ground`,
  ).not.toEqual([]);
  for (const [theme, colours] of Object.entries(THEMES)) {
    for (const s of marks) {
      const behind = over(s.behind, colours.Canvas, colours);
      const ratio = contrast(over(s.ink, behind, colours), behind);
      expect(
        ratio,
        `${theme}: ${s.what} in ${s.ink.keyword} on ${s.behind.keyword}`,
      ).toBeGreaterThanOrEqual(s.text ? 4.5 : 3);
    }
  }
}

/** A row of 1u Keys, A, B, C…: the first `roles` hold slots 1 to `roles`, the last none. */
function row(roles: number): [LayoutInput, KeymapInput] {
  const keys = Array.from({ length: roles + 1 }, (_, x) => ({ x, y: 0 }));
  return [
    { kind: "layout", version: 1, id: "row", keys },
    {
      kind: "keymap",
      version: 1,
      id: "row-main",
      layout: "row",
      roles: Array.from({ length: roles }, (_, i) => ({ id: `r${i + 1}`, label: `Role ${i + 1}` })),
      layers: [
        {
          id: "base",
          bindings: keys.map((_, i) => {
            const tap = String.fromCharCode(65 + i);
            return i < roles ? { tap, role: `r${i + 1}` } : tap;
          }),
        },
      ],
    },
  ];
}

/** An ISO board whose Enter holds `slot`, or no Role. */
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

const SLOTS = [1, 2, 3, 4, 5, 6];

function mount(html: string): HTMLElement {
  document.body.innerHTML = `<main>${html}</main>`;
  return document.body.querySelector(".chavi")!;
}

/** A Key's Labels: what it shows, not what only a screen reader reads. */
const labelsOf = (key: Element) =>
  [...key.querySelectorAll<HTMLElement>(":scope > :not(.chavi-sr)")].filter(
    (label) => label.textContent!.trim() !== "",
  );

let sheet: HTMLStyleElement;

beforeAll(() => {
  sheet = document.createElement("style");
  sheet.textContent = standInCss;
  document.head.append(sheet);
});

afterAll(() => sheet.remove());

describe("under each Windows contrast theme", () => {
  // WebKit has no forced colours mode to emulate. Anywhere else, emulation
  // that stops working fails here rather than skipping every check.
  beforeEach(async (context) => {
    if (server.browser === "webkit") context.skip("WebKit has no forced colours mode");
    await commands.emulateForcedColors(true);
    expect(matchMedia("(forced-colors: active)").matches).toBe(true);
  });

  afterEach(async () => {
    document.body.replaceChildren();
    if (server.browser !== "webkit") await commands.emulateForcedColors(false);
  });

  test("the stand-in sheet swapped every system colour theme.css names", () => {
    expect(themeCss).toMatch(/\bCanvasText\b/);
    expect(standInCss).not.toMatch(
      /(?<![\w-])(Canvas|CanvasText|Highlight|HighlightText)(?![\w-])/i,
    );
  });

  test("every Role mark on a Key, and a Key with none, shows, Labels and all", () => {
    const board = mount(render(...row(SLOTS.length)));
    const keys = [...board.querySelectorAll<HTMLElement>(".chavi-key")];
    expect(keys).toHaveLength(SLOTS.length + 1);
    for (const key of keys) {
      const what = `Key in slot ${key.dataset.roleSlot ?? "none"}`;
      expectClear(seenOn(key, what, labelsOf(key)), what);
    }
  });

  test("every Role mark on a Legend swatch shows", () => {
    const board = mount(render(...row(SLOTS.length)));
    for (const slot of SLOTS) {
      const swatch = board.querySelector<HTMLElement>(
        `.chavi-legend-item[data-role-slot="${slot}"] > .chavi-swatch`,
      )!;
      expectClear(seenOn(swatch, `swatch ${slot}`, []), `swatch ${slot}`);
    }
  });

  test("every Role mark on an ISO Enter shows", () => {
    // Its Labels sit on a fill drawn by its ::before, which a 1u Key's
    // Labels already check in the same colours.
    for (const slot of [null, ...SLOTS]) {
      const enter = mount(render(...isoWithEnterIn(slot))).querySelector<HTMLElement>(
        '.chavi-key[data-shape="two-rectangles"]',
      )!;
      expectClear(seenOn(enter, `ISO Enter in slot ${slot ?? "none"}`, []), `ISO Enter ${slot}`);
    }
  });

  test("the current tab shows, and stands apart from the other tabs", () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    const [current, ...others] = board.querySelectorAll<HTMLElement>(".chavi-tab");
    expect(others.length).toBeGreaterThan(0);
    const keywords = (tab: HTMLElement) => {
      const p = paint(getComputedStyle(tab), "tab");
      return [p.fill, ...p.edges].filter((ink) => ink !== undefined).map((ink) => ink.keyword);
    };
    for (const [i, tab] of [current!, ...others].entries()) {
      const what = i === 0 ? "the current tab" : `tab ${i + 1}`;
      expectClear(seenOn(tab, what, [tab]), what);
    }
    for (const other of others) expect(keywords(current!)).not.toEqual(keywords(other));
  });
});
