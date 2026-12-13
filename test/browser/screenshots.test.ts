// Screenshots of theme.css for judging by eye. They are never compared: CI
// uploads them as an artifact, and locally they land in
// .vitest/theme-screenshots/<browser>/.
import "../../src/base.css";
import "../../src/theme.css";

import { afterEach, describe, test } from "vite-plus/test";
import { commands, page, server, userEvent } from "vite-plus/test/browser";

import baseCss from "../../src/base.css?raw";
import { render, type KeymapInput, type LayoutInput } from "../../src/index.ts";
import themeCss from "../../src/theme.css?raw";
import { nextFrames } from "./frames.ts";
import goldenDilemmaMax from "../golden/dilemma-max.html?raw";
import goldenIso from "../golden/iso.html?raw";
import goldenNumpadHolds from "../golden/numpad-holds.html?raw";
import goldenNumpadNav from "../golden/numpad-nav.html?raw";
import goldenNumpad from "../golden/numpad.html?raw";
import goldenTwin from "../golden/twin.html?raw";

/** Dark ink on a light ground, and light on dark, each page setting --chavi-paper to its ground. */
const schemes = {
  light: "color: #1c1c1e; background: #fbfbf9; --chavi-paper: #fbfbf9",
  dark: "color: #e8e8ea; background: #121214; --chavi-paper: #121214",
};

const bodyOf = (golden: string) =>
  new DOMParser().parseFromString(golden, "text/html").body.innerHTML;

async function shoot(
  name: string,
  html: string,
  style: string,
  before?: (root: HTMLElement) => Promise<void>,
) {
  document.body.innerHTML = `<main style="display: flow-root; padding: 24px; font: 16px system-ui; ${style}">${html}</main>`;
  const root = document.body.querySelector<HTMLElement>("main")!;
  await before?.(root);
  await page.screenshot({
    element: root,
    path: `../../.vitest/theme-screenshots/${server.browser}/${name}.png`,
  });
}

const chooseLayer = (layer: string) => async (root: HTMLElement) => {
  await userEvent.click(root.querySelector<HTMLElement>(`.chavi-tab[for$="-layer-${layer}"]`)!);
};

afterEach(() => {
  document.body.replaceChildren();
});

/** Every golden page on each of its Layers. */
const goldens = [
  { name: "numpad", golden: goldenNumpad, layers: ["base"] },
  { name: "numpad-nav", golden: goldenNumpadNav, layers: ["base", "nav", "fn"] },
  { name: "numpad-holds", golden: goldenNumpadHolds, layers: ["base", "nav", "media", "fn"] },
  { name: "twin", golden: goldenTwin, layers: ["base", "nav"] },
  { name: "iso", golden: goldenIso, layers: ["base"] },
  { name: "dilemma-max", golden: goldenDilemmaMax, layers: ["layer-0", "layer-1"] },
].flatMap(({ name, golden, layers }) => layers.map((layer) => ({ name, golden, layer })));

/**
 * Two rows of Keys made of two rectangles, ISO Enters above and big-ass
 * Enters below, then a row of 1u Keys, each in Role slots 1 to 8 in turn, so
 * every mark shows on both shapes. Two upper Layers draw every Key
 * transparent, then none.
 */
function marks(perBlock = 8): [LayoutInput, KeymapInput] {
  const slots = [1, 2, 3, 4, 5, 6, 7, 8];
  // Slots wrap into blocks of `perBlock`, one under another, for a narrow window.
  const across = (i: number) => (i % perBlock) * 2.5;
  const down = (i: number) => Math.floor(i / perBlock) * 6.75;
  const keys = [
    ...slots.map((_, i) => ({
      x: across(i) + 0.25,
      y: down(i),
      w: 1.25,
      h: 2,
      x2: -0.25,
      w2: 1.5,
      h2: 1,
    })),
    ...slots.map((_, i) => ({
      x: across(i) + 0.75,
      y: down(i) + 2.25,
      w: 1.5,
      h: 2,
      x2: -0.75,
      y2: 1,
      w2: 2.25,
      h2: 1,
    })),
    ...slots.map((_, i) => ({ x: across(i), y: down(i) + 4.5 })),
  ];
  return [
    { kind: "layout", version: 1, id: "marks", keys },
    {
      kind: "keymap",
      version: 1,
      id: "marks-main",
      layout: "marks",
      roles: slots.slice(0, 7).map((slot) => ({ id: `r${slot}`, label: `Slot ${slot}` })),
      layers: [
        {
          id: "base",
          bindings: keys.map((_, i) => {
            const slot = slots[i % slots.length]!;
            return slot <= 7 ? { tap: "Enter", role: `r${slot}` } : "Enter";
          }),
        },
        { id: "transparent", bindings: keys.map(() => null) },
        { id: "none", bindings: keys.map(() => ({ none: true })) },
      ],
    },
  ];
}

