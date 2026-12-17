import { describe, expect, test } from "vite-plus/test";

import {
  ChaviError,
  render,
  validate,
  type Issue,
  type KeymapInput,
  type LayoutInput,
} from "../../src/index.ts";
import { importQmk } from "../../src/importers/qmk.ts";
import { importVial } from "../../src/importers/vial.ts";
import { importVia } from "../../src/importers/via.ts";
import { issueCodes } from "../../src/issues.ts";
import { validateWith } from "../../src/validate.ts";
import {
  badCases,
  badDocuments,
  badImports,
  badPairs,
  badQmkImports,
  badVialImports,
} from "../corpus/bad.ts";

const pairs = (issues: { code: string; path: string }[]) =>
  issues.map(({ code, path }): [string, string] => [code, path]);

/** Issues from render, each as its code and `document#path`. */
const located = (issues: readonly Issue[]) =>
  issues.map(({ code, document, path }): [string, string] => [code, `${document}#${path}`]);

function renderPair(layout: unknown, keymap: unknown): ChaviError {
  if (!validate(layout).ok || !validate(keymap).ok)
    throw new Error("a bad pair must hold two valid documents");
  try {
    render(layout as LayoutInput, keymap as KeymapInput);
  } catch (error) {
    if (error instanceof ChaviError) return error;
    throw error;
  }
  throw new Error("expected render to throw");
}

describe("each known-bad document produces exactly its issues", () => {
  test.each(badDocuments)("$name", ({ doc, issues, valid, history }) => {
    const result = history === undefined ? validate(doc) : validateWith(doc, history);
    expect(result.ok).toBe(valid ?? false);
    expect(pairs(result.issues)).toEqual(issues);
  });

  test.each(badPairs)("$name", ({ layout, keymap, issues }) => {
    expect(located(renderPair(layout, keymap).issues)).toEqual(issues);
  });

  test.each(badImports)("$name", ({ input, options, issues, imports }) => {
    const result = importVia(input, options);
    expect(result.ok).toBe(imports ?? false);
    expect(pairs(result.issues)).toEqual(issues);
  });

  test.each(badVialImports)("Vial: $name", ({ input, options, issues, imports }) => {
    const result = importVial(input, options);
    expect(result.ok).toBe(imports ?? false);
    expect(pairs(result.issues)).toEqual(issues);
  });

  test.each(badQmkImports)("QMK: $name", ({ input, options, issues, imports }) => {
    const result = importQmk(input, options);
    expect(result.ok).toBe(imports ?? false);
    expect(pairs(result.issues)).toEqual(issues);
  });
});

test("every stable code is produced by at least one known-bad document", () => {
  const produced = new Set(badCases.flatMap((c) => c.issues.map(([code]) => code)));
  expect(issueCodes.filter((code) => !produced.has(code))).toEqual([]);
});

/**
 * The rows of the spec's lossy-case table, by the Source each names. Each
 * needs a test titled `lossy case: <source>`; a row whose Importer hasn't
 * landed yet is pending until it does.
 */
const lossyCases: { source: string; pending?: string }[] = [
  { source: "Unknown name, or any VIA hex" },
  { source: "MACRO(n) / Mn" },
  { source: "CUSTOM(n) / USERnn" },
  { source: "Vial TD(n)" },
  { source: "LM(layer, mod)" },
  { source: "DF(n)" },
  { source: "PDF(n)" },
  { source: "A Layer by C name" },
  { source: "Audio, music and MIDI codes" },
  { source: "OSM(mod)" },
  { source: "TT(n)" },
  { source: "Combos, key overrides, encoders present" },
  { source: "VIA's doubled right-hand mod names" },
];

describe("every row of the lossy-case table has a test naming it", () => {
  const sources = Object.values(
    import.meta.glob<string>("./**/*.test.ts", { query: "?raw", import: "default", eager: true }),
  );
  const named = (title: string) =>
    sources.some((source) =>
      ["describe", "test"].some((fn) => source.includes(`${fn}(${JSON.stringify(title)}`)),
    );

  for (const { source, pending } of lossyCases) {
    const title = `lossy case: ${source}`;
    if (pending === undefined) test(source, () => expect(named(title)).toBe(true));
    else test.todo(`${source}, once ${pending} lands`);
  }
});
