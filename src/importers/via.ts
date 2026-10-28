// The VIA Importer: a board's VIA definition and a keymap saved from VIA, to
// a Layout and a Keymap. VIA's reader turns the two files into a source
// board, and the shared stages do the rest.
import { isFields, type Fields } from "../fields.ts";
import { count, Issues } from "../issues.ts";
import type { SourceLayer } from "./bindings.ts";
import { chooseOptions, type LayoutOptions } from "./build.ts";
import type { ImportIds } from "./documents.ts";
import type { Matrix } from "./geometry.ts";
import { keycodes, type KeyLabel, type Labels } from "./keycodes.ts";
import { importBoard, type ImportResult, type SourceBoard } from "./pipeline.ts";
import { viaPlacement } from "./via-placement.ts";

export type { ImportIds } from "./documents.ts";
export type { LayoutOptions } from "./build.ts";
export type { KeyLabel, Labels } from "./keycodes.ts";
export type { ImportResult } from "./pipeline.ts";

/** The two files VIA works from, each parsed from JSON. */
export interface ViaInput {
  /** The board's VIA definition, such as one from the-via/keyboards. */
  definition: unknown;
  /** A keymap saved from VIA's Save + Load pane, a `.layout.json`. */
  keymap: unknown;
}

/** How to import a VIA board. */
export interface ViaOptions {
  /**
   * The layout options fitted, named by the definition's labels: a toggle
   * by `true` or `false`, or by a word git reads as one (`"yes"`, `"off"`,
   * …); a list by the name of its choice, as in `{ "ISO Enter": true,
   * "Bottom Row": "6.25U" }`. VIA doesn't save them, so each one left out
   * takes its first choice.
   */
  options?: LayoutOptions;
  /** Ids for the Layout and Keymap in place of the ones made from the definition's name. */
  id?: ImportIds;
  /**
   * The owner's Labels by keycode, as the saved keymap spells it, read
   * before chavi-viz's own, as in `{ "KC_LGUI": "⌘", "MACRO(0)": "Sign off" }`.
   * One for a keycode reaches it inside other codes too, such as
   * `LGUI(KC_C)` or a mod-tap's hold; one for a whole code replaces what
   * its tap shows. Neither changes what a Binding does: a Layer action
   * still reads as its Layer. `relabel` in `chavi-viz/importers/shared` does the same to a Keymap already imported.
   */
  labels?: Labels;
  /**
   * Splits the board into Halves by matrix row, as split firmware wires it:
   * the first half of the matrix's rows is the left Half, the rest the
   * right. The rows must also part the board, with every Key on the left
   * rows wholly left of every Key on the right rows once turned; otherwise
   * the import stops with a `split-rows-overlap` error. Without this a
   * board is one piece, as Halves are never guessed.
   */
  split?: boolean;
}

/**
 * Imports a board from its VIA definition and a keymap saved from VIA: a
 * Layout of the build the options choose, and a Keymap of every Layer that
 * does something or that a Key turns on, with ids `layer-0`, `layer-1`, ….
 * It never throws; see {@link ImportResult}.
 */
export function importVia(input: ViaInput, options: ViaOptions = {}): ImportResult {
  // Callers in plain JavaScript can pass anything, and an import never
  // throws, so options that aren't objects are none.
  const { options: layoutOptions, id, labels, split } = isFields(options) ? options : {};
  const issues = new Issues();
  const board = readVia(
    input,
    isFields(layoutOptions) ? (layoutOptions as LayoutOptions) : undefined,
    issues,
  );
  return importBoard(board, issues.list, {
    placement: viaPlacement,
    keycodes,
    ids: isFields(id) ? id : undefined,
    labels: isFields(labels) ? (labels as Labels) : undefined,
    split: split === true,
  });
}

/**
 * VIA's reader: the source board of a definition and a saved keymap, or
 * undefined when either can't be read.
 */
function readVia(
  input: ViaInput,
  options: LayoutOptions | undefined,
  issues: Issues,
): SourceBoard | undefined {
  if (!isFields(input)) {
    issues.error("invalid-type", "", "Pass the two files as { definition, keymap }.");
    return undefined;
  }
  const definition = readDefinition(input.definition, issues);
  const layers = readSavedKeymap(input.keymap, definition?.matrix, issues);
  if (definition === undefined || layers === undefined) return undefined;
  checkBoard(definition.fields, input.keymap as Fields, issues);

  const labelsAt = "/definition/layouts/labels";
  const { labels } = definition.layouts;
  const chosen = chooseOptions(labels, options, labelsAt);
  issues.list.push(...chosen.issues);
  if (Array.isArray(labels) && labels.length > 0 && Object.keys(options ?? {}).length === 0) {
    issues.warning(
      "layout-options-defaulted",
      labelsAt,
      "VIA doesn't save which layout options are fitted, and none were named, so each takes its first choice.",
    );
  }
  return {
    name: definition.name,
    rows: definition.rows,
    rowsPath: "/definition/layouts/keymap",
    matrix: definition.matrix,
    choices: chosen.choices,
    layers,
    custom: customKeycodes(definition.fields.customKeycodes),
  };
}

/**
 * The names a definition gives the board's own keycodes, `CUSTOM(n)` by n:
 * the short name VIA shows on a key, spoken as the full name, or the name
 * alone. An entry without a name names nothing, and a list that isn't one
 * names no keycode.
 */
