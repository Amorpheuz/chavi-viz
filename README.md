<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Amorpheuz/chavi-viz/main/site/src/assets/mark-dark.svg">
  <img src="https://raw.githubusercontent.com/Amorpheuz/chavi-viz/main/site/src/assets/mark-light.svg" alt="chavi-viz logo" width="60" height="80">
</picture>

# chavi-viz

Render a keyboard's layout and keymap as accessible, no-JavaScript HTML.

```sh
npm install chavi-viz
```

```js
import { render } from "chavi-viz";
import "chavi-viz/base.css";
import "chavi-viz/theme.css";

const html = render(layout, keymap); // a Layout and a Keymap, as parsed JSON
```

Or from the command line: `npx chavi-viz render board.layout.json board.keymap.json > board.html`.

New to it? [Getting started](https://chavi.amorpheuz.dev/guides/getting-started/) goes from a
VIA or Vial file to a board on your page. Importers, the formats, the CLI and recipes for React,
Vue, Svelte and plain HTML are in the docs: <https://chavi.amorpheuz.dev>.

Working with a coding agent? Paste
<https://chavi.amorpheuz.dev/guides/coding-agents.md> into your project's `AGENTS.md`.

## Licence

MIT
