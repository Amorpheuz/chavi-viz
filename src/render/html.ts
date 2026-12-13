// Contract A: the render tree as one HTML string. Every piece of document
// text passes through `escape`, as content or as an attribute, so a Label
// can never become markup.
import type { Half } from "../types.ts";
import type {
  BoardNode,
  GroupNode,
  KeyNode,
  LabelNode,
  LayerNode,
  LegendItemNode,
} from "./tree.ts";

const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

/** Escapes text for use as element content or a double-quoted attribute value. */
const escape = (value: string): string => value.replace(/[&<>"]/g, (c) => entities[c]!);

type Attributes = Record<string, string | number | boolean | undefined>;

function attributes(attrs: Attributes): string {
  return Object.entries(attrs)
    .filter(([, value]) => value !== undefined && value !== false)
    .map(([name, value]) => (value === true ? ` ${name}` : ` ${name}="${escape(String(value))}"`))
    .join("");
}

/** An element whose content is already HTML. */
const element = (tag: string, attrs: Attributes, content = ""): string =>
  `<${tag}${attributes(attrs)}>${content}</${tag}>`;

/**
 * A `style` value setting custom properties, such as `--chavi-x:1;--chavi-y:0`.
 * A property whose value is undefined is left out.
 */
const properties = (values: Record<string, number | undefined>): string =>
  Object.entries(values)
    .flatMap(([name, value]) => (value === undefined ? [] : [`--chavi-${name}:${value}`]))
    .join(";");

const halfNames = { left: "Left half", right: "Right half" } satisfies Record<Half, string>;

export function boardHtml(board: BoardNode): string {
  const { id, headingLevel } = board;
  const title = element(
    `h${headingLevel}`,
    { class: "chavi-title", id: `${id}-title` },
    `${element("span", { class: "chavi-layout-name" }, escape(board.layoutName))} ${element(
      "span",
      { class: "chavi-keymap-name" },
      escape(board.keymapName),
    )}`,
  );
  const layers = element(
    "div",
    { class: "chavi-layers", style: properties({ layers: board.layers.length }) },
    // Every radio and tab comes first, outside the box the Layers share, so
    // the tabs stay put while a wide board scrolls.
    board.layers.map((layer) => tabHtml(board, layer)).join("") +
      element(
        "div",
        // Firefox makes a box that scrolls a Tab stop, and this one has no
        // name. The Layer in it is the stop.
        { class: "chavi-scroll", tabindex: -1 },
        board.layers.map((layer) => layerHtml(board, layer)).join(""),
      ),
  );
  const legend =
    board.legend === undefined
      ? ""
      : element(
          "ul",
          // WebKit drops a list's role once its markers are styled away; say it outright.
          { class: "chavi-legend", role: "list", "aria-label": "Legend" },
          board.legend.map(legendItemHtml).join(""),
        );
  return element(
    "section",
    { class: "chavi", id, "aria-labelledby": `${id}-title` },
    title + layers + legend,
  );
}

/** A Role in the Legend: a swatch a theme marks like the Role's Keys, then its label. */
function legendItemHtml(item: LegendItemNode): string {
  return element(
    "li",
    { class: "chavi-legend-item", "data-role": item.role, "data-role-slot": item.roleSlot },
    element("span", { class: "chavi-swatch", "aria-hidden": "true" }) + escape(item.label),
  );
}

/** The id of a Layer's radio, from the Layer's own id. Its tab's and heading's ids grow from it. */
const radioId = (board: BoardNode, layer: string): string => `${board.id}-layer-${layer}`;

/**
 * A Layer's radio, then its tab. base.css matches radios to Layers by their
 * place, so both lists keep the Keymap's order.
 */
function tabHtml(board: BoardNode, layer: LayerNode): string {
  const radio = radioId(board, layer.id);
  return (
    `<input${attributes({
      class: "chavi-switch",
      type: "radio",
      name: `${board.id}-layer`,
      id: radio,
      value: layer.id,
      checked: layer.checked,
      // Every Layer link on the board is a label for this radio too, and
      // would join its name; the tab alone names it.
      "aria-labelledby": `${radio}-tab`,
    })}>` +
    element("label", { class: "chavi-tab", id: `${radio}-tab`, for: radio }, escape(layer.name))
  );
}

function layerHtml(board: BoardNode, layer: LayerNode): string {
  const title = `${radioId(board, layer.id)}-title`;
  return element(
    "section",
    { class: "chavi-layer", "data-layer": layer.id, tabindex: 0, "aria-labelledby": title },
    element(
      `h${board.headingLevel + 1}`,
      { class: "chavi-layer-title", id: title },
      escape(`${layer.name} layer`),
    ) +
      element(
        "div",
        { class: "chavi-board", style: properties({ span: layer.span, apart: layer.apart }) },
        layer.groups.map((group) => groupHtml(board, group)).join(""),
      ),
  );
}

function groupHtml(board: BoardNode, group: GroupNode): string {
  return element(
    "ul",
    {
      class: "chavi-half",
      "data-half": group.half,
      role: "list",
      "aria-label": group.half === undefined ? undefined : halfNames[group.half],
      style: properties({ "half-y": group.y, "half-w": group.w, "half-h": group.h }),
    },
    group.keys.map((key) => keyHtml(board, key)).join(""),
  );
}

/** Text only a screen reader hears. */
const hidden = (text: string): string => element("span", { class: "chavi-sr" }, escape(text));

function keyHtml(board: BoardNode, key: KeyNode): string {
  return element(
    "li",
    {
      class: "chavi-key",
      "data-role": key.role,
      "data-role-slot": key.roleSlot,
      "data-shape": key.shape,
      "data-binding": key.binding,
      "aria-hidden": key.binding === undefined ? undefined : "true",
      style: properties({
        x: key.x,
        y: key.y,
        w: key.w,
        h: key.h,
        r: key.r,
        rx: key.rx,
        ry: key.ry,
        x2: key.x2,
        y2: key.y2,
        w2: key.w2,
        h2: key.h2,
      }),
    },
    (key.tap === undefined ? "" : labelHtml(board, "chavi-tap", key.tap)) +
      (key.hold === undefined ? "" : labelHtml(board, "chavi-hold", key.hold)) +
      (key.on === undefined ? "" : hidden(`, on ${key.on}`)),
  );
}

/**
 * A tap or hold Label. A spoken name hides the Label beside it, and a Layer
 * action is a `<label>` for its Layer's radio, so clicking it switches this
 * board alone.
 */
function labelHtml(board: BoardNode, className: string, label: LabelNode): string {
  const text =
    label.spoken === undefined
      ? escape(label.text)
      : element("span", { "aria-hidden": "true" }, escape(label.text)) + hidden(label.spoken);
  const content = (label.before === undefined ? "" : hidden(label.before)) + text;
  return element(
    "span",
    { class: className, "data-mode": label.mode },
    label.link === undefined
      ? content
      : element("label", { class: "chavi-layer-link", for: radioId(board, label.link) }, content),
  );
}
