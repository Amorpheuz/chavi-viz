/**
 * Every stable issue code. A code never changes meaning once released; the
 * catalogue test proves each one is produced by a known-bad document.
 */
export const issueCodes = [
  "missing-field",
  "invalid-type",
  "invalid-value",
  "unknown-kind",
  "wrong-kind",
  "unsupported-version",
  "outdated-version",
  "empty-list",
  "duplicate-id",
  "transparent-on-base",
  "layout-mismatch",
  "binding-count-mismatch",
  "unknown-key",
  "unknown-layer",
  "conflicting-field",
  "unknown-role",
  "unused-match",
  "unknown-field",
  "unknown-value",
  "unreachable-layer",
  "lines-out-of-order",
  "column-in-line",
  "reading-order-unsure",
  "invalid-kle-row",
  "unknown-layout-option",
  "unknown-layout",
  "unknown-keyboard",
  "layout-options-defaulted",
  "board-name-defaulted",
  "keymap-matrix-mismatch",
  "keymap-count-mismatch",
  "keymap-board-mismatch",
  "split-rows-overlap",
  "split-ignored",
  "keys-overlap",
  "unknown-keycode",
  "layer-mod-dropped",
  "default-layer-unsupported",
  "tap-dance-partial",
  "combos-ignored",
  "key-overrides-ignored",
  "encoders-ignored",
  "binding-replaced",
  "lines-guessed",
  "key-unmatched",
  "key-order-changed",
  "kept-layout-count-mismatch",
  "kept-layout-unchecked",
] as const;

/** A stable code naming what an {@link Issue} is about. Match on this, not on `message`. */
export type IssueCode = (typeof issueCodes)[number];

/** The two kinds of document, as their `kind` fields spell them. */
export type DocumentKind = "layout" | "keymap";

/** One problem found in a document. */
export interface Issue {
  /** An error stops a document from rendering; a warning never does. */
  severity: "error" | "warning";
  /** What the problem is, as a stable code. */
  code: IssueCode;
  /**
   * Which document `path` points into, when a call took two: {@link render}
   * and {@link check} set it, and {@link validate}, which takes one, leaves
   * it out. An Importer sets it on an issue in a document it wrote; its
   * issues about an input file leave it out, and their paths start with
   * that file's name in the input, as `/keymap/layers/2/14`.
   */
  document?: DocumentKind;
  /** A JSON Pointer into the document as written, such as `/keys/3/w`. */
  path: string;
  /** A sentence for people. It may change between releases. */
  message: string;
}

/**
 * What {@link validate} and {@link check} return. Warnings can come with a
 * success, so `issues` is there on both branches.
 */
export type Result<T> = { ok: true; value: T; issues: Issue[] } | { ok: false; issues: Issue[] };

/** Thrown by {@link render} when its documents have errors. */
export class ChaviError extends Error {
  override name = "ChaviError";
  /** Every issue found, warnings included, each naming its document. */
  readonly issues: readonly Issue[];

  constructor(issues: readonly Issue[]) {
    const errors = issues.filter((issue) => issue.severity === "error");
    const lines = errors.map(
      (issue) => `${issue.document ?? ""}#${issue.path} ${issue.code}: ${issue.message}`,
    );
    super(`${count(errors.length, "error")} in the documents:\n${lines.join("\n")}`);
    this.issues = issues;
  }
}

/** A JSON Pointer reference token: `~` and `/` in a field name escaped as RFC 6901 says. */
export const pointerToken = (name: string): string =>
  name.replaceAll("~", "~0").replaceAll("/", "~1");

/** "1 Key", "2 Keys". */
export const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** Collects issues while a document is walked, naming it when given. */
export class Issues {
  readonly list: Issue[] = [];
  /** `{ document }` when the issues name one, else empty, so every issue gets the same keys. */
  readonly #document: Pick<Issue, "document">;

  constructor(document?: DocumentKind) {
    this.#document = document === undefined ? {} : { document };
  }

  error(code: IssueCode, path: string, message: string): void {
    this.list.push({ severity: "error", code, ...this.#document, path, message });
  }

  warning(code: IssueCode, path: string, message: string): void {
    this.list.push({ severity: "warning", code, ...this.#document, path, message });
  }

  get failed(): boolean {
    return this.list.some((issue) => issue.severity === "error");
  }
}
