// The render tree: what a board shows, in key units and plain text, before
// any markup. HTML is one way to draw it; a later SVG renderer can reuse it.
// It is internal and never exported.
import type { Binding, Half, Key, Keymap, LayerMode, Layout, TapHoldBinding } from "../types.ts";

export interface BoardNode {
  /** The anchor root every id on the board grows from. */
  id: string;
  headingLevel: HeadingLevel;
  layoutName: string;
  keymapName: string;
  layers: LayerNode[];
  /** The Keymap's Roles in order, unless the Legend is left out or there are none. */
  legend?: LegendItemNode[];
}

/** One Role in the Legend. */
export interface LegendItemNode {
  role: string;
  /** The Role's 1-based place in the Legend. */
  roleSlot: number;
  label: string;
}

export type HeadingLevel = 1 | 2 | 3 | 4 | 5;

export interface LayerNode {
  id: string;
  name: string;
  checked: boolean;
  /** The width the board's groups need side by side, in key units. */
  span: number;
  /**
   * The real gap between a split board's Halves, in key units, unless they
   * touch. It is negative when their boxes overlap, as when one Half's thumb
   * cluster reaches under the other's rows.
   */
  apart?: number;
  groups: GroupNode[];
}

/** A Half, or the whole of a one-piece board. */
export interface GroupNode {
  /** Which Half the group is; a one-piece board's one group is neither. */
  half?: Half;
  /** The group's box, its Keys as turned: its offset from the board's top and its size. */
  y: number;
  w: number;
  h: number;
  /** In reading order. */
  keys: KeyNode[];
}

export interface KeyNode {
  /** Placed from its group's top-left corner, before it turns. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Set on a rotated Key: clockwise degrees about the point `rx`, `ry`, from the group's corner. */
  r?: number;
  rx?: number;
  ry?: number;
  /**
   * Set on a Key whose Binding has a Role: its id, and its 1-based place in
   * the Legend. A transparent Key carries the Role of the base Binding it
   * draws; a none Key has none.
   */
  role?: string;
  roleSlot?: number;
  /** Set on a Key drawn as two rectangles, such as an ISO Enter, which base.css and themes select by. */
  shape?: "two-rectangles";
  /** Set on a Key with a second rectangle, such as an ISO Enter: offset from `x`, `y`, turning with it. */
  x2?: number;
  y2?: number;
  w2?: number;
  h2?: number;
  /** Set on a Key that falls through or does nothing; such a Key is hidden from a screen reader. */
  binding?: "transparent" | "none";
  /**
   * What a tap shows, whenever the Key draws a Binding; empty for a Binding
   * that only holds. A transparent Key draws its base Binding's.
   */
  tap?: LabelNode;
  /** What a hold shows, after the tap. */
  hold?: LabelNode;
  /**
   * On an upper Layer, what the base Key this one sits on is called: its
   * spoken base Label, else its id, else "an empty Key".
   */
  on?: string;
}

/** One Label on a Key: a tap's or a hold's. */
export interface LabelNode {
  /** The text drawn. A Layer action draws the target Layer's name. */
  text: string;
  /** Hidden words read before the text, such as "Toggle " or ", hold: ". */
  before?: string;
  /** Hidden words read instead of the text, which is then hidden from a screen reader. */
  spoken?: string;
  /** Set on a Layer action: how the Key reaches the Layer. */
  mode?: LayerMode | "hold";
  /** The id of the Layer a click on this Label switches the board to. */
  link?: string;
}

/** Rounds to a thousandth of a key unit, so floating-point noise never reaches the markup. */
const round = (n: number): number => Math.round(n * 1000) / 1000 || 0;

