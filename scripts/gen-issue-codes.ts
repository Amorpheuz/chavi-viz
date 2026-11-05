// Writes the issue-codes page of the docs site as Markdown, from the issue
// catalogue, the record of each code and the known-bad corpus.
//
//   vpx scripts/gen-issue-codes.ts
//
// Regenerate after changing site/src/issue-codes/docs.ts or the catalogue. A
// unit test fails when the committed page differs from issueCodesPage().

/// <reference types="node" />

import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

import { issueCodesPage } from "../site/src/issue-codes/markdown.ts";

export const pagePath = fileURLToPath(
  new URL("../site/src/content/docs/reference/issue-codes.md", import.meta.url),
);

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  writeFileSync(pagePath, issueCodesPage());
}
