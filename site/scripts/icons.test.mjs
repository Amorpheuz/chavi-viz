import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const site = new URL("../", import.meta.url);

// Pages or browsers ask for these, and neither Astro nor Starlight complains when
// one is missing: it is just a 404.
const icons = [
  "public/favicon.svg", // Starlight's default
  "public/favicon.ico", // asked for by browsers that can't use the SVG
  "public/apple-touch-icon.png",
  "public/social.png", // og:image
];

for (const name of icons) {
  test(`${name} exists`, () => {
    assert.ok(existsSync(new URL(name, site)), `site/${name} is missing`);
  });
}

// The README's pictures are absolute URLs, so that npm shows them too.
test("every picture in the README is in the repo", () => {
  const root = new URL("../", site);
  const readme = readFileSync(new URL("README.md", root), "utf8");
  const main = "https://raw.githubusercontent.com/Amorpheuz/chavi-viz/main/";
  const urls = [...readme.matchAll(/\bsrc(?:set)?="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(urls.length > 0, "found no pictures in the README");
  for (const url of urls) {
    assert.ok(url.startsWith(main), `${url} is not a file on main`);
    const file = url.slice(main.length);
    assert.ok(existsSync(new URL(file, root)), `${file} is missing`);
  }
});