function customKeycodes(list: unknown): (KeyLabel | undefined)[] {
  if (!Array.isArray(list)) return [];
  return list.map((entry: unknown) => {
    if (!isFields(entry) || typeof entry.name !== "string" || entry.name === "") return undefined;
    const { name, shortName } = entry;
    if (typeof shortName !== "string" || shortName === "" || shortName === name) {
      return { label: name };
    }
    return { label: shortName, name };
  });
}

/** What VIA's reader takes from a definition. */
interface Definition {
  fields: Fields;
  name: string;
  matrix: Matrix;
  layouts: Fields;
  rows: unknown;
}

/** The parts of a definition the stages need, or undefined when any is missing. */
function readDefinition(definition: unknown, issues: Issues): Definition | undefined {
  if (!isFields(definition)) {
    issues.error("invalid-type", "/definition", "A VIA definition must be an object.");
    return undefined;
  }
  const { name, matrix, layouts } = definition;
  if (name === undefined) {
    issues.error(
      "missing-field",
      "/definition/name",
      'A VIA definition needs the board\'s "name".',
    );
  } else if (typeof name !== "string") {
    issues.error(
      "invalid-type",
      "/definition/name",
      'A VIA definition\'s "name" must be a string.',
    );
  }
  let size: Matrix | undefined;
  if (matrix === undefined) {
    issues.error(
      "missing-field",
      "/definition/matrix",
      'A VIA definition needs its "matrix": { rows, cols }.',
    );
  } else if (!isFields(matrix)) {
    issues.error(
      "invalid-type",
      "/definition/matrix",
      'A VIA definition\'s "matrix" must be { rows, cols }.',
    );
  } else {
    const [rows, cols] = (["rows", "cols"] as const).map((field) => {
      const count = matrix[field];
      if (typeof count === "number" && Number.isInteger(count) && count > 0) return count;
      issues.error(
        count === undefined ? "missing-field" : "invalid-value",
        `/definition/matrix/${field}`,
        `A VIA definition's matrix needs its ${field} as a whole number from 1.`,
      );
      return undefined;
    });
    if (rows !== undefined && cols !== undefined) size = { rows, cols };
  }
  let rows: unknown;
  if (!isFields(layouts)) {
    issues.error(
      layouts === undefined ? "missing-field" : "invalid-type",
      "/definition/layouts",
      'A VIA definition needs "layouts": { keymap }, its keys as KLE rows.',
    );
  } else if (layouts.keymap === undefined) {
    issues.error(
      "missing-field",
      "/definition/layouts/keymap",
      'A VIA definition needs its keys as KLE rows in "layouts": { "keymap" }.',
    );
  } else {
    rows = layouts.keymap;
  }
  if (typeof name !== "string" || size === undefined || !isFields(layouts) || rows === undefined) {
    return undefined;
  }
  return { fields: definition, name, matrix: size, layouts, rows };
}

/**
 * Each saved Layer's keycodes by matrix row and column, or undefined when
 * the file can't be read. VIA saves each Layer as the whole matrix, row
 * after row, so a Layer of any other length doesn't fit the definition.
 */
function readSavedKeymap(
  keymap: unknown,
  matrix: Matrix | undefined,
  issues: Issues,
): SourceLayer[] | undefined {
  if (!isFields(keymap)) {
    issues.error("invalid-type", "/keymap", "A keymap saved from VIA must be an object.");
    return undefined;
  }
  const { layers } = keymap;
  if (layers === undefined) {
    issues.error("missing-field", "/keymap/layers", 'A keymap saved from VIA needs its "layers".');
    return undefined;
  }
  if (!Array.isArray(layers)) {
    issues.error(
      "invalid-type",
      "/keymap/layers",
      'A saved keymap\'s "layers" must be a list of Layers.',
    );
    return undefined;
  }
  if (layers.length === 0) {
    issues.error("empty-list", "/keymap/layers", "A saved keymap needs at least one Layer.");
    return undefined;
  }
  let readable = true;
  const read = layers.map((layer: unknown, place) => {
    const at = `/keymap/layers/${place}`;
    if (!Array.isArray(layer)) {
      issues.error("invalid-type", at, "Each saved Layer must be a list of keycodes.");
      readable = false;
      return { codes: [] };
    }
    if (matrix === undefined) return { codes: [] };
    const { rows, cols } = matrix;
    if (layer.length !== rows * cols) {
      issues.error(
        "keymap-matrix-mismatch",
        at,
        `The Layer holds ${count(layer.length, "keycode")}, but the definition's ${rows} × ${cols} matrix needs ${rows * cols}.`,
      );
      readable = false;
    }
    const codes = Array.from({ length: rows }, (_, row) =>
      Array.from({ length: cols }, (_, col) => {
        const index = row * cols + col;
        return { code: layer[index] as unknown, path: `${at}/${index}` };
      }),
    );
    return { codes };
  });
  return readable && matrix !== undefined ? read : undefined;
}

/**
 * Warns when the keymap was saved from a board with other USB ids. VIA
 * saves them as one number: the vendor id times 65536, plus the product id.
 */
function checkBoard(definition: Fields, keymap: Fields, issues: Issues): void {
  const saved = keymap.vendorProductId;
  const { vendorId, productId } = definition;
  if (typeof saved !== "number" || typeof vendorId !== "string" || typeof productId !== "string") {
    return;
  }
  const expected = Number.parseInt(vendorId, 16) * 65536 + Number.parseInt(productId, 16);
  if (Number.isNaN(expected) || saved === expected) return;
  issues.warning(
    "keymap-board-mismatch",
    "/keymap/vendorProductId",
    `The keymap was saved from a board with other USB ids than the definition's ${vendorId}:${productId}; check that the two files go together.`,
  );
}
