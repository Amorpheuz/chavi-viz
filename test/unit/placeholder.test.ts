import { expect, test } from "vite-plus/test";

import { placeholder } from "../../src/index.ts";

test("the placeholder names the package", () => {
  expect(placeholder()).toBe("chavi-viz");
});
