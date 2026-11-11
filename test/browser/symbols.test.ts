// The symbol Labels the Importers emit, measured in the Ink font stack on the
// machine that runs the test. A symbol whose ink is much shorter than a
// letter's reads as small on its Key. The stack names a symbol face for each
// OS, so this runs on Windows and macOS, the systems that ship one. Linux
// draws them small unless Noto Sans Symbols 2 is installed, so it is skipped
// there. Nobody here has a Mac, so the Release checks workflow runs it on a
// macOS runner and keeps the screenshot.
import "../../src/base.css";
import "../../src/theme.css";

import { afterEach, describe, expect, test } from "vite-plus/test";
import { page, server } from "vite-plus/test/browser";

import { render, type KeymapInput, type LayoutInput } from "../../src/index.ts";
import { keycodes } from "../../src/importers/keycodes.ts";

const graphemes = (text: string): number => [...new Intl.Segmenter().segment(text)].length;

/** Every one-character, non-letter Label in the keycode table with a spoken name: arrows, media, volume. */
const symbols = [
  ...new Set(
    [...keycodes.values()]
      .filter(({ label, name }) => name && graphemes(label) === 1 && !/[\p{L}\p{N}]/u.test(label))
      .map(({ label }) => label),
  ),
];

/**
 * Below this share of "E"'s ink height a symbol reads as small. Not the
 * larger of height and width: a media symbol drawn small is often still
 * wider than E.
 */
const smallest = 0.8;

/** Arrows that lie flat, judged by their length against E's width instead. */
const flat = new Set(["←", "→"]);

const layout: LayoutInput = {
  kind: "layout",
  version: 1,
  id: "symbols",
  keys: ["E", ...symbols].map((_, x) => ({ x, y: 0 })),
};
const keymap: KeymapInput = {
  kind: "keymap",
  version: 1,
  id: "symbols",
  layout: "symbols",
  layers: [{ id: "base", name: "Base", bindings: ["E", ...symbols] }],
};

/** A glyph's ink box at 100px in a font stack, by canvas, which falls back through the stack as text does. */
function ink(fontFamily: string, glyph: string): { height: number; width: number } {
  const context = document.createElement("canvas").getContext("2d")!;
  context.font = `100px ${fontFamily}`;
  const metrics = context.measureText(glyph);
  return {
    height: metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent,
    width: metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight,
  };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe.runIf(server.platform === "darwin" || server.platform === "win32")(
  `symbol Labels on ${server.platform}`,
  () => {
    test("the table has the media symbols to measure", () => {
      expect(symbols).toEqual(expect.arrayContaining(["⏮", "⏯", "⏭", "←", "↑"]));
    });

    test(`each is at least ${smallest} of a letter in the Ink stack`, async () => {
      document.body.innerHTML = `<main style="padding: 24px; font: 16px system-ui">${render(layout, keymap)}</main>`;
      await document.fonts.ready;
      const fontFamily = getComputedStyle(document.querySelector(".chavi-tap")!).fontFamily;
      const letter = ink(fontFamily, "E");
      const shares = Object.fromEntries(
        symbols.map((symbol) => {
          const { height, width } = ink(fontFamily, symbol);
          const share = flat.has(symbol) ? width / letter.width : height / letter.height;
          return [symbol, Number(share.toFixed(2))];
        }),
      );
      // The numbers are the evidence for the release checklist, so they go to the log either way.
      console.log(`${server.browser} on ${server.platform}, ink / "E":`, shares);

      await page.screenshot({
        element: document.querySelector<HTMLElement>("main")!,
        path: `../../.vitest/symbol-screenshots/${server.platform}-${server.browser}.png`,
      });
      const small = Object.entries(shares).filter(([, share]) => share < smallest);
      expect(small).toEqual([]);
    });
  },
);
