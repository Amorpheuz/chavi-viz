// The Halves stage: a split board's Halves, from the matrix rows its Keys
// are wired to. Split firmware scans the left half's rows first, but a
// definition's rows are only trusted when the board's shape bears them out.
import { Issues, type Issue } from "../issues.ts";
import type { BuiltKey } from "./build.ts";
import type { Matrix } from "./geometry.ts";
import type { KleGeometry } from "./kle.ts";

/** Room for what adding KLE's decimals leaves over, as the documents are written to a millionth. */
const slack = 1e-6;

/**
 * Each Key's Half by its matrix row: the first half of the matrix's rows is
 * left, the rest right. Rows only make Halves when they also part the board
 * left from right, with every Key's outline on the left rows, once turned,
 * wholly left of every one on the right rows; outlines may touch. Otherwise
 * the Keys come back without Halves, and a `split-rows-overlap` error points
 * at the Key on the left rows that reaches furthest right.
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
  const furthest = left.reduce<(typeof spans)[number] | undefined>(
    (found, next) => (found === undefined || next.right > found.right ? next : found),
    undefined,
  );
  const nearest = right.reduce<(typeof spans)[number] | undefined>(
    (found, next) => (found === undefined || next.left < found.left ? next : found),
    undefined,
  );
  if (furthest !== undefined && nearest !== undefined && furthest.right > nearest.left + slack) {
    const last = Math.ceil(matrix.rows / 2) - 1;
    issues.error(
      "split-rows-overlap",
      furthest.key.path,
      `The Key wired to ${furthest.key.row},${furthest.key.col} reaches right of the Key wired to ${nearest.key.row},${nearest.key.col}, so matrix rows ${rows(0, last)} and ${rows(last + 1, matrix.rows - 1)} don't part the board into a left and a right Half.`,
    );
    return { keys: [...keys], issues: issues.list };
  }
  return {
    keys: keys.map((key) => ({ ...key, half: onLeft(key) ? "left" : "right" })),
    issues: issues.list,
  };
}

/** How far left and right a Key's outline reaches once turned: the corners of both its rectangles. */
function span(key: KleGeometry): { left: number; right: number } {
  const angle = (key.r * Math.PI) / 180;
  const xs = [
    [key.x, key.y, key.w, key.h],
    [key.x + key.x2, key.y + key.y2, key.w2, key.h2],
  ].flatMap(([x, y, w, h]) =>
    [
      [x!, y!],
      [x! + w!, y!],
      [x!, y! + h!],
      [x! + w!, y! + h!],
    ].map(
      ([cx, cy]) => key.rx + (cx! - key.rx) * Math.cos(angle) - (cy! - key.ry) * Math.sin(angle),
    ),
  );
  return { left: Math.min(...xs), right: Math.max(...xs) };
}

/** "0–4", or "5" when the rows are one. */
const rows = (first: number, last: number): string =>
  first === last ? `${first}` : `${first}–${last}`;
