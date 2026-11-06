// Reading order: the order a reader meets a Half's Keys in, which is the
// order of each Half's list in the markup. A Half whose Keys name Lines is
// read by them; any other Half is read by where its Keys sit. The renderer
// lays out that order, and validate checks a Half's Lines against it, or
// warns when geometry's reading of a Half without them is a close call.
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
export interface KeyCentre {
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
 * The rule geometry reads a Half by, as the numbers {@link closeCall} nudges
 * to ask whether a slightly different rule would read the Half differently.
 */
interface Rule {
  /**
   * What it costs, in thousandths, to start a new row for a Key, against
   * moving a row that far from one column to the next. A stagger is local,
   * so a row may climb or fall by most of a key between neighbouring columns.
   */
  newRowCost: number;
  /**
   * Whether a tie goes to the lower row and the lower Key: a Key equally
   * near two rows, two Keys equally near one row, and two staggers that cost
   * the same.
   */
  tiesLower: boolean;
  /** What a column's shared stagger is charged, as a share of its size. */
  staggerWeight: number;
  /** Whether a column may share a stagger at all. */
  sharedStagger: boolean;
}

/** The rule reading order is: a new row at 0.75 units, ties to the upper, a stagger at its size. */
const shipped: Rule = { newRowCost: 750, tiesLower: false, staggerWeight: 1, sharedStagger: true };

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

/** The average height of some Keys' centres, or of some places. */
export const meanY = (points: readonly { y: number }[]): number =>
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
  return readByLines(keys, members)
    ? byLines(keys, members)
    : byGeometry(keys, members, shipped).order;
}

/**
 * A Half's Keys in the rows geometry reads them in, top first, each in
 * reading order, as indexes into the Layout's Keys. Lines are not looked at.
 */
export function geometryRows(keys: readonly Key[], members: number[]): number[][] {
  return byGeometry(keys, members, shipped).rowOrder;
}

/** One Line of a Half, as a reader meets it. */
export interface ReadLine {
  /** The Line its Keys name, or none when geometry reads the Half. */
  line?: number;
  /** Its Keys in reading order, as indexes into the Layout's. */
  keys: number[];
}

/**
 * A Half's Keys Line by Line, in the order a reader meets them: the Lines
 * its Keys name, lowest first, each with its number, or else the rows
 * geometry reads it in, top first, with none. Numbering the Half with the
 * second, from 0, keeps its reading order: a Line reads left to right, so a
 * row geometry reads otherwise, as it can a row of Keys turned together,
 * splits into consecutive Lines wherever its next Key stands to the left.
 */
export function readingLines(keys: readonly Key[], members: number[]): ReadLine[] {
  if (readByLines(keys, members)) {
    return linesOf(keys, members).map(({ line, centres }) => ({
      line,
      keys: centres.map((point) => point.k),
    }));
  }
  const centres = new Map(frameCentres(keys, members).map((point) => [point.k, point]));
  // Whether a Line reads Key b after Key a: left to right, then top to bottom.
  const after = (a: number, b: number) => {
    const [p, q] = [centres.get(a)!, centres.get(b)!];
    return q.x > p.x || (q.x === p.x && q.y > p.y);
  };
  return byGeometry(keys, members, shipped).rowOrder.flatMap((row) => {
    const lines = [[row[0]!]];
    for (const k of row.slice(1)) {
      const line = lines.at(-1)!;
      if (after(line.at(-1)!, k)) line.push(k);
      else lines.push([k]);
    }
    return lines.map((line) => ({ keys: line }));
  });
}

/** Whether a Half is read by its Lines: whether its Keys name them. */
const readByLines = (keys: readonly Key[], members: number[]): boolean =>
  members.some((k) => keys[k]!.line !== undefined);

/**
 * Whether a Half's groups of Keys turned together are one group holding
 * every Key of it, as on a Layout turned as a whole.
 */
