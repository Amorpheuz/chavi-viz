// Lines from LAYOUT order: a Half's Keys, in the order QMK's LAYOUT lists
// them, give the Lines it is read in, so an Importer can write `line` for
// it. A Half whose order doesn't check out is left to geometry, every Key
// or none, and raises no issue.
import { Issues, type IssueCode } from "../issues.ts";
import { checkLines, frameCentres, halvesOf, meanY, type KeyCentre } from "../reading.ts";
import type { Key } from "../types.ts";
import { nearestLine } from "./matrix-lines.ts";

/** A Half's Lines from its LAYOUT order: each Key's Line by its place, or which check refused them. */
export type LayoutLines = { ok: true; lines: number[] } | { ok: false; refused: Refusal };

/**
 * Which check refused a Half's LAYOUT order as its Lines: it has nothing
 * but tall Keys; a Key sits over 1u above the one before it in its Line; a
 * Line spans over 2u in height; a Line doesn't sit lower than the one
 * before; or, once tall Keys are placed, validation would warn.
 */
export type Refusal = "only-tall" | "key-climbs" | "line-too-tall" | "line-not-lower" | LineWarning;

/** The warnings validation gives Lines that look misnumbered. */
type LineWarning = Extract<IssueCode, "lines-out-of-order" | "column-in-line">;

/** How far, in thousandths, a Key may sit above the one before it in its Line. */
const climbLimit = 1000;
/** How far apart in height, in thousandths, a Line's centres may be. */
const spanLimit = 2000;

/**
 * Each Key's Line from the order the Keys are listed in, by its place, Half
 * by Half (the whole of a one-piece Layout as one), or undefined for every
 * Key of a Half {@link layoutLines} refuses. `keys` are in LAYOUT order.
 */
export function layoutOrderLines(keys: readonly Key[]): (number | undefined)[] {
  const lines: (number | undefined)[] = keys.map(() => undefined);
  for (const { members } of halvesOf(keys)) {
    const half = layoutLines(members.map((k) => keys[k]!));
    if (half.ok) members.forEach((k, place) => (lines[k] = half.lines[place]));
  }
  return lines;
}

/**
 * Each Key's Line from the order a Half's Keys are listed in, by its place,
 * or which check refused them. `keys` are one Half's Keys, or a one-piece
 * board's, in LAYOUT order. Centres are read in the frame the Half is read
 * in, in thousandths of a key unit, as the renderer reads them.
 *
 * 1. Tall Keys (1.5 units or more) are set aside.
 * 2. The others, in the order given, start a new Line wherever the next
 *    Key's centre is not to the right of the last one's.
 * 3. Check: no Key sits more than 1 unit above the one before it in its
 *    Line; no Line spans more than 2 units in height; and each Line sits
 *    lower than the one before, by average height.
 * 4. Each tall Key takes the Line nearest it, as the matrix-row rule
 *    places one.
 * 5. Check the result as validation would: no `lines-out-of-order` or
 *    `column-in-line` warning.
 *
 * Matrix rows are never tried in its place.
 */
export function layoutLines(keys: readonly Key[]): LayoutLines {
  const centres = frameCentres(
    keys,
    keys.map((_, k) => k),
  );
  const lines = splitWhereBack(centres.filter((point) => !point.tall));
  if (lines.length === 0) return { ok: false, refused: "only-tall" };
  const refused = refusalOf(lines);
  if (refused !== undefined) return { ok: false, refused };
  const numbered = keys.map(() => 0);
  lines.forEach((line, n) => {
    for (const point of line) numbered[point.k] = n;
  });
  for (const point of centres.filter((point) => point.tall)) {
    numbered[point.k] = nearestLine(lines, point);
  }
  const warned = new Issues();
  checkLines(
    keys.map((key, k) => ({ ...key, line: numbered[k]! })),
    warned,
  );
  const warning = warned.list.map(({ code }) => code).find(isLineWarning);
  return warning === undefined ? { ok: true, lines: numbered } : { ok: false, refused: warning };
}

const isLineWarning = (code: IssueCode): code is LineWarning =>
  code === "lines-out-of-order" || code === "column-in-line";

/** Points in the order given, a new Line wherever the next one isn't to the right of the last. */
function splitWhereBack(points: readonly KeyCentre[]): KeyCentre[][] {
  const lines: KeyCentre[][] = [];
  for (const point of points) {
    const line = lines.at(-1);
    if (line !== undefined && point.x > line.at(-1)!.x) line.push(point);
    else lines.push([point]);
  }
  return lines;
}

/** Which check refuses Lines, each left to right and none empty, or undefined when they pass. */
function refusalOf(lines: readonly KeyCentre[][]): Refusal | undefined {
  for (const line of lines) {
    if (line.some((point, i) => i > 0 && line[i - 1]!.y - point.y > climbLimit)) {
      return "key-climbs";
    }
    const ys = line.map((point) => point.y);
    const span = ys.reduce((a, b) => Math.max(a, b)) - ys.reduce((a, b) => Math.min(a, b));
    if (span > spanLimit) return "line-too-tall";
  }
  const heights = lines.map((line) => meanY(line));
  if (heights.some((height, n) => n > 0 && height <= heights[n - 1]!)) return "line-not-lower";
  return undefined;
}
