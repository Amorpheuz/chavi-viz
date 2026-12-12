# Changelog

## [0.1.1](https://github.com/Amorpheuz/chavi-viz/compare/v0.1.0...v0.1.1) (2026-12-12)


### Bug Fixes

* **release:** stage the tarball as a file ([#92](https://github.com/Amorpheuz/chavi-viz/issues/92)) ([cf0bd04](https://github.com/Amorpheuz/chavi-viz/commit/cf0bd043a590c8fce1ffe49a16a8311f67729532))

## 0.1.0 (2026-12-12)

The first release. chavi-viz renders a keyboard's Layout and Keymap as HTML that a screen reader can read in order and that needs no JavaScript.

### Rendering

- `render` turns a Layout and a Keymap, two JSON files, into a string of HTML for React, Vue, Svelte, Astro or a static page.
- Layers switch with plain radio buttons. Holds, Layer keys and a Legend of Roles are all shown.
- Split boards, rotated Keys, staggered columns and ISO Enter are drawn as they sit on the board.
- `base.css` lays the board out. Ink, the optional `theme.css`, follows your page's colours in light and dark, and keeps its marks visible in Windows contrast themes.

### Reading order

- Each Half is its own list, read row by row from where its Keys sit.
- When geometry gets a board wrong, `line` on each Key says how the Half reads. `chavi lines` shows the current order and writes the numbers for you to edit.
- A `reading-order-unsure` warning tells you when the order was a close call.

### Importing

- `chavi import via` and `chavi import vial` write both files from what VIA or Vial saves.
- Importing again keeps the edits you made by hand.
- Anything that can't be carried over, such as Vial combos, is reported as a warning.

### Checking

- `chavi validate` checks your files and names each problem with a stable code. `--strict` fails on warnings too, for CI.
- JSON Schemas for both formats let your editor check them as you type.
- `chavi migrate` rewrites a file in the newest format version.

The package has no runtime dependencies and ships its own types. The `chavi` command needs Node 22.23.4 or later; the library also runs in Bun, Deno, Workers and the browser.

Start with [Getting started](https://chavi.amorpheuz.dev/guides/getting-started/), or try the [playground](https://chavi.amorpheuz.dev/playground/).
