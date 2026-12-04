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
// text and edges in CanvasText, fills in Canvas, gradients dropped. A clip or
// a mask shapes a mark but doesn't change its colours, so theme.test.ts's
// kept() counts them and this leaves them out.
import "../../src/base.css";

import { afterAll, afterEach, beforeAll, describe, expect, test } from "vite-plus/test";

import themeCss from "../../src/theme.css?raw";
import { render } from "../../src/index.ts";
import { numpadNav } from "../fixtures/index.ts";
import { enterIn, isoWithEnterIn, mount, row, swatchIn } from "./boards.ts";
import { channels, underForcedColours, type Rgba } from "./colours.ts";

const KEYWORDS = ["Canvas", "CanvasText", "Highlight", "HighlightText"] as const;
type Keyword = (typeof KEYWORDS)[number];

/** A system colour keyword as a whole word, in any case, longest first. */
const KEYWORD = /(?<![\w-])(CanvasText|Canvas|HighlightText|Highlight)(?![\w-])/gi;

const keywordNamed = (word: string) =>
  KEYWORDS.find((k) => k.toLowerCase() === word.toLowerCase())!;

type Rgb = [r: number, g: number, b: number];

const hex = (code: string): Rgb =>
  [1, 3, 5].map((i) => Number.parseInt(code.slice(i, i + 2), 16)) as Rgb;

/**
 * The four Windows 11 contrast themes, as their `.theme` files in
 * `C:\Windows\Resources\Ease of Access Themes\` set them under
 * `[Control Panel\Colors]` (read on Windows 11, build 26300): Canvas is
 * Window, CanvasText WindowText, Highlight Hilight, and HighlightText
 * HilightText. theme.test.ts holds forced colours to these four keywords; a
 * fifth needs its colour added here from the same files.
 */
const THEMES: Record<string, Record<Keyword, Rgb>> = {
  // hcblack.theme
  Aquatic: {
    Canvas: hex("#202020"),
    CanvasText: hex("#ffffff"),
    Highlight: hex("#8ee3f0"),
    HighlightText: hex("#263b50"),
  },
  // hcwhite.theme
  Desert: {
    Canvas: hex("#fffaef"),
    CanvasText: hex("#3d3d3d"),
    Highlight: hex("#903909"),
    HighlightText: hex("#fff5e3"),
  },
  // hc1.theme
  Dusk: {
    Canvas: hex("#2d3236"),
    CanvasText: hex("#ffffff"),
    Highlight: hex("#a1bfde"),
    HighlightText: hex("#212d3b"),
  },
  // hc2.theme
  "Night sky": {
    Canvas: hex("#000000"),
    CanvasText: hex("#ffffff"),
    Highlight: hex("#d6b4fd"),
    HighlightText: hex("#2b2b2b"),
  },
};

/** Each keyword's stand-in, a colour nothing else in the theme paints. */
const STAND_INS: Record<Keyword, Rgb> = {
  Canvas: [11, 22, 33],
  CanvasText: [44, 55, 66],
  Highlight: [77, 88, 99],
  HighlightText: [111, 122, 133],
};

/** theme.css with every system colour keyword in it swapped for its stand-in. */
const standInCss = themeCss.replace(
  KEYWORD,
  (word) => `rgb(${STAND_INS[keywordNamed(word)].join(", ")})`,
);

/** A system colour, and how much of it shows over what's behind. */
type SystemColour = { keyword: Keyword; alpha: number };

/** Every colour in a computed value. */
const coloursIn = (text: string): Rgba[] =>
  [...text.matchAll(/(?:rgba?|color)\([^)]*\)/g)].map(([colour]) => channels(colour));

/** The system colour a stand-in is. `part` names what paints it, for a failure. */
function systemColourOf([r, g, b, alpha]: Rgba, part: string): SystemColour | undefined {
  if (alpha === 0) return undefined;
  const keyword = KEYWORDS.find((k) =>
    STAND_INS[k].every((c, i) => Math.abs(c - [r, g, b][i]!) < 1),
  );
  if (keyword === undefined) {
    throw new Error(`${part} paints rgb(${r}, ${g}, ${b}), which is not a system colour`);
  }
  return { keyword, alpha };
}

/** The first colour in a computed value, as the system colour it is. */
function systemColourIn(value: string, part: string): SystemColour | undefined {
  const [first] = coloursIn(value);
  return first === undefined ? undefined : systemColourOf(first, part);
}

const alphaOf = (value: string) => coloursIn(value)[0]?.[3] ?? 0;

const SIDES = ["top", "right", "bottom", "left"] as const;

/** The edges a part draws: each side with a width and a style. */
const drawnSides = (style: CSSStyleDeclaration) =>
  SIDES.filter(
    (side) =>
      Number.parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0 &&
      !["none", "hidden"].includes(style.getPropertyValue(`border-${side}-style`)),
  );

/** What a part paints under forced colours, by what it is. */
type Paint = {
  fill: SystemColour | undefined;
  edges: SystemColour[];
  pattern: SystemColour[];
  text: SystemColour | undefined;
};