const turnedAsWhole = (groups: number[][], members: number[]): boolean =>
  groups.length === 1 && groups[0]!.length === members.length;

/**
 * A Half's Keys' centres in the frame the Half is read in: as turned, or
 * before turning when the Half is turned as a whole, so such a Half reads
 * as it was written.
 */
export function frameCentres(keys: readonly Key[], members: number[]): KeyCentre[] {
  const unturned = turnedAsWhole(turnedTogether(keys, members), members);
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
          `Line ${line}${which} is read after Line ${below.line}, but its Keys sit ${units(meanY(below.centres) - height)} above that Line's on average. Lines are read smallest number first, so check their numbers.`,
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
 * A Key, or a run of Keys read one after another, where geometry read it:
 * its Keys, as indexes into the Layout's, and the centre it was read at.
 */
interface Place {
  keys: number[];
  x: number;
  y: number;
  tall: boolean;
}

/** A Half read by geometry, and what was seen on the way, for {@link closeCall} to judge. */
interface Reading {
  /** The Half's Keys in reading order. */
  order: number[];
  /** The same Keys in the rows the last pass built, top first, each in reading order. */
  rowOrder: number[][];
  /** The rows the last pass built, top first, each left to right. */
  rows: Place[][];
  /** The columns the last pass built them from, left first, each top first. */
  columns: Place[][];
  /** Keys, none of them tall, that stood exactly a new row's cost from their nearest row. */
  boundary: number[];
}

/**
 * A Half's Keys by geometry: in rows by their centres as turned, then left
 * to right. Keys turned together are first put in the rows they were
 * written in. Each of those rows then joins the rest whole, at its leftmost
 * Key and its average height as turned, and rows from one group that share
 * a row keep the order they were written in. When every Key is turned
 * together, as on a Layout turned as a whole, the rows as written are the
 * reading order.
 */
function byGeometry(keys: readonly Key[], members: number[], rule: Rule): Reading {
  const turned = (ks: number[]) => ks.map((k) => keyCentre(k, keys[k]!));
  const asWritten = (ks: number[]) => ks.map((k) => keyCentre(k, { ...keys[k]!, r: 0 }));
  const groups = turnedTogether(keys, members);
  if (turnedAsWhole(groups, members)) {
    const read = inRows(asWritten(members), rule);
    const place = ({ k, x, y, tall }: KeyCentre): Place => ({ keys: [k], x, y, tall });
    return {
      order: keysIn(read.rows),
      rowOrder: read.rows.map((row) => keysIn([row])),
      rows: read.rows.map((row) => row.map(place)),
      columns: read.columns.map((column) => column.map(place)),
      boundary: read.boundary.map((point) => point.k),
    };
  }

  const boundary: number[] = [];
  const grouped = new Set(groups.flat());
  const runs: Run[] = members.filter((k) => !grouped.has(k)).map((k) => ({ keys: [k] }));
  groups.forEach((group, g) => {
    const written = inRows(asWritten(group), rule);
    boundary.push(...written.boundary.map((point) => point.k));
    written.rows.forEach((row, r) => {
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
  const read = inRows(points, rule);
  const place = ({ k, x, y, tall }: KeyCentre): Place => ({ keys: runs[k]!.keys, x, y, tall });
  boundary.push(...read.boundary.flatMap((point) => runs[point.k]!.keys));
  const rowOrder = read.rows.map((row) =>
    inWrittenOrder(row.map((point) => runs[point.k]!)).flatMap((run) => run.keys),
  );
  return {
    order: rowOrder.flat(),
    rowOrder,
    rows: read.rows.map((row) => row.map(place)),
    columns: read.columns.map((column) => column.map(place)),
    boundary,
  };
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

/** Points in rows, and the columns they were built from; see {@link inRows}. */
interface Rows {
  /** The rows, top first, each left to right. */
  rows: KeyCentre[][];
  /** The columns, left first, each top first. */
  columns: KeyCentre[][];
  /** Points, none of them tall, that stood exactly a new row's cost from their nearest row. */
  boundary: KeyCentre[];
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
function inRows(points: KeyCentre[], rule: Rule): Rows {
  const columns: KeyCentre[][] = [];
  for (const point of points.toSorted((a, b) => a.x - b.x || a.y - b.y)) {
    const column = columns.at(-1);
    if (column !== undefined && point.x - column[0]!.x < columnWidth) column.push(point);
    else columns.push([point]);
  }

  const rows: Row[] = [];
  const boundary: KeyCentre[] = [];
  const topFirst = columns.map((column) => column.toSorted((a, b) => a.y - b.y));
  for (const column of topFirst) {
    const open = rows.toSorted((a, b) => a.lastY - b.lastY);
    for (const point of column) {
      const nearest = Math.min(...open.map((row) => Math.abs(moveTo(point, row))));
      if (!point.tall && nearest === rule.newRowCost) boundary.push(point);
    }
    matchToRows(column, open, rule).forEach((row, i) => {
      const point = column[i]!;
      if (row === undefined) {
        rows.push({ centres: [point], lastY: point.y });
      } else {
        row.centres.push(point);
        row.lastY = point.y;
      }
    });
  }

  // Columns join left to right, so a row's first Key is its leftmost.
  return {
    rows: rows
      .toSorted((a, b) => meanY(a.centres) - meanY(b.centres) || a.centres[0]!.x - b.centres[0]!.x)
      .map((row) => row.centres.toSorted((a, b) => a.x - b.x)),
    columns: topFirst,
    boundary,
  };
}

/** How far a row climbs (below 0) or falls to reach a Key. */
const moveTo = (point: KeyCentre, row: Row): number => point.y - row.lastY;

/** Whether a row can reach a Key: a Key a new row's cost or more away starts a new row. */
const reaches = (move: number, rule: Rule): boolean => Math.abs(move) < rule.newRowCost;

/** A column's Keys matched to rows: each Key's row, or undefined for a new one, and the cost. */
interface Match {
  cost: number;
  matched: (Row | undefined)[];
}

/**
 * Matches a column's Keys, top first, to rows, top first, keeping both in
 * order: a Key joins a row that reaches it, or starts a new one for
 * the rule's new-row cost. A column may be staggered up or down as a whole,
 * so it pays once for a stagger it shares, and each Key that joins a row pays
 * how far that row's climb or fall differs from the stagger. For any one
 * match, the cheapest stagger is a median of its climbs and falls together
 * with 0, and a median is one of those values, so only 0 and the climbs and
 * falls Keys that aren't tall can make are tried. No stagger, 0, is tried
 * first and kept on a tie, which makes this each Key paying its own climb or
 * fall unless a stagger costs strictly less. Of staggers that tie, the match
 * that gives each Key in turn, from the top, the upper row wins, a new row
 * counting below every row, as {@link matchWithStagger} breaks its own ties;
 * a rule whose ties go lower gives it the lower. The loop passes over the
 * staggers no column shares.
 */
function matchToRows(column: KeyCentre[], rows: Row[], rule: Rule): (Row | undefined)[] {
  // A tall Key sits between rows, so its climb or fall says nothing of the
  // column's stagger: it neither sets one nor counts as following one,
  // though it still pays how far it strays from one.
  const moves = column.flatMap((point) =>
    point.tall ? [] : rows.map((row) => moveTo(point, row)).filter((move) => reaches(move, rule)),
  );
  const place = (row: Row | undefined) => (row === undefined ? rows.length : rows.indexOf(row));
  const upper = (a: Match, b: Match): boolean => {
    const i = a.matched.findIndex((row, i) => row !== b.matched[i]);
    return i !== -1 && place(a.matched[i]) < place(b.matched[i]);
  };
  let cheapest: (Match & { stagger: number }) | undefined;
  // A Set keeps the order things were added, so 0 comes first.
  for (const stagger of new Set([0, ...(rule.sharedStagger ? moves : [])])) {
    const match = matchWithStagger(column, rows, stagger, rule);
    const cost = Math.round(Math.abs(stagger) * rule.staggerWeight) + match.cost;
    // A stagger may not start a row for a Key that a row it leaves free
    // reaches: only no stagger at all starts a row where a row could serve.
    const used = new Set(match.matched);
    const strands = column.some(
      (point, i) =>
        match.matched[i] === undefined &&
        rows.some((row) => !used.has(row) && reaches(moveTo(point, row), rule)),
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
    const wins = rule.tiesLower ? upper(cheapest ?? match, match) : upper(match, cheapest ?? match);
    if (
      cheapest === undefined ||
      cost < cheapest.cost ||
      (cost === cheapest.cost && cheapest.stagger !== 0 && wins)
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
 * one; where two Keys are equally near one row, the upper Key joins it. A
 * rule whose ties go lower turns both around.
 */
function matchWithStagger(column: KeyCentre[], rows: Row[], stagger: number, rule: Rule): Match {
  const { newRowCost } = rule;
  // best[i][j]: the cheapest way to place the first i Keys among the first j rows.
  const best = column.map(() => rows.map(() => 0));
  const costOf = (i: number, j: number): number =>
    i === 0 ? 0 : j === 0 ? i * newRowCost : best[i - 1]![j - 1]!;
  const joined = (i: number, j: number) => {
    const move = moveTo(column[i - 1]!, rows[j - 1]!);
    return reaches(move, rule) ? costOf(i - 1, j - 1) + Math.abs(move - stagger) : Infinity;
  };
  for (let i = 1; i <= column.length; i++) {
    for (let j = 1; j <= rows.length; j++) {
      best[i - 1]![j - 1] = Math.min(costOf(i, j - 1), costOf(i - 1, j) + newRowCost, joined(i, j));
    }
  }
  // Walk back from the last Key and row. Leaving a row unused first, when it
  // costs nothing more, hands the Key to an upper row; starting a new row
  // next hands the row to an upper Key. Ties that go lower join first.
  const matched: (Row | undefined)[] = column.map(() => undefined);
  let [i, j] = [column.length, rows.length];
  while (i > 0) {
    if (rule.tiesLower && j > 0 && joined(i, j) === costOf(i, j)) {
      matched[i - 1] = rows[j - 1];
      i -= 1;
      j -= 1;
    } else if (j > 0 && costOf(i, j - 1) === costOf(i, j)) {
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

/** What a nudge to the rule doubts: where a new row starts, which way a tie goes, or a stagger. */
type Nudged = "distance" | "tie" | "stagger";
const nudged: readonly Nudged[] = ["distance", "tie", "stagger"];

/**
 * The small changes to the rule that a close call reads differently under:
 * a new row nearer or farther, ties to the lower row, and a shared stagger
 * charged at half or one and a half times its size, or not followed at all.
 */
const nudges: { doubt: Nudged; rule: Rule }[] = [
  { doubt: "distance", rule: { ...shipped, newRowCost: 650 } },
  { doubt: "distance", rule: { ...shipped, newRowCost: 850 } },
  { doubt: "tie", rule: { ...shipped, tiesLower: true } },
  { doubt: "stagger", rule: { ...shipped, staggerWeight: 0.5 } },
  { doubt: "stagger", rule: { ...shipped, staggerWeight: 1.5 } },
  { doubt: "stagger", rule: { ...shipped, sharedStagger: false } },
];

/** How close, in thousandths, two rows' average heights may be before either could be read first. */
const rowsApart = 400;

/** How far apart across, in thousandths, two columns may stand and still split a rank. */
const rankApart = 1500;
/** How many Keys, none of them tall, each column of a rank split holds at least. */
const rankKeys = 3;
/** How far, in thousandths, each pair's offset may stray from the pairs' median and stay one offset. */
const rankStray = 100;
/** The offsets, in thousandths, at which two columns with as many Keys each split a rank. */
const rankOffset = { least: 250, most: 1100 };
/** How far, in thousandths, a column one Key longer may be offset either way and still line up. */
const rankEitherWay = 700;
/**
 * How far across, in thousandths, a rank split's column may stray: under a
 * quarter unit, the smallest row stagger, so its Keys stand one above
 * another. A row-staggered board's columns stray further, and read by row.
 */
const rankStraight = 250;

/**
 * Whether a Key, not tall, has no row partner: no other Key that isn't tall
 * stands less than {@link partnerAcross} across from it and less than a unit
 * up or down. An encoder set apart or a 2u Key is lone, so a tie that moves
 * it says nothing about its rows.
 */
function isLone(point: KeyCentre, centres: KeyCentre[]): boolean {
  return (
    !point.tall &&
    !centres.some(
      (other) =>
        other !== point &&
        !other.tall &&
        Math.abs(other.x - point.x) < partnerAcross &&
        Math.abs(other.y - point.y) < 1000,
    )
  );
}

/** How far across, in thousandths, a row partner stands at most: a 2u Key's neighbour stands 1.5 away. */
const partnerAcross = 1500;

/** Why a Half's reading is a close call, with the Keys that make it one. */
type Doubt = { keys: number[] } & (
  | { kind: Nudged | "boundary" }
  | { kind: "rows-close"; gap: number }
  | { kind: "rank-split"; columns: [x: number, x: number]; offset?: number }
);

/** A Half geometry can't read with confidence: the Keys a Line would settle, and why. */
interface CloseCall {
  /** The Keys, as indexes into the Layout's, in reading order. */
  keys: number[];
  doubts: Doubt[];
}

/**
 * Whether a Half read by geometry is a close call: whether a slightly
 * different rule reads it differently, or its shape has another reading a
 * person might give it. Tall Keys are left out, since the rule fixes the row
 * they join. Its verdict and Keys stay the same under any written order.
 */
export function closeCall(keys: readonly Key[], members: number[]): CloseCall | undefined {
  const base = byGeometry(keys, members, shipped);
  const centres = frameCentres(keys, members);
  const tall = new Set(centres.filter((point) => point.tall).map((point) => point.k));
  const short = (order: number[]) => order.filter((k) => !tall.has(k));
  const doubts: Doubt[] = [];
  const doubt = (found: Doubt) => {
    if (found.keys.length > 0) doubts.push(found);
  };

  // A lone Key's tie is no evidence either way, so the tie leaves it out.
  const lone = new Set(centres.filter((point) => isLone(point, centres)).map((point) => point.k));
  for (const kind of nudged) {
    const moved = new Set(
      nudges
        .filter((nudge) => nudge.doubt === kind)
        .flatMap(({ rule }) =>
          movedBetween(short(base.order), short(byGeometry(keys, members, rule).order)),
        ),
    );
    doubt({ kind, keys: [...moved].filter((k) => kind !== "tie" || !lone.has(k)) });
  }

  base.rows.forEach((row, r) => {
    const above = base.rows[r - 1];
    if (above === undefined) return;
    // Rounded, so the gap is in whole thousandths like every distance.
    const gap = Math.round(meanY(row) - meanY(above));
    if (gap >= rowsApart) return;
    const smaller = above.length <= row.length ? above : row;
    doubt({
      kind: "rows-close",
      gap,
      keys: smaller.filter((place) => !place.tall).flatMap((place) => place.keys),
    });
  });

  for (const split of rankSplits(base)) doubt(split);
  doubt({ kind: "boundary", keys: base.boundary });

  if (doubts.length === 0) return undefined;
  const named = new Set(doubts.flatMap((found) => found.keys));
  return { keys: base.order.filter((k) => named.has(k)), doubts };
}

/** The median of some numbers: the upper of the middle two, for an even count. */
const median = (ns: number[]): number => ns.toSorted((a, b) => a - b)[ns.length >> 1]!;

/**
 * Rank splits in a Half's reading: neighbouring columns staggered against
 * each other by one offset, whose Keys geometry pairs by height where a
 * person might pair them by place in the column. With as many Keys each, the
 * columns split a rank when some pair lands in different rows. With one Key
 * more in one, they split it when they line up from the top and from the
 * bottom alike.
 */
function rankSplits({ rows, columns }: Reading): Doubt[] {
  const rowOf = new Map<number, number>();
  rows.forEach((row, r) => row.forEach((place) => place.keys.forEach((k) => rowOf.set(k, r))));
  const ofOneKey = (column: Place[]) =>
    column.filter((place) => !place.tall && place.keys.length === 1);
  const splits: Doubt[] = [];
  columns.forEach((column, c) => {
    const before = columns[c - 1];
    if (before === undefined) return;
    const xs: [number, number] = [
      Math.min(...before.map((p) => p.x)),
      Math.min(...column.map((p) => p.x)),
    ];
    if (xs[1] - xs[0] > rankApart) return;
    const [a, b] = [ofOneKey(before), ofOneKey(column)];
    if (Math.min(a.length, b.length) < rankKeys) return;
    const straight = (places: Place[]) =>
      Math.max(...places.map((p) => p.x)) - Math.min(...places.map((p) => p.x)) < rankStraight;
    if (!straight(a) || !straight(b)) return;
    const keys = [...a, ...b].map((place) => place.keys[0]!);
    /** The offset the shorter column's Keys pair at with the longer's from `shift` down, if one. */
    const offset = (short: Place[], long: Place[], shift: number): number | undefined => {
      const offsets = short.map((place, i) => long[i + shift]!.y - place.y);
      const middle = median(offsets);
      return offsets.every((o) => Math.abs(o - middle) <= rankStray) ? middle : undefined;
    };
    if (a.length === b.length) {
      const by = offset(a, b, 0);
      if (by === undefined || Math.abs(by) < rankOffset.least || Math.abs(by) > rankOffset.most)
        return;
      if (a.every((place, i) => rowOf.get(place.keys[0]!) === rowOf.get(b[i]!.keys[0]!))) return;
      splits.push({ kind: "rank-split", columns: xs, offset: by, keys });
    } else if (Math.abs(a.length - b.length) === 1) {
      const [short, long] = a.length < b.length ? [a, b] : [b, a];
      const ways = [offset(short, long, 0), offset(short, long, 1)];
      if (ways.some((by) => by === undefined || Math.abs(by) >= rankEitherWay)) return;
      splits.push({ kind: "rank-split", columns: xs, keys });
    }
  });
  return splits;
}

/**
 * The Keys that move between two orders of the same Keys: those of either
 * left out of a longest run the two share in order.
 */
function movedBetween(a: number[], b: number[]): number[] {
  if (a.length === b.length && a.every((k, i) => k === b[i])) return [];
  return [...new Set([...outsideShared(a, b), ...outsideShared(b, a)])];
}

/** The Keys of `a` left out of a longest common subsequence of `a` and `b`. */
function outsideShared(a: number[], b: number[]): number[] {
  // longest[i][j]: the longest common subsequence of a from i and b from j.
  const longest = Array.from({ length: a.length + 1 }, () =>
    Array.from({ length: b.length + 1 }, () => 0),
  );
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      longest[i]![j] =
        a[i] === b[j]
          ? longest[i + 1]![j + 1]! + 1
          : Math.max(longest[i + 1]![j]!, longest[i]![j + 1]!);
    }
  }
  const kept = new Set<number>();
  let [i, j] = [0, 0];
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      kept.add(a[i]!);
      i += 1;
      j += 1;
    } else if (longest[i + 1]![j]! >= longest[i]![j + 1]!) i += 1;
    else j += 1;
  }
  return a.filter((k) => !kept.has(k));
}

/**
 * Warns of each Half without Lines whose reading by geometry is a close
 * call, with `reading-order-unsure` at the first Key it names in reading
 * order. It is never an error: geometry still reads the Half, and Lines
 * settle it.
 */
export function checkReadingOrder(keys: readonly Key[], issues: Issues): void {
  for (const { half, members } of halvesOf(keys)) {
    if (readByLines(keys, members)) continue;
    const call = closeCall(keys, members);
    if (call === undefined) continue;
    const [whose, fix] =
      half === undefined
        ? ["The Layout's", "every Key"]
        : [`The ${half} Half's`, `the ${half} Half's Keys`];
    const one = call.keys.length === 1;
    const reasons = call.doubts.map((found) => reason(found, call.keys));
    issues.warning(
      "reading-order-unsure",
      `/keys/${call.keys[0]!}`,
      `${whose} reading order is a close call: ${named(call.keys)} could read in ${one ? "another row" : "other rows"}, and ${one ? "its position" : "their positions"} alone can't settle it, since ${reasons.join("; ")}. Give ${fix} a \`line\` to fix the order.`,
    );
  }
}

/** "Key 3", "Keys 0 and 10", "Keys 0, 10 and 20". */
function named(keys: number[]): string {
  if (keys.length === 1) return `Key ${keys[0]!}`;
  return `Keys ${keys.slice(0, -1).join(", ")} and ${keys.at(-1)!}`;
}

/**
 * What the nudges of one kind set a number of the rule to, for a message:
 * "0.65 or 0.85". Nudges that leave it as shipped are left out.
 */
function nudgedTo(doubt: Nudged, value: (rule: Rule) => number): string {
  const values = nudges
    .filter((nudge) => nudge.doubt === doubt && value(nudge.rule) !== value(shipped))
    .map((nudge) => value(nudge.rule));
  return values.length === 1
    ? String(values[0]!)
    : `${values.slice(0, -1).join(", ")} or ${values.at(-1)!}`;
}

/** Thousandths as a position, for a message: "x 0.5". */
const at = (thousandths: number): string => `x ${thousandths / 1000}`;

/**
 * Why a doubt makes a Half a close call, in a clause. Its Keys are "it" or
 * "they" when they are every Key named, and named themselves otherwise.
 */
function reason(found: Doubt, all: number[]): string {
  const keys = all.filter((k) => found.keys.includes(k));
  const one = keys.length === 1;
  const who = keys.length === all.length ? (one ? "it" : "they") : named(keys);
  const [sits, reads, rows] = one
    ? ["sits", "reads", "another row"]
    : ["sit", "read", "other rows"];
  switch (found.kind) {
    case "boundary":
      return `${who} ${sits} exactly ${units(shipped.newRowCost)} from the nearest row, where a new row starts`;
    case "distance":
      return `${who} ${reads} in ${rows} if a new row started at ${nudgedTo("distance", (rule) => rule.newRowCost / 1000)} units instead of ${units(shipped.newRowCost)}`;
    case "tie":
      return `${who} ${reads} in ${rows} if a tie between two rows went to the lower`;
    case "stagger":
      return `${who} ${reads} in ${rows} if a column's shared stagger counted ${nudgedTo("stagger", (rule) => rule.staggerWeight)} times as much, or not at all`;
    case "rows-close":
      return `two rows sit ${units(found.gap)} apart, so either could be read first`;
    case "rank-split": {
      const [left, right] = found.columns;
      return found.offset === undefined
        ? `the columns at ${at(left)} and ${at(right)} could line up from the top or from the bottom`
        : `the columns at ${at(left)} and ${at(right)} are staggered ${units(Math.abs(found.offset))} against each other, so their Keys could pair up by height or by place in the column`;
    }
  }
}
