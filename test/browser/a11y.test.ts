import "../../src/base.css";

import axe from "axe-core";
import { describe, expect, test } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../src/index.ts";
import { numpad, numpadNav } from "../fixtures/index.ts";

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
    await expect.element(page.elementLocator(board)).toMatchAriaSnapshot();
  });
});

describe.each(["base", "nav", "fn"])("the numpad with three Layers, on its %s Layer", (layer) => {
  test("axe finds nothing", async () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    await choose(board, layer);
    expect(await violations(board)).toEqual([]);
  });

  test("its accessibility tree", async () => {
    const board = mount(render(numpadNav.layout, numpadNav.keymap));
    await choose(board, layer);
    await expect.element(page.elementLocator(board)).toMatchAriaSnapshot();
  });
});
