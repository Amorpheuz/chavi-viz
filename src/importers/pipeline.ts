// The stages every Importer shares, run over the source board a reader
// makes of its files: Geometry, Build, Halves when asked or declared,
// Lines by the board's own rule, Bindings, Prune, then writing the
// documents, Merge and Validate. A board whose Keys the reader has placed
// itself skips Geometry and Build.
import type { Issue } from "../issues.ts";
import type { KeymapInput, LayoutInput } from "../types.ts";
import { layerId, readBindings, type SourceLayer, type TapDance } from "./bindings.ts";
import { buildKeys, type BuiltKey, type PlacementRule } from "./build.ts";
import { writeDocuments, type ImportIds } from "./documents.ts";
import { readGeometry, type Matrix } from "./geometry.ts";
import { splitHalves } from "./halves.ts";
import { keptLayoutIssues, previousOrderIssues } from "./key-order.ts";
import type { KeycodeTable, KeyLabel, Labels } from "./keycodes.ts";
import { keepWith, mergeWith, type Previous } from "./merge.ts";
import { prune } from "./prune.ts";
import { steps } from "../migrate.ts";

/**
 * What a reader makes of a firmware's files: the board's name and id, its
 * Keys, either as KLE rows to place or already placed, its matrix, each
 * saved Layer's keycodes, the names it gives its own keycodes, and its tap
 * dances.
 */
export type SourceBoard = KleBoard | PlacedBoard;

/** What every source board has, however its Keys are given. */
interface BoardBase {
  name: string;
  /** The Layout's id when the name can't give one of the board's own. */
  id?: string | undefined;
  /** A JSON Pointer to the matrix's row count in the input, which a split that fails points at. */
  matrixRowsPath: string;
  layers: readonly SourceLayer[];
  /** The definition's names for its custom keycodes, by number; one it doesn't name is undefined. */
  custom?: readonly (KeyLabel | undefined)[];
  /** Vial's tap dances, `TD(n)` by n, as the saved keymap holds them. */
  tapDances?: readonly TapDance[];
  /** Keycodes the files declare for themselves, by spelling, read before the firmware's table. */
  declaredKeycodes?: KeycodeTable;
  /** Whether the files declare the board split, as QMK's info does: then it is split unless `split` is false. */
  splitDeclared?: boolean;
  /**
   * The rule that gives the board its Lines once it is split: each Key's
   * Line by its place, or undefined for every Key of a Half the rule
   * leaves to geometry. VIA and Vial read them from matrix rows, QMK from
   * its LAYOUT order.
   */
  lines: (keys: readonly BuiltKey[]) => (number | undefined)[];
}

/**
 * A board whose Keys are KLE rows, as VIA and Vial write them, with the
 * choice for each layout option group and the app's rule for placing it.
 */
export interface KleBoard extends BoardBase {
  matrix: Matrix;
  /** The definition's KLE rows, as written. */
  rows: unknown;
  /** A JSON Pointer to the KLE rows in the input. */
  rowsPath: string;
  /** The choice for each layout option group fitted; a group left out isn't fitted. */
  choices: ReadonlyMap<number, number>;
  /** The app's rule for moving a chosen option's Keys into place. */
  placement: PlacementRule;
}

/**
 * A board whose Keys the reader has already placed, with the board's
 * top-left corner at the origin, each with its matrix position and the
 * path it came from.
 */
export interface PlacedBoard extends BoardBase {
  keys: readonly BuiltKey[];
  /** The matrix's row count, which only splitting by matrix row needs; undefined when the files don't give it. */
  matrix: { rows: number | undefined };
}

