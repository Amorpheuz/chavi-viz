// The known-bad corpus. Each document, pair and import produces exactly the
// issues listed, as [code, path] pairs in order, and between them they
// produce every stable code. The schema agreement tests run over the same
// documents.

import type { QmkInput, QmkOptions } from "../../src/importers/qmk.ts";
import type { VialInput, VialOptions } from "../../src/importers/vial.ts";
import type { ViaInput, ViaOptions } from "../../src/importers/via.ts";
import type { DocumentKind, IssueCode } from "../../src/index.ts";
import type { Step } from "../../src/migrate.ts";
import { withVersion0 } from "../steps.ts";

export interface BadDocument {
  name: string;
  doc: unknown;
  issues: [code: IssueCode, path: string][];
  /** True when every issue is a warning, so the document still validates. */
  valid?: true;
  /** The format's history to read the document through, when not the package's own. */
  history?: readonly Step[];
}

/**
 * A Layout and a Keymap that are each valid but can't render together. They
 * go through render, and each issue is written `document#path`, the
 * document it names and the pointer into that document.
 */
export interface BadPair {
  name: string;
  layout: unknown;
  keymap: unknown;
  issues: [code: IssueCode, location: `${DocumentKind}#${string}`][];
}

const layout = {
  kind: "layout",
  version: 1,
  id: "pair",
  keys: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
  ],
};
const keymap = {
  kind: "keymap",
  version: 1,
  id: "pair-main",
  layout: "pair",
  layers: [{ id: "base", bindings: ["A", "B"] }],
};

