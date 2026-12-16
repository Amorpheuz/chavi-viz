// The QMK Importer: a board's QMK info and a keymap.json, to a Layout and a
// Keymap. QMK's reader places the layout's Keys itself, lays each Layer's
// keycodes out by matrix position and reads Lines from the layout's order,
// and the shared stages do the rest.
import { isFields, type Fields } from "../fields.ts";
import { count, Issues, pointerToken } from "../issues.ts";
import { sends, type SourceCode, type SourceLayer } from "./bindings.ts";
import { outlineBox, type BuiltKey } from "./build.ts";
import { keycodes, type KeycodeTable, type KeyLabel, type Labels } from "./keycodes.ts";
import { layoutOrderLines } from "./layout-lines.ts";
import {
  importBoard,
  type ImporterOptions,
  type ImportResult,
  type PlacedBoard,
} from "./pipeline.ts";
import { drawQmkKeys } from "./qmk-geometry.ts";
import { zmkBinding, zmkReason } from "./zmk.ts";

export type { ImportIds } from "./documents.ts";
export type { KeyLabel, Labels } from "./keycodes.ts";
export type { ImporterOptions, ImportResult } from "./pipeline.ts";

/** The two files QMK works from, each parsed from JSON. */
export interface QmkInput {
  /** The board's info: what `qmk info -kb <keyboard> -f json` prints, or QMK's published `info.json`. */
  info: unknown;
  /** The user's `keymap.json`, as QMK Configurator downloads it or `qmk c2json` writes it. */
  keymap: unknown;
}

/** How to import a QMK board. */
export interface QmkOptions extends ImporterOptions {
  /**
   * The owner's Labels by keycode, as the keymap spells it, read before
   * chavi-viz's own, as in `{ "KC_LGUI": "⌘" }`. One for a keycode
   * reaches it inside other codes too, such as `LGUI(KC_C)` or a mod-tap's
   * hold; one for a whole code replaces what its tap shows. Neither
   * changes what a Binding does.
   */
  labels?: Labels;
  /**
   * Splits the board into Halves by matrix row, as for VIA. A board whose
   * info says `split.enabled` is split when this is left out, as its
   * firmware declares its Halves; if its rows don't part it, it stays one
   * piece with a `split-ignored` warning. `false` keeps any board one piece.
   */
  split?: boolean;
  /**
   * A Layout to keep in place of the one the info gives, in any format
   * version, as an owner keeps one whose Keys they turned or moved by hand,
   * since QMK lists nearly every turned Key flat. It is upgraded to the
   * newest version and is otherwise the result's Layout unchanged: its id,
   * Keys, positions, Halves and Lines. The Keymap is imported fresh, names
   * its id, and gives its k-th Key the keymap's k-th keycode, as a QMK
   * import lists its Keys in the layout's `LAYOUT` order. So it must list
   * the layout's Keys in that order: a different Key count is a
   * `kept-layout-count-mismatch` error, and Keys whose `x`, `y`, size and
   * turn match this layout's but out of order, as in a VIA import, are a
   * `key-order-changed` error. Where fewer than half its Keys match one of
   * this layout's, the order can't be checked, with a
   * `kept-layout-unchecked` warning. `previous.keymap`'s edits carry over
   * Key by Key in that order, so an edit on a turned Key is kept. With it,
   * `previous.layout`, `split` and `id.layout` are ignored; `id.keymap`
   * still names the Keymap. Its issues have paths starting `/keepLayout`.
   */
  keepLayout?: unknown;
}

/**
 * Imports a board from its QMK info and a keymap.json: a Layout of the
 * layout the keymap names, its Keys in that layout's order, each Half read
 * Line by Line in that order where the order checks out, and a Keymap of
 * every Layer that does something or that a Key turns on, with ids
 * `layer-0`, `layer-1`, …. With `previous`, its Layout must list the Keys
 * it shares with this one by shape in this layout's order, as an earlier
 * QMK import does and a VIA import often doesn't; otherwise the import
 * stops with `key-order-changed`. With `keepLayout`, the result's Layout
 * is that one, checked against this layout's in the same way; see
 * {@link QmkOptions.keepLayout}. It never throws; see {@link ImportResult}.
 */
