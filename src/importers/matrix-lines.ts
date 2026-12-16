// Lines from matrix rows: a Half's firmware rows, once checked against its
// shape, give the Lines it is read in, so an Importer can write `line` for
// it. A Half whose rows don't check out is left to geometry, every Key or
// none.
import { frameCentres, halvesOf, meanY, type KeyCentre } from "../reading.ts";
import type { Key } from "../types.ts";

/** A Key with the matrix row its switch is wired to. */
export interface WiredKey extends Key {
  row: number;
}

/** How close, in thousandths, two Keys of a row may stand across before they are stacked. */
const stackWidth = 500;
/** How far, in thousandths, a row's Keys must stand apart in height to split it where stacked. */
const splitGap = 500;
/** How far apart in height, in thousandths, the facing ends of two rows side by side may be to merge. */
const mergeGap = 500;
/** How far apart, in thousandths, two overlapping rows must stand at every Key. */
const overlapGap = 500;
/** A step between neighbouring Keys of a row this large, in thousandths, must be shared. */
const largeStep = 500;
/** A step this large, in thousandths, is a Key wired to the next row, never a stagger. */
const stepLimit = 970;
/** How close, in thousandths, another row's step must be across, at each end, to share one. */
const sharedAcross = 300;
/** How close, in thousandths, another row's step must be in size to share one. */
const sharedSize = 250;

/**
 * Each Key's Line from its matrix row, by its place, Half by Half (the
 * whole of a one-piece Layout as one), or undefined for every Key of a
 * Half whose matrix rows don't read as its Lines. Centres are read in the
 * frame the Half is read in, in thousandths of a key unit.
 *
 * 1. Clean up: tall Keys (1.5 units or more) are set aside, a matrix row
 *    is split only where it holds stacked Keys, and rows standing side by
 *    side are merged.
 * 2. Check: no Key is left alone in its row, as a spare matrix row's Key
 *    says nothing of where rows run; no row holds stacked Keys;
 *    overlapping rows stand at least 0.5 units apart wherever they
 *    overlap; and every step of 0.5 units or more between neighbouring
 *    Keys of a row is under 0.97 units and shared by another row: a
 *    staggered column.
 * 3. Number: rows by their average height, top first, never by matrix row.
 *    A tall Key takes the Line of the row nearest it in height, ties going
 *    to the upper row, as the renderer reads it, so a numpad's + reads
 *    with the upper row it spans whatever row it is wired to.
 */
export function matrixLines(keys: readonly WiredKey[]): (number | undefined)[] {
  const lines: (number | undefined)[] = keys.map(() => undefined);
  for (const { members } of halvesOf(keys)) {
    const numbered = halfLines(keys, members);
    for (const [k, line] of numbered ?? []) lines[k] = line;
  }
  return lines;
}

/** A Half's Lines by Key index, or undefined when its matrix rows don't check out. */
function halfLines(keys: readonly WiredKey[], members: number[]): Map<number, number> | undefined {
  const { rows, tall, alone } = cleanUp(keys, frameCentres(keys, members));
  if (rows.length === 0 || alone || !readAsLines(rows)) return undefined;
  const ordered = rows.toSorted((a, b) => meanY(a) - meanY(b) || a[0]!.x - b[0]!.x);
  const lines = new Map<number, number>();
  ordered.forEach((row, line) => {
    for (const point of row) lines.set(point.k, line);
  });
  for (const point of tall) lines.set(point.k, nearestLine(ordered, point));
  return lines;
}

/**
 * The Line a tall Key reads in: the one, of a Half's Lines top first, each
 * left to right, whose height at the Key's own x, between its Keys either
 * side, is nearest the Key's centre, ties going to the upper Line. The
 * Lines must not be empty.
 */
export function nearestLine(lines: readonly (readonly KeyCentre[])[], point: KeyCentre): number {
  // A loop, not Math.min(...): a Half read in LAYOUT order can have a Line
  // per Key, and spreading that many into one call overflows the stack.
  let nearest = 0;
  let least = Infinity;
  lines.forEach((line, n) => {
    const distance = Math.abs(Math.round(heightAt(line, point.x)) - point.y);
    // Strictly nearer, so a tie stays with the upper Line, found first.
    if (distance < least) [nearest, least] = [n, distance];
  });
  return nearest;
}

/**
 * A Half's matrix rows, cleaned up, each left to right, its tall Keys set
 * aside, and whether a Key was left alone in its row once split and merged.
 */