export const badDocuments: BadDocument[] = [
  { name: "not an object", doc: "layout", issues: [["invalid-type", ""]] },
  { name: "an array", doc: [layout], issues: [["invalid-type", ""]] },
  { name: "no kind", doc: { ...layout, kind: undefined }, issues: [["missing-field", "/kind"]] },
  {
    name: "a kind that isn't a string",
    doc: { ...layout, kind: 1 },
    issues: [["invalid-type", "/kind"]],
  },
  {
    name: "an unknown kind",
    doc: { ...layout, kind: "board" },
    issues: [["unknown-kind", "/kind"]],
  },
  {
    name: "no version",
    doc: { ...layout, version: undefined },
    issues: [["missing-field", "/version"]],
  },
  {
    name: "a version string",
    doc: { ...layout, version: "1" },
    issues: [["invalid-type", "/version"]],
  },
  {
    name: "a fractional version",
    doc: { ...layout, version: 1.5 },
    issues: [["invalid-value", "/version"]],
  },
  { name: "version 0", doc: { ...layout, version: 0 }, issues: [["invalid-value", "/version"]] },
  {
    name: "an older version, upgraded as it is read",
    doc: { ...layout, version: 0 },
    history: withVersion0,
    issues: [["outdated-version", "/version"]],
    valid: true,
  },
  {
    name: "an older version whose rename would overwrite a field, so both are kept as written",
    doc: { ...layout, version: 0, keys: [{ x: 0, y: 0, width: 2, w: 3 }] },
    history: withVersion0,
    issues: [
      ["outdated-version", "/version"],
      ["unknown-field", "/keys/0/width"],
    ],
    valid: true,
  },
  {
    name: "a newer major version, which stops the rest of the checks",
    doc: { kind: "layout", version: 2, shape: "anything" },
    issues: [["unsupported-version", "/version"]],
  },
  { name: "no id", doc: { ...layout, id: undefined }, issues: [["missing-field", "/id"]] },
  { name: "a numeric id", doc: { ...layout, id: 7 }, issues: [["invalid-type", "/id"]] },
  { name: "an empty id", doc: { ...layout, id: "" }, issues: [["invalid-value", "/id"]] },
  {
    name: "an id with a space",
    doc: { ...layout, id: "my board" },
    issues: [["invalid-value", "/id"]],
  },
  { name: "a numeric name", doc: { ...layout, name: 1 }, issues: [["invalid-type", "/name"]] },
  { name: "no keys", doc: { ...layout, keys: undefined }, issues: [["missing-field", "/keys"]] },
  { name: "keys as an object", doc: { ...layout, keys: {} }, issues: [["invalid-type", "/keys"]] },
  { name: "an empty Layout", doc: { ...layout, keys: [] }, issues: [["empty-list", "/keys"]] },
  {
    name: "a Key that isn't an object",
    doc: { ...layout, keys: [1] },
    issues: [["invalid-type", "/keys/0"]],
  },
  {
    name: "a Key without x or y",
    doc: { ...layout, keys: [{}] },
    issues: [
      ["missing-field", "/keys/0/x"],
      ["missing-field", "/keys/0/y"],
    ],
  },
  {
    name: "a Key with string geometry",
    doc: { ...layout, keys: [{ x: "0", y: 0, w: "1", h: null }] },
    issues: [
      ["invalid-type", "/keys/0/x"],
      ["invalid-type", "/keys/0/w"],
      ["invalid-type", "/keys/0/h"],
    ],
  },
  {
    name: "a Key with no size or an infinite x",
    doc: { ...layout, keys: [{ x: Infinity, y: 0, w: 0, h: -1 }] },
    issues: [
      ["invalid-value", "/keys/0/x"],
      ["invalid-value", "/keys/0/w"],
      ["invalid-value", "/keys/0/h"],
    ],
  },
  {
    name: "a Keymap without a layout",
    doc: { ...keymap, layout: undefined },
    issues: [["missing-field", "/layout"]],
  },
  {
    name: "a Keymap with a numeric layout",
    doc: { ...keymap, layout: 1 },
    issues: [["invalid-type", "/layout"]],
  },
  {
    name: "a Keymap with an empty layout",
    doc: { ...keymap, layout: "" },
    issues: [["invalid-value", "/layout"]],
  },
  {
    name: "a Keymap without layers",
    doc: { ...keymap, layers: undefined },
    issues: [["missing-field", "/layers"]],
  },
  {
    name: "a Keymap with no Layers",
    doc: { ...keymap, layers: [] },
    issues: [["empty-list", "/layers"]],
  },
  {
    name: "a Layer that isn't an object",
    doc: { ...keymap, layers: ["base"] },
    issues: [["invalid-type", "/layers/0"]],
  },
  {
    name: "a Layer without an id or bindings",
    doc: { ...keymap, layers: [{ name: "Base" }] },
    issues: [
      ["missing-field", "/layers/0/id"],
      ["missing-field", "/layers/0/bindings"],
    ],
  },
  {
    name: "a Layer with a bad id and name",
    doc: { ...keymap, layers: [{ id: "base layer", name: 2, bindings: ["A", "B"] }] },
    issues: [
      ["invalid-value", "/layers/0/id"],
      ["invalid-type", "/layers/0/name"],
    ],
  },
  {
    name: "a Layer whose bindings aren't a list",
    doc: { ...keymap, layers: [{ id: "base", bindings: "A B" }] },
    issues: [["invalid-type", "/layers/0/bindings"]],
  },
  {
    name: "a Binding that isn't a Label or an object",
    doc: { ...keymap, layers: [{ id: "base", bindings: ["A", 2] }] },
    issues: [["invalid-type", "/layers/0/bindings/1"]],
  },
  {
    name: "Key ids that aren't strings or are empty",
    doc: {
      ...layout,
      keys: [
        { x: 0, y: 0, id: 1 },
        { x: 1, y: 0, id: "" },
      ],
    },
    issues: [
      ["invalid-type", "/keys/0/id"],
      ["invalid-value", "/keys/1/id"],
    ],
  },
  {
    name: "two Keys with one id",
    doc: {
      ...layout,
      keys: [
        { x: 0, y: 0, id: "a" },
        { x: 1, y: 0, id: "a" },
      ],
    },
    issues: [["duplicate-id", "/keys/1/id"]],
  },
  {
    name: "a rotated Key without the point it turns about",
    doc: { ...layout, keys: [{ x: 0, y: 0, r: 15 }] },
    issues: [
      ["missing-field", "/keys/0/rx"],
      ["missing-field", "/keys/0/ry"],
    ],
  },
  {
    name: "a rotated Key missing only ry",
    doc: { ...layout, keys: [{ x: 0, y: 0, r: -10, rx: 0 }] },
    issues: [["missing-field", "/keys/0/ry"]],
  },
  {
    name: "rotation of the wrong types",
    doc: {
      ...layout,
      keys: [
        { x: 0, y: 0, r: "15", rx: null, ry: 0 },
        { x: 1, y: 0, r: Infinity, rx: 1, ry: NaN },
      ],
    },
    issues: [
      ["invalid-type", "/keys/0/r"],
      ["invalid-type", "/keys/0/rx"],
      ["invalid-value", "/keys/1/r"],
      ["invalid-value", "/keys/1/ry"],
    ],
  },
  {
    name: "a second rectangle of the wrong types",
    doc: { ...layout, keys: [{ x: 0, y: 0, x2: "-0.25", y2: null, w2: "1.5", h2: true }] },
    issues: [
      ["invalid-type", "/keys/0/x2"],
      ["invalid-type", "/keys/0/y2"],
      ["invalid-type", "/keys/0/w2"],
      ["invalid-type", "/keys/0/h2"],
    ],
  },
  {
    name: "a second rectangle with no size or an offset that isn't finite",
    doc: { ...layout, keys: [{ x: 0, y: 0, x2: -Infinity, y2: NaN, w2: 0, h2: -1 }] },
    issues: [
      ["invalid-value", "/keys/0/x2"],
      ["invalid-value", "/keys/0/y2"],
      ["invalid-value", "/keys/0/w2"],
      ["invalid-value", "/keys/0/h2"],
    ],
  },
  {
    name: "a Key on no known Half",
    doc: {
      ...layout,
      keys: [
        { x: 0, y: 0, half: "middle" },
        { x: 1, y: 0, half: 1 },
      ],
    },
    issues: [
      ["invalid-value", "/keys/0/half"],
      ["invalid-type", "/keys/1/half"],
    ],
  },
  {
    name: "a split Layout with Keys on no Half",
    doc: {
      ...layout,
      keys: [
        { x: 0, y: 0 },
        { x: 1, y: 0, half: "left" },
        { x: 3, y: 0, half: "right" },
        { x: 4, y: 0 },
      ],
    },
    issues: [
      ["missing-field", "/keys/0/half"],
      ["missing-field", "/keys/3/half"],
    ],
  },
  {
    name: "a Line that isn't a number",
    doc: {
      ...layout,
      keys: [
        { x: 0, y: 0, line: "1" },
        { x: 1, y: 0, line: 0 },
      ],
    },
    issues: [["invalid-type", "/keys/0/line"]],
  },
  {
    name: "a Line that isn't whole, and one below 0",
    doc: {
      ...layout,
      keys: [
        { x: 0, y: 0, line: 1.5 },
        { x: 1, y: 0, line: -1 },
      ],
    },
    issues: [
      ["invalid-value", "/keys/0/line"],
      ["invalid-value", "/keys/1/line"],
    ],
  },
  {
    name: "a Half partly numbered, beside a Half with no Lines",
    doc: {
      ...layout,
      keys: [
        { x: 0, y: 0, half: "left" },
        { x: 1, y: 0, half: "left", line: 0 },
        { x: 3, y: 0, half: "right" },
        { x: 4, y: 0, half: "right" },
      ],
    },
    issues: [["missing-field", "/keys/0/line"]],
  },
  {
    name: "a one-piece Layout partly numbered",
    doc: {
      ...layout,
      keys: [
        { x: 0, y: 0 },
        { x: 1, y: 0, line: 0 },
        { x: 2, y: 0 },
      ],
    },
    issues: [
      ["missing-field", "/keys/0/line"],
      ["missing-field", "/keys/2/line"],
    ],
  },
  {
    name: "a Line read after one it sits a unit above",
    doc: {
      ...layout,
      keys: [
        { x: 0, y: 0, line: 1 },
        { x: 0, y: 1, line: 0 },
      ],
    },
    issues: [["lines-out-of-order", "/keys/0/line"]],
    valid: true,
  },
  {
    name: "two Keys of one Line standing in a column",
    doc: {
      ...layout,
      keys: [
        { x: 0, y: 0, line: 0 },
        { x: 0.2, y: 1, line: 0 },
      ],
    },
    issues: [["column-in-line", "/keys/1/line"]],
    valid: true,
  },
  {
    name: "a Key exactly 0.75 units from its row, where a new row starts",
    doc: {
      ...layout,
      keys: [
        { x: 0, y: 0 },
        { x: 1, y: 0.75 },
      ],
    },
    issues: [["reading-order-unsure", "/keys/1"]],
    valid: true,
  },
  {
    name: "a transparent Binding on the base Layer, in a list",
    doc: { ...keymap, layers: [{ id: "base", bindings: ["A", null] }] },
    issues: [["transparent-on-base", "/layers/0/bindings/1"]],
  },
  {
    name: "a transparent Binding on the base Layer, keyed",
    doc: { ...keymap, layers: [{ id: "base", bindings: { a: "A", b: null } }] },
    issues: [["transparent-on-base", "/layers/0/bindings/b"]],
  },
  {
    name: "a none Binding that isn't true",
    doc: { ...keymap, layers: [{ id: "base", bindings: ["A", { none: false }] }] },
    issues: [["invalid-value", "/layers/0/bindings/1/none"]],
  },
  {
    name: "a keyed Binding that isn't a Label, and an id needing escape",
    doc: { ...keymap, layers: [{ id: "base", bindings: { a: "A", "b/~": 2 } }] },
    issues: [["invalid-type", "/layers/0/bindings/b~1~0"]],
  },
  {
    name: "a hole in the keys",
    // oxlint-disable-next-line no-sparse-arrays -- the hole is the point
    doc: { ...layout, keys: [{ x: 0, y: 0 }, , { x: 2, y: 0 }] },
    issues: [["invalid-type", "/keys/1"]],
  },
  {
    name: "a hole in the bindings",
    // oxlint-disable-next-line no-sparse-arrays -- the hole is the point
    doc: { ...keymap, layers: [{ id: "base", bindings: ["A", , "C"] }] },
    issues: [["invalid-type", "/layers/0/bindings/1"]],
  },
  {
    name: "a Binding object with neither a tap nor a hold",
    doc: { ...keymap, layers: [{ id: "base", bindings: ["A", { name: "Bee", code: "KC_B" }] }] },
    issues: [["missing-field", "/layers/0/bindings/1/tap"]],
  },
  {
    name: "a tap, hold, name and code of the wrong types",
    doc: {
      ...keymap,
      layers: [{ id: "base", bindings: ["A", { tap: 2, hold: true, name: 3, code: 4 }] }],
    },
    issues: [
      ["invalid-type", "/layers/0/bindings/1/tap"],
      ["invalid-type", "/layers/0/bindings/1/hold"],
      ["invalid-type", "/layers/0/bindings/1/name"],
      ["invalid-type", "/layers/0/bindings/1/code"],
    ],
  },
  {
    name: "a Layer tap and a Layer hold missing their fields",
    doc: { ...keymap, layers: [{ id: "base", bindings: [{ tap: {} }, { hold: {} }] }] },
    issues: [
      ["missing-field", "/layers/0/bindings/0/tap/layer"],
      ["missing-field", "/layers/0/bindings/0/tap/mode"],
      ["missing-field", "/layers/0/bindings/1/hold/layer"],
    ],
  },
  {
    name: "a Layer tap with a bad Layer and mode",
    doc: {
      ...keymap,
      layers: [
        {
          id: "base",
          bindings: [
            { tap: { layer: 1, mode: "toggle" } },
            { tap: { layer: "my layer", mode: 2 }, hold: { layer: "" } },
          ],
        },
      ],
    },
    issues: [
      ["invalid-type", "/layers/0/bindings/0/tap/layer"],
      ["invalid-value", "/layers/0/bindings/1/tap/layer"],
      ["invalid-type", "/layers/0/bindings/1/tap/mode"],
      ["invalid-value", "/layers/0/bindings/1/hold/layer"],
    ],
  },
  {
    name: "Layer actions naming Layers the Keymap doesn't have",
    doc: {
      ...keymap,
      layers: [
        {
          id: "base",
          bindings: [{ tap: { layer: "nav", mode: "to" } }, { tap: "B", hold: { layer: "fn" } }],
        },
        { id: "fn", bindings: { b: { hold: { layer: "media" } } } },
      ],
    },
    issues: [
      ["unknown-layer", "/layers/0/bindings/0/tap/layer"],
      ["unknown-layer", "/layers/1/bindings/b/hold/layer"],
    ],
  },
  {
    name: "a none Binding that also does something",
    doc: {
      ...keymap,
      layers: [
        {
          id: "base",
          bindings: [
            "A",
            { none: true, tap: "B", hold: "Ctrl", role: "mod", name: "Bee", code: "KC_B" },
          ],
        },
      ],
    },
    issues: [
      ["conflicting-field", "/layers/0/bindings/1/tap"],
      ["conflicting-field", "/layers/0/bindings/1/hold"],
      ["conflicting-field", "/layers/0/bindings/1/role"],
      ["conflicting-field", "/layers/0/bindings/1/name"],
      ["conflicting-field", "/layers/0/bindings/1/code"],
    ],
  },
  {
    name: "Roles that aren't a list",
    doc: { ...keymap, roles: { mod: "Modifier" } },
    issues: [["invalid-type", "/roles"]],
  },
  {
    name: "a Role that isn't an object",
    doc: { ...keymap, roles: ["mod"] },
    issues: [["invalid-type", "/roles/0"]],
  },
  {
    name: "a Role without an id or a label",
    doc: { ...keymap, roles: [{ match: ["A"] }] },
    issues: [
      ["missing-field", "/roles/0/id"],
      ["missing-field", "/roles/0/label"],
    ],
  },
  {
    name: "a Role with a bad id, label and match",
    doc: { ...keymap, roles: [{ id: "my role", label: 1, match: "A" }] },
    issues: [
      ["invalid-value", "/roles/0/id"],
      ["invalid-type", "/roles/0/label"],
      ["invalid-type", "/roles/0/match"],
    ],
  },
  {
    name: "a Role with an empty label, and a match listing something other than a Label",
    doc: { ...keymap, roles: [{ id: "mod", label: "", match: ["A", 2] }] },
    issues: [
      ["invalid-value", "/roles/0/label"],
      ["invalid-type", "/roles/0/match/1"],
    ],
  },
  {
    name: "two Roles with one id",
    doc: {
      ...keymap,
      roles: [
        { id: "mod", label: "Modifier" },
        { id: "mod", label: "Mod" },
      ],
    },
    issues: [["duplicate-id", "/roles/1/id"]],
  },
  {
    name: "a Binding's role that isn't a string",
    doc: {
      ...keymap,
      roles: [{ id: "mod", label: "Modifier" }],
      layers: [{ id: "base", bindings: ["A", { tap: "B", role: 1 }] }],
    },
    issues: [["invalid-type", "/layers/0/bindings/1/role"]],
  },
  {
    name: "Bindings naming Roles the Keymap doesn't declare",
    doc: {
      ...keymap,
      roles: [{ id: "mod", label: "Modifier" }],
      layers: [
        {
          id: "base",
          bindings: [
            { tap: "A", role: "alpha" },
            { hold: "Ctrl", role: "mod" },
          ],
        },
        { id: "fn", bindings: { b: { tap: "F2", role: "fn" } } },
      ],
    },
    issues: [
      ["unknown-role", "/layers/0/bindings/0/role"],
      ["unknown-role", "/layers/1/bindings/b/role"],
    ],
  },
  {
    name: "a Binding naming a Role in a Keymap that declares none",
    doc: { ...keymap, layers: [{ id: "base", bindings: ["A", { tap: "B", role: "mod" }] }] },
    issues: [["unknown-role", "/layers/0/bindings/1/role"]],
  },
  {
    name: "a match that reaches no Binding",
    doc: {
      ...keymap,
      roles: [
        { id: "mod", label: "Modifier", match: ["Ctrl", "Shift"] },
        { id: "alpha", label: "Letter", match: ["A"] },
        { id: "nav", label: "Navigation", match: [] },
      ],
    },
    issues: [
      ["unused-match", "/roles/0/match"],
      ["unused-match", "/roles/2/match"],
    ],
    valid: true,
  },
  {
    name: "unknown fields on a Layout and its Keys, one needing escape",
    doc: {
      ...layout,
      $schema: "https://chavi.amorpheuz.dev/schema/v1/layout.json",
      colour: "red",
      keys: [
        { x: 0, y: 0, legend: "A", "a/b": 1 },
        { x: 1, y: 0 },
      ],
    },
    issues: [
      ["unknown-field", "/colour"],
      ["unknown-field", "/keys/0/legend"],
      ["unknown-field", "/keys/0/a~1b"],
    ],
    valid: true,
  },
  {
    name: "unknown fields on a Keymap, its Roles, Layers, Bindings and Layer actions",
    doc: {
      ...keymap,
      theme: "ink",
      roles: [{ id: "mod", label: "Modifier", colour: "red" }],
      layers: [
        {
          id: "base",
          hidden: false,
          bindings: [
            { tap: "A", tapTerm: 200 },
            { tap: { layer: "fn", mode: "toggle", count: 2 }, hold: { layer: "fn", delay: 1 } },
          ],
        },
        { id: "fn", bindings: { a: { none: true, reason: "unused" } } },
      ],
    },
    issues: [
      ["unknown-field", "/theme"],
      ["unknown-field", "/roles/0/colour"],
      ["unknown-field", "/layers/0/hidden"],
      ["unknown-field", "/layers/0/bindings/0/tapTerm"],
      ["unknown-field", "/layers/0/bindings/1/tap/count"],
      ["unknown-field", "/layers/0/bindings/1/hold/delay"],
      ["unknown-field", "/layers/1/bindings/a/reason"],
    ],
    valid: true,
  },
  {
    name: "a $schema that isn't a string",
    doc: { ...layout, $schema: 1 },
    issues: [["invalid-type", "/$schema"]],
  },
  {
    name: "a Layer action in a mode this package doesn't know",
    doc: {
      ...keymap,
      layers: [
        { id: "base", bindings: ["A", { tap: { layer: "fn", mode: "momentary" } }] },
        { id: "fn", bindings: ["F1", "F2"] },
      ],
    },
    issues: [["unknown-value", "/layers/0/bindings/1/tap/mode"]],
    valid: true,
  },
  {
    name: "Layers no Key reaches, one reaching only itself and one reached only from it",
    doc: {
      ...keymap,
      layers: [
        { id: "base", bindings: ["A", { tap: "B", hold: { layer: "nav" } }] },
        { id: "nav", bindings: [null, null] },
        {
          id: "fn",
          bindings: [
            { tap: { layer: "fn", mode: "toggle" } },
            { tap: { layer: "media", mode: "to" } },
          ],
        },
        { id: "media", bindings: [{ tap: { layer: "base", mode: "to" } }, null] },
      ],
    },
    issues: [
      ["unreachable-layer", "/layers/2"],
      ["unreachable-layer", "/layers/3"],
    ],
    valid: true,
  },
  {
    name: "two Layers with one id",
    doc: {
      ...keymap,
      layers: [
        { id: "base", bindings: ["A", "B"] },
        { id: "base", bindings: ["C", "D"] },
      ],
    },
    issues: [["duplicate-id", "/layers/1/id"]],
  },
];

