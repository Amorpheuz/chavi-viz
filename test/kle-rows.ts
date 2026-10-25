// Random rotated KLE rows for checking chavi-viz's reading of KLE against its
// oracle beyond the fixtures. Each comes from a seed, so a failing one can be
// rebuilt and read. No property-testing library: the generator is small, and
// it writes only what a KLE row can hold.
import type { KleProps, KleRow } from "../src/importers/kle.ts";

/** mulberry32: a small seeded generator of numbers in [0, 1). */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Up to eight rows of KLE. A row may open by turning, moving the
 * rotation origin, or both, with `r`, `rx` and `ry` each written alone or
 * together, so rotation groups start, carry on and end, with origins on
 * either side of zero. Any Key may be led by an `x`/`y` offset,
 * a size, or an ISO Enter's second rectangle, and any may write a field as
 * null, which KLE reads as left out. Values fall on tenths as well as
 * quarters, so the sums don't come out round.
 */
export function randomRows(seed: number): KleRow[] {
  const next = seededRandom(seed);
  const chance = (p: number): boolean => next() < p;
  const between = (low: number, high: number, step: number): number =>
    Math.round((low + next() * (high - low)) / step) * step;
  const grain = (): number => (chance(0.5) ? 0.25 : 0.1);

  const rows: KleRow[] = [];
  const rowCount = 1 + Math.floor(next() * 8);
  for (let row = 0; row < rowCount; row++) {
    const items: (string | KleProps)[] = [];
    const keyCount = 1 + Math.floor(next() * 6);
    for (let key = 0; key < keyCount; key++) {
      const props: KleProps = {};
      if (key === 0) {
        if (chance(0.4)) props.r = chance(0.2) ? 0 : between(-60, 60, chance(0.5) ? 15 : 1);
        if (chance(0.4)) props.rx = between(-2, 16, grain());
        if (chance(0.4)) props.ry = between(-2, 8, grain());
      }
      if (chance(0.3)) props.x = between(-2, 2, grain());
      if (chance(0.3)) props.y = between(-1.5, 1.5, grain());
      if (chance(0.2)) props.w = between(1, 3, 0.25);
      if (chance(0.1)) props.h = between(1, 2, 0.25);
      if (chance(0.05)) {
        props.x2 = -0.25;
        props.y2 = 0;
        props.w2 = 1.5;
        props.h2 = 1;
      }
      if (chance(0.1)) {
        const field = (["r", "rx", "ry", "x", "w"] as const)[Math.floor(next() * 5)]!;
        props[field] ??= null;
      }
      if (Object.keys(props).length > 0) items.push(props);
      items.push(`${row},${key}`);
    }
    rows.push(items);
  }
  return rows;
}
