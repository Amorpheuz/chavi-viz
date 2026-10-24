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
  { id, headingLevel }: Pick<BoardNode, "id" | "headingLevel">,
): BoardNode {
  const base = keymap.layers[0]!.bindings;
  const names = new Map(keymap.layers.map((layer) => [layer.id, layer.name ?? layer.id]));
  const { groups, top, apart } = arrange(layout.keys);
  const span = groups.reduce((sum, group) => sum + group.box.w, 0) + (apart ?? 0);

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
          return {
            ...placed(key, box),
            ...face(layer.bindings[k]!, base[k]!, key, i > 0, names),
          };
        }),
      })),
    })),
  };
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
 * one-piece board. Each group's box holds its Keys as turned. `top` is the
 * board's top edge, and `apart` the real gap between two Halves that don't
 * touch, negative when their boxes overlap.
 */
function arrange(keys: readonly Key[]): { groups: Group[]; top: number; apart?: number } {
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
  const top = Math.min(...groups.map(({ box }) => box.y));
  const [left, right] = groups;
  const gap = right === undefined ? 0 : right.box.x - (left!.box.x + left!.box.w);
  return round(gap) === 0 ? { groups, top } : { groups, top, apart: gap };
}

/** A Key's box and rotation, from its group's top-left corner. */
function placed(key: Key, box: Box): Pick<KeyNode, "x" | "y" | "w" | "h" | "r" | "rx" | "ry"> {
  const at = { x: round(key.x - box.x), y: round(key.y - box.y), w: round(key.w), h: round(key.h) };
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

/** The smallest box holding every Key as turned. */
function bounds(keys: readonly Key[]): Box {
  const points = keys.flatMap(corners);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** A Key's centre as turned. */
function centre(key: Key): [x: number, y: number] {
  const points = corners(key);
  const mean = (axis: 0 | 1) => points.reduce((sum, point) => sum + point[axis], 0) / 4;
  return [mean(0), mean(1)];
}

/** A Key's centre as turned, as reading order sees it. */
interface Spot {
  k: number;
  x: number;
  y: number;
}

/** A row being built, column by column: its Keys so far, and its last Key's height. */
interface Row {
  spots: Spot[];
  y: number;
}

/**
 * What it costs to start a new row for a Key, against moving a row this far
 * from one column to the next. A stagger is local, so a row may climb or
 * fall by most of a key between neighbouring columns.
 */
const newRow = 0.75;

/**
 * Keys in the order a reader meets them: in rows by their centres as turned,
 * then left to right. Rows are built a column at a time: each column's Keys
 * are matched, in order from the top, to the rows so far by how little each
 * row has to climb or fall, so a column staggered up or down stays in its
 * rows. Rows are then read from the top by their average height.
 */
function readingOrder(keys: readonly Key[], members: number[]): number[] {
  // Rounded like the markup, so floating-point noise never decides a row.
  const spots = members
    .map((k): Spot => {
      const [x, y] = centre(keys[k]!);
      return { k, x: round(x), y: round(y) };
    })
    .toSorted((a, b) => a.x - b.x || a.y - b.y);

  const columns: Spot[][] = [];
  for (const spot of spots) {
    const column = columns.at(-1);
    if (column !== undefined && spot.x - column[0]!.x < 0.5) column.push(spot);
    else columns.push([spot]);
  }

  const rows: Row[] = [];
  for (const column of columns) {
    const topFirst = column.toSorted((a, b) => a.y - b.y);
    const open = rows.toSorted((a, b) => a.y - b.y);
    match(topFirst, open).forEach((row, i) => {
      const spot = topFirst[i]!;
      if (row === undefined) rows.push({ spots: [spot], y: spot.y });
      else Object.assign(row, { spots: [...row.spots, spot], y: spot.y });
    });
  }

  const height = (row: Row) => row.spots.reduce((sum, spot) => sum + spot.y, 0) / row.spots.length;
  return rows
    .toSorted((a, b) => height(a) - height(b) || a.spots[0]!.x - b.spots[0]!.x)
    .flatMap((row) => row.spots.toSorted((a, b) => a.x - b.x).map((spot) => spot.k));
}

/**
 * Matches a column's Keys, top first, to rows, top first, keeping both in
 * order: a Key joins the row it moves least from, or starts a new one when
 * every row is `newRow` or more away. Where two rows are equally near, as for
 * a Key two units tall, the Key joins the upper one. Returns each Key's row,
 * or undefined for a new one.
 */
function match(spots: Spot[], rows: Row[]): (Row | undefined)[] {
  // cost[i][j]: the cheapest way to place the first i Keys among the first j rows.
  const cost = spots.map(() => rows.map(() => 0));
  const at = (i: number, j: number): number =>
    i === 0 ? 0 : j === 0 ? i * newRow : cost[i - 1]![j - 1]!;
  const step = (i: number, j: number) => Math.abs(spots[i - 1]!.y - rows[j - 1]!.y);
  for (let i = 1; i <= spots.length; i++) {
    for (let j = 1; j <= rows.length; j++) {
      const joined = step(i, j) < newRow ? at(i - 1, j - 1) + step(i, j) : Infinity;
      cost[i - 1]![j - 1] = Math.min(at(i, j - 1), at(i - 1, j) + newRow, joined);
    }
  }
  // Walk back from the last Key and row. Skipping a row first, when it costs
  // nothing more, leaves the Key to an upper row.
  const placed: (Row | undefined)[] = spots.map(() => undefined);
  let [i, j] = [spots.length, rows.length];
  while (i > 0) {
    if (j > 0 && at(i, j - 1) === at(i, j)) j--;
    else if (j > 0 && step(i, j) < newRow && at(i - 1, j - 1) + step(i, j) === at(i, j)) {
      placed[--i] = rows[--j];
    } else i--;
  }
  return placed;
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