export function importQmk(input: QmkInput, options: QmkOptions = {}): ImportResult {
  // Callers in plain JavaScript can pass anything, and an import never
  // throws, so options that aren't objects are none.
  const { id, labels, split, previous, keepLayout } = isFields(options) ? options : {};
  const issues = new Issues();
  const board = readQmk(input, issues);
  return importBoard(board, issues.list, {
    keycodes,
    ids: isFields(id) ? id : undefined,
    labels: isFields(labels) ? (labels as Labels) : undefined,
    split: typeof split === "boolean" ? split : undefined,
    previous: isFields(previous) ? previous : undefined,
    checkOrder: true,
    keepLayout,
  });
}

/**
 * QMK's reader: the source board of an info and a keymap, or undefined when
 * either can't be read.
 */
function readQmk(input: QmkInput, issues: Issues): PlacedBoard | undefined {
  if (!isFields(input)) {
    issues.error("invalid-type", "", "Pass the two files as { info, keymap }.");
    return undefined;
  }
  // A ZMK editor's keymap.json would otherwise read as a board of
  // unknown keycodes, so it is told apart before anything else.
  const zmk = zmkBinding(input.keymap);
  if (zmk !== undefined) {
    issues.error(
      "invalid-value",
      `/keymap${zmk.path}`,
      `This keymap.json is ZMK's, not QMK's: ${zmkReason(zmk.binding)}`,
    );
    return undefined;
  }
  const keyboard = keyboardOf(input.keymap);
  const board = unwrap(input.info, keyboard, issues);
  const keymap = readKeymap(input.keymap, issues);
  if (board === undefined || keymap === undefined) return undefined;
  const { info, at, folder } = board;
  checkBoard(folder, keyboard, issues);
  warnEncoders(keymap.fields.encoders, issues);
  const name = boardName(info, at, keymap.fields, issues);
  const layout = findLayout(info, at, keymap.layout, issues);
  if (layout === undefined) return undefined;
  const listed = readKeys(layout.keys, layout.at, issues);
  if (listed === undefined || name === undefined) return undefined;
  const drawn = drawQmkKeys(listed);
  warnOverlaps(drawn, listed, layout.at, issues);
  const keys = toOrigin(drawn.keys);
  const layers = layOut(keymap.layers, keys, issues);
  if (layers === undefined) return undefined;
  const splitDeclared = isFields(info.split) && info.split.enabled === true;
  const { rows, rowsPath } = readRows(info, at, splitDeclared);
  const declared = declaredKeycodes(keymap.fields.keycodes);
  return {
    name,
    keys,
    matrix: { rows },
    matrixRowsPath: rowsPath,
    layers,
    declared,
    splitDeclared,
    lines: layoutOrderLines,
  };
}

/**
 * The keycodes a keymap.json declares in its `keycodes`, each entry a
 * `key`, with an optional `label` and `aliases` as QMK's keymap schema has
 * them: each shows its `label`, else its `key`, under the key and each
 * alias. An entry that can't be read is left out, so its code stays unknown.
 */
function declaredKeycodes(declared: unknown): KeycodeTable {
  const table = new Map<string, KeyLabel>();
  if (!Array.isArray(declared)) return table;
  for (const entry of declared) {
    if (!isFields(entry) || typeof entry.key !== "string") continue;
    const shown = { label: typeof entry.label === "string" ? entry.label : entry.key };
    const aliases = Array.isArray(entry.aliases) ? entry.aliases : [];
    for (const spelling of [entry.key, ...aliases]) {
      if (typeof spelling === "string") table.set(spelling, shown);
    }
  }
  return table;
}

/**
 * The board a keymap.json names in its `keyboard`, as QMK's folder name,
 * when it names one: blank text names none, as for the board's name.
 */
const keyboardOf = (keymap: unknown): string | undefined =>
  isFields(keymap) && typeof keymap.keyboard === "string" && keymap.keyboard.trim() !== ""
    ? keymap.keyboard
    : undefined;

