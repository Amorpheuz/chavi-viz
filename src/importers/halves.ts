// The Halves stage: a split board's Halves, from the matrix rows its Keys
// are wired to. Split firmware scans the left half's rows first, but a
// definition's rows are only trusted when the board's shape bears them out.
import { Issues, type Issue } from "../issues.ts";
import { turnPoint, type BuiltKey } from "./build.ts";
import type { Matrix } from "./geometry.ts";
import type { KleGeometry } from "./kle.ts";

/** Room for what adding KLE's decimals leaves over, as the documents are written to a millionth. */
const slack = 1e-6;

/**
 * Each Key's Half by its matrix row: the first half of the matrix's rows is
 * left, the rest right. Rows only make Halves when they also part the board
 * left from right: both hold Keys, and every Key's outline on the left rows,
 * once turned, lies wholly left of every one on the right rows; outlines may
 * touch. Otherwise the Keys come back without Halves, and a
 * `split-rows-overlap` error points at the matrix's rows when one side holds
 * no Keys, or at the Key on the left rows that reaches furthest right.
 */
export function splitHalves(
  keys: readonly BuiltKey[],
  matrix: Matrix,
): { keys: BuiltKey[]; issues: Issue[] } {
  const issues = new Issues();
  const onLeft = (key: BuiltKey) => key.row < matrix.rows / 2;
  const spans = keys.map((key) => ({ key, ...span(key) }));
  const left = spans.filter(({ key }) => onLeft(key));
  const right = spans.filter(({ key }) => !onLeft(key));
  const last = Math.ceil(matrix.rows / 2) - 1;
  const sides = `matrix rows ${rowRange(0, last)} and ${rowRange(last + 1, matrix.rows - 1)}`;
  if (keys.length > 0 && (left.length === 0 || right.length === 0)) {
    issues.error(
      "split-rows-overlap",
      "/definition/matrix/rows",
      `Every Key is wired to ${left.length === 0 ? "the second" : "the first"} of ${sides}, so they don't part the board into a left and a right Half.`,
    );
    return { keys: [...keys], issues: issues.list };
  }
  const furthest = extreme(left, (a, b) => a.right > b.right);
  const nearest = extreme(right, (a, b) => a.left < b.left);
  if (furthest !== undefined && nearest !== undefined && furthest.right > nearest.left + slack) {
    issues.error(
      "split-rows-overlap",
      furthest.key.path,
      `The Key wired to ${furthest.key.row},${furthest.key.col} reaches right of the Key wired to ${nearest.key.row},${nearest.key.col}, so ${sides} don't part the board into a left and a right Half.`,
    );
    return { keys: [...keys], issues: issues.list };
  }
  return {
    keys: keys.map((key) => ({ ...key, half: onLeft(key) ? "left" : "right" })),
    issues: issues.list,
  };
}

/**
 * How far left and right a Key's outline reaches once turned: the corners of
 * both its rectangles, each turned on its own. That is tighter than
 * `turnedBox`, which boxes the two rectangles before turning, so a turned
 * ISO Enter beside the other Half's edge can clear it.
 */
function span(key: KleGeometry): { left: number; right: number } {
  const xs = [
    [key.x, key.y, key.w, key.h],
    [key.x + key.x2, key.y + key.y2, key.w2, key.h2],
  ].flatMap(([x, y, w, h]) =>
    [
      [x!, y!],
      [x! + w!, y!],
      [x!, y! + h!],
      [x! + w!, y! + h!],
    ].map(([cx, cy]) => turnPoint(key, cx!, cy!).x),
  );
  return { left: Math.min(...xs), right: Math.max(...xs) };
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