function paint(style: CSSStyleDeclaration, part: string): Paint {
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
  return {
    fill: systemColourIn(style.backgroundColor, `${part}'s fill`),
    edges: drawnSides(style).flatMap((side) => {
      const edge = systemColourIn(
        style.getPropertyValue(`border-${side}-color`),
        `${part}'s ${side} edge`,
      );
      return edge === undefined ? [] : [edge];
    }),
    pattern: coloursIn(style.backgroundImage).flatMap((c) => {
      const stripe = systemColourOf(c, `${part}'s pattern`);
      return stripe === undefined ? [] : [stripe];
    }),
    text: systemColourIn(style.color, `${part}'s text`),
  };
}

/** A fill that hides what's behind it, or none. */
const solid = (fill: SystemColour | undefined) =>
  fill !== undefined && fill.alpha >= 1 ? fill : undefined;

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** `top` laid over `under` at `alpha`. */
const blend = (top: Rgb, under: Rgb, alpha: number): Rgb =>
  top.map((c, i) => Math.round(c * alpha + under[i]! * (1 - alpha))) as Rgb;

/** WCAG's contrast ratio between two colours. */
function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** The ground under the page and under every part that draws no fill. */
const PAGE: SystemColour = { keyword: "Canvas", alpha: 1 };

/**
 * One thing to see against what's behind it. `place` is the box that draws
 * it (the element, ::before or ::after), so marks can be compared between
 * elements.
 */
type Mark = {
  name: string;
  place: string;
  kind: "fill" | "edge" | "pattern" | "text";
  colour: SystemColour;
  behind: SystemColour;
};

/**
 * What an element shows: its fill, edges and pattern, and those of its
 * ::before and ::after, against the page, and each of `texts` against the
 * fill it sits on.
 */
function marksOf(element: HTMLElement, name: string, texts: Iterable<HTMLElement>): Mark[] {
  const marks: Mark[] = [];
  const ground = solid(paint(getComputedStyle(element), name).fill);
  for (const place of ["", "::before", "::after"]) {
    const style = getComputedStyle(element, place || null);
    if (place !== "" && style.content === "none") continue;
    const p = paint(style, `${name}${place}`);
    const add = (kind: Mark["kind"], colour: SystemColour, behind = PAGE) =>
      marks.push({ name: `${name}${place} ${kind}`, place, kind, colour, behind });
    if (p.fill) add("fill", p.fill);
    for (const edge of p.edges) add("edge", edge);
    // A pattern sits on the box's own fill.
    for (const stripe of p.pattern) add("pattern", stripe, ground ?? PAGE);
  }
  for (const text of texts) {
    const p = paint(getComputedStyle(text), `${name}'s text`);
    if (p.text === undefined) continue;
    marks.push({
      name: `${name}'s text "${text.textContent}"`,
      place: "",
      kind: "text",
      colour: p.text,
      behind: solid(p.fill) ?? ground ?? PAGE,
    });
  }
  return marks;
}

/** A mark a theme draws: text always, anything else only if it isn't its ground's colour. */
const drawn = (marks: Mark[]) =>
  marks.filter((m) => m.kind === "text" || m.colour.keyword !== m.behind.keyword);

const markId = (m: Mark) => `${m.place} ${m.kind} ${m.colour.keyword}`;

/**
 * Expects an element to show in every theme: each drawn mark at 3:1 against
 * its ground (WCAG 1.4.11), each text at 4.5:1 (1.4.3). A fill, edge or
 * pattern in its ground's colour draws nothing, so it isn't checked, but the
 * element must still draw something other than text. With `beyond`, it must
 * also draw a mark that element doesn't, so a Role whose mark is a fill or a
 * pattern can't lose it unnoticed.
 *
 * The element's opacity dims all it draws together, over the page.
 */
function expectShows(
  element: HTMLElement,
  name: string,
  { texts = [], beyond }: { texts?: Iterable<HTMLElement>; beyond?: HTMLElement | undefined } = {},
) {
  const marks = drawn(marksOf(element, name, texts));
  expect(
    marks.filter((m) => m.kind !== "text"),
    `${name} draws nothing that differs from its ground`,
  ).not.toEqual([]);
  if (beyond !== undefined) {
    const plain = new Set(drawn(marksOf(beyond, "plain", [])).map(markId));
    expect(
      marks.filter((m) => m.kind !== "text" && !plain.has(markId(m))).map((m) => m.name),
      `${name} draws no mark of its own`,
    ).not.toEqual([]);
  }
  const opacity = Number(getComputedStyle(element).opacity);
  for (const [theme, colours] of Object.entries(THEMES)) {
    const page = colours.Canvas;
    for (const m of marks) {
      const behind = blend(colours[m.behind.keyword], page, m.behind.alpha);
      const top = blend(colours[m.colour.keyword], behind, m.colour.alpha);
      const ratio = contrast(blend(top, page, opacity), blend(behind, page, opacity));
      expect(
        ratio,
        `${theme}: ${m.name} in ${m.colour.keyword} on ${m.behind.keyword}`,
      ).toBeGreaterThanOrEqual(m.kind === "text" ? 4.5 : 3);
    }
  }
}

