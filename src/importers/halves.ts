// The Halves stage: a split board's Halves, from the matrix rows its Keys
// are wired to. Split firmware scans the left half's rows first, but a
// definition's rows are only trusted when the board's shape bears them out.
import { count, Issues, type Issue } from "../issues.ts";
import type { Half } from "../types.ts";
import { outlineBox, type BuiltKey } from "./build.ts";

/** Room for what adding KLE's decimals leaves over, as the documents are written to a millionth. */
const slack = 1e-6;

/**
 * Each Key's Half by its matrix row: the first half of the matrix's `rows` is
 * left, the rest right. Rows only make Halves when they also part the board
 * left from right: both hold Keys, and every Key's outline on the left rows,
 * once turned, lies wholly left of every one on the right rows; outlines may
 * touch. Otherwise the Keys come back without Halves, and an issue points at
 * `rowsPath`, the matrix's row count in the input, when one side holds no
 * Keys or the count isn't known, or at the Key on the left rows that reaches
 * furthest right. When the split was asked for, that is a
 * `split-rows-overlap` error. When the board's files declared it and nobody
 * asked, `declared`, it is a `split-ignored` warning, and the board imports
 * as one piece.
 */
export function splitHalves(
  keys: readonly BuiltKey[],
  rows: number | undefined,
  rowsPath: string,
  declared = false,
): { keys: BuiltKey[]; issues: Issue[] } {
  const issues = new Issues();
  const parted = part(keys, rows, rowsPath);
  if ("halves" in parted) {
    return {
      keys: keys.map((key, k) => ({ ...key, half: parted.halves[k]! })),
      issues: issues.list,
    };
  }
  const { path, reason } = parted;
  if (declared) {
    issues.warning(
      "split-ignored",
      path,
      `The board's files say it is split, but ${reason.charAt(0).toLowerCase()}${reason.slice(1)}; it is imported as one piece.`,
    );
  } else {
    issues.error("split-rows-overlap", path, `${reason}.`);
  }
  return { keys: [...keys], issues: issues.list };
}

/**
 * Each Key's Half when the matrix's rows part the board, or why they don't,
 * as a sentence without its full stop, and where.
 */
function part(
  keys: readonly BuiltKey[],
  rows: number | undefined,
  rowsPath: string,
): { halves: Half[] } | { path: string; reason: string } {
  if (rows === undefined) {
    return {
      path: rowsPath,
      reason:
        "The matrix's row count isn't given, so its rows can't part the board into a left and a right Half",
    };
  }
  const onLeft = (key: BuiltKey) => key.row < rows / 2;
  const spans = keys.map((key) => ({ key, ...outlineBox(key) }));
  const left = spans.filter(({ key }) => onLeft(key));
  const right = spans.filter(({ key }) => !onLeft(key));
  const last = Math.ceil(rows / 2) - 1;
  const sides = `matrix rows ${rowRange(0, last)} and ${rowRange(last + 1, rows - 1)}`;
  if (keys.length > 0 && (left.length === 0 || right.length === 0)) {
    // With fewer than two rows there is no second half of them to name.
    return {
      path: rowsPath,
      reason:
        rows < 2
          ? `The matrix has ${count(rows, "row")}, so its rows can't part the board into a left and a right Half`
          : `Every Key is wired to ${left.length === 0 ? "the second" : "the first"} of ${sides}, so they don't part the board into a left and a right Half`,
    };
  }
  const furthest = extreme(left, (a, b) => a.right > b.right);
  const nearest = extreme(right, (a, b) => a.left < b.left);
  if (furthest !== undefined && nearest !== undefined && furthest.right > nearest.left + slack) {
    return {
      path: furthest.key.path,
      reason: `The Key wired to ${furthest.key.row},${furthest.key.col} reaches right of the Key wired to ${nearest.key.row},${nearest.key.col}, so ${sides} don't part the board into a left and a right Half`,
    };
  }
  return { halves: keys.map((key) => (onLeft(key) ? "left" : "right")) };
}

/** The item that beats every other, or undefined when there are none. */
const extreme = <T>(items: readonly T[], beats: (a: T, b: T) => boolean): T | undefined =>
  items.reduce<T | undefined>(
    (found, next) => (found === undefined || beats(next, found) ? next : found),
    undefined,
  );

/** "0–4", or "5" when the rows are one. */
const rowRange = (first: number, last: number): string =>
  first === last ? `${first}` : `${first}–${last}`;
