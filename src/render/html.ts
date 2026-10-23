// Contract A: the render tree as one HTML string. Every piece of document
// text passes through `escape`, as content or as an attribute, so a Label
// can never become markup.
import type { BoardNode, GroupNode, KeyNode, LayerNode } from "./tree.ts";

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

/** A `style` value setting custom properties, such as `--chavi-x:1;--chavi-y:0`. */
const properties = (values: Record<string, number>): string =>
  Object.entries(values)
    .map(([name, value]) => `--chavi-${name}:${value}`)
    .join(";");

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
    board.layers.map((layer) => layerHtml(board, layer)).join(""),
  );
  return element(
    "section",
    { class: "chavi", id, "aria-labelledby": `${id}-title` },
    title + layers,
  );
}

function layerHtml(board: BoardNode, layer: LayerNode): string {
  const radio = `${board.id}-layer-${layer.id}`;
  const heading = `h${board.headingLevel + 1}`;
  return (
    `<input${attributes({
      class: "chavi-switch",
      type: "radio",
      name: `${board.id}-layer`,
      id: radio,
      value: layer.id,
      checked: layer.checked,
    })}>` +
    element("label", { class: "chavi-tab", for: radio }, escape(layer.name)) +
    element(
      "section",
      {
        class: "chavi-layer",
        "data-layer": layer.id,
        tabindex: 0,
        "aria-labelledby": `${radio}-title`,
      },
      element(
        heading,
        { class: "chavi-layer-title", id: `${radio}-title` },
        escape(`${layer.name} layer`),
      ) +
        element(
          "div",
          { class: "chavi-board", style: properties({ span: layer.span }) },
          layer.groups.map(groupHtml).join(""),
        ),
    )
  );
}

function groupHtml(group: GroupNode): string {
  return element(
    "ul",
    {
      class: "chavi-half",
      style: properties({ "half-y": group.y, "half-w": group.w, "half-h": group.h }),
    },
    group.keys.map(keyHtml).join(""),
  );
}

function keyHtml(key: KeyNode): string {
  return element(
    "li",
    {
      class: "chavi-key",
      "data-binding": key.binding,
      "aria-hidden": key.binding === undefined ? undefined : "true",
      style: properties({ x: key.x, y: key.y, w: key.w, h: key.h }),
    },
    (key.tap === undefined ? "" : element("span", { class: "chavi-tap" }, escape(key.tap))) +
      (key.on === undefined
        ? ""
        : element("span", { class: "chavi-sr" }, escape(`, on ${key.on}`))),
  );
}