function cleanUp(
  keys: readonly WiredKey[],
  centres: KeyCentre[],
): { rows: KeyCentre[][]; tall: KeyCentre[]; alone: boolean } {
  const wired = new Map<number, KeyCentre[]>();
  for (const point of centres.filter((point) => !point.tall)) {
    const row = keys[point.k]!.row;
    wired.set(row, [...(wired.get(row) ?? []), point]);
  }
  let alone = false;
  const pieces: KeyCentre[][] = [];
  for (const row of wired.values()) {
    const split = stacked(leftToRight(row)) ? splitByHeight(row) : [row];
    for (const piece of split) {
      // A Key split off on its own is alone, even if it would stand beside a row.
      if (piece.length === 1 && split.length > 1) alone = true;
      else pieces.push(leftToRight(piece));
    }
  }
  const rows = mergeSideBySide(pieces);
  alone ||= rows.some((row) => row.length === 1);
  return { rows, tall: centres.filter((point) => point.tall), alone };
}

/** Points left to right, then top to bottom. */
const leftToRight = (points: readonly KeyCentre[]): KeyCentre[] =>
  points.toSorted((a, b) => a.x - b.x || a.y - b.y);

/** Whether a row, left to right, holds two Keys one above another. */
const stacked = (row: readonly KeyCentre[]): boolean =>
  row.some((point, i) => i > 0 && point.x - row[i - 1]!.x < stackWidth);

/** A row's Keys in pieces, top first, a new piece wherever the next Key down stands {@link splitGap} lower. */
function splitByHeight(row: readonly KeyCentre[]): KeyCentre[][] {
  const pieces: KeyCentre[][] = [];
  for (const point of row.toSorted((a, b) => a.y - b.y)) {
    const piece = pieces.at(-1);
    if (piece !== undefined && point.y - piece.at(-1)!.y < splitGap) piece.push(point);
    else pieces.push([point]);
  }
  return pieces;
}

/**
 * Rows, each left to right, with every two that stand side by side made
 * one: one wholly left of the other, its last Key and the other's first
 * less than {@link mergeGap} apart in height.
 */
function mergeSideBySide(rows: KeyCentre[][]): KeyCentre[][] {
  const merged = [...rows];
  for (let found = true; found;) {
    found = false;
    for (const [a, left] of merged.entries()) {
      const b = merged.findIndex((right) => {
        const [end, start] = [left.at(-1)!, right[0]!];
        return right !== left && end.x < start.x && Math.abs(start.y - end.y) < mergeGap;
      });
      if (b === -1) continue;
      merged[a] = [...left, ...merged[b]!];
      merged.splice(b, 1);
      found = true;
      break;
    }
  }
  return merged;
}

/** A step between neighbouring Keys of a row: where it starts and ends across, and how far it falls. */
interface Step {
  from: number;
  to: number;
  fall: number;
}

/** Whether cleaned-up rows, each left to right, check out as Lines. */
function readAsLines(rows: readonly KeyCentre[][]): boolean {
  if (rows.some(stacked)) return false;
  const steps = rows.map((row) =>
    row.slice(1).map((point, i): Step => {
      const before = row[i]!;
      return { from: before.x, to: point.x, fall: point.y - before.y };
    }),
  );
  const shared = (step: Step, n: number) =>
    steps.some(
      (other, m) =>
        m !== n &&
        other.some(
          ({ from, to, fall }) =>
            Math.abs(from - step.from) < sharedAcross &&
            Math.abs(to - step.to) < sharedAcross &&
            Math.abs(fall - step.fall) < sharedSize,
        ),
    );
  const stepsFit = steps.every((row, n) =>
    row.every(
      (step) =>
        Math.abs(step.fall) < largeStep || (Math.abs(step.fall) < stepLimit && shared(step, n)),
    ),
  );
  return stepsFit && rows.every((a, i) => rows.slice(i + 1).every((b) => apart(a, b)));
}

/**
 * Whether two rows, each left to right, stay on one side of each other by
 * {@link overlapGap} at every Key where they overlap across. Rows that don't
 * overlap are apart.
 */
function apart(a: readonly KeyCentre[], b: readonly KeyCentre[]): boolean {
  const from = Math.max(a[0]!.x, b[0]!.x);
  const to = Math.min(a.at(-1)!.x, b.at(-1)!.x);
  if (to < from) return true;
  const gaps = [...a, ...b]
    .filter(({ x }) => from <= x && x <= to)
    .map(({ x }) => Math.round(heightAt(b, x) - heightAt(a, x)));
  return gaps.every((gap) => gap >= overlapGap) || gaps.every((gap) => gap <= -overlapGap);
}

/** A row's height across at `x`, between its Keys' centres, and level past its ends. */
function heightAt(row: readonly KeyCentre[], x: number): number {
  const first = row[0]!;
  const last = row.at(-1)!;
  if (x <= first.x) return first.y;
  if (x >= last.x) return last.y;
  const after = row.findIndex((point) => point.x >= x);
  const [p, q] = [row[after - 1]!, row[after]!];
  return p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x);
}
