// Runs before every test file, unit and browser. Each document a test
// validates, directly or through check or render, is also judged by the
// schema for its kind, and the file fails if the two disagree. So every
// document the tests use stays in the agreement tests, wherever it is
// written.
import { afterAll, expect, vi } from "vite-plus/test";

import type { Issue } from "../src/index.ts";

const disagreements = vi.hoisted((): { doc: unknown; validator: boolean; schema: boolean }[] => []);

vi.mock(import("../src/validate.ts"), async (importOriginal) => {
  const actual = await importOriginal();
  const { schemaVerdict, validatorVerdict } = await import("./schema.ts");
  const judged = <R extends { issues: Issue[] }>(doc: unknown, result: R): R => {
    const validator = validatorVerdict(result.issues);
    const schema = schemaVerdict(doc);
    if (validator !== schema) disagreements.push({ doc, validator, schema });
    return result;
  };
  return {
    ...actual,
    validate: (doc) => judged(doc, actual.validate(doc)),
    validateWith: (doc, history) => judged(doc, actual.validateWith(doc, history)),
  };
});

const verdict = (accepts: boolean) => (accepts ? "accepts" : "rejects");

afterAll(() => {
  expect(
    disagreements.map(
      ({ doc, validator, schema }) =>
        `validate ${verdict(validator)} and the schema ${verdict(schema)}: ${JSON.stringify(doc)}`,
    ),
  ).toEqual([]);
});
