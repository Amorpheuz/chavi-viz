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

Or from the command line: `npx chavi render board.layout.json board.keymap.json > board.html`.

Importers for VIA and Vial files, the formats, the CLI and recipes for React, Svelte and
plain HTML are in the docs: <https://chavi.amorpheuz.dev>.

Working with a coding agent? Paste
<https://chavi.amorpheuz.dev/guides/coding-agents.md> into your project's `AGENTS.md`.

## Licence

MIT
