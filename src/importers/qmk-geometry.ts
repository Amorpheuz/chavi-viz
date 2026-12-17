// QMK's geometry, drawn as the board looks: QMK lists every Key as one
// rectangle, so an ISO Enter needs its second, and a layout can list Keys
// drawn over each other.
import type { BuiltKey } from "./build.ts";

/** A rectangle in key units. */
interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The most two rectangles can share, in square units, and still not count
 * as drawn over each other, as some layouts are a hundredth of a unit out.
 * The epsilon keeps a share of exactly 0.1 from counting by a float's slip.
 */
const slip = 0.1 + 1e-9;

/**
 * The most times one import measures one rectangle against another: every
 * pair of a layout of about 6,300 Keys, where real ones have a few
 * hundred. A hostile layout stops here rather than taking minutes.
 */
const budget = 20_000_000;

/**
 * A QMK layout's Keys drawn as the board looks, and which of them QMK
 * lists over each other.
 *
 * Two unturned Keys overlap when they share more than 0.1 square units as
 * QMK lists them; `overlapping` holds their places in the layout, in order.
 *
 * Each ISO Enter is completed: an unturned Key 1.25u wide and 2u tall gets
 * a second rectangle 0.25u further left over its upper half, as KLE draws
 * an ISO Enter, where no other unturned Key shares more than 0.1 square
 * units of that space. Elsewhere it stays a plain rectangle.
 *
 * Every pair is measured, then each ISO Enter's space checked, up to
 * {@link budget} measurements in all. If the pairs spend it, `measured` is
 * false and `overlapping` holds the Keys found so far. If anything spends
 * it, `checked` is false and no ISO Enter is completed.
 */
export function drawQmkKeys(keys: readonly BuiltKey[]): {
  keys: BuiltKey[];
  overlapping: number[];
  measured: boolean;
  checked: boolean;
} {
  // The unturned Keys' places and edges, side by side for a fast loop.
  const places: number[] = [];
  keys.forEach((key, k) => {
    if (key.r === 0) places.push(k);
  });
  const count = places.length;
  const left = new Float64Array(count);
  const top = new Float64Array(count);
  const right = new Float64Array(count);
  const bottom = new Float64Array(count);
  places.forEach((k, i) => {
    const key = keys[k]!;
    left[i] = key.x;
    top[i] = key.y;
    right[i] = key.x + key.w;
    bottom[i] = key.y + key.h;
  });
  /** Whether unturned Key `i` shares more than {@link slip} square units with a rectangle. */
  const overlaps = (i: number, rect: Rect): boolean => {
    const width = Math.min(right[i]!, rect.right) - Math.max(left[i]!, rect.left);
    const height = Math.min(bottom[i]!, rect.bottom) - Math.max(top[i]!, rect.top);
    return width > 0 && height > 0 && width * height > slip;
  };

  let spent = 0;
  let measured = true;
  const over = new Uint8Array(keys.length);
  pairs: for (let a = 0; a < count; a++) {
    const rect = { left: left[a]!, top: top[a]!, right: right[a]!, bottom: bottom[a]! };
    for (let b = a + 1; b < count; b++) {
      if (++spent > budget) {
        measured = false;
        break pairs;
      }
      if (overlaps(b, rect)) {
        over[places[a]!] = 1;
        over[places[b]!] = 1;
      }
    }
  }

  // Each ISO Enter's space, checked against every other unturned Key.
  const drawn: BuiltKey[] = [];
  let checked = measured;
  for (let k = 0; k < keys.length && checked; k++) {
    const key = keys[k]!;
    if (!isIsoEnter(key)) {
      drawn.push(key);
      continue;
    }
    const space = { left: key.x - 0.25, top: key.y, right: key.x, bottom: key.y + 1 };
    let free = true;
    for (let i = 0; i < count && free && checked; i++) {
      if (++spent > budget) checked = false;
      else if (places[i] !== k && overlaps(i, space)) free = false;
    }
    drawn.push(free ? { ...key, x2: -0.25, y2: 0, w2: 1.5, h2: 1 } : key);
  }

  const overlapping: number[] = [];
  over.forEach((marked, k) => {
    if (marked === 1) overlapping.push(k);
  });
  return { keys: checked ? drawn : [...keys], overlapping, measured, checked };
}

/** A Key shaped as QMK lists an ISO Enter. */
const isIsoEnter = (key: BuiltKey): boolean => key.r === 0 && key.w === 1.25 && key.h === 2;