export const badPairs: BadPair[] = [
  {
    name: "a Keymap for another Layout",
    layout,
    keymap: { ...keymap, layout: "other" },
    issues: [["layout-mismatch", "keymap#/layout"]],
  },
  {
    name: "a Layer with a Binding missing",
    layout,
    keymap: { ...keymap, layers: [{ id: "base", bindings: ["A"] }] },
    issues: [["binding-count-mismatch", "keymap#/layers/0/bindings"]],
  },
  {
    name: "a keyed Binding naming no Key",
    layout: {
      ...layout,
      keys: [
        { x: 0, y: 0, id: "a" },
        { x: 1, y: 0 },
      ],
    },
    keymap: {
      ...keymap,
      layers: [
        { id: "base", bindings: ["A", { tap: "B", hold: { layer: "fn" } }] },
        { id: "fn", bindings: { a: "F1", z: "F2" } },
      ],
    },
    issues: [["unknown-key", "keymap#/layers/1/bindings/z"]],
  },
  {
    name: "a keyed base Layer that leaves Keys out",
    layout: {
      ...layout,
      keys: [
        { x: 0, y: 0, id: "a" },
        { x: 1, y: 0 },
        { x: 2, y: 0, id: "c" },
      ],
    },
    keymap: { ...keymap, layers: [{ id: "base", bindings: { a: "A" } }] },
    issues: [["transparent-on-base", "keymap#/layers/0/bindings"]],
  },
  {
    name: "the Keymap passed as the Layout, and the reverse",
    layout: keymap,
    keymap: layout,
    issues: [
      ["wrong-kind", "layout#/kind"],
      ["wrong-kind", "keymap#/kind"],
    ],
  },
];

