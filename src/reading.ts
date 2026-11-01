// Reading order: the order a reader meets a Half's Keys in, which is the
// order of each Half's list in the markup. A Half whose Keys name Lines is
// read by them; any other Half is read by where its Keys sit. The renderer
// lays out that order, and validate checks a Half's Lines against it.
import { count, type Issues } from "./issues.ts";
import type { Half, Key } from "./types.ts";

/** A Half's Keys, as indexes into the Layout's; a one-piece Layout's one group is neither Half. */
export interface HalfKeys {
  half?: Half;
  members: number[];
}

/**
 * A Layout's Keys by Half, left first, each Half that has Keys; or the
 * whole of a one-piece Layout. validate makes sure that if one Key names a
 * Half, every Key does.
 */
export function halvesOf(keys: readonly Key[]): HalfKeys[] {
  const indexes = keys.map((_, k) => k);
  if (!keys.some((key) => key.half !== undefined)) return [{ members: indexes }];
  return (["left", "right"] satisfies Half[]).flatMap((half) => {
    const members = indexes.filter((k) => keys[k]!.half === half);
    return members.length === 0 ? [] : [{ half, members }];
  });
}

/** A Key's four corners as turned, in key units. */
export function corners({ x, y, w, h, r, rx = 0, ry = 0 }: Key): [x: number, y: number][] {
  const turn = (r * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ].map(([px, py]): [number, number] => [
    rx + (px! - rx) * cos - (py! - ry) * sin,
    ry + (px! - rx) * sin + (py! - ry) * cos,
  ]);
}

/** A Key's centre as turned. A Key with a second rectangle is read by its first. */
function centre(key: Key): [x: number, y: number] {
  const points = corners(key);
  const mean = (axis: 0 | 1) => points.reduce((sum, point) => sum + point[axis], 0) / 4;
  return [mean(0), mean(1)];
}

/**
 * A Key's centre as turned, as reading order sees it: in whole thousandths
 * of a key unit, like the markup, so every distance and sum below is exact
 * and a tie between two rows is a true tie. `k` is the Key's index, or the
 * index of the run of Keys the centre stands for.
 */
interface KeyCentre {
  k: number;
  x: number;
  y: number;
  /**
   * Whether the point is one Key standing {@link tallHeight} or taller, as it
   * is read: turned, or as written in a Half turned as a whole. A run is tall
   * only when it is one such Key.
   */
  tall: boolean;
}

/** A row being built, column by column: its Keys so far, and where its last Key sits. */
interface Row {
  centres: KeyCentre[];
  lastY: number;
}

/** Thousandths of a key unit, the grain reading order works in. */
const milli = (n: number): number => Math.round(n * 1000);

/** How far apart, in thousandths, two Keys' centres may be and still share a column. */
const columnWidth = 500;

/**
 * What it costs, in thousandths, to start a new row for a Key, against
 * moving a row that far from one column to the next. A stagger is local, so
 * a row may climb or fall by most of a key between neighbouring columns.
 */
const newRowCost = 750;

/** How tall, in thousandths, a Key stands as drawn to sit between rows and set no stagger. */
const tallHeight = 1500;

/** Whether a Key, as turned, stands {@link tallHeight} or taller. */
function isTall(key: Key): boolean {
  const ys = corners(key).map(([, y]) => y);
  return milli(Math.max(...ys) - Math.min(...ys)) >= tallHeight;
}

/** The `k`-th Key's centre, in thousandths of a key unit. */
function keyCentre(k: number, key: Key): KeyCentre {
  const [x, y] = centre(key);
  return { k, x: milli(x), y: milli(y), tall: isTall(key) };
}

/** The average height of some Keys' centres. */
const meanY = (points: KeyCentre[]): number =>
  points.reduce((sum, point) => sum + point.y, 0) / points.length;

/** The Keys in some rows, as indexes into the Layout's Keys, row by row. */
const keysIn = (rows: KeyCentre[][]): number[] => rows.flat().map((point) => point.k);

