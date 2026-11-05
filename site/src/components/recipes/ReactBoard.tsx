import { render, type KeymapInput, type LayoutInput } from "chavi-viz";
import "chavi-viz/base.css";
import "chavi-viz/theme.css";

import keymap from "../../../../test/fixtures/twin/twin.keymap.json";
import layout from "../../../../test/fixtures/twin/twin.layout.json";

const html = render(layout as LayoutInput, keymap as KeymapInput, {
  id: "react-twin",
  headingLevel: 3,
});

export function ReactBoard() {
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
