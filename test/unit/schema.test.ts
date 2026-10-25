import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, test } from "vite-plus/test";

import { validate, type IssueCode } from "../../src/index.ts";
import { badDocuments, badPairs } from "../corpus/bad.ts";
import * as fixtures from "../fixtures/index.ts";
import keymapSchema from "../../schema/v1/keymap.json" with { type: "json" };
import layoutSchema from "../../schema/v1/layout.json" with { type: "json" };

// Compiling checks each schema against the 2020-12 meta-schema too, and
// strict mode fails on a keyword whose type the schema doesn't name. The
// Layers are an open tuple on purpose, the base Layer first, which strict
// tuples would refuse, and a condition such as "some Key names a Half"
// requires a field it doesn't define, which strict required would. Ajv rejects NaN and Infinity as numbers, which no
// JSON document can hold.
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
const crossReferences: ReadonlySet<IssueCode> = new Set([
  "duplicate-id",
  "unknown-layer",
  "unknown-role",
]);

/**
 * Warnings the schema treats as errors: it rejects unknown fields and lists
 * only known values, so an editor underlines a typo.
 */
const rejectedBySchema: ReadonlySet<IssueCode> = new Set(["unknown-field", "unknown-value"]);

/** Whether the schema should accept a document, judging by what validate makes of it. */
function validatorVerdict(doc: unknown): boolean {
  return !validate(doc).issues.some(
    ({ severity, code }) =>
      rejectedBySchema.has(code) || (severity === "error" && !crossReferences.has(code)),
  );
}

/** The schema for the document's kind; with no kind, it must fit neither. */
function schemaVerdict(doc: unknown): boolean {
  const kind = (doc as { kind?: unknown } | null)?.kind;
  if (kind === "layout" || kind === "keymap") return schemas[kind](doc);
  return schemas.layout(doc) || schemas.keymap(doc);
}

// Each half of a bad pair is valid on its own; only the join fails.
const goodDocuments = [
  ...Object.entries(fixtures).flatMap(([name, { layout, keymap }]) => [
    { name: `${name} Layout`, doc: layout },
    { name: `${name} Keymap`, doc: keymap },
  ]),
  ...badPairs.flatMap(({ name, layout, keymap }) => [
    { name: `${name}: its Layout`, doc: layout },
    { name: `${name}: its Keymap`, doc: keymap },
  ]),
];

describe("the schema and validate agree", () => {
  test.each(badDocuments)("$name", ({ doc }) => {
    expect(schemaVerdict(doc)).toBe(validatorVerdict(doc));
  });

  test.each(goodDocuments)("$name", ({ doc }) => {
    expect(validatorVerdict(doc)).toBe(true);
    expect(schemaVerdict(doc)).toBe(true);
  });
});

// Each exception is one the schema needs: a document whose only issues
// have that code still fits it.
test.each([...crossReferences])("%s is left to validate", (code) => {
  const onlyThisCode = badDocuments.filter(({ issues }) => issues.every(([c]) => c === code));
  expect(onlyThisCode).not.toEqual([]);
  for (const { doc } of onlyThisCode) expect(schemaVerdict(doc)).toBe(true);
});

test("each schema's $id is its URL", () => {
  expect(layoutSchema.$id).toBe("https://chavi.amorpheuz.dev/schema/v1/layout.json");
  expect(keymapSchema.$id).toBe("https://chavi.amorpheuz.dev/schema/v1/keymap.json");
});