/**
 * The board an info describes, and a JSON Pointer to it: the info itself,
 * as `qmk info` prints it, or a board in QMK's published file, which wraps
 * boards as `{ keyboards: { "<name>": … } }`. A file of one board gives
 * that board, and one of several the board the keymap names. With it comes
 * the board's QMK folder, when the info says it: the name in the wrapper,
 * else its `keyboard_folder`, which `qmk info` leaves out. Undefined when
 * there is no such board.
 */
function unwrap(
  info: unknown,
  named: string | undefined,
  issues: Issues,
): { info: Fields; at: string; folder: string | undefined } | undefined {
  if (!isFields(info)) {
    issues.error("invalid-type", "/info", "A board's QMK info must be an object.");
    return undefined;
  }
  const { keyboards } = info;
  if (!isFields(keyboards)) {
    const folder = typeof info.keyboard_folder === "string" ? info.keyboard_folder : undefined;
    return { info, at: "/info", folder };
  }
  const names = Object.keys(keyboards);
  if (names.length === 0) {
    issues.error("empty-list", "/info/keyboards", "QMK's published info file holds no boards.");
    return undefined;
  }
  const name =
    names.length === 1
      ? names[0]!
      : named !== undefined && Object.hasOwn(keyboards, named)
        ? named
        : undefined;
  if (name === undefined) {
    const held = names.map((board) => JSON.stringify(board)).join(", ");
    issues.error(
      "unknown-keyboard",
      "/keymap/keyboard",
      named === undefined
        ? `The keymap names no "keyboard", and QMK's published info file holds ${held}; name the board the keymap is for.`
        : `QMK's published info file has no board ${JSON.stringify(named)}; it holds ${held}. The board may have been renamed, as QMK still takes some boards by their old names: name it as the file does.`,
    );
    return undefined;
  }
  const board = keyboards[name];
  const at = `/info/keyboards/${pointerToken(name)}`;
  if (!isFields(board)) {
    issues.error("invalid-type", at, "A board in QMK's published info file must be an object.");
    return undefined;
  }
  return { info: board, at, folder: name };
}

/**
 * Warns when the keymap names another board than the info's folder. Neither
 * file gives QMK's list of old names, so an old name can't be told from a
 * wrong one; `keyboard_name` is a name for people, and isn't compared.
 */
function checkBoard(
  folder: string | undefined,
  keyboard: string | undefined,
  issues: Issues,
): void {
  if (folder === undefined || keyboard === undefined || folder === keyboard) return;
  issues.warning(
    "keymap-board-mismatch",
    "/keymap/keyboard",
    `The keymap is for ${JSON.stringify(keyboard)}, but the info is for ${JSON.stringify(folder)}; check that the two files go together. The board may have been renamed, as QMK still takes some boards by their old names.`,
  );
}

/**
 * Warns once when a keymap.json's `encoders` send something, which
 * chavi-viz doesn't show. QMK's keymap schema lists them per Layer, each
 * encoder `{ ccw, cw }`; a slot that is transparent or none sends nothing.
 */
function warnEncoders(encoders: unknown, issues: Issues): void {
  const layers = Array.isArray(encoders) ? encoders : [];
  const encoded = layers.some(
    (layer) =>
      Array.isArray(layer) &&
      layer.some((encoder) => isFields(encoder) && (sends(encoder.ccw) || sends(encoder.cw))),
  );
  if (encoded) {
    issues.warning(
      "encoders-ignored",
      "/keymap/encoders",
      "The keymap sets encoders, which chavi-viz doesn't show.",
    );
  }
}

