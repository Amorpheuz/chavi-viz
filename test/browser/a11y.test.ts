import "../../src/base.css";

import axe from "axe-core";
import { expect, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../src/index.ts";
import { numpad } from "../fixtures/index.ts";

function mount(html: string): HTMLElement {
  document.body.innerHTML = `<main>${html}</main>`;
  return document.body.querySelector(".chavi")!;
}

test("axe finds nothing on the numpad", async () => {
  const board = mount(render(numpad.layout, numpad.keymap));
  const results = await axe.run(board, {
    runOnly: {
      type: "tag",
      values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
    },
  });
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
});

test("the numpad's accessibility tree", async () => {
  const board = mount(render(numpad.layout, numpad.keymap));
  await expect.element(page.elementLocator(board)).toMatchAriaSnapshot();
});
