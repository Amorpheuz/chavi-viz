// How each Half of a Layout reads, Line by Line, and numbering a Half with
// the Lines it is read in now, so an author corrects a few numbers rather
// than typing them all. `chavi lines` prints and writes these.
import type { Fields } from "./fields.ts";
import { closeCall, halvesOf, readingLines, type ReadLine } from "./reading.ts";
import type { Half, Layout } from "./types.ts";

/** A Half's place in a Layout: left or right, or the whole of a one-piece Layout. */
export type HalfName = Half | "whole";

export type { ReadLine };

/** How one Half reads. */
export interface HalfLines {
  half: HalfName;
  /** Its Lines in reading order. */
  lines: ReadLine[];
  /** The Keys `reading-order-unsure` names, which a Line would settle, in reading order. */
  unsure: number[];
}

/**
 * How each Half of a valid Layout reads, left first, or the whole of a
 * one-piece Layout: Line by Line when its Keys name Lines, else by the rows
 * geometry reads it in.
 */
export function readLines(layout: Layout): HalfLines[] {
  const { keys } = layout;
  return halvesOf(keys).map(({ half, members }) => {
    const lines = readingLines(keys, members);
    const numbered = lines.some((line) => line.line !== undefined);
    return {
      half: half ?? "whole",
      lines,
      unsure: numbered ? [] : (closeCall(keys, members)?.keys ?? []),
    };
  });
}

/**
 * A Layout as written, with every Key of one Half given the Line it is read
 * in now: the Line it names, or its row's place from the top, from 0, when
 * geometry reads the Half. `doc` must be the document those Lines were read from.
 * Everything else is kept as written: Key order, shorthand, unknown fields
 * and the order of each Key's fields, a new `line` coming last. The
 * document it was given is left alone.
 */
export function numberHalf(doc: Fields, { lines }: HalfLines): Fields {
  const keys = [...(doc.keys as Fields[])];
  lines.forEach(({ line, keys: members }, place) => {
    for (const k of members) keys[k] = { ...keys[k], line: line ?? place };
  });
  return { ...doc, keys };
}
