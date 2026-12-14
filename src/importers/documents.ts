// Writes the Layout and Keymap an Importer built, and the Validate stage
// that checks them as any reader would.
import { check } from "../check.ts";
import type { Issue } from "../issues.ts";
import { currentVersion, schemaUrl } from "../migrate.ts";
import type { KeyInput, KeymapInput, LayoutInput } from "../types.ts";
import { validate } from "../validate.ts";
import type { BuiltKey } from "./build.ts";
import type { ImportedLayer } from "./prune.ts";

/** What an Importer has built, ready to write. */
export interface ImportedBoard {
  /** The definition's name for the board, or the Importer's when it has none. */
  name: string;
  /** The Layout's id, when it isn't to be made from the name. */
  id?: string | undefined;
  keys: readonly BuiltKey[];
  layers: readonly ImportedLayer[];
}

/** The ids a caller gives the documents in place of the ones an Importer makes up. */
export interface ImportIds {
  /** The Layout's `id`, and the `layout` its Keymap names. */
  layout?: string;
  /** The Keymap's `id`. */
  keymap?: string;
}

/**
 * The Layout and Keymap of an imported board, in the newest format version
 * with a `$schema` line. The Layout takes the board's name, and its id or a
 * slug of that name; the Keymap's id is the Layout's with `-keymap`. `ids`
 * replaces either. Each Key is written with only what differs from the
 * format's defaults, to a millionth of a key unit.
 */
export function writeDocuments(
  board: ImportedBoard,
  ids: ImportIds = {},
): { layout: LayoutInput; keymap: KeymapInput } {
  const layoutId = ids.layout ?? board.id ?? slug(board.name);
  const layout: LayoutInput = {
    $schema: schemaUrl(currentVersion, "layout"),
    kind: "layout",
    version: currentVersion,
    id: layoutId,
    name: board.name,
    keys: board.keys.map(writeKey),
  };
  const keymap: KeymapInput = {
    $schema: schemaUrl(currentVersion, "keymap"),
    kind: "keymap",
    version: currentVersion,
    id: ids.keymap ?? `${layoutId}-keymap`,
    layout: layoutId,
    layers: board.layers.map(({ id, bindings }) => ({ id, bindings })),
  };
  return { layout, keymap };
}

/**
 * The Validate stage: the issues {@link validate} and {@link check} find in
 * the documents written, each naming the document it points into.
 */
export function validateDocuments(layout: LayoutInput, keymap: KeymapInput): Issue[] {
  const layoutResult = validate(layout);
  const keymapResult = validate(keymap);
  const issues = [
    ...layoutResult.issues.map((issue) => ({ ...issue, document: "layout" as const })),
    ...keymapResult.issues.map((issue) => ({ ...issue, document: "keymap" as const })),
  ];
  if (layoutResult.ok && layoutResult.value.kind === "layout" && keymapResult.ok) {
    issues.push(...check(layoutResult.value, keymap).issues);
  }
  return issues;
}

function writeKey(key: BuiltKey): KeyInput {
  const written: KeyInput = { x: round(key.x), y: round(key.y) };
  if (key.w !== 1) written.w = round(key.w);
  if (key.h !== 1) written.h = round(key.h);
  if (key.r !== 0) {
    written.r = round(key.r);
    written.rx = round(key.rx);
    written.ry = round(key.ry);
  }
  if (key.x2 !== 0 || key.y2 !== 0 || key.w2 !== key.w || key.h2 !== key.h) {
    written.x2 = round(key.x2);
    written.y2 = round(key.y2);
    written.w2 = round(key.w2);
    written.h2 = round(key.h2);
  }
  if (key.half !== undefined) written.half = key.half;
  if (key.line !== undefined) written.line = key.line;
  return written;
}

/** To a millionth, which hides what adding KLE's decimals leaves over, and never -0. */
const round = (n: number): number => Math.round(n * 1e6) / 1e6 + 0;

/**
 * An id from a name: lower case, accents dropped, every run of other
 * characters a hyphen. A name with no letters or digits it can keep gives
 * `keyboard`.
 */
function slug(name: string): string {
  const id = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return id === "" ? "keyboard" : id;
}
