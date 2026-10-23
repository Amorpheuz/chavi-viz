import { expect, test } from "vite-plus/test";

import { placeholder } from "../../src/index.ts";

test("the placeholder runs in a real browser", () => {
  const p = document.createElement("p");
  p.textContent = placeholder();
  document.body.append(p);
  expect(document.querySelector("p")?.textContent).toBe("chavi-viz");
});
