// The Vial Importer: a board's vial.json and a layout saved from Vial (a
// .vil), to a Layout and a Keymap. Vial's reader turns the two files into a
// source board, and the shared stages do the rest.
import { isFields, type Fields } from "../fields.ts";
import { count, Issues } from "../issues.ts";
import type { SourceCode, SourceLayer, TapDance } from "./bindings.ts";
import { chooseOptions, type LayoutOptions } from "./build.ts";
import { customKeycodes, readDefinition } from "./definition.ts";
import type { ImportIds } from "./documents.ts";
import type { Matrix } from "./geometry.ts";
import { keycodes, type Labels } from "./keycodes.ts";
import { importBoard, type ImportResult, type SourceBoard } from "./pipeline.ts";
import { decodeVialHex } from "./vial-hex.ts";
import { vialPlacement } from "./vial-placement.ts";

export type { ImportIds } from "./documents.ts";
export type { LayoutOptions } from "./build.ts";
export type { KeyLabel, Labels } from "./keycodes.ts";
export type { ImportResult } from "./pipeline.ts";

/** The two files Vial works from, each parsed from JSON. */
export interface VialInput {
  /** The board's Vial definition, its `vial.json`. */
  definition: unknown;
  /** A layout saved from Vial's File menu, a `.vil`. */
  keymap: unknown;
}