const SLOTS = [1, 2, 3, 4, 5, 6];

/**
 * The slots whose mark is a fill or a pattern. The others mark a Key by its
 * edge's width or style, which theme.test.ts checks; here their edge is
 * checked like any other.
 */
const COLOUR_MARKED = new Set([2, 3, 6]);

/**
 * Keys A to H, each with a hold: A to G in slots 1 to 7, which is plain, and
 * H with no Role. Over them, a Layer of transparent Keys.
 */
function slottedWithHolds() {
  const [layout, keymap] = row(
    8,
    (tap, i) => (i < 7 ? { tap, hold: "Ctrl", role: `r${i + 1}` } : { tap, hold: "Ctrl" }),
    7,
  );
  keymap.layers.push({ id: "up", bindings: layout.keys.map(() => null) });
  return render(layout, keymap);
}

const keysOn = (board: Element, layer: string) => [
  ...board.querySelectorAll<HTMLElement>(`.chavi-layer[data-layer="${layer}"] .chavi-key`),
];

/** A Key's Labels: what it shows, not what only a screen reader reads. */
const labelsOf = (key: Element) =>
  [...key.querySelectorAll<HTMLElement>(":scope > :not(.chavi-sr)")].filter(
    (label) => label.textContent!.trim() !== "",
  );

const slotName = (key: HTMLElement) => `slot ${key.dataset.roleSlot ?? "none"}`;

let sheet: HTMLStyleElement;

beforeAll(() => {
  sheet = document.createElement("style");
  sheet.textContent = standInCss;
  document.head.append(sheet);
});

afterAll(() => sheet.remove());

describe("under each Windows contrast theme", () => {
  underForcedColours();

  afterEach(() => {
    document.body.replaceChildren();
  });

  test("the stand-in sheet swapped every system colour theme.css names", () => {
    expect(themeCss).toMatch(KEYWORD);
    expect(standInCss).not.toMatch(KEYWORD);
  });

  test("every Role mark on a Key, and a Key with none, shows, tap and hold Labels and all", () => {
    const keys = keysOn(mount(slottedWithHolds()), "base");
    expect(keys).toHaveLength(8);
    const plain = keys.at(-1)!;
    for (const key of keys) {
      const slot = Number(key.dataset.roleSlot);
      const labels = labelsOf(key);
      expect(labels.map((l) => l.className)).toEqual(["chavi-tap", "chavi-hold"]);
      expectShows(key, `Key in ${slotName(key)}`, {
        texts: labels,
        beyond: COLOUR_MARKED.has(slot) ? plain : undefined,
      });
    }
  });

  test("a transparent Key shows the Role mark it draws through", () => {
    const keys = keysOn(mount(slottedWithHolds()), "up");
    expect(keys.map((key) => key.dataset.binding)).toEqual(Array(8).fill("transparent"));
    for (const key of keys) {
      expectShows(key, `transparent Key in ${slotName(key)}`, { texts: labelsOf(key) });
    }
  });

  test("every Role mark on a Legend swatch shows", () => {
    const board = mount(slottedWithHolds());
    const plain = swatchIn(board, 7);
    for (const slot of SLOTS) {
      expectShows(swatchIn(board, slot), `swatch ${slot}`, {
        beyond: COLOUR_MARKED.has(slot) ? plain : undefined,
      });
    }
  });

  test("every Role mark on an ISO Enter shows", () => {
    // Its Labels sit on a fill drawn by its ::before, which a 1u Key's
    // Labels already check in the same colours.
    const plain = enterIn(mount(render(...isoWithEnterIn(null))));
    expectShows(plain, "ISO Enter in slot none");
    for (const slot of SLOTS) {
      // A second board, so the plain one stays in the page to compare with.
      const board = document.body.appendChild(document.createElement("div"));
      board.innerHTML = render(...isoWithEnterIn(slot));
      expectShows(enterIn(board), `ISO Enter in slot ${slot}`, {
        beyond: COLOUR_MARKED.has(slot) ? plain : undefined,
      });
      board.remove();
    }
  });

  test("the current tab shows, and stands apart from the other tabs", () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    const current = board.querySelector<HTMLElement>(".chavi-switch:checked + .chavi-tab")!;
    const others = [
      ...board.querySelectorAll<HTMLElement>(".chavi-switch:not(:checked) + .chavi-tab"),
    ];
    expect(others.length).toBeGreaterThan(0);
    expectShows(current, "the current tab", { texts: [current] });
    const looks = (tab: HTMLElement) =>
      drawn(marksOf(tab, "tab", [tab]))
        .map(markId)
        .toSorted();
    for (const [i, other] of others.entries()) {
      expectShows(other, `another tab (${i + 1})`, { texts: [other] });
      expect(looks(current), `the current tab against another (${i + 1})`).not.toEqual(
        looks(other),
      );
    }
  });
});
