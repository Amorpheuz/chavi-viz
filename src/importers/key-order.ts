// The key-order check: whether an earlier Layout lists a board's Keys in
// another order than a fresh import does. Between imports from one source a
// shape is one switch, so Merge carries ids and edits over by shape. An
// earlier Layout from another source can list the same shapes in another
// order, and then a shape is often another switch, so the Importer that
// can be given one stops instead.
import { Issues, type Issue } from "../issues.ts";
import { described, shapeOf } from "./merge.ts";

/**
 * Where the order breaks: the first previous Key, by its place in the
 * previous Layout, whose matching fresh Key comes before the fresh Key
 * matched just ahead of it, which is `ahead`.
 */
export interface KeyOrderBreak {
  /** The previous Key out of order, by its place in the previous Layout. */
  previous: number;
  /** The fresh Key it matches, by its place in the fresh Layout. */
  fresh: number;
  /** The previous Key matched just ahead of it, and the fresh Key that one matches. */
  ahead: { previous: number; fresh: number };
}

/**
 * The first break in order between a previous Layout's Keys and a fresh
 * import's, or undefined where there is none. Keys match by shape, `x y w
 * h r rx ry` and second rectangle as Merge has it, across the whole board
 * whatever their Half, Keys of one shape taken in order. Taking the
 * previous Keys in their order, the order breaks where a matched fresh Key
 * comes before the one matched just ahead of it. Keys that match nothing,
 * as a layout option adds or takes away, are passed over. It reads the
 * previous Keys as written and never throws, and its time grows with the
 * Key count alone, so any Keys are safe to give it.
 */
export function keyOrderBreak(
  previous: readonly unknown[],
  fresh: readonly unknown[],
): KeyOrderBreak | undefined {
  // The fresh Keys of each shape, in order, and how many of them are taken.
  const byShape = new Map<string, { places: number[]; taken: number }>();
  for (let place = 0; place < fresh.length; place++) {
    const shape = shapeOf(fresh[place]);
    if (shape === undefined) continue;
    const found = byShape.get(shape);
    if (found === undefined) byShape.set(shape, { places: [place], taken: 0 });
    else found.places.push(place);
  }
  let ahead: { previous: number; fresh: number } | undefined;
  for (let place = 0; place < previous.length; place++) {
    const shape = shapeOf(previous[place]);
    const found = shape === undefined ? undefined : byShape.get(shape);
    if (found === undefined || found.taken === found.places.length) continue;
    const match = found.places[found.taken++]!;
    if (ahead !== undefined && match < ahead.fresh) {
      return { previous: place, fresh: match, ahead };
    }
    ahead = { previous: place, fresh: match };
  }
  return undefined;
}

/**
 * A `key-order-changed` error at the first previous Key out of order, under
 * `/previous/layout`, where an earlier import lists the board's Keys in
 * another order than the fresh one; none where it doesn't. It names the
 * two Keys by where they sit, as the owner finds them on the board, not
 * by their places in a Layout the owner never sees. A previous
 * Layout from VIA or Vial often does, and its ids and edits would land on
 * the wrong Keys.
 */
export function previousOrderIssues(
  previous: readonly unknown[],
  fresh: readonly unknown[],
): Issue[] {
  const broken = keyOrderBreak(previous, fresh);
  if (broken === undefined) return [];
  const issues = new Issues();
  issues.error(
    "key-order-changed",
    `/previous/layout/keys/${broken.previous}`,
    `The previous Layout lists the board's Keys in another order than this layout does, as an import from VIA or Vial can: its Key ${broken.previous}${described(previous[broken.previous])} comes after its Key ${broken.ahead.previous}${described(previous[broken.ahead.previous])}, but this layout lists the two the other way round. Carried over by shape, its ids and edits could land on the wrong Keys, so the import stops and nothing is written. Import into an empty folder, or under another \`id\`.`,
  );
  return issues.list;
}
