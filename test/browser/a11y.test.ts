import "../../src/base.css";
import "../../src/theme.css";

import axe from "axe-core";
import { describe, expect, test } from "vite-plus/test";
import { userEvent, utils } from "vite-plus/test/browser";

import { render } from "../../src/index.ts";
import { numpad } from "../fixtures/index.ts";
import goldenDilemmaMax from "../golden/dilemma-max.html?raw";
import goldenIso from "../golden/iso.html?raw";
import goldenNumpadHolds from "../golden/numpad-holds.html?raw";
import goldenNumpadNav from "../golden/numpad-nav.html?raw";
import goldenTwin from "../golden/twin.html?raw";

function mount(html: string): HTMLElement {
  document.body.innerHTML = `<main>${html}</main>`;
  return document.body.querySelector(".chavi")!;
}

async function violations(board: HTMLElement): Promise<string[]> {
  const results = await axe.run(board, {
    runOnly: {
      type: "tag",
      values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
    },
  });
  return results.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
  );
}

/**
 * The board's accessibility tree as text, to compare whole. toMatchAriaSnapshot
 * matches a list's children partially, so a Key added to the board, or one
 * that stopped being hidden, would still pass it.
 */
const ariaTree = (board: HTMLElement): string =>
  utils.aria.renderAriaTree(utils.aria.generateAriaTree(board));

/** Shows a Layer the way a visitor would, by clicking its tab. */
async function choose(board: HTMLElement, layer: string): Promise<void> {
  await userEvent.click(board.querySelector<HTMLElement>(`.chavi-tab[for$="-layer-${layer}"]`)!);
}

describe("the numpad", () => {
  test("axe finds nothing", async () => {
    expect(await violations(mount(render(numpad.layout, numpad.keymap)))).toEqual([]);
  });

  test("its accessibility tree", async () => {
    const board = mount(render(numpad.layout, numpad.keymap));
    expect(ariaTree(board)).toMatchSnapshot();
  });
});

/** The board from a golden page, mounted as its file has it. */
function mountGolden(page: string): HTMLElement {
  return mount(new DOMParser().parseFromString(page, "text/html").body.innerHTML);
}

/** axe and the accessibility tree on a golden page, once its Layer is chosen. */
function goldenChecks({ golden, layer }: { golden: string; layer: string }): void {
  test("axe finds nothing", async () => {
    const board = mountGolden(golden);
    await choose(board, layer);
    expect(await violations(board)).toEqual([]);
  });

  test("its accessibility tree", async () => {
    const board = mountGolden(golden);
    await choose(board, layer);
    expect(ariaTree(board)).toMatchSnapshot();
  });
}

describe.each([
  ...["base", "nav", "fn"].map((layer) => ({
    title: "with three Layers",
    golden: goldenNumpadNav,
    layer,
  })),
  ...["base", "nav", "media", "fn"].map((layer) => ({
    title: "with holds and Layer actions",
    golden: goldenNumpadHolds,
    layer,
  })),
])("the numpad's golden page $title, on its $layer Layer", goldenChecks);

describe.each(["base", "nav"].map((layer) => ({ golden: goldenTwin, layer })))(
  "the rotated split board's golden page, on its $layer Layer",
  goldenChecks,
);

describe("the ISO block's golden page, on its base Layer", () =>
  goldenChecks({ golden: goldenIso, layer: "base" }));

describe.each(["layer-0", "layer-1"].map((layer) => ({ golden: goldenDilemmaMax, layer })))(
  "the imported split board's golden page, on its $layer Layer",
  goldenChecks,
);
