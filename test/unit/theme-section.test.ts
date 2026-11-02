// theme.css's two-rectangle section is written by a script, so it can't
// drift from the script unnoticed. It reads the file from disk: the unit
// project leaves stylesheet imports empty.
import { readFileSync } from "node:fs";

import { expect, test } from "vite-plus/test";

import { sameCss, section, twoRectanglesCss } from "../../scripts/gen-two-rectangles.mjs";

test("theme.css's two-rectangle section is what scripts/gen-two-rectangles.mjs writes", () => {
  const theme = readFileSync(new URL("../../src/theme.css", import.meta.url), "utf8");
  expect(
    sameCss(section(theme), twoRectanglesCss()),
    "Run node scripts/gen-two-rectangles.mjs, then vp fmt.",
  ).toBe(true);
});