/** A keymap.json's fields, the layout it names and its Layers, or undefined when it can't be read. */
function readKeymap(
  keymap: unknown,
  issues: Issues,
): { fields: Fields; layout: string; layers: unknown[][] } | undefined {
  if (!isFields(keymap)) {
    issues.error("invalid-type", "/keymap", "A QMK keymap.json must be an object.");
    return undefined;
  }
  const { layout, layers } = keymap;
  let readable = true;
  if (layout === undefined) {
    issues.error(
      "missing-field",
      "/keymap/layout",
      'A keymap.json needs its "layout": the name of the LAYOUT macro its Layers fill.',
    );
    readable = false;
  } else if (typeof layout !== "string") {
    issues.error("invalid-type", "/keymap/layout", 'A keymap.json\'s "layout" must be a name.');
    readable = false;
  }
  if (layers === undefined) {
    issues.error(
      "missing-field",
      "/keymap/layers",
      'A keymap.json needs its "layers". One beside a keymap.c holds only settings; run `qmk c2json` on the keymap.c to get one with its Layers.',
    );
    return undefined;
  }
  if (!Array.isArray(layers)) {
    issues.error(
      "invalid-type",
      "/keymap/layers",
      'A keymap.json\'s "layers" must be a list of Layers.',
    );
    return undefined;
  }
  if (layers.length === 0) {
    issues.error("empty-list", "/keymap/layers", "A keymap.json needs at least one Layer.");
    return undefined;
  }
  layers.forEach((layer: unknown, place) => {
    if (Array.isArray(layer)) return;
    issues.error(
      "invalid-type",
      `/keymap/layers/${place}`,
      "Each Layer must be a list of keycodes.",
    );
    readable = false;
  });
  return readable
    ? { fields: keymap, layout: layout as string, layers: layers as unknown[][] }
    : undefined;
}

/**
 * The board's name: the info's `keyboard_name`, or the keymap's `keyboard`
 * when the info has none. Undefined when neither file names it.
 */
function boardName(info: Fields, at: string, keymap: Fields, issues: Issues): string | undefined {
  for (const name of [info.keyboard_name, keymap.keyboard]) {
    if (typeof name === "string" && name.trim() !== "") return name;
  }
  issues.error(
    "missing-field",
    `${at}/keyboard_name`,
    'The board needs a name: the info\'s "keyboard_name", or the keymap\'s "keyboard".',
  );
  return undefined;
}

/**
 * The Keys of the layout a keymap names, and a JSON Pointer to them: the
 * layout of that name, or the one an alias of that name in
 * `layout_aliases` stands for. Undefined when the info has no such layout.
 */
function findLayout(
  info: Fields,
  at: string,
  named: string,
  issues: Issues,
): { keys: unknown[]; at: string } | undefined {
  const { layouts } = info;
  if (!isFields(layouts)) {
    if (layouts === undefined) {
      issues.error("missing-field", `${at}/layouts`, 'A board\'s QMK info needs its "layouts".');
    } else {
      issues.error(
        "invalid-type",
        `${at}/layouts`,
        'A board\'s "layouts" must be an object of layouts by name.',
      );
    }
    return undefined;
  }
  const aliases = isFields(info.layout_aliases) ? info.layout_aliases : {};
  const alias = aliases[named];
  const name = !Object.hasOwn(layouts, named) && typeof alias === "string" ? alias : named;
  if (!Object.hasOwn(layouts, name)) {
    const known = Object.keys(layouts)
      .map((known) => JSON.stringify(known))
      .join(", ");
    issues.error(
      "unknown-layout",
      "/keymap/layout",
      `The info has no layout ${JSON.stringify(named)}${known === "" ? "" : `; it has ${known}`}.`,
    );
    return undefined;
  }
  const layoutAt = `${at}/layouts/${pointerToken(name)}/layout`;
  const layout = layouts[name];
  const keys = isFields(layout) ? layout.layout : undefined;
  if (!Array.isArray(keys)) {
    issues.error("invalid-type", layoutAt, 'A layout\'s "layout" must be a list of Keys.');
    return undefined;
  }
  if (keys.length === 0) {
    issues.error("empty-list", layoutAt, "A layout needs at least one Key.");
    return undefined;
  }
  return { keys, at: layoutAt };
}

/**
 * The Keys of a layout, placed as QMK lists them, or undefined when one
 * can't be read. Each needs its matrix position, `[row, col]`, which no
 * other Key has, and its `x` and `y`; `w` and `h` are 1, and `r`, `rx`
 * and `ry` 0, when left out. A Key given `r` with neither `rx` nor `ry` is
 * unturned.
 */
