import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";

const site = new URL("../", import.meta.url);

// Pages or browsers ask for these, and neither Astro nor Starlight complains when
// one is missing: it is just a 404.
const icons = [
  "public/favicon.svg", // Starlight's default
  "public/favicon.ico", // asked for by browsers that can't use the SVG
  "public/apple-touch-icon.png",
  "public/social.png", // og:image
  "src/assets/mark-light.svg", // the README links to both marks by this path
  "src/assets/mark-dark.svg",
];

for (const name of icons) {
  test(`${name} exists`, () => {
    assert.ok(existsSync(new URL(name, site)), `site/${name} is missing`);
  });
}