/**
 * Keys read one after another without a break: a Key on its own, or a row
 * of Keys turned together as it was written, the `row`-th of its group.
 */
interface Run {
  keys: number[];
  written?: { group: number; row: number };
}

/**
 * A Half's Keys in the order a reader meets them, as indexes into the
 * Layout's Keys. A Half whose Keys name Lines is read by them; see
 * {@link byLines}. Any other Half is read by geometry; see {@link byGeometry}.
 * validate makes sure a Half's Keys all name a Line, or none does.
 */
export function readingOrder(keys: readonly Key[], members: number[]): number[] {
  return readByLines(keys, members) ? byLines(keys, members) : byGeometry(keys, members);
}

/** Whether a Half is read by its Lines: whether its Keys name them. */
const readByLines = (keys: readonly Key[], members: number[]): boolean =>
  members.some((k) => keys[k]!.line !== undefined);

/** Whether every Key of a Half is turned together, as on a Layout turned as a whole. */
function turnedAsWhole(keys: readonly Key[], members: number[]): boolean {
  const groups = turnedTogether(keys, members);
  return groups.length === 1 && groups[0]!.length === members.length;
}

/**
 * A Half's Keys' centres in the frame the Half is read in: as turned, or
 * before turning when the Half is turned as a whole, so such a Half reads
 * as it was written.
 */
function frameCentres(keys: readonly Key[], members: number[]): KeyCentre[] {
  const unturned = turnedAsWhole(keys, members);
  return members.map((k) => keyCentre(k, unturned ? { ...keys[k]!, r: 0 } : keys[k]!));
}

/** A Half's Lines, lowest first, each with its Keys' centres left to right, then top to bottom. */
function linesOf(
  keys: readonly Key[],
  members: number[],
): { line: number; centres: KeyCentre[] }[] {
  const byLine = new Map<number, KeyCentre[]>();
  for (const point of frameCentres(keys, members)) {
    // validate makes sure every Key of a numbered Half names a Line.
    const line = keys[point.k]!.line!;
    const centres = byLine.get(line);
    if (centres === undefined) byLine.set(line, [point]);
    else centres.push(point);
  }
  return [...byLine]
    .toSorted(([a], [b]) => a - b)
    .map(([line, centres]) => ({
      line,
      centres: centres.toSorted((a, b) => a.x - b.x || a.y - b.y),
    }));
}

/**
 * A numbered Half's Keys: Line by Line from the lowest, gaps allowed, each
 * Line left to right by the Keys' centres as turned, then top to bottom. A
 * Half turned as a whole is read by its centres before turning, as it reads
 * without Lines. Nothing else about the geometry changes the order: Keys
 * turned together, tall Keys and ties are not looked at.
 */
function byLines(keys: readonly Key[], members: number[]): number[] {
  return linesOf(keys, members).flatMap(({ centres }) => centres.map((point) => point.k));
}

/** How far, in thousandths, a later Line may sit above an earlier one on average before it warns. */
const lineAboveLimit = 1000;

/**
 * How far apart across, in thousandths, two Keys of one Line may stand
 * before they warn as a column. It is its own limit, not the column width
 * geometry reads by, so tuning one never moves the other.
 */
const lineColumnWidth = 500;

/**
 * Warns of Lines that look misnumbered, in each numbered Half, measured in
 * the frame the Half is read in:
 *
 * - `lines-out-of-order`, at the first Key of a later Line whose Keys sit,
 *   on average, a unit or more above an earlier Line's;
 * - `column-in-line`, at the lower of two Keys of one Line that stand less
 *   than half a unit apart across, so that they make a column, not a row.
 *
 * Neither is ever an error: the author's Lines stand as written.
 */