function readKeys(listed: unknown[], at: string, issues: Issues): BuiltKey[] | undefined {
  const keys: BuiltKey[] = [];
  const wired = new Set<string>();
  let readable = true;
  listed.forEach((key, k) => {
    const read = readKey(key, `${at}/${k}`, issues);
    if (read === undefined) {
      readable = false;
      return;
    }
    const position = `${read.row},${read.col}`;
    if (wired.has(position)) {
      issues.error(
        "invalid-value",
        `${read.path}/matrix`,
        `Another Key of the layout is wired to ${position} already.`,
      );
      readable = false;
    }
    wired.add(position);
    keys.push(read);
  });
  return readable ? keys : undefined;
}

/** The fields of a QMK Key that place it, each a number. */
const placeFields = ["x", "y", "w", "h", "r", "rx", "ry"] as const;

/** One Key of a layout, or undefined when it can't be read. */
function readKey(key: unknown, at: string, issues: Issues): BuiltKey | undefined {
  if (!isFields(key)) {
    issues.error("invalid-type", at, "A layout's Key must be an object.");
    return undefined;
  }
  let readable = true;
  const { matrix } = key;
  if (matrix === undefined) {
    issues.error(
      "missing-field",
      `${at}/matrix`,
      'A Key needs its "matrix": the [row, column] its switch is wired to.',
    );
    readable = false;
  } else if (!Array.isArray(matrix) || matrix.length !== 2 || !matrix.every(isIndex)) {
    issues.error(
      "invalid-value",
      `${at}/matrix`,
      `A Key's "matrix" must be its [row, column], two whole numbers from 0, not ${JSON.stringify(matrix)}.`,
    );
    readable = false;
  }
  const place: Partial<Record<(typeof placeFields)[number], number>> = {};
  for (const field of placeFields) {
    const value = key[field];
    if (value === undefined) {
      if (field !== "x" && field !== "y") continue;
      issues.error("missing-field", `${at}/${field}`, `A Key needs its "${field}".`);
      readable = false;
    } else if (typeof value !== "number" || !Number.isFinite(value)) {
      issues.error("invalid-type", `${at}/${field}`, `A Key's "${field}" must be a number.`);
      readable = false;
    } else if ((field === "w" || field === "h") && value <= 0) {
      issues.error(
        "invalid-value",
        `${at}/${field}`,
        `A Key's "${field}" must be above 0, not ${value}.`,
      );
      readable = false;
    } else {
      place[field] = value;
    }
  }
  if (!readable) return undefined;
  const [row, col] = matrix as [number, number];
  const { x = 0, y = 0, w = 1, h = 1, rx = 0, ry = 0 } = place;
  // QMK doesn't say what point `r` alone turns about, so such a Key lies flat.
  const r = place.rx === undefined && place.ry === undefined ? 0 : (place.r ?? 0);
  return { x, y, w, h, x2: 0, y2: 0, w2: w, h2: h, r, rx, ry, row, col, path: at };
}

/**
 * Warns once, at the layout's Key list, when QMK lists Keys over each
 * other, naming each by its place in the layout and its matrix position,
 * or when the layout was too large to measure every pair or to check every
 * ISO Enter's space, which leaves ISO Enters plain. The Importer doesn't
 * guess which Keys are fitted.
 */
function warnOverlaps(
  drawn: { overlapping: readonly number[]; measured: boolean; checked: boolean },
  keys: readonly BuiltKey[],
  at: string,
  issues: Issues,
): void {
  const { overlapping, measured, checked } = drawn;
  const plain = "ISO Enters are left as QMK lists them";
  const unmeasured = (others: string) =>
    `The layout has too many Keys to measure every pair, so ${others}, and ${plain}.`;
  const unchecked = `The layout has too many Keys to check each ISO Enter's space, so ${plain}.`;
  if (overlapping.length === 0) {
    if (!measured)
      issues.warning("keys-overlap", at, unmeasured("some may be drawn over each other"));
    else if (!checked) issues.warning("keys-overlap", at, unchecked);
    return;
  }
  const named = overlapping.map((k) => `${k} (matrix ${keys[k]!.row},${keys[k]!.col})`);
  const last = named.pop()!;
  const listed = named.length === 0 ? last : `${named.join(", ")} and ${last}`;
  const after = !measured
    ? ` ${unmeasured("others may overlap too")}`
    : !checked
      ? ` ${unchecked}`
      : "";
  issues.warning(
    "keys-overlap",
    at,
    `The layout draws Keys over each other: ${listed}, counting from 0 in its order. Each is imported as listed, as the info doesn't say which are fitted.${after}`,
  );
}