/** The options every Importer takes, beside its layout options and Labels. */
export interface ImporterOptions {
  /** Ids for the Layout and Keymap in place of the ones the Importer makes up. */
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
  /**
   * An earlier import of the board, the Layout, the Keymap or both, as the
   * owner has edited them since, in any format version. Their ids win over
   * the ones made up and over `id`. Each Key is matched to a previous Key
   * by its `x`, `y`, size and turn, wherever it sits in the order, one of
   * its own Half first. The Keymap's name and Roles, each Layer's id and
   * name, and each matched Key's id carry forward, and so does each Binding
   * whose firmware code is still the one at its Key. Elsewhere the fresh
   * import's Binding wins, with a `binding-replaced` warning where the two
   * differ. A Half's Lines carry over Key by Key, through the matches
   * within it; a new Key takes the Line of the row geometry reads it in
   * among the matched Keys, with a `lines-guessed` warning. A previous Key
   * that no fresh Key matches is dropped, with a `key-unmatched` warning if
   * it had an id or a Binding other than a transparent one. A Half that had
   * no Lines takes the fresh import's. `merge` in
   * `chavi-viz/importers/shared` does the same to documents already
   * imported.
   */
  previous?: Previous;
}

/** What one Importer brings to the shared stages, and the caller's ids. */
export interface ImporterRules {
  /** The firmware's keycodes, by the spelling its files use. */
  keycodes: KeycodeTable;
  ids?: ImportIds | undefined;
  /** The owner's Labels by source spelling, read before the table. */
  labels?: Labels | undefined;
  /**
   * Whether to split the board into Halves by matrix row; left out, a board
   * is split when its files declare it split.
   */
  split?: boolean | undefined;
  /** An earlier import to carry the owner's edits from. */
  previous?: Previous | undefined;
  /**
   * Whether an earlier import's Layout must list the board's Keys in the
   * fresh import's order, as `key-order-changed` checks. QMK's Importer
   * asks for it: QMK and VIA often give a board the same id, so the
   * earlier import `--out` finds can be VIA's.
   */
  checkOrder?: boolean | undefined;
  /**
   * A Layout the owner keeps, in any format version, in place of the one
   * the files give, with `previous.layout` and `split` ignored; see
   * `keepWith` in `./merge.ts`. Only QMK's Importer takes one. Undefined
   * when none was given.
   */
  keepLayout?: unknown;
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
  let keys: BuiltKey[];
  if ("keys" in board) {
    keys = [...board.keys];
  } else {
    const geometry = readGeometry(board.rows, board.rowsPath, board.matrix);
    issues.push(...geometry.issues);
    if (failed()) return { ok: false, issues };
    keys = buildKeys(geometry.keys, board.choices, board.placement);
  }
  const keeping = rules.keepLayout !== undefined;
  // A kept Layout has its own Halves, so the fresh one isn't split.
  if (!keeping && (rules.split ?? board.splitDeclared ?? false)) {
    const declared = rules.split === undefined;
    const halves = splitHalves(keys, board.matrix.rows, board.matrixRowsPath, declared);
    keys = halves.keys;
    issues.push(...halves.issues);
  }
  const lines = board.lines(keys);
  keys = keys.map((key, k) => (lines[k] === undefined ? key : { ...key, line: lines[k] }));
  const table =
    board.declaredKeycodes === undefined
      ? rules.keycodes
      : new Map([...rules.keycodes, ...board.declaredKeycodes]);
  const bindings = readBindings(keys, board.layers, table, {
    custom: board.custom,
    labels: rules.labels,
    tapDances: board.tapDances,
  });
  issues.push(...bindings.issues);
  const layers = prune(
    bindings.layers.map((bindings, place) => ({ id: layerId(place), bindings })),
  );
  const fresh = writeDocuments({ name: board.name, id: board.id, keys, layers }, rules.ids);
  // With no previous import, Merge leaves the documents as written and validates them.
  const merged = keeping
    ? keepWith(
        rules.keepLayout,
        rules.previous?.keymap,
        fresh,
        steps,
        keptLayoutIssues,
        rules.ids?.keymap,
      )
    : mergeWith(
        rules.previous ?? {},
        fresh,
        steps,
        rules.checkOrder === true ? previousOrderIssues : undefined,
      );
  issues.push(...merged.issues);
  return failed() || !merged.ok
    ? { ok: false, issues }
    : { ok: true, layout: merged.layout, keymap: merged.keymap, issues };
}
