// The symbol Labels the Importers emit, measured in Ink's font stack on the
// machine that runs the test. A symbol whose ink is much shorter than a
// letter's reads as small on its Key. The stack names a symbol face for each
// OS, so this runs on Windows and macOS, the systems that ship one. Linux
// draws them small unless Noto Sans Symbols 2 is installed, so it is skipped
// there. The Release checks workflow runs it on a macOS runner and keeps the
// measurements and a screenshot.
import "../../src/base.css";
import "../../src/theme.css";

import { afterEach, describe, expect, test } from "vite-plus/test";
import { commands, page, server } from "vite-plus/test/browser";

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
const minShare = 0.8;

/** Arrows that lie flat, judged by their length against E's width instead. */
const flat = new Set(["←", "→"]);

/** A letter to measure against, then the symbols, one per Key. */
const labels = ["E", ...symbols];
/** Keys per row, few enough that the screenshot shows every one without the Layer scrolling. */
const perRow = 6;
const layout: LayoutInput = {
  kind: "layout",
  version: 1,
  id: "symbols",
  keys: labels.map((_, i) => ({ x: i % perRow, y: Math.floor(i / perRow) })),
};
const keymap: KeymapInput = {
  kind: "keymap",
  version: 1,
  id: "symbols",
  layout: "symbols",
  layers: [{ id: "base", name: "Base", bindings: labels }],
};

/** The box a character's ink covers at 100px in a font stack, by canvas, which falls back through the stack as text does. */
function inkBox(fontFamily: string, text: string): { height: number; width: number } {
  const context = document.createElement("canvas").getContext("2d")!;
  context.font = `100px ${fontFamily}`;
  const metrics = context.measureText(text);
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

    test(`each measures at least ${minShare} of a letter by canvas, in the Label's font stack`, async () => {
      document.body.innerHTML = `<main style="padding: 24px; font: 16px system-ui">${render(layout, keymap)}</main>`;
      const fontFamily = getComputedStyle(document.querySelector(".chavi-tap")!).fontFamily;
      // A face over a few characters loads only once text needs it.
      await document.fonts.load(`16px ${fontFamily}`, symbols.join(""));
      const letter = inkBox(fontFamily, "E");
      const boxes = symbols.map((symbol) => ({ symbol, ...inkBox(fontFamily, symbol) }));
      const shares = Object.fromEntries(
        boxes.map(({ symbol, height, width }) => {
          const share = flat.has(symbol) ? width / letter.width : height / letter.height;
          return [symbol, Number(share.toFixed(2))];
        }),
      );

      // The measurements and a picture of the Keys are kept whether it passes
      // or fails, as the evidence for each platform. writeFile resolves from
      // the project root, and a screenshot's path from this file.
      const evidence = `.vitest/symbols/${server.platform}-${server.browser}`;
      await commands.writeFile(`${evidence}.json`, JSON.stringify(shares, null, 2) + "\n");
      await page.screenshot({
        element: document.querySelector<HTMLElement>("main")!,
        path: `../../${evidence}.png`,
      });

      // A colour emoji can come back from canvas with no box at all. That is a
      // failure to measure, not a small symbol, so it fails on its own.
      expect(letter.height, 'canvas measured no ink for "E"').toBeGreaterThan(0);
      const unmeasured = boxes.filter(({ height, width }) => height === 0 && width === 0);
      expect(
        unmeasured.map(({ symbol }) => symbol),
        "canvas measured no ink for these",
      ).toEqual([]);
      const small = Object.entries(shares).filter(([, share]) => share < minShare);
      expect(small).toEqual([]);
    });
  },
);
