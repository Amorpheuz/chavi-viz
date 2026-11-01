// The published schemas, compiled, and the rule for when they should agree
// with validate. The agreement tests and the setup that checks every
// document a test validates both judge by it.
import { Ajv2020 } from "ajv/dist/2020.js";

import type { Issue, IssueCode } from "../src/index.ts";
import keymapSchema from "../schema/v1/keymap.json" with { type: "json" };
import layoutSchema from "../schema/v1/layout.json" with { type: "json" };

export { keymapSchema, layoutSchema };

// Compiling checks each schema against the 2020-12 meta-schema too, and
// strict mode fails on a keyword whose type the schema doesn't name. The
// Layers are an open tuple on purpose, the base Layer first, which strict
// tuples would refuse, and a condition such as "some Key names a Half"
// requires a field it doesn't define, which strict required would. Ajv
// rejects NaN and Infinity as numbers, which no JSON document can hold.
const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  allowUnionTypes: true,
  strictTuples: false,
  strictRequired: false,
});
const schemas = {
  layout: ajv.compile(layoutSchema),
  keymap: ajv.compile(keymapSchema),
};

/**
 * Codes for a rule that ties one part of a document to another: an id used
 * twice, or a Layer or Role named but not declared. JSON Schema can't
 * compare one value with another, so like the join checks these are
 * validator-only.
 */
export const crossReferences: ReadonlySet<IssueCode> = new Set([
  "duplicate-id",
  "unknown-layer",
  "unknown-role",
]);

/**
 * Warnings about a document that fits its schema but is probably wrong, in
 * a way that hangs on where its Keys sit: JSON Schema can't measure that, so
 * these are validator-only too.
 */
export const validatorOnlyWarnings: ReadonlySet<IssueCode> = new Set([
  "lines-out-of-order",
  "column-in-line",
]);

/**
 * Warnings the schema treats as errors: it rejects unknown fields and lists
 * only known values, so an editor underlines a typo. Each version's schema
 * fits only that version, so an older document fits its own, never the
 * newest. Only version 1 ships a schema, so every document is judged by it,
 * and an outdated one is rejected; once another version ships one,
 * schemaVerdict must pick the schema of the version a document is written in.
 */
const rejectedBySchema: ReadonlySet<IssueCode> = new Set([
  "unknown-field",
  "unknown-value",
  "outdated-version",
]);

/** Whether the schema should accept a document, judging by the issues validate found in it. */
export function validatorVerdict(issues: readonly Issue[]): boolean {
  return !issues.some(
    ({ severity, code }) =>
      rejectedBySchema.has(code) || (severity === "error" && !crossReferences.has(code)),
  );
}

/** The schema for the document's kind; with no kind, it must fit neither. */
export function schemaVerdict(doc: unknown): boolean {
  const kind = (doc as { kind?: unknown } | null)?.kind;
  if (kind === "layout" || kind === "keymap") return schemas[kind](doc);
  return schemas.layout(doc) || schemas.keymap(doc);
}