/** How to import a Vial board. */
export interface VialOptions {
  /**
   * Layout options to fit in place of the ones the saved layout chose,
   * named by the definition's labels: a toggle by `true` or `false`, or by
   * a word git reads as one (`"yes"`, `"off"`, …); a list by the name of
   * its choice, as in `{ "Bottom Row": "2u Spacebars" }`. An option left out
   * keeps its saved choice.
   */
  options?: LayoutOptions;
  /** Ids for the Layout and Keymap in place of the ones made from the definition's name. */
  id?: ImportIds;
  /**
   * The owner's Labels by keycode, as the saved layout spells it, read
   * before chavi-viz's own, as in `{ "KC_LGUI": "⌘", "M0": "Sign off" }`.
   * One for a keycode reaches it inside other codes too, such as
   * `LGUI(KC_C)` or a mod-tap's hold; one for a whole code replaces what
   * its tap shows. Neither changes what a Binding does. `relabel` in
   * `chavi-viz/importers/shared` does the same to a Keymap already imported.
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
 * Imports a board from its Vial definition and a layout saved from Vial: a
 * Layout of the build the saved layout chose, with any options passed in
 * its place, and a Keymap of every Layer that does something or that a Key
 * turns on, with ids `layer-0`, `layer-1`, …. A tap dance shows its tap and
 * hold; combos, key overrides and encoders are left out, with a warning
 * each. It never throws; see {@link ImportResult}.
 */
export function importVial(input: VialInput, options: VialOptions = {}): ImportResult {
  // Callers in plain JavaScript can pass anything, and an import never
  // throws, so options that aren't objects are none.
  const { options: layoutOptions, id, labels, split } = isFields(options) ? options : {};
  const issues = new Issues();
  const read = readVial(
    input,
    isFields(layoutOptions) ? (layoutOptions as LayoutOptions) : undefined,
    issues,
  );
  return importBoard(read?.board, issues.list, {
    placement: vialPlacement,
    keycodes,
    ids: isFields(id) ? id : undefined,
    labels: isFields(labels) ? (labels as Labels) : undefined,
    split: split === true,
    tapDances: read?.tapDances,
  });
}

/** The vial_protocol whose keycode numbers chavi-viz can spell out from hex. */
const decodedProtocol = 6;

/**
 * Vial's reader: the source board of a definition and a saved layout, with
 * the saved tap dances, or undefined when either file can't be read.
 */
function readVial(
  input: VialInput,
  given: LayoutOptions | undefined,
  issues: Issues,
): { board: SourceBoard; tapDances: TapDance[] } | undefined {
  if (!isFields(input)) {
    issues.error("invalid-type", "", "Pass the two files as { definition, keymap }.");
    return undefined;
  }
  const definition = readDefinition(input.definition, "Vial", issues);
  if (!isFields(input.keymap)) {
    issues.error("invalid-type", "/keymap", "A layout saved from Vial must be an object.");
    return undefined;
  }
  const saved = input.keymap;
  const decode = saved.vial_protocol === decodedProtocol;
  const layers = readLayers(saved.layout, definition?.matrix, decode, issues);
  if (definition === undefined || layers === undefined) return undefined;

  const labelsAt = "/definition/layouts/labels";
  const { labels } = definition.layouts;
  const named = Object.keys(given ?? {});
  const savedOptions = readSavedOptions(labels, saved.layout_options, named, issues);
  const chosen = chooseOptions(labels, { ...savedOptions, ...given }, labelsAt);
  issues.list.push(...chosen.issues);
  warnIgnored(saved, issues);
  return {
    board: {
      name: definition.name,
      rows: definition.rows,
      rowsPath: "/definition/layouts/keymap",
      matrix: definition.matrix,
      choices: chosen.choices,
      layers,
      custom: customKeycodes(definition.fields.customKeycodes),
    },
    tapDances: readTapDances(saved.tap_dance, decode),
  };
}

/**
 * Each saved Layer's keycodes by matrix row and column, or undefined when
 * the layout can't be read. Vial saves each Layer as the whole matrix, a
 * list per row, so a Layer of any other shape doesn't fit the definition.
 * At vial_protocol 6 a code saved as hex is spelled out where it can be.
 */
function readLayers(
  layout: unknown,
  matrix: Matrix | undefined,
  decode: boolean,
  issues: Issues,
): SourceLayer[] | undefined {
  const at = "/keymap/layout";
  if (layout === undefined) {
    issues.error("missing-field", at, 'A layout saved from Vial needs its "layout".');
    return undefined;
  }
  if (!Array.isArray(layout)) {
    issues.error("invalid-type", at, 'A saved layout\'s "layout" must be a list of Layers.');
    return undefined;
  }
  if (layout.length === 0) {
    issues.error("empty-list", at, "A saved layout needs at least one Layer.");
    return undefined;
  }
  let readable = true;
  const read = layout.map((layer: unknown, place): SourceLayer => {
    const layerAt = `${at}/${place}`;
    if (!Array.isArray(layer)) {
      issues.error("invalid-type", layerAt, "Each saved Layer must be a list of matrix rows.");
      readable = false;
      return { codes: [] };
    }
    if (matrix === undefined) return { codes: [] };
    const { rows, cols } = matrix;
    if (layer.length !== rows || layer.some((row) => !Array.isArray(row) || row.length !== cols)) {
      issues.error(
        "keymap-matrix-mismatch",
        layerAt,
        `The Layer isn't ${count(rows, "row")} of ${count(cols, "keycode")}, as the definition's ${rows} × ${cols} matrix needs.`,
      );
      readable = false;
      return { codes: [] };
    }
    const codes = (layer as unknown[][]).map((row, r) =>
      row.map((code, c): SourceCode => ({
        code: spelled(code, decode),
        path: `${layerAt}/${r}/${c}`,
      })),
    );
    return { codes };
  });
  return readable && matrix !== undefined ? read : undefined;
}

/** A saved code, spelled out from hex when `decode` is set and it can be. */
const spelled = (code: unknown, decode: boolean): unknown =>
  decode && typeof code === "string" ? (decodeVialHex(code) ?? code) : code;

/**
 * The layout options a saved layout chose, named as a caller would name
 * them. Vial packs them into one number, the first option in its highest
 * bits: a toggle takes one bit, and a list as many as its last choice's
 * place needs. A list's choice it lacks is an error, unless the caller names
 * that option too. A saved layout with no choices, when the definition has
 * options and the caller names none, takes each first choice with a
 * `layout-options-defaulted` warning.
 */
function readSavedOptions(
  labels: unknown,
  saved: unknown,
  named: readonly string[],
  issues: Issues,
): LayoutOptions {
  const at = "/keymap/layout_options";
  if (!Array.isArray(labels) || labels.length === 0) return {};
  if (typeof saved !== "number" || !Number.isInteger(saved) || saved < 0) {
    if (named.length === 0) {
      issues.warning(
        "layout-options-defaulted",
        at,
        "The saved layout doesn't say which layout options are fitted, and none were named, so each takes its first choice.",
      );
    }
    return {};
  }
  const options: LayoutOptions = {};
  let rest = saved;
  for (const label of [...labels].reverse()) {
    if (typeof label === "string") {
      options[label] = rest % 2 === 1;
      rest = Math.floor(rest / 2);
      continue;
    }
    // A label that can't be read is chooseOptions' to report.
    if (!Array.isArray(label) || label.length < 2) continue;
    const [name, ...choices] = label as unknown[];
    if (typeof name !== "string" || !choices.every((choice) => typeof choice === "string")) {
      continue;
    }
    // As many bits as the last choice's place needs: none for one choice.
    const size = 2 ** (32 - Math.clz32(choices.length - 1));
    const choice = rest % size;
    rest = Math.floor(rest / size);
    if (choice < choices.length) {
      options[name] = choices[choice] as string;
    } else if (!named.includes(name)) {
      issues.error(
        "unknown-layout-option",
        at,
        `The saved layout chose ${JSON.stringify(name)}'s choice ${choice}, but it has only ${count(choices.length, "choice")}.`,
      );
    }
  }
  return options;
}

/**
 * The saved tap dances, `TD(n)` by n: the keycode each slot sends, spelled
 * out from hex as the Layers are. An entry that isn't a list of slots is
 * none.
 */
function readTapDances(list: unknown, decode: boolean): TapDance[] {
  if (!Array.isArray(list)) return [];
  return list.map((entry: unknown) => {
    const [tap, hold, doubleTap, tapHold] = Array.isArray(entry) ? entry : [];
    return {
      tap: spelled(tap, decode),
      hold: spelled(hold, decode),
      doubleTap: spelled(doubleTap, decode),
      tapHold: spelled(tapHold, decode),
    };
  });
}

/**
 * Warns once for each kind of thing a saved layout sets that chavi-viz
 * leaves out: combos, key overrides and encoders. Vial saves every slot
 * the firmware has, set or not, so only a slot with a keycode in it counts.
 */
function warnIgnored(saved: Fields, issues: Issues): void {
  const combos = Array.isArray(saved.combo) ? saved.combo : [];
  if (combos.some((combo) => Array.isArray(combo) && combo.some(sends))) {
    issues.warning(
      "combos-ignored",
      "/keymap/combo",
      "The saved layout sets combos, which chavi-viz doesn't show.",
    );
  }
  const overrides = Array.isArray(saved.key_override) ? saved.key_override : [];
  if (
    overrides.some((entry) => isFields(entry) && (sends(entry.trigger) || sends(entry.replacement)))
  ) {
    issues.warning(
      "key-overrides-ignored",
      "/keymap/key_override",
      "The saved layout sets key overrides, which chavi-viz doesn't show.",
    );
  }
  const encoders = Array.isArray(saved.encoder_layout) ? saved.encoder_layout : [];
  const encoded = encoders.some(
    (layer) =>
      Array.isArray(layer) &&
      layer.some((encoder) => Array.isArray(encoder) && encoder.some(sends)),
  );
  if (encoded) {
    issues.warning(
      "encoders-ignored",
      "/keymap/encoder_layout",
      "The saved layout sets encoders, which chavi-viz doesn't show.",
    );
  }
}

/** Whether a saved slot sends a keycode: set, and neither none nor transparent. */
const sends = (code: unknown): boolean =>
  typeof code === "string" &&
  !["", "KC_NO", "XXXXXXX", "KC_TRNS", "KC_TRANSPARENT", "_______"].includes(code);
