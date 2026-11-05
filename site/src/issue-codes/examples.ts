// One known-bad example per code, from the corpus the catalogue test runs.
import { badDocuments, badImports, badPairs, badVialImports } from "../../../test/corpus/bad.ts";

export interface Example {
  /** The corpus case's name. */
  name: string;
  /** Where the issue points: a JSON Pointer, with `document#` ahead of it for a pair. */
  path: string;
}

const cases: { name: string; issues: readonly (readonly [string, string])[] }[] = [
  ...badDocuments,
  ...badPairs,
  ...badImports,
  ...badVialImports,
];

/** The first corpus case to raise each code. */
export const examples = new Map<string, Example>();
for (const { name, issues } of cases) {
  for (const [code, path] of issues) {
    if (!examples.has(code)) examples.set(code, { name, path });
  }
}