/**
 * A VIA definition and saved keymap that import with issues. Each issue is
 * written [code, path], the path naming the input file it points into.
 */
export interface BadImport {
  name: string;
  input: ViaInput;
  options?: ViaOptions;
  issues: [code: IssueCode, path: string][];
  /** True when every issue is a warning, so the board still imports. */
  imports?: true;
}

const definition = {
  name: "Pair",
  vendorId: "0x1234",
  productId: "0x0001",
  matrix: { rows: 1, cols: 2 },
  layouts: {
    labels: ["Wide"],
    keymap: [
      ["0,0", "0,1\n\n\n0,0"],
      [{ w: 2 }, "0,1\n\n\n0,1"],
    ],
  },
};
const saved = {
  name: "Pair",
  vendorProductId: 0x1234 * 65536 + 1,
  layers: [["KC_A", "KC_B"]],
};
const wide = { options: { Wide: true } };

export const badImports: BadImport[] = [
  {
    name: "layout options left unnamed",
    input: { definition, keymap: saved },
    issues: [["layout-options-defaulted", "/definition/layouts/labels"]],
    imports: true,
  },
  {
    name: "a layout option the definition lacks",
    input: { definition, keymap: saved },
    options: { options: { Narrow: true } },
    issues: [["unknown-layout-option", "/definition/layouts/labels"]],
  },
  {
    name: "a keycode chavi-viz can't name",
    input: { definition, keymap: { ...saved, layers: [["KC_A", "QK_HUH"]] } },
    options: wide,
    issues: [["unknown-keycode", "/keymap/layers/0/1"]],
    imports: true,
  },
  {
    name: "a Layer key with a modifier, which is dropped",
    input: { definition, keymap: { ...saved, layers: [["KC_A", "LM(0,MOD_LSFT)"]] } },
    options: wide,
    issues: [["layer-mod-dropped", "/keymap/layers/0/1"]],
    imports: true,
  },
  {
    name: "a key that sets the default Layer",
    input: { definition, keymap: { ...saved, layers: [["KC_A", "DF(0)"]] } },
    options: wide,
    issues: [["default-layer-unsupported", "/keymap/layers/0/1"]],
    imports: true,
  },
  {
    name: "a keymap saved from another board",
    input: { definition, keymap: { ...saved, vendorProductId: 1 } },
    options: wide,
    issues: [["keymap-board-mismatch", "/keymap/vendorProductId"]],
    imports: true,
  },
  {
    name: "a Layer that doesn't fit the matrix",
    input: { definition, keymap: { ...saved, layers: [["KC_A"]] } },
    options: wide,
    issues: [["keymap-matrix-mismatch", "/keymap/layers/0"]],
  },
  {
    name: "split rows whose Keys don't sit left of the rest",
    input: {
      definition: {
        ...definition,
        matrix: { rows: 2, cols: 1 },
        layouts: { keymap: [["1,0", "0,0"]] },
      },
      keymap: { ...saved, layers: [["KC_A", "KC_B"]] },
    },
    options: { split: true },
    issues: [["split-rows-overlap", "/definition/layouts/keymap/0/1"]],
  },
  {
    name: "a KLE row with rotation after its first Key",
    input: {
      definition: { ...definition, layouts: { keymap: [["0,0", { r: 15 }, "0,1"]] } },
      keymap: saved,
    },
    issues: [["invalid-kle-row", "/definition/layouts/keymap/0/1"]],
  },
  {
    name: "a re-import over a Binding whose code the firmware changed",
    input: { definition, keymap: { ...saved, layers: [["KC_A", "KC_C"]] } },
    options: {
      ...wide,
      previous: {
        keymap: {
          kind: "keymap",
          version: 1,
          id: "pair-keymap",
          layout: "pair",
          layers: [{ id: "layer-0", bindings: ["A", { tap: "Bee", code: "KC_B" }] }],
        },
      },
    },
    issues: [["binding-replaced", "/layers/0/bindings/1"]],
    imports: true,
  },
  {
    name: "a re-import that adds a Key to a Half the owner numbered",
    input: { definition, keymap: saved },
    options: {
      ...wide,
      previous: {
        layout: {
          kind: "layout",
          version: 1,
          id: "pair",
          keys: [
            { x: 0, y: 0, line: 0 },
            { x: 1, y: 0, line: 0 },
          ],
        },
      },
    },
    issues: [["lines-guessed", "/keys/1/line"]],
    imports: true,
  },
  {
    name: "a re-import where a layout option takes away a Key the owner named",
    input: { definition, keymap: saved },
    options: {
      ...wide,
      previous: {
        layout: {
          kind: "layout",
          version: 1,
          id: "pair",
          keys: [
            { x: 0, y: 0 },
            { x: 1, y: 0, id: "right" },
          ],
        },
      },
    },
    issues: [["key-unmatched", "/previous/layout/keys/1"]],
    imports: true,
  },
];

