import type { BuiltKey } from "../../../src/importers/build.ts";

/** A 1u unturned Key at the origin, wired to 0,0, with any fields given. */
export const builtKey = (fields: Partial<BuiltKey> = {}): BuiltKey => ({
  x: 0,
  y: 0,
  w: 1,
  h: 1,
  x2: 0,
  y2: 0,
  w2: 1,
  h2: 1,
  r: 0,
  rx: 0,
  ry: 0,
  row: 0,
  col: 0,
  path: "",
  ...fields,
});
