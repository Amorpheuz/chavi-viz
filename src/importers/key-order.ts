// The key-order check: whether an earlier Layout lists a board's Keys in
// another order than a fresh import does. Between imports from one source a
// shape is one switch, so Merge carries ids and edits over by shape. An
// earlier Layout from another source can list the same shapes in another
// order, and then a shape is often another switch, so the Importer that
// can be given one stops instead.
import { count, Issues, type Issue } from "../issues.ts";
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
 * another order than the fresh one; none where it doesn't. A previous
 * Layout from VIA or Vial often does, and its ids and edits would land on
 * the wrong Keys. It names the two Keys by where they sit, as the owner
 * finds them on the board, not by their places in a Layout the owner never
 * sees.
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

/**
 * The checks on a kept Layout's Keys against the Layout the info gives,
 * whose Keys the keymap's keycodes follow in `LAYOUT` order, so the kept
 * Layout's k-th Key takes the k-th keycode. A different Key count is a
 * `kept-layout-count-mismatch` error at `/keepLayout/keys`. A kept Key
 * that matches a fresh Key by shape, `x y w h r rx ry` and second
 * rectangle as Merge has it, at another place is a `key-order-changed`
 * error at the first such kept Key: it would take another Key's keycode,
 * as every Key of a Layout from VIA or Vial, or one shifted by a place,
 * would. The re-import check asks only that matching Keys go up in
 * order, as Merge pairs Keys by shape; kept Keys are paired by place, so
 * each matching one must be at its own. Fewer than half the kept
 * Keys matching a fresh Key by shape leave the order unchecked, as for
 * another board's Layout or one moved as a whole: a
 * `kept-layout-unchecked` warning at `/keepLayout/keys`. Keys whose
 * position the owner corrected match nothing, and are passed over; one
 * moved exactly onto another Key's position is taken for misplaced.
 */
export function keptLayoutIssues(kept: readonly unknown[], fresh: readonly unknown[]): Issue[] {
  const issues = new Issues();
  if (kept.length !== fresh.length) {
    issues.error(
      "kept-layout-count-mismatch",
      "/keepLayout/keys",
      `The kept Layout has ${count(kept.length, "Key")}, but this layout has ${count(fresh.length, "Key")}. The keymap gives one keycode to each of this layout's Keys in its \`LAYOUT\` order, so a kept Layout must list the same Keys: keep one imported from QMK with the layout the keymap names, and change only its Keys' positions.`,
    );
    return issues.list;
  }
  // The fresh Keys' places by shape.
  const places = new Map<string, Set<number>>();
  for (let place = 0; place < fresh.length; place++) {
    const shape = shapeOf(fresh[place]);
    if (shape === undefined) continue;
    const found = places.get(shape);
    if (found === undefined) places.set(shape, new Set([place]));
    else found.add(place);
  }
  let matched = 0;
  for (let place = 0; place < kept.length; place++) {
    const shape = shapeOf(kept[place]);
    const found = shape === undefined ? undefined : places.get(shape);
    if (found === undefined) continue;
    if (found.has(place)) {
      matched++;
      continue;
    }
    const [freshPlace] = found;
    issues.error(
      "key-order-changed",
      `/keepLayout/keys/${place}`,
      `The kept Layout isn't in this layout's \`LAYOUT\` order, as one imported from VIA or Vial often isn't: its Key ${place}${described(kept[place])} is this layout's Key ${freshPlace}. The keymap's keycodes follow that order, so they would land on the wrong Keys; the import stops and nothing is written. Keep a Layout imported from QMK with the layout the keymap names, and change only its Keys' positions.`,
    );
    return issues.list;
  }
  if (matched * 2 < kept.length) {
    issues.warning(
      "kept-layout-unchecked",
      "/keepLayout/keys",
      `Only ${matched} of the kept Layout's ${count(kept.length, "Key")} ${matched === 1 ? "matches" : "match"} a Key of this layout by x, y, size and turn, so whether it lists them in this layout's \`LAYOUT\` order can't be checked: it may be another board's Layout, or one moved as a whole. Its k-th Key takes the keymap's k-th keycode; check that each lands where it should.`,
    );
  }
  return issues.list;
}