/**
 * A Vial definition and saved keymap that import with issues, written as
 * {@link BadImport} is.
 */
export interface BadVialImport {
  name: string;
  input: VialInput;
  options?: VialOptions;
  issues: [code: IssueCode, path: string][];
  /** True when every issue is a warning, so the board still imports. */
  imports?: true;
}

const vialSaved = {
  version: 1,
  uid: 1,
  layout: [[["KC_A", "KC_B"]]],
  encoder_layout: [[]],
  layout_options: 1,
  vial_protocol: 6,
  via_protocol: 9,
  tap_dance: [],
  combo: [],
  key_override: [],
};

export const badVialImports: BadVialImport[] = [
  {
    name: "a tap dance with a double tap",
    input: {
      definition,
      keymap: {
        ...vialSaved,
        layout: [[["KC_A", "TD(0)"]]],
        tap_dance: [["KC_A", "KC_NO", "KC_B", "KC_NO", 200]],
      },
    },
    issues: [["tap-dance-partial", "/keymap/layout/0/0/1"]],
    imports: true,
  },
  {
    name: "a combo",
    input: {
      definition,
      keymap: { ...vialSaved, combo: [["KC_A", "KC_B", "KC_NO", "KC_NO", "KC_C"]] },
    },
    issues: [["combos-ignored", "/keymap/combo"]],
    imports: true,
  },
  {
    name: "a key override",
    input: {
      definition,
      keymap: {
        ...vialSaved,
        key_override: [{ trigger: "KC_A", replacement: "KC_B", options: 0x87 }],
      },
    },
    issues: [["key-overrides-ignored", "/keymap/key_override"]],
    imports: true,
  },
  {
    name: "an encoder",
    input: { definition, keymap: { ...vialSaved, encoder_layout: [[["KC_VOLU", "KC_VOLD"]]] } },
    issues: [["encoders-ignored", "/keymap/encoder_layout"]],
    imports: true,
  },
  {
    name: "a saved keymap without its layout options",
    input: { definition, keymap: { ...vialSaved, layout_options: undefined } },
    issues: [["layout-options-defaulted", "/keymap/layout_options"]],
    imports: true,
  },
  {
    name: "a definition without a name",
    input: { definition: { ...definition, name: undefined }, keymap: vialSaved },
    issues: [["board-name-defaulted", "/definition/name"]],
    imports: true,
  },
  {
    name: "hex from an older vial_protocol",
    input: {
      definition,
      keymap: { ...vialSaved, vial_protocol: 5, layout: [[["KC_A", "0x5022"]]] },
    },
    issues: [["unknown-keycode", "/keymap/layout/0/0/1"]],
    imports: true,
  },
  {
    name: "a Layer that doesn't fit the matrix",
    input: { definition, keymap: { ...vialSaved, layout: [[["KC_A"]]] } },
    issues: [["keymap-matrix-mismatch", "/keymap/layout/0"]],
  },
];