/** A whole number from 0. */
const isIndex = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0;

/**
 * Each Layer's keycodes by matrix row and column, each keeping the path it
 * came from: a keymap.json lists them in the layout's Key order. A Layer
 * saved as `[]`, as Configurator saves an unused one, is all transparent and
 * keeps its place, so the Layers after it keep their numbers. Undefined
 * when any other Layer holds more or fewer keycodes than the layout has Keys.
 */
function layOut(
  layers: readonly unknown[][],
  keys: readonly BuiltKey[],
  issues: Issues,
): SourceLayer[] | undefined {
  let readable = true;
  const laid = layers.map((layer, place) => {
    const at = `/keymap/layers/${place}`;
    const unused = layer.length === 0;
    if (!unused && layer.length !== keys.length) {
      issues.error(
        "keymap-count-mismatch",
        at,
        `The Layer holds ${count(layer.length, "keycode")}, but the layout has ${count(keys.length, "Key")}.`,
      );
      readable = false;
    }
    const codes: SourceCode[][] = [];
    keys.forEach(({ row, col }, k) => {
      (codes[row] ??= [])[col] = unused
        ? { code: "KC_TRNS", path: at }
        : { code: layer[k], path: `${at}/${k}` };
    });
    return { codes };
  });
  return readable ? laid : undefined;
}

/**
 * The Keys moved so that the top-left corner of the board's outline, once
 * turned and with each ISO Enter's second rectangle, is at the origin.
 */
function toOrigin(keys: readonly BuiltKey[]): BuiltKey[] {
  const boxes = keys.map(outlineBox);
  // A loop, not Math.min(...): spreading a long layout into one call overflows the stack.
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  for (const box of boxes) {
    left = Math.min(left, box.left);
    top = Math.min(top, box.top);
  }
  return keys.map((key) => ({
    ...key,
    x: key.x - left,
    y: key.y - top,
    rx: key.rx - left,
    ry: key.ry - top,
  }));
}

/**
 * The matrix's row count, and a JSON Pointer to where it comes from: the
 * info's `matrix_size`, which QMK's published file always gives. `qmk info`
 * leaves that out when the board lists its `matrix_pins`, so then the count
 * is made as QMK makes it (`_matrix_size` in `lib/python/qmk/info.py`): the
 * length of `matrix_pins.direct`, or of `matrix_pins.rows` beside `cols`,
 * doubled on a board whose info says `split.enabled`, as one side's pins
 * scan half the rows. Undefined when the info gives neither.
 */
function readRows(
  info: Fields,
  at: string,
  split: boolean,
): { rows: number | undefined; rowsPath: string } {
  const size = isFields(info.matrix_size) ? info.matrix_size : {};
  if (isCount(size.rows)) return { rows: size.rows, rowsPath: `${at}/matrix_size/rows` };
  const pins = isFields(info.matrix_pins) ? info.matrix_pins : {};
  const counted = Array.isArray(pins.direct)
    ? { pins: pins.direct, field: "direct" }
    : Array.isArray(pins.rows) && Array.isArray(pins.cols)
      ? { pins: pins.rows, field: "rows" }
      : undefined;
  if (counted === undefined || counted.pins.length === 0) {
    return { rows: undefined, rowsPath: `${at}/matrix_size` };
  }
  return {
    rows: counted.pins.length * (split ? 2 : 1),
    rowsPath: `${at}/matrix_pins/${counted.field}`,
  };
}

/** A whole number above 0. */
const isCount = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) > 0;