export function checkLines(keys: readonly Key[], issues: Issues): void {
  for (const { half, members } of halvesOf(keys)) {
    if (!readByLines(keys, members)) continue;
    const which = half === undefined ? "" : ` of the ${half} Half`;
    const lines = linesOf(keys, members);
    lines.forEach(({ line, centres }, i) => {
      const height = meanY(centres);
      const below = lines
        .slice(0, i)
        .find((earlier) => meanY(earlier.centres) - height >= lineAboveLimit);
      if (below !== undefined) {
        issues.warning(
          "lines-out-of-order",
          linePath(centres[0]!.k),
          `Line ${line}${which} is read after Line ${below.line}, but its Keys sit ${units(meanY(below.centres) - height)} above that Line's on average. Lines are read lowest first, so check their numbers.`,
        );
      }
      centres.forEach((point, j) => {
        const upper = centres.find(
          (other, o) =>
            o !== j &&
            Math.abs(other.x - point.x) < lineColumnWidth &&
            (other.y < point.y || (other.y === point.y && o < j)),
        );
        if (upper === undefined) return;
        issues.warning(
          "column-in-line",
          linePath(point.k),
          `Key ${point.k} stands ${units(Math.abs(point.x - upper.x))} across from Key ${upper.k}, below it in Line ${line}${which}, so the two make a column, not a row. Give the lower Key a Line of its own.`,
        );
      });
    });
  }
}

/** Where a Line warning sits: the `line` of the Key it names. */
const linePath = (k: number): string => `/keys/${k}/line`;

/** Thousandths as key units, for a message: "1 unit", "0.499 units". */
const units = (thousandths: number): string => count(Math.round(thousandths) / 1000, "unit");

/**
 * A Half's Keys by geometry: in rows by their centres as turned, then left
 * to right. Keys turned together are first put in the rows they were
 * written in. Each of those rows then joins the rest whole, at its leftmost
 * Key and its average height as turned, and rows from one group that share
 * a row keep the order they were written in. When every Key is turned
 * together, as on a Layout turned as a whole, the rows as written are the
 * reading order.
 */
function byGeometry(keys: readonly Key[], members: number[]): number[] {
  const turned = (ks: number[]) => ks.map((k) => keyCentre(k, keys[k]!));
  const asWritten = (ks: number[]) => ks.map((k) => keyCentre(k, { ...keys[k]!, r: 0 }));
  const groups = turnedTogether(keys, members);
  if (groups.length === 1 && groups[0]!.length === members.length) {
    return keysIn(inRows(asWritten(members)));
  }

  const grouped = new Set(groups.flat());
  const runs: Run[] = members.filter((k) => !grouped.has(k)).map((k) => ({ keys: [k] }));
  groups.forEach((group, g) => {
    inRows(asWritten(group)).forEach((row, r) => {
      runs.push({ keys: row.map((point) => point.k), written: { group: g, row: r } });
    });
  });
  const points = runs.map((run, i): KeyCentre => {
    const centres = turned(run.keys);
    // Rounded, so the height stays in whole thousandths like every centre.
    return {
      k: i,
      x: Math.min(...centres.map((point) => point.x)),
      y: Math.round(meanY(centres)),
      tall: centres.length === 1 && centres[0]!.tall,
    };
  });
  return inRows(points)
    .flatMap((row) => inWrittenOrder(row.map((point) => runs[point.k]!)))
    .flatMap((run) => run.keys);
}

/** A row's runs, left to right, except that rows from one group keep the order they were written in. */
function inWrittenOrder(runs: Run[]): Run[] {
  const byGroup = new Map<number, Run[]>();
  const written = runs.filter((run) => run.written !== undefined);
  for (const run of written.toSorted((a, b) => a.written!.row - b.written!.row)) {
    const rows = byGroup.get(run.written!.group);
    if (rows === undefined) byGroup.set(run.written!.group, [run]);
    else rows.push(run);
  }
  // Each group's places in the row are refilled from its own rows, top
  // first: there are as many of those as places, since both come from `runs`.
  return runs.map((run) =>
    run.written === undefined ? run : byGroup.get(run.written.group)!.shift()!,
  );
}

