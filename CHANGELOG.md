# Changelog

## [0.2.0](https://github.com/Amorpheuz/chavi-viz/compare/v0.1.1...v0.2.0) (2026-12-13)

On a narrow screen, a board now keeps its place when you switch Layers. This changes the HTML that `render` returns, so check the upgrade notes if you have CSS of your own.

### Fixed

- Pressing a Layer key on a board scrolled sideways no longer sends the board back to its left edge, with the key you pressed off screen. Switching by a tab or the arrow keys keeps its place too.
- A screen reader now reads every Layer's radio button, then the open Layer. The open Layer used to sit between the radio buttons.

### Upgrading from 0.1.1

Every Layer now sits in one scrolling box, a new `div.chavi-scroll`, which comes after all the radio buttons and tabs.

- **Use `base.css` and the HTML from the same version.** If you copied `base.css` or saved the HTML, update both. With the old `base.css`, the new HTML shows no Layer.
- **Move scrolling styles from `.chavi-layer` to `.chavi-scroll`**, such as a margin that takes the board to the edge of the screen.
- **Move the Layer's focus outline too.** Use `.chavi-scroll:has(> .chavi-layer:focus-visible)` in place of `.chavi-layer:focus-visible`, which is now clipped. Without Ink, a general `:focus-visible` style no longer shows on the Layer either; the browser's own outline does.
- **`.chavi-switch:checked + .chavi-tab + .chavi-layer` no longer matches.** `.chavi-switch:checked + .chavi-tab`, for the current tab, still does.
- **Keymaps of more than 32 Layers:** choosing any Layer after the 32nd shows all of those together. QMK allows 32 at most.

The [CSS reference](https://chavi.amorpheuz.dev/reference/css/) describes the new markup.

## [0.1.1](https://github.com/Amorpheuz/chavi-viz/compare/v0.1.0...v0.1.1) (2026-12-12)

The first version on npm. 0.1.0 was tagged, but a fault in the release workflow stopped it from being published. The package is the same; everything it brings is listed under 0.1.0.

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
