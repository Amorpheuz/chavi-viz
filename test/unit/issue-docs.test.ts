import { expect, test } from "vite-plus/test";

import { ChaviError, render, validate, type Issue } from "../../src/index.ts";
import type { KeymapInput, LayoutInput } from "../../src/index.ts";
import { importVial } from "../../src/importers/vial.ts";
import { importVia } from "../../src/importers/via.ts";
import { issueCodes } from "../../src/issues.ts";
import { validateWith } from "../../src/validate.ts";
import { issueDocs } from "../../site/src/issue-codes/docs.ts";
import { issueCodesPage } from "../../site/src/issue-codes/markdown.ts";
import { badDocuments, badImports, badPairs, badVialImports } from "../corpus/bad.ts";

// The committed page, as Vite reads it: no node:fs, so the test stays runtime-neutral.
import committedPage from "../../site/src/content/docs/reference/issue-codes.md?raw";

/** Every severity the corpus produces each code with, running the cases as catalogue.test.ts does. */
function seenSeverities(): Map<string, Set<string>> {
  const seen = new Map<string, Set<string>>();
  const note = (issues: readonly Issue[]) => {
    for (const { code, severity } of issues) {
      seen.set(code, (seen.get(code) ?? new Set()).add(severity));
    }
  };
  for (const { doc, history } of badDocuments) {
    note((history === undefined ? validate(doc) : validateWith(doc, history)).issues);
  }
  for (const { layout, keymap } of badPairs) {
    try {
      render(layout as LayoutInput, keymap as KeymapInput);
    } catch (error) {
      if (!(error instanceof ChaviError)) throw error;
      note(error.issues);
    }
  }
  for (const { input, options } of badImports) note(importVia(input, options).issues);
  for (const { input, options } of badVialImports) note(importVial(input, options).issues);
  return seen;
}

test("the issue-codes page documents exactly the stable codes", () => {
  expect(Object.keys(issueDocs).toSorted()).toEqual([...issueCodes].toSorted());
});

test("each code is documented with the severities the corpus produces it with", () => {
  const seen = seenSeverities();
  const documented = Object.fromEntries(
    issueCodes.map((code) => [code, [...issueDocs[code].severity].toSorted()]),
  );
  const produced = Object.fromEntries(
    issueCodes.map((code) => [code, [...(seen.get(code) ?? [])].toSorted()]),
  );
  expect(documented).toEqual(produced);
});

test("each code says when it is reported and how to deal with it", () => {
  for (const code of issueCodes) {
    const { reportedBy, meaning, fix } = issueDocs[code];
    expect(reportedBy.length, code).toBeGreaterThan(0);
    expect(meaning.trim(), code).not.toBe("");
    expect(fix.trim(), code).not.toBe("");
  }
});

const page = committedPage;

test("the committed issue-codes page is current", () => {
  expect(
    page,
    "site/src/content/docs/reference/issue-codes.md is stale: run pnpm exec vpx scripts/gen-issue-codes.ts",
  ).toBe(issueCodesPage());
});

test("each code has a heading whose anchor is the code", () => {
  // Starlight slugs a heading with github-slugger, which drops the backticks
  // and keeps letters, digits and hyphens: `unknown-field` becomes unknown-field.
  const anchors = [...page.matchAll(/^### `([a-z-]+)`$/gm)].map((match) => match[1]);
  expect(anchors).toEqual([...issueCodes].toSorted((a, b) => place(a) - place(b)));
});

/** The order the page lists codes in: by group, then catalogue order. */
function place(code: string): number {
  const groups = ["format", "join", "warning", "importer"];
  return (
    groups.indexOf(issueDocs[code as keyof typeof issueDocs].group) * 100 +
    issueCodes.indexOf(code as never)
  );
}
