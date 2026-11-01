// The stages every Importer shares, run over the source board a reader
// makes of its files: Geometry, Build, Halves when asked, Bindings, Prune,
// then writing the documents and Validate.
import type { Issue } from "../issues.ts";
import type { KeymapInput, LayoutInput } from "../types.ts";
import { layerId, readBindings, type SourceLayer, type TapDance } from "./bindings.ts";
import { buildKeys, type PlacementRule } from "./build.ts";
import { validateDocuments, writeDocuments, type ImportIds } from "./documents.ts";
import { readGeometry, type Matrix } from "./geometry.ts";
import { splitHalves } from "./halves.ts";
import type { KeycodeTable, KeyLabel, Labels } from "./keycodes.ts";
import { prune } from "./prune.ts";

/**
 * What a reader makes of a firmware's files: the board's name, its KLE rows,
 * its matrix, the choice for each layout option group, each saved Layer's
 * keycodes, the names it gives its own keycodes, and its tap dances.
 */
export interface SourceBoard {
  name: string;
  /** The definition's KLE rows, as written. */
  rows: unknown;
  /** A JSON Pointer to the KLE rows in the input. */
  rowsPath: string;
  matrix: Matrix;
  /** The choice for each layout option group fitted; a group left out isn't fitted. */
  choices: ReadonlyMap<number, number>;
  layers: readonly SourceLayer[];
  /** The definition's names for its custom keycodes, by number; one it doesn't name is undefined. */
  custom?: readonly (KeyLabel | undefined)[];
  /** Vial's tap dances, `TD(n)` by n, as the saved keymap holds them. */
  tapDances?: readonly TapDance[];
}

/** The options every Importer takes, beside its layout options and Labels. */
export interface ImporterOptions {
  /** Ids for the Layout and Keymap in place of the ones made from the definition's name. */
  id?: ImportIds;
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

/** What one Importer brings to the shared stages, and the caller's ids. */
export interface ImporterRules {
  /** The app's rule for moving a chosen option's Keys into place. */
  placement: PlacementRule;
  /** The firmware's keycodes, by the spelling its files use. */
  keycodes: KeycodeTable;
  ids?: ImportIds | undefined;
  /** The owner's Labels by source spelling, read before the table. */
  labels?: Labels | undefined;
  /** Whether to split the board into Halves by matrix row. */
  split?: boolean | undefined;
}

/**
 * What an Importer returns. It never throws: a file it can't read, or
 * documents that wouldn't be valid, come back as errors with no documents.
 * Warnings, such as a keycode shown as written, come with documents that
 * render. An issue about an input file has a path starting with that
 * file's name in the input, as `/keymap/layers/2/14`; one about a document
 * written names it in `document`.
 */
export type ImportResult =
  | { ok: true; layout: LayoutInput; keymap: KeymapInput; issues: Issue[] }
  | { ok: false; issues: Issue[] };

/**
 * Runs the shared stages over a reader's source board, after the issues
 * the reader found. Any error, the reader's or a stage's, stops the import
 * before documents are written.
 */
export function importBoard(
  board: SourceBoard | undefined,
  readIssues: readonly Issue[],
  rules: ImporterRules,
): ImportResult {
  const issues = [...readIssues];
  const failed = () => issues.some(({ severity }) => severity === "error");
  if (board === undefined) return { ok: false, issues };
  const geometry = readGeometry(board.rows, board.rowsPath, board.matrix);
  issues.push(...geometry.issues);
  if (failed()) return { ok: false, issues };

  let keys = buildKeys(geometry.keys, board.choices, rules.placement);
  if (rules.split === true) {
    const halves = splitHalves(keys, board.matrix);
    keys = halves.keys;
    issues.push(...halves.issues);
  }
  const bindings = readBindings(keys, board.layers, rules.keycodes, {
    custom: board.custom,
    labels: rules.labels,
    tapDances: board.tapDances,
  });
  issues.push(...bindings.issues);
  const layers = prune(
    bindings.layers.map((bindings, place) => ({ id: layerId(place), bindings })),
  );
  const { layout, keymap } = writeDocuments({ name: board.name, keys, layers }, rules.ids);
  issues.push(...validateDocuments(layout, keymap));
  return failed() ? { ok: false, issues } : { ok: true, layout, keymap, issues };
}