export function buildTree(
  layout: Layout,
  keymap: Keymap,
  {
    id,
    headingLevel,
    legend,
  }: Pick<BoardNode, "id" | "headingLevel"> & {
    /** Whether to list the Keymap's Roles as a Legend. */
    legend: boolean;
  },
): BoardNode {
  const base = keymap.layers[0]!.bindings;
  const names = new Map(keymap.layers.map((layer) => [layer.id, layer.name ?? layer.id]));
  const legendItems = keymap.roles.map((role, i): LegendItemNode => ({
    role: role.id,
    roleSlot: i + 1,
    label: role.label,
  }));
  const slots = new Map(legendItems.map((item) => [item.role, item.roleSlot]));
  const { groups, top, span, apart } = arrange(layout.keys);

  return {
    id,
    headingLevel,
    layoutName: layout.name ?? layout.id,
    keymapName: keymap.name ?? keymap.id,
    layers: keymap.layers.map((layer, i) => ({
      id: layer.id,
      name: layer.name ?? layer.id,
      checked: i === 0,
      span: round(span),
      ...(apart === undefined ? {} : { apart: round(apart) }),
      groups: groups.map(({ half, box, order }) => ({
        ...(half === undefined ? {} : { half }),
        y: round(box.y - top),
        w: round(box.w),
        h: round(box.h),
        keys: order.map((k) => {
          const key = layout.keys[k]!;
          const binding = layer.bindings[k]!;
          return {
            ...placed(key, box),
            ...roleMark(binding, base[k]!, slots),
            ...face(binding, base[k]!, key, i > 0, names),
          };
        }),
      })),
    })),
    ...(legend && legendItems.length > 0 ? { legend: legendItems } : {}),
  };
}

/**
 * A Key's Role and its place in the Legend. A transparent Key draws the base
 * Binding beneath it, so it carries that Binding's Role too, and its mark
 * shows through; a none Key does nothing, so it has none.
 */
function roleMark(
  binding: Binding,
  base: Binding,
  slots: ReadonlyMap<string, number>,
): Pick<KeyNode, "role" | "roleSlot"> {
  const shown = "transparent" in binding ? base : binding;
  // check gives each Binding its Role, and validate makes sure the Role is declared.
  const role = doesSomething(shown) ? shown.role : undefined;
  return role === undefined ? {} : { role, roleSlot: slots.get(role)! };
}

/** A box in key units: its top-left corner and its size. */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A group of Keys before any Layer: its Half, its box and its Keys' indexes in reading order. */
interface Group {
  half?: Half;
  box: Box;
  order: number[];
}

/**
 * Splits a Layout into its groups: each Half, left first, or the whole of a
 * one-piece board. Each group's box holds its Keys as turned. `top` and
 * `span` are the board's top edge and its width, and `apart` the real gap
 * between two Halves that don't touch, negative when their boxes overlap.
 */
function arrange(keys: readonly Key[]): {
  groups: Group[];
  top: number;
  span: number;
  apart?: number;
} {
  const indexes = keys.map((_, k) => k);
  const group = (members: number[], half?: Half): Group => ({
    ...(half === undefined ? {} : { half }),
    box: bounds(members.map((k) => keys[k]!)),
    order: readingOrder(keys, members),
  });
  // validate makes sure that if one Key names a Half, every Key does.
  const groups = keys.some((key) => key.half !== undefined)
    ? (["left", "right"] satisfies Half[]).flatMap((half) => {
        const members = indexes.filter((k) => keys[k]!.half === half);
        return members.length === 0 ? [] : [group(members, half)];
      })
    : [group(indexes)];
  // The whole board's box, so a Half within the other's width still fits.
  const { y: top, w: span } = bounds(keys);
  const [left, right] = groups;
  const gap = right === undefined ? 0 : right.box.x - (left!.box.x + left!.box.w);
  return round(gap) === 0 ? { groups, top, span } : { groups, top, span, apart: gap };
}

/** A Key's box, rotation, shape and second rectangle, from its group's top-left corner. */
function placed(
  key: Key,
  box: Box,
): Pick<KeyNode, "x" | "y" | "w" | "h" | "r" | "rx" | "ry" | "shape" | "x2" | "y2" | "w2" | "h2"> {
  const second = secondRectangle(key);
  const at = {
    x: round(key.x - box.x),
    y: round(key.y - box.y),
    w: round(key.w),
    h: round(key.h),
    // A second rectangle's offset is from the Key, so it moves with the Key and needs no placing.
    ...(second === undefined
      ? {}
      : {
          shape: "two-rectangles" as const,
          x2: round(second.x),
          y2: round(second.y),
          w2: round(second.w),
          h2: round(second.h),
        }),
  };
  if (key.r === 0) return at;
  // validate makes sure a rotated Key has the point it turns about.
  return { ...at, r: round(key.r), rx: round(key.rx! - box.x), ry: round(key.ry! - box.y) };
}

