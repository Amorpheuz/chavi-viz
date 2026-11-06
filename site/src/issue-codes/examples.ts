// One known-bad example per code, from the corpus the catalogue test runs.
import type { IssueCode } from "../../../src/issues.ts";
import { badCases } from "../../../test/corpus/bad.ts";

export interface Example {
  /** The corpus case's name. */
  name: string;
  /** Where the issue points: a JSON Pointer, with `document#` ahead of it for a pair. */
  path: string;
}

/** The first corpus case to raise each code. */
export const examples = new Map<IssueCode, Example>();
for (const { name, issues } of badCases) {
  for (const [code, path] of issues) {
    if (!examples.has(code)) examples.set(code, { name, path });
  }
}
