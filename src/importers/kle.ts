// chavi-viz's own reading of keyboard-layout-editor's format, which every
// Importer places a Layout's Keys with. It follows what KLE's serial.js does,
// written afresh, without using or copying serial.js or kle-serial.

/** One of KLE's rows as a definition writes it: Keys as strings, each led by any changes. */
export type KleRow = readonly (string | KleProps)[];

/** Where KLE puts a Key, its shape and how it turns, in key units. */
export interface KleGeometry {
  /** Distance from the left edge, before rotation. */
  x: number;
  /** Distance from the top edge, before rotation. */
  y: number;
  /** Width. */
  w: number;
  /** Height. */
  h: number;
  /** The x of a second rectangle, such as an ISO Enter's: an offset from `x`. */
  x2: number;
  /** The y of the second rectangle: an offset from `y`. */
  y2: number;
  /** The width of the second rectangle. */
  w2: number;
  /** The height of the second rectangle. */
  h2: number;
  /** Rotation in clockwise degrees about `rx`, `ry`; 0 when the Key is not rotated. */
  r: number;
  /** The x of the point the Key turns about. */
  rx: number;
  /** The y of the point the Key turns about. */
  ry: number;
}

/**
 * The fields of a KLE object that move, shape or mark the Keys after it.
 * Others are ignored, and KLE reads a field written as null as one left out.
 */
export type KleProps = { [Field in keyof KleGeometry]?: number | null } & {
  /** How the legends sit on the Keys from here on; see {@link KleKey.align}. */
  a?: number | null;
  /** Whether the next Key is a decal: drawn, but not a key at all. */
  d?: boolean | null;
};

/**
 * A Key as KLE places it, with the string it was written as. Its second
 * rectangle is always there, the same as the first when the Key has only one.
 */
export interface KleKey extends KleGeometry {
  /** The Key's string as written: its legends, one per line, such as a VIA matrix position. */
  text: string;
  /**
   * KLE's alignment flags for the legends, 4 unless a row set `a`: 1 centres
   * them across the Key, 2 centres them down it, and 4 centres the front
   * legends. Which line of `text` is which legend depends on them.
   */
  align: number;
  /** Whether the Key is a decal, such as a logo, rather than a key. */
  decal: boolean;
  /** Where the Key is written: `rows[row][item]`. */
  row: number;
  item: number;
}

/** Why KLE refuses a row, and where: `rows[row]`, or `rows[row][item]`. */
export class KleRowError extends Error {
  override name = "KleRowError";
  readonly row: number;
  readonly item: number | undefined;

  constructor(message: string, row: number, item?: number) {
    super(message);
    this.row = row;
    this.item = item;
  }
}

/**
 * Places the Keys of KLE's rows as KLE does. Each Key starts where the one
 * before it ended, and each row a key unit lower. Setting `rx` or `ry` starts
 * a rotation group: the cursor moves to the rotation origin, keeping
 * whichever of `rx` and `ry` the group didn't set, and each later row starts
 * at its `rx`. As KLE requires, rotation may change only before a row's
 * first Key, and every row is a list except that the first may be an object
 * of KLE's metadata, which is skipped. Breaking either rule throws. Any other
 * item in a row is read for the fields it has, as KLE reads it.
 *
 * @throws {KleRowError} when KLE would refuse a row.
 */
export function placeKleKeys(rows: readonly unknown[]): KleKey[] {
  const keys: KleKey[] = [];
  // The next Key's geometry. A second rectangle's size of 0 means it has
  // none yet, and takes the first's when the Key is placed.
  const at: KleGeometry = {
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    x2: 0,
    y2: 0,
    w2: 0,
    h2: 0,
    r: 0,
    rx: 0,
    ry: 0,
  };
  let align = 4;
  let decal = false;

  for (const [rowIndex, row] of rows.entries()) {
    if (!Array.isArray(row)) {
      if (rowIndex > 0 || typeof row !== "object" || row === null) {
        throw new KleRowError(
          "KLE rows are lists, except that the first may be metadata.",
          rowIndex,
        );
      }
      continue;
    }
    const items: readonly unknown[] = row;
    for (const [itemIndex, item] of items.entries()) {
      if (typeof item === "string") {
        keys.push({
          ...at,
          w2: at.w2 === 0 ? at.w : at.w2,
          h2: at.h2 === 0 ? at.h : at.h2,
          text: item,
          align,
          decal,
          row: rowIndex,
          item: itemIndex,
        });
        Object.assign(at, { x: at.x + at.w, w: 1, h: 1, x2: 0, y2: 0, w2: 0, h2: 0 });
        decal = false;
        continue;
      }
      // KLE reads fields off whatever it finds, without checking their types.
      const props = (typeof item === "object" && item !== null ? item : {}) as KleProps;
      const movesOrigin = props.rx != null || props.ry != null;
      if (itemIndex > 0 && (props.r != null || movesOrigin)) {
        throw new KleRowError(
          "KLE allows rotation only before the first Key in a row.",
          rowIndex,
          itemIndex,
        );
      }
      at.r = props.r ?? at.r;
      at.rx = props.rx ?? at.rx;
      at.ry = props.ry ?? at.ry;
      if (movesOrigin) {
        at.x = at.rx;
        at.y = at.ry;
      }
      if (props.x) at.x += props.x;
      if (props.y) at.y += props.y;
      if (props.w) at.w = at.w2 = props.w;
      if (props.h) at.h = at.h2 = props.h;
      if (props.x2) at.x2 = props.x2;
      if (props.y2) at.y2 = props.y2;
      if (props.w2) at.w2 = props.w2;
      if (props.h2) at.h2 = props.h2;
      align = props.a ?? align;
      decal = props.d ?? decal;
    }
    at.y += 1;
    at.x = at.rx;
  }
  return keys;
}
