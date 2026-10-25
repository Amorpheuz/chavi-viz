// chavi-viz's own reading of keyboard-layout-editor's format, the base of
// every Importer's Geometry stage. It follows what KLE's serial.js does,
// written afresh, without using or copying serial.js or kle-serial.

/** One of KLE's rows as a definition writes it: Keys as strings, each led by any changes. */
export type KleRow = readonly (string | KleProps)[];

/**
 * The fields of a KLE object that move or shape the Keys after it. Others
 * are ignored, and KLE reads a field written as null as one left out.
 */
export interface KleProps {
  x?: number | null;
  y?: number | null;
  w?: number | null;
  h?: number | null;
  x2?: number | null;
  y2?: number | null;
  w2?: number | null;
  h2?: number | null;
  r?: number | null;
  rx?: number | null;
  ry?: number | null;
}

/**
 * A Key as KLE places it, in key units, with the string it was written as.
 * Its second rectangle is always there, the same as the first when the Key
 * has only one.
 */
export interface KleKey {
  x: number;
  y: number;
  w: number;
  h: number;
  x2: number;
  y2: number;
  w2: number;
  h2: number;
  /** Rotation in clockwise degrees about `rx`, `ry`; 0 when the Key is not rotated. */
  r: number;
  rx: number;
  ry: number;
  /** The Key's string as written, such as a VIA matrix position. */
  text: string;
}

/**
 * Places the Keys of KLE's rows as KLE does. Each Key starts where the one
 * before it ended, and each row a key unit lower. Setting `rx` or `ry` starts
 * a rotation group: the cursor moves to the rotation origin, keeping
 * whichever of `rx` and `ry` the group didn't set, and each later row starts
 * at its `rx`. As KLE requires, rotation may change only before a row's
 * first Key, and every row is a list except that the first may be an object
 * of KLE's metadata, which is skipped. Breaking either rule throws. Any item
 * in a row that isn't a Key is read as an object of changes, as KLE reads
 * it, so one with none of the fields changes nothing.
 */
export function deserialize(rows: readonly unknown[]): KleKey[] {
  const keys: KleKey[] = [];
  let x = 0;
  let y = 0;
  let w = 1;
  let h = 1;
  let x2 = 0;
  let y2 = 0;
  let w2 = 0;
  let h2 = 0;
  let r = 0;
  let rx = 0;
  let ry = 0;

  for (const [rowIndex, row] of rows.entries()) {
    if (!Array.isArray(row)) {
      if (rowIndex > 0 || typeof row !== "object" || row === null) {
        throw new Error("KLE rows are lists, except that the first may be metadata.");
      }
      continue;
    }
    for (const [index, item] of (row as KleRow).entries()) {
      if (typeof item === "string") {
        keys.push({
          x,
          y,
          w,
          h,
          x2,
          y2,
          w2: w2 === 0 ? w : w2,
          h2: h2 === 0 ? h : h2,
          r,
          rx,
          ry,
          text: item,
        });
        x += w;
        w = h = 1;
        x2 = y2 = w2 = h2 = 0;
        continue;
      }
      const movesOrigin = item.rx != null || item.ry != null;
      if (index > 0 && (item.r != null || movesOrigin)) {
        throw new Error("KLE allows rotation only before the first Key in a row.");
      }
      r = item.r ?? r;
      rx = item.rx ?? rx;
      ry = item.ry ?? ry;
      if (movesOrigin) {
        x = rx;
        y = ry;
      }
      if (item.x) x += item.x;
      if (item.y) y += item.y;
      if (item.w) w = w2 = item.w;
      if (item.h) h = h2 = item.h;
      if (item.x2) x2 = item.x2;
      if (item.y2) y2 = item.y2;
      if (item.w2) w2 = item.w2;
      if (item.h2) h2 = item.h2;
    }
    y += 1;
    x = rx;
  }
  return keys;
}
