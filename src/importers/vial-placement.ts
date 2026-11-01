// How Vial moves a chosen layout option's Keys into place, as its Design
// tab draws them, so an imported build matches what Vial shows.
import { outlineBox, type PlacementRule, type Point } from "./build.ts";
import type { SourceKey } from "./geometry.ts";

/**
 * Vial's rule. Each choice's Keys are boxed once turned, both rectangles
 * of every Key, and the chosen Keys move across the page, after turning, by
 * the distance between the two choices' left edges and between their top
 * edges, each on its own. So in a turned group the two choices' boxes line
 * up, not their top-left Keys, and a chosen Key's rotation point moves with
 * it. The origin is the corner of the box the build chosen fills.
 */
export const vialPlacement: PlacementRule = {
  frame: "page",
  shift(first, chosen) {
    const from = corner(first);
    const to = corner(chosen);
    return { x: to.x - from.x, y: to.y - from.y };
  },
  origin(_firsts, build) {
    return corner(build);
  },
};

/** The top-left corner of the box some Keys' turned outlines fill. */
function corner(keys: readonly SourceKey[]): Point {
  const boxes = keys.map(outlineBox);
  return {
    x: Math.min(...boxes.map(({ left }) => left)),
    y: Math.min(...boxes.map(({ top }) => top)),
  };
}
