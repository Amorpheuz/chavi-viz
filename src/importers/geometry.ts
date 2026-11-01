// The Geometry stage: a definition's KLE rows to the Keys of every build it
// can make, each with its matrix position and the layout option it belongs
// to, as VIA and Vial both write them in a Key's legends.
import { Issues, type Issue } from "../issues.ts";
import { KleRowError, placeKleKeys, type KleGeometry, type KleKey } from "./kle.ts";

/** A definition's Key, placed as KLE places it. */
export interface SourceKey extends KleGeometry {
  /** The matrix row the Key's switch is wired to. */
  row: number;
  /** The matrix column the Key's switch is wired to. */
  col: number;
  /**
   * The layout option the Key belongs to: it is fitted only when its group
   * is set to its choice. A Key without one is always fitted.
   */
  option: { group: number; choice: number } | undefined;
  /** A JSON Pointer to the Key's string in the input. */
  path: string;
}

/** A matrix's size. */
export interface Matrix {
  rows: number;
  cols: number;
}

/**
 * Places the Keys of a definition's KLE rows, found at `path`, and reads
 * each one's matrix position from its top-left legend and its layout option
 * from its bottom-right legend, both as `a,b`. A decal, an encoder with no
 * switch, and an encoder as Vial writes one, isn't a Key. A row KLE refuses, or a Key whose legends can't be
 * read or whose position is outside `matrix`, is an error, and the Keys
 * read so far are returned.
 */
export function readGeometry(
  rows: unknown,
  path: string,
  matrix: Matrix,
): { keys: SourceKey[]; issues: Issue[] } {
  const issues = new Issues();
  if (!Array.isArray(rows)) {
    issues.error("invalid-type", path, "A definition's KLE keymap must be a list of rows.");
    return { keys: [], issues: issues.list };
  }
  let placed: KleKey[];
  try {
    placed = placeKleKeys(rows);
  } catch (error) {
    if (!(error instanceof KleRowError)) throw error;
    const at = `${path}/${error.row}${error.item === undefined ? "" : `/${error.item}`}`;
    issues.error("invalid-kle-row", at, error.message);
    return { keys: [], issues: issues.list };
  }

  const keys: SourceKey[] = [];
  for (const kle of placed) {
    const { text, align, decal, row: kleRow, item, ...geometry } = kle;
    const at = `${path}/${kleRow}/${item}`;
    if (decal) continue;
    const legends = kleLegends(text, align);
    if (isVialEncoder(legends.centre)) continue;
    if (legends.topLeft === undefined && isEncoder(legends.centre)) continue;
    const position = pair(legends.topLeft);
    if (position === undefined) {
      issues.error(
        "invalid-value",
        at,
        `A Key needs its matrix position, "row,col", as its top-left legend, not ${JSON.stringify(legends.topLeft ?? "")}.`,
      );
      continue;
    }
    const [row, col] = position;
    if (row >= matrix.rows || col >= matrix.cols) {
      issues.error(
        "invalid-value",
        at,
        `The Key is wired to row ${row}, column ${col}, outside the ${matrix.rows} × ${matrix.cols} matrix.`,
      );
      continue;
    }
    let option: SourceKey["option"];
    if (legends.bottomRight !== undefined) {
      const choice = pair(legends.bottomRight);
      if (choice === undefined) {
        issues.error(
          "invalid-value",
          at,
          `A Key's layout option, its bottom-right legend, must be "group,choice", not ${JSON.stringify(legends.bottomRight)}.`,
        );
        continue;
      }
      option = { group: choice[0], choice: choice[1] };
    }
    keys.push({ ...geometry, row, col, option, path: at });
  }
  return { keys, issues: issues.list };
}

/**
 * The three legends VIA and Vial read, from a Key's lines as KLE's
 * alignment flags place them. With no centring, line 0 is top left, line 3
 * bottom right and line 9 the centre. Centring across or down moves the
 * corner legends off the corners, and the centre legend is then line 6
 * (across), line 8 (down) or line 0 (both). Empty legends are left out.
 */
function kleLegends(
  text: string,
  align: number,
): { topLeft?: string; bottomRight?: string; centre?: string } {
  const lines = text.split("\n").map((line) => line.trim());
  const legend = (line: number): string | undefined => lines[line] || undefined;
  const across = (align & 1) !== 0;
  const down = (align & 2) !== 0;
  const centre = legend(across ? (down ? 0 : 6) : down ? 8 : 9);
  if (across || down) return centre === undefined ? {} : { centre };
  const found: { topLeft?: string; bottomRight?: string; centre?: string } = {};
  const topLeft = legend(0);
  const bottomRight = legend(3);
  if (topLeft !== undefined) found.topLeft = topLeft;
  if (bottomRight !== undefined) found.bottomRight = bottomRight;
  if (centre !== undefined) found.centre = centre;
  return found;
}

/** An encoder's centre legend: `e` and its index, such as `e0`. */
const isEncoder = (legend: string | undefined): boolean =>
  legend !== undefined && /^[eE]\d+$/.test(legend);

/**
 * Vial's encoder: centred `e` alone, its top-left legend the encoder's
 * index and direction, not a matrix position.
 */
const isVialEncoder = (legend: string | undefined): boolean => legend === "e" || legend === "E";

/** Two whole numbers from 0, split by a comma or a full-width one, as in `2,13` or `1, 0`. */
function pair(legend: string | undefined): [number, number] | undefined {
  const match = legend?.match(/^(\d+)\s*[,，]\s*(\d+)$/);
  return match ? [Number(match[1]), Number(match[2])] : undefined;
}
