import { check } from "../check.ts";
import { ChaviError, Issues, type DocumentKind, type Issue } from "../issues.ts";
import type { KeymapInput, LayoutInput } from "../types.ts";
import { validate } from "../validate.ts";
import { boardHtml } from "./html.ts";
import { buildTree, type HeadingLevel } from "./tree.ts";

/** How {@link render} draws a board. Every option is optional. */
export interface RenderOptions {
  /**
   * The heading level of the board's title, from 1 to 5. Each Layer gets a
   * visually hidden heading one level down. Defaults to 2.
   */
  headingLevel?: HeadingLevel;
  /**
   * The anchor root every id on the board grows from: non-empty, with no
   * whitespace. Defaults to the Keymap's `id`. Give each board on a page its
   * own, so that two copies of one Keymap never share ids or Layer radios.
   */
  id?: string;
  /**
   * Whether the Keymap's Roles are listed as a Legend after the Layers.
   * Defaults to true. Set it to false when several boards on a page share
   * one Legend; Keys carry their Roles either way. A Keymap with no Roles
   * has no Legend.
   */
  legend?: boolean;
}

/** Names the document a validate issue points into, since render takes two. */
const within =
  (document: DocumentKind) =>
  ({ severity, code, path, message }: Issue): Issue => ({
    severity,
    code,
    document,
    path,
    message,
  });

/**
 * Renders a Layout and a Keymap on it to one HTML string, ready to insert
 * with any framework's raw-HTML escape hatch. It is synchronous and pure, and
 * the string holds no style element and no script; `base.css` lays it out.
 *
 * Both documents are validated and joined first. Any error throws one
 * {@link ChaviError} carrying every issue, each with a `document` of
 * `"layout"` or `"keymap"`. Warnings never stop a render.
 */
export function render(
  layout: LayoutInput,
  keymap: KeymapInput,
  options: RenderOptions = {},
): string {
  const headingLevel = options.headingLevel ?? 2;
  if (![1, 2, 3, 4, 5].includes(headingLevel)) {
    throw new RangeError(`headingLevel must be a whole number from 1 to 5, not ${headingLevel}.`);
  }
  const id: unknown = options.id;
  if (id !== undefined && (typeof id !== "string" || id === "" || /\s/.test(id))) {
    throw new RangeError(
      `id must be non-empty and contain no whitespace, not ${JSON.stringify(id)}.`,
    );
  }
  const legend: unknown = options.legend === undefined ? true : options.legend;
  if (typeof legend !== "boolean") {
    throw new RangeError(`legend must be true or false, not ${JSON.stringify(legend)}.`);
  }

  const layoutResult = validate(layout);
  const keymapResult = validate(keymap);
  const issues = [
    ...layoutResult.issues.map(within("layout")),
    ...keymapResult.issues.map(within("keymap")),
  ];
  if (!layoutResult.ok || !keymapResult.ok) throw new ChaviError(issues);
  // validate switches on `kind`, so a Layout passed as the Keymap (or the
  // reverse) comes back valid but of the wrong kind.
  if (layoutResult.value.kind !== "layout" || keymapResult.value.kind !== "keymap") {
    throw new ChaviError([
      ...issues,
      ...wrongKind(layoutResult.value.kind, keymapResult.value.kind),
    ]);
  }

  const joined = check(layoutResult.value, keymapResult.value);
  issues.push(...joined.issues);
  if (!joined.ok) throw new ChaviError(issues);

  return boardHtml(
    buildTree(layoutResult.value, joined.value, {
      id: id ?? joined.value.id,
      headingLevel,
      legend,
    }),
  );
}

function wrongKind(layoutKind: string, keymapKind: string): Issue[] {
  const issues: Issue[] = [];
  if (layoutKind !== "layout") {
    const layout = new Issues("layout");
    layout.error(
      "wrong-kind",
      "/kind",
      `render's first document must be a Layout, not a ${layoutKind}.`,
    );
    issues.push(...layout.list);
  }
  if (keymapKind !== "keymap") {
    const keymap = new Issues("keymap");
    keymap.error(
      "wrong-kind",
      "/kind",
      `render's second document must be a Keymap, not a ${keymapKind}.`,
    );
    issues.push(...keymap.list);
  }
  return issues;
}