/**
 * A QMK info and keymap.json that import with issues, written as
 * {@link BadImport} is.
 */
export interface BadQmkImport {
  name: string;
  input: QmkInput;
  options?: QmkOptions;
  issues: [code: IssueCode, path: string][];
  /** True when every issue is a warning, so the board still imports. */
  imports?: true;
}

const info = {
  keyboard_name: "Pair",
  layouts: {
    LAYOUT: {
      layout: [
        { matrix: [0, 0], x: 0, y: 0 },
        { matrix: [0, 1], x: 1, y: 0 },
      ],
    },
  },
};
const qmkKeymap = { keyboard: "pair", layout: "LAYOUT", layers: [["KC_A", "KC_B"]] };
/** The Pair's Layout as an owner keeps it, its Keys to be given. */
const keptPair = { kind: "layout", version: 1, id: "pair", name: "Pair" };

export const badQmkImports: BadQmkImport[] = [
  {
    name: "a layout the info lacks",
    input: { info, keymap: { ...qmkKeymap, layout: "LAYOUT_split" } },
    issues: [["unknown-layout", "/keymap/layout"]],
  },
  {
    name: "a Layer of a different length from the layout",
    input: { info, keymap: { ...qmkKeymap, layers: [["KC_A", "KC_B"], ["KC_A"]] } },
    issues: [["keymap-count-mismatch", "/keymap/layers/1"]],
  },
  {
    name: "a keymap.json without Layers, as beside a keymap.c",
    input: { info, keymap: { ...qmkKeymap, layers: undefined } },
    issues: [["missing-field", "/keymap/layers"]],
  },
  {
    name: "a keymap.json without its layout",
    input: { info, keymap: { ...qmkKeymap, layout: undefined } },
    issues: [["missing-field", "/keymap/layout"]],
  },
  {
    name: "a Key without its matrix position",
    input: {
      info: { ...info, layouts: { LAYOUT: { layout: [{ x: 0, y: 0 }] } } },
      keymap: qmkKeymap,
    },
    issues: [["missing-field", "/info/layouts/LAYOUT/layout/0/matrix"]],
  },
  {
    name: "a key that sets and saves the default Layer",
    input: { info, keymap: { ...qmkKeymap, layers: [["KC_A", "PDF(0)"]] } },
    issues: [["default-layer-unsupported", "/keymap/layers/0/1"]],
    imports: true,
  },
  {
    name: "a Layer named as in a keymap.c, which the file doesn't number",
    input: { info, keymap: { ...qmkKeymap, layers: [["KC_A", "MO(_NAV)"]] } },
    issues: [["unknown-keycode", "/keymap/layers/0/1"]],
    imports: true,
  },
  {
    name: "audio and MIDI codes, which chavi-viz gives no Labels",
    input: { info, keymap: { ...qmkKeymap, layers: [["AU_TOGG", "MI_C"]] } },
    issues: [
      ["unknown-keycode", "/keymap/layers/0/0"],
      ["unknown-keycode", "/keymap/layers/0/1"],
    ],
    imports: true,
  },
  {
    name: "a published file of several boards, none of them the one the keymap names",
    input: { info: { keyboards: { "pair/a": info, "pair/b": info } }, keymap: qmkKeymap },
    issues: [["unknown-keyboard", "/keymap/keyboard"]],
  },
  {
    name: "a keymap for another board than the published file's",
    input: { info: { keyboards: { "pair/a": info } }, keymap: qmkKeymap },
    issues: [["keymap-board-mismatch", "/keymap/keyboard"]],
    imports: true,
  },
  {
    name: "a keymap for another board than the info's keyboard_folder",
    input: { info: { ...info, keyboard_folder: "pair/a" }, keymap: qmkKeymap },
    issues: [["keymap-board-mismatch", "/keymap/keyboard"]],
    imports: true,
  },
  {
    name: "an info that says the board is split, its Keys all on the first half of its rows",
    input: {
      info: { ...info, matrix_size: { rows: 2, cols: 2 }, split: { enabled: true } },
      keymap: qmkKeymap,
    },
    issues: [["split-ignored", "/info/matrix_size/rows"]],
    imports: true,
  },
  {
    name: "a layout of two Keys drawn half over each other",
    input: {
      info: {
        ...info,
        layouts: {
          LAYOUT: {
            layout: [
              { matrix: [0, 0], x: 0, y: 0 },
              { matrix: [0, 1], x: 0.5, y: 0 },
            ],
          },
        },
      },
      keymap: qmkKeymap,
    },
    issues: [["keys-overlap", "/info/layouts/LAYOUT/layout"]],
    imports: true,
  },
  {
    name: "an encoder that sends something",
    input: { info, keymap: { ...qmkKeymap, encoders: [[{ ccw: "KC_VOLD", cw: "KC_VOLU" }]] } },
    issues: [["encoders-ignored", "/keymap/encoders"]],
    imports: true,
  },
  {
    name: "a re-import over an earlier Layout that lists the Keys in another order, as VIA can",
    input: { info, keymap: qmkKeymap },
    options: {
      previous: {
        layout: {
          kind: "layout",
          version: 1,
          id: "pair",
          name: "Pair",
          keys: [
            { x: 1, y: 0 },
            { x: 0, y: 0 },
          ],
        },
      },
    },
    issues: [["key-order-changed", "/previous/layout/keys/1"]],
  },
  {
    name: "a kept Layout with another Key count than the layout",
    input: { info, keymap: qmkKeymap },
    options: { keepLayout: { ...keptPair, keys: [{ x: 0, y: 0 }] } },
    issues: [["kept-layout-count-mismatch", "/keepLayout/keys"]],
  },
  {
    name: "a kept Layout that lists the Keys in another order, as VIA can",
    input: { info, keymap: qmkKeymap },
    options: {
      keepLayout: {
        ...keptPair,
        keys: [
          { x: 1, y: 0 },
          { x: 0, y: 0 },
        ],
      },
    },
    issues: [["key-order-changed", "/keepLayout/keys/0"]],
  },
  {
    name: "a kept Layout none of whose Keys sit where the layout's do",
    input: { info, keymap: qmkKeymap },
    options: {
      keepLayout: {
        ...keptPair,
        keys: [
          { x: 0, y: 0.5 },
          { x: 1, y: 0.5 },
        ],
      },
    },
    issues: [["kept-layout-unchecked", "/keepLayout/keys"]],
    imports: true,
  },
  {
    name: "a ZMK editor's keymap.json, its bindings as text",
    input: { info, keymap: { ...qmkKeymap, layers: [["&kp A", "&kp B"]] } },
    issues: [["invalid-value", "/keymap/layers/0/0"]],
  },
  {
    name: "a ZMK editor's keymap.json, its bindings as objects",
    input: {
      info,
      keymap: {
        ...qmkKeymap,
        layers: [
          [
            { value: "&kp", params: [{ value: "A", params: [] }] },
            { value: "&kp", params: [{ value: "B", params: [] }] },
          ],
        ],
      },
    },
    issues: [["invalid-value", "/keymap/layers/0/0"]],
  },
];

/** Every known-bad case, documents first, each with the issues it produces. */
export const badCases: readonly {
  name: string;
  issues: readonly (readonly [IssueCode, string])[];
}[] = [...badDocuments, ...badPairs, ...badImports, ...badVialImports, ...badQmkImports];
