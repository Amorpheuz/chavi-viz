import { describe, expect, test } from "vite-plus/test";

import { validate } from "../../src/index.ts";
import { validateWith } from "../../src/validate.ts";
import { badDocuments, badPairs } from "../corpus/bad.ts";
import * as fixtures from "../fixtures/index.ts";
import {
  crossReferences,
  keymapSchema,
  layoutSchema,
  schemaVerdict,
  validatorOnlyWarnings,
  validatorVerdict,
} from "../schema.ts";

// test/schema.setup.ts holds every document any test validates to the same
// rule. These name the corpus and the fixtures, so a disagreement on one of
// them fails by name.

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
  test.each(badDocuments)("$name", ({ doc, history }) => {
    const result = history === undefined ? validate(doc) : validateWith(doc, history);
    expect(schemaVerdict(doc)).toBe(validatorVerdict(result.issues));
  });

  test.each(goodDocuments)("$name", ({ doc }) => {
    expect(validatorVerdict(validate(doc).issues)).toBe(true);
    expect(schemaVerdict(doc)).toBe(true);
  });
});

// Each exception is one the schema needs: a document whose only issues
// have that code still fits it.
test.each([...crossReferences, ...validatorOnlyWarnings])("%s is left to validate", (code) => {
  const onlyThisCode = badDocuments.filter(({ issues }) => issues.every(([c]) => c === code));
  expect(onlyThisCode).not.toEqual([]);
  for (const { doc } of onlyThisCode) expect(schemaVerdict(doc)).toBe(true);
});

test("each schema's $id is its URL", () => {
  expect(layoutSchema.$id).toBe("https://chavi.amorpheuz.dev/schema/v1/layout.json");
  expect(keymapSchema.$id).toBe("https://chavi.amorpheuz.dev/schema/v1/keymap.json");
});