/**
 * Groups of two or more Keys turned together: by the same angle, modulo
 * 360°, about the same point, compared in thousandths like reading order.
 */
function turnedTogether(keys: readonly Key[], members: number[]): number[][] {
  const groups = new Map<string, number[]>();
  for (const k of members) {
    const { r, rx, ry } = keys[k]!;
    const angle = ((milli(r) % 360_000) + 360_000) % 360_000;
    if (angle === 0) continue;
    // validate makes sure a rotated Key has the point it turns about.
    const turn = `${angle} ${milli(rx!)} ${milli(ry!)}`;
    const group = groups.get(turn);
    if (group === undefined) groups.set(turn, [k]);
    else group.push(k);
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

/**
 * Keys in rows, top first, each left to right. Rows are built a column at
 * a time: each column's Keys are matched, in order from the top, to the rows
 * so far by how little each row has to climb or fall, a stagger the whole
 * column shares counting once, so a column staggered up or down stays in its
 * rows. Rows are then read from the top by their average height. A point may
 * stand for a Key or for a whole run of Keys; `k` says which, and this only
 * orders the points.
 */
function inRows(points: KeyCentre[]): KeyCentre[][] {
  const columns: KeyCentre[][] = [];
  for (const point of points.toSorted((a, b) => a.x - b.x || a.y - b.y)) {
    const column = columns.at(-1);
    if (column !== undefined && point.x - column[0]!.x < columnWidth) column.push(point);
    else columns.push([point]);
  }

  const rows: Row[] = [];
  for (const column of columns) {
    const topFirst = column.toSorted((a, b) => a.y - b.y);
    const open = rows.toSorted((a, b) => a.lastY - b.lastY);
    matchToRows(topFirst, open).forEach((row, i) => {
      const point = topFirst[i]!;
      if (row === undefined) {
        rows.push({ centres: [point], lastY: point.y });
      } else {
        row.centres.push(point);
        row.lastY = point.y;
      }
    });
  }

  // Columns join left to right, so a row's first Key is its leftmost.
  return rows
    .toSorted((a, b) => meanY(a.centres) - meanY(b.centres) || a.centres[0]!.x - b.centres[0]!.x)
    .map((row) => row.centres.toSorted((a, b) => a.x - b.x));
}

/** How far a row climbs (below 0) or falls to reach a Key. */
const moveTo = (point: KeyCentre, row: Row): number => point.y - row.lastY;

/** Whether a row can reach a Key: a Key `newRowCost` or more away starts a new row. */
const reaches = (move: number): boolean => Math.abs(move) < newRowCost;

/** A column's Keys matched to rows: each Key's row, or undefined for a new one, and the cost. */
interface Match {
  cost: number;
  matched: (Row | undefined)[];
}

/**
 * Matches a column's Keys, top first, to rows, top first, keeping both in
 * order: a Key joins a row that reaches it, or starts a new one for
 * `newRowCost`. A column may be staggered up or down as a whole, so it pays
 * once for a stagger it shares, and each Key that joins a row pays how far
 * that row's climb or fall differs from the stagger. For any one match, the
 * cheapest stagger is a median of its climbs and falls together with 0, and
 * a median is one of those values, so only 0 and the climbs and falls Keys
 * that aren't tall can make are tried. No stagger, 0, is tried first and
 * kept on a tie, which makes this each Key paying its own climb or fall
 * unless a stagger costs strictly less. Of staggers that tie, the match
 * that gives each Key in turn, from the top, the upper row wins, a new row
 * counting below every row, as {@link matchWithStagger} breaks its own ties.
 * The loop passes over the staggers no column shares.
 */
function matchToRows(column: KeyCentre[], rows: Row[]): (Row | undefined)[] {
  // A tall Key sits between rows, so its climb or fall says nothing of the
  // column's stagger: it neither sets one nor counts as following one,
  // though it still pays how far it strays from one.
  const moves = column.flatMap((point) =>
    point.tall ? [] : rows.map((row) => moveTo(point, row)).filter(reaches),
  );
  const place = (row: Row | undefined) => (row === undefined ? rows.length : rows.indexOf(row));
  const upper = (a: Match, b: Match): boolean => {
    const i = a.matched.findIndex((row, i) => row !== b.matched[i]);
    return i !== -1 && place(a.matched[i]) < place(b.matched[i]);
  };
  let cheapest: (Match & { stagger: number }) | undefined;
  // A Set keeps the order things were added, so 0 comes first.
  for (const stagger of new Set([0, ...moves])) {
    const match = matchWithStagger(column, rows, stagger);
    const cost = Math.abs(stagger) + match.cost;
    // A stagger may not start a row for a Key that a row it leaves free
    // reaches: only no stagger at all starts a row where a row could serve.
    const used = new Set(match.matched);
    const strands = column.some(
      (point, i) =>
        match.matched[i] === undefined &&
        rows.some((row) => !used.has(row) && reaches(moveTo(point, row))),
    );
    if (stagger !== 0 && strands) continue;
    // A stagger is shared: at least two Keys that join rows, none of them
    // tall, must follow it, each climbing or falling nearer the stagger than
    // not at all. One raised Key alone is not a staggered column.
    const following = column.filter((point, i) => {
      const row = match.matched[i];
      if (row === undefined || point.tall) return false;
      const move = moveTo(point, row);
      return Math.abs(move - stagger) < Math.abs(move);
    }).length;
    if (stagger !== 0 && following < 2) continue;
    if (
      cheapest === undefined ||
      cost < cheapest.cost ||
      (cost === cheapest.cost && cheapest.stagger !== 0 && upper(match, cheapest))
    ) {
      cheapest = { ...match, cost, stagger };
    }
  }
  // 0 is always tried, so there is a cheapest stagger.
  return cheapest!.matched;
}

/**
 * The cheapest match of a column's Keys to rows, both in order from the top,
 * when the column is staggered by `stagger`: each Key that joins a row pays
 * how far that row's climb or fall to it differs from the stagger. Where two
 * rows are equally near, as for a Key two units tall, the Key joins the upper
 * one; where two Keys are equally near one row, the upper Key joins it.
 */
function matchWithStagger(column: KeyCentre[], rows: Row[], stagger: number): Match {
  // best[i][j]: the cheapest way to place the first i Keys among the first j rows.
  const best = column.map(() => rows.map(() => 0));
  const costOf = (i: number, j: number): number =>
    i === 0 ? 0 : j === 0 ? i * newRowCost : best[i - 1]![j - 1]!;
  const joined = (i: number, j: number) => {
    const move = moveTo(column[i - 1]!, rows[j - 1]!);
    return reaches(move) ? costOf(i - 1, j - 1) + Math.abs(move - stagger) : Infinity;
  };
  for (let i = 1; i <= column.length; i++) {
    for (let j = 1; j <= rows.length; j++) {
      best[i - 1]![j - 1] = Math.min(costOf(i, j - 1), costOf(i - 1, j) + newRowCost, joined(i, j));
    }
  }
  // Walk back from the last Key and row. Leaving a row unused first, when it
  // costs nothing more, hands the Key to an upper row; starting a new row
  // next hands the row to an upper Key.
  const matched: (Row | undefined)[] = column.map(() => undefined);
  let [i, j] = [column.length, rows.length];
  while (i > 0) {
    if (j > 0 && costOf(i, j - 1) === costOf(i, j)) {
      j -= 1;
    } else if (costOf(i - 1, j) + newRowCost === costOf(i, j)) {
      i -= 1;
    } else {
      // Neither leaving row j nor starting a row costs costOf(i, j), so the
      // Key joined row j. When j is 0, the branch above always holds.
      matched[i - 1] = rows[j - 1];
      i -= 1;
      j -= 1;
    }
  }
  return { cost: costOf(column.length, rows.length), matched };
}