/** A Key's four corners as turned, in key units. */
function corners({ x, y, w, h, r, rx = 0, ry = 0 }: Key): [x: number, y: number][] {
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

/**
 * A Key's rectangles: itself, and its second rectangle when it has one, each
 * turning about the Key's origin.
 */
function rectangles(key: Key): Key[] {
  const second = secondRectangle(key);
  if (second === undefined) return [key];
  return [key, { ...key, x: key.x + second.x, y: key.y + second.y, w: second.w, h: second.h }];
}

/** A Key's second rectangle, when it has one: its offset from the Key, and its size. */
function secondRectangle({ x2, y2, w2, h2 }: Key): Box | undefined {
  // validate sets all four fields of a second rectangle, or none.
  return x2 === undefined ? undefined : { x: x2, y: y2!, w: w2!, h: h2! };
}

/** The smallest box holding every Key as turned, second rectangles included. */
function bounds(keys: readonly Key[]): Box {
  const points = keys.flatMap(rectangles).flatMap(corners);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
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
  /** Whether the point is one Key standing `tallKey` or taller as turned; never a run. */
  tall?: boolean;
}

/** How tall, in thousandths, a Key stands as turned to sit between rows and set no stagger. */
const tallKey = 1500;

/** Whether a Key, as turned, stands {@link tallKey} or taller. */
function isTall(key: Key): boolean {
  const ys = corners(key).map(([, y]) => y);
  return milli(Math.max(...ys) - Math.min(...ys)) >= tallKey;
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

/** A Key's centre, in thousandths of a key unit. */
const keyCentre = (k: number, [x, y]: [number, number]): KeyCentre => ({
  k,
  x: milli(x),
  y: milli(y),
});

/** The average height of some Keys' centres. */
const meanY = (points: KeyCentre[]): number =>
  points.reduce((sum, point) => sum + point.y, 0) / points.length;

/** The Keys in some rows, as indexes into the Layout's Keys, row by row. */
const keysIn = (rows: KeyCentre[][]): number[] => rows.flat().map((point) => point.k);

/**
 * Keys read one after another without a break: a Key on its own, or a row
 * of Keys turned together as it was written, the `line`-th of its group.
 */
interface Run {
  keys: number[];
  written?: { group: number; line: number };
}

/**
 * Keys in the order a reader meets them: in rows by their centres as turned,
 * then left to right. Keys turned together are first put in the rows they
 * were written in. Each of those rows then joins the rest whole, at its
 * leftmost Key and its average height as turned, and rows from one group
 * that share a row keep the order they were written in. When every Key is
 * turned together, as on a Layout turned as a whole, the rows as written
 * are the reading order.
 */
function readingOrder(keys: readonly Key[], members: number[]): number[] {
  const turned = (ks: number[]) =>
    ks.map((k) => ({ ...keyCentre(k, centre(keys[k]!)), tall: isTall(keys[k]!) }));
  const asWritten = (ks: number[]) =>
    ks.map((k) => {
      const key = { ...keys[k]!, r: 0 };
      return { ...keyCentre(k, centre(key)), tall: isTall(key) };
    });
  const groups = turnedTogether(keys, members);
  if (groups.length === 1 && groups[0]!.length === members.length) {
    return keysIn(inRows(asWritten(members)));
  }

  const grouped = new Set(groups.flat());
  const runs: Run[] = members.filter((k) => !grouped.has(k)).map((k) => ({ keys: [k] }));
  groups.forEach((group, g) => {
    inRows(asWritten(group)).forEach((row, line) => {
      runs.push({ keys: row.map((point) => point.k), written: { group: g, line } });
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
  for (const run of written.toSorted((a, b) => a.written!.line - b.written!.line)) {
    const lines = byGroup.get(run.written!.group);
    if (lines === undefined) byGroup.set(run.written!.group, [run]);
    else lines.push(run);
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
 * a median is one of those values, so only 0 and each climb or fall a row
 * can make are tried. No stagger, 0, is tried first and kept on a tie, which
 * makes this each Key paying its own climb or fall unless a stagger costs
 * strictly less. A stagger is passed over when it starts a row a free row
 * could take, or when fewer than two Keys that aren't tall follow it, so
 * one raised Key, or Keys standing between rows, never set the column's
 * stagger; tall Keys still pay how far they stray from it. Of staggers that tie, the match that gives each Key in turn,
 * from the top, the upper row wins, a new row counting below every row, as
 * {@link matchWithStagger} breaks its own ties.
 */
function matchToRows(column: KeyCentre[], rows: Row[]): (Row | undefined)[] {
  // A tall Key sits between rows, so its climb or fall says nothing of the
  // column's stagger: it neither sets one nor counts as following one.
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

/** A Layer's name by its id: its `name`, else its id. */
type LayerNames = ReadonlyMap<string, string>;

const doesSomething = (binding: Binding): binding is TapHoldBinding =>
  !("none" in binding) && !("transparent" in binding);

/**
 * What a Key shows on one Layer, given the base Binding beneath it. The base
 * Layer is never transparent, so a transparent Key draws the base Binding,
 * though not as a link: it is hidden from a screen reader, and dimmed.
 */
function face(
  binding: Binding,
  base: Binding,
  key: Key,
  upper: boolean,
  names: LayerNames,
): Pick<KeyNode, "binding" | "tap" | "hold" | "on"> {
  if ("none" in binding) return { binding: "none" };
  if ("transparent" in binding)
    return { binding: "transparent", ...(doesSomething(base) ? labels(base, names, false) : {}) };
  return { ...labels(binding, names, true), ...(upper ? { on: baseName(base, key, names) } : {}) };
}

const modeWords: Record<LayerMode, string> = {
  toggle: "Toggle ",
  to: "Switch to ",
  oneshot: "One-shot ",
};

/**
 * A Binding's tap and hold Labels, with the words a screen reader hears for
 * each. The Binding's spoken name belongs to the first Label it shows: the
 * tap's, or for a Binding that only holds, the hold's. A Layer action is
 * already spoken as its Layer's name, so it never takes one.
 */
function labels(
  binding: TapHoldBinding,
  names: LayerNames,
  link: boolean,
): Pick<KeyNode, "tap" | "hold"> {
  const { tap, hold, name } = binding;
  const named = name === undefined ? {} : { spoken: name };
  const layerLabel = (
    layer: string,
    mode: NonNullable<LabelNode["mode"]>,
    before: string,
  ): LabelNode => ({
    text: names.get(layer)!,
    before,
    mode,
    ...(link ? { link: layer } : {}),
  });
  const tapLabel: LabelNode =
    tap === undefined
      ? { text: "" }
      : typeof tap === "string"
        ? { text: tap, ...named }
        : layerLabel(tap.layer, tap.mode, modeWords[tap.mode]);
  if (hold === undefined) return { tap: tapLabel };
  // After a tap the hold reads as a second phrase; alone it needs no comma.
  const before = tap === undefined ? "hold: " : ", hold: ";
  return {
    tap: tapLabel,
    hold:
      typeof hold === "string"
        ? { text: hold, before, ...(tap === undefined ? named : {}) }
        : layerLabel(hold.layer, "hold", before),
  };
}

/**
 * How an upper Layer's Key names the spot it sits on: by what a reader hears
 * first from the base Key there, its first Label or that Label's spoken name.
 * A Layer key is "the Nav key", so it never reads as a Layer. When the base
 * Key does nothing, the spot is named by the Key's id.
 */
function baseName(base: Binding, key: Key, names: LayerNames): string {
  if (doesSomething(base)) {
    // validate makes sure a Binding has a tap or a hold.
    const first = base.tap ?? base.hold!;
    return typeof first === "string" ? (base.name ?? first) : `the ${names.get(first.layer)!} key`;
  }
  return key.id ?? "an empty Key";
}
