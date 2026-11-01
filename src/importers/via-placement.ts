// How VIA moves a chosen layout option's Keys into place, as its reader
// does, so an imported build matches what VIA draws.
import { turnedBox, type PlacementRule, type Point } from "./build.ts";
import type { SourceKey } from "./geometry.ts";

/**
 * VIA's rule. A group's chosen Keys move, before turning, by the distance
 * between the top-left corners of each choice's top-left Key: the Key
 * written highest, and of those the leftmost. Its corner is its second
 * rectangle's when that one reaches higher, or as high but further left, as
 * an ISO Enter's does. The Keys keep their rotation points, so a chosen Key
 * in a turned group moves along the group's own axes. The origin is the
 * corner of the box every turned outline fills in the build of every
 * group's first choice, whichever build is chosen.
 */
export const viaPlacement: PlacementRule = {
  frame: "turned",
  shift(first, chosen) {
    const from = corner(topLeftKey(first));
    const to = corner(topLeftKey(chosen));
    return { x: to.x - from.x, y: to.y - from.y };
  },
  origin(firsts) {
    const boxes = firsts.map(turnedBox);
    return {
      x: Math.min(...boxes.map(({ left }) => left)),
      y: Math.min(...boxes.map(({ top }) => top)),
    };
  },
};

/** The Key written highest, and of those the leftmost, before turning. */
const topLeftKey = (keys: readonly SourceKey[]): SourceKey =>
  keys.reduce((best, key) => (key.y < best.y || (key.y === best.y && key.x < best.x) ? key : best));

/** A Key's top-left corner, or its second rectangle's when that one reaches higher, or further left. */
function corner({ x, y, x2, y2 }: SourceKey): Point {
  const second = y2 === 0 ? x2 < 0 : y2 < 0;
  return second ? { x: x + x2, y: y + y2 } : { x, y };
}