/** A row too long for a phone, to show the scroll cue. */
function long(): [LayoutInput, KeymapInput] {
  const keys = Array.from({ length: 18 }, (_, x) => ({ x, y: 0 }));
  return [
    { kind: "layout", version: 1, id: "long", keys },
    {
      kind: "keymap",
      version: 1,
      id: "long-main",
      layout: "long",
      layers: [{ id: "base", bindings: keys.map((_, i) => String.fromCharCode(65 + i)) }],
    },
  ];
}

const scrollTo = (where: "start" | "middle" | "end") => async (root: HTMLElement) => {
  const scroller = root.querySelector<HTMLElement>(".chavi-scroll")!;
  // A right-to-left box scrolls from 0 towards negative offsets.
  const most = (scroller.scrollWidth - scroller.clientWidth) * (root.dir === "rtl" ? -1 : 1);
  scroller.scrollLeft = where === "start" ? 0 : where === "middle" ? most / 2 : most;
  await nextFrames();
};

const rightToLeft = (where: "start" | "middle" | "end") => async (root: HTMLElement) => {
  root.dir = "rtl";
  await scrollTo(where)(root);
};

describe.each(Object.entries(schemes))("on a %s page", (scheme, style) => {
  test.each(goldens)("$name on its $layer Layer", async ({ name, golden, layer }) => {
    await page.viewport(1280, 800);
    await shoot(`${name}-${layer}-${scheme}`, bodyOf(golden), style, chooseLayer(layer));
  });

  test("every Role mark on Keys of two rectangles", async () => {
    await page.viewport(1280, 800);
    await shoot(`marks-${scheme}`, render(...marks()), style);
  });

  // Edges land between device pixels at these scales, where a seam between two drawn pieces shows.
  test.each([1.25, 1.5, 1.75])(
    "every Role mark on Keys of two rectangles at %sx",
    async (scale) => {
      const html = `<!doctype html><meta charset="utf-8"><style>${baseCss}</style><style>${themeCss}</style><main style="display: flow-root; padding: 24px; font: 16px system-ui; ${style}">${render(...marks(4))}</main>`;
      await commands.screenshotAtScale(
        html,
        scale,
        "main",
        `.vitest/theme-screenshots/${server.browser}/marks-${scale}x-${scheme}.png`,
      );
    },
  );

  test.each(["transparent", "none"])(
    "transparent and none Keys of two rectangles: %s",
    async (layer) => {
      await page.viewport(1280, 800);
      await shoot(`marks-${layer}-${scheme}`, render(...marks()), style, chooseLayer(layer));
    },
  );

  test("every Role mark, large enough to see where two rectangles meet", async () => {
    await page.viewport(2600, 1400);
    await shoot(`marks-large-${scheme}`, render(...marks()), `${style}; --chavi-unit: 7rem`);
  });

  test.each(["start", "middle", "end"] as const)(
    "the scroll cue, scrolled to the %s",
    async (where) => {
      await page.viewport(360, 400);
      await shoot(`scroll-${where}-${scheme}`, render(...long()), style, scrollTo(where));
      await shoot(`scroll-rtl-${where}-${scheme}`, render(...long()), style, rightToLeft(where));
    },
  );
});

describe("under forced colours", () => {
  test("every Role mark, the tabs and the ISO block", async (context) => {
    if (server.browser === "webkit") context.skip("WebKit has no forced colours mode");
    await commands.emulateForcedColors(true);
    try {
      await page.viewport(1280, 800);
      await shoot("forced-marks", render(...marks()), "");
      await shoot("forced-numpad-nav", bodyOf(goldenNumpadNav), "", chooseLayer("fn"));
      await shoot("forced-iso", bodyOf(goldenIso), "");
      await shoot("forced-twin", bodyOf(goldenTwin), "");
      await page.viewport(360, 400);
      await shoot("forced-scroll-middle", render(...long()), "", scrollTo("middle"));
    } finally {
      await commands.emulateForcedColors(false);
    }
  });
});
