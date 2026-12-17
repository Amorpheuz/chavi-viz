// What the playground makes of the two files a visitor gives it: each file's
// format, read from its content, then the board, the issues and the JSON,
// with one line saying where things stand. It runs entirely in the browser,
// through the package's own exports.
import {
  check,
  migrate,
  numberHalf,
  readLines,
  render,
  validate,
  type BindingInput,
  type DocumentKind,
  type HalfLines,
  type HalfName,
  type Issue,
  type KeymapInput,
  type Layout,
  type LayoutInput,
} from "chavi-viz";
import { importQmk, type ImportResult } from "chavi-viz/importers/qmk";
import { importVia } from "chavi-viz/importers/via";
import { importVial } from "chavi-viz/importers/vial";

/**
 * The playground's two boxes, by the role of the file each expects: one
 * describes the keyboard's shape and one what its keys do, whichever app
 * wrote them. A file is read from its content, so either box takes either.
 */
export type Box = DocumentKind;

/** Each box's name, as the page labels it and as an issue's location names it. */
export const boxNames: Record<Box, string> = { layout: "Layout", keymap: "Keymap" };

/** A file's format, as its content shows it. */
type Format =
  /** Nothing but whitespace: no file yet. */
  | { kind: "empty" }
  /** Text JSON.parse can't read, with the parser's reason. */
  | { kind: "not-json"; reason: string }
  /** JSON in none of the formats below. */
  | { kind: "unknown" }
  /** A chavi Layout, Keymap, or a document of another `kind`, which validate names. */
  | { kind: "document"; doc: Record<string, unknown> }
  /** A Layout and a Keymap in one object, as `chavi import` prints them. */
  | {
      kind: "pair";
      layout: Record<string, unknown>;
      keymap: Record<string, unknown>;
      /** The object holding the two, as written. */
      doc: Record<string, unknown>;
    }
  /** A board's VIA definition or its Vial `vial.json`: the two are alike. */
  | { kind: "definition"; doc: Record<string, unknown> }
  /** A keymap saved from VIA, a `.layout.json`. */
  | { kind: "via-keymap"; doc: Record<string, unknown> }
  /** A keymap saved from Vial, a `.vil`. */
  | { kind: "vial-keymap"; doc: Record<string, unknown> }
  /** A QMK board's info, as `qmk info` prints it or QMK publishes it. */
  | { kind: "qmk-info"; doc: Record<string, unknown> }
  /** A QMK keymap.json, as Configurator downloads it or `qmk c2json` writes it. */
  | { kind: "qmk-keymap"; doc: Record<string, unknown> }
  /** A ZMK editor's keymap.json, which looks like QMK's, and the first ZMK binding in it. */
  | { kind: "zmk-keymap"; binding: string };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The first ZMK binding in a keymap's layers, by the rule importQmk and the
 * command use: text starting with `&`, or an object whose `value` does. No
 * QMK, VIA or Vial code starts with `&`.
 */
function zmkBinding(layers: unknown): string | undefined {
  if (!Array.isArray(layers)) return undefined;
  for (const layer of layers) {
    if (!Array.isArray(layer)) continue;
    for (const code of layer) {
      const binding: unknown = isObject(code) ? code.value : code;
      if (typeof binding === "string" && binding.startsWith("&")) return binding;
    }
  }
  return undefined;
}

/** Reads one file's format from its text. */
function detect(text: string): Format {
  if (text.trim() === "") return { kind: "empty" };
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (error) {
    return { kind: "not-json", reason: (error as Error).message };
  }
  if (!isObject(doc)) return { kind: "unknown" };
  if ("kind" in doc) return { kind: "document", doc };
  if (isObject(doc.layout) && isObject(doc.keymap)) {
    return { kind: "pair", layout: doc.layout, keymap: doc.keymap, doc };
  }
  if (isObject(doc.matrix) && isObject(doc.layouts)) return { kind: "definition", doc };
  // QMK publishes a board's info inside a `keyboards` wrapper; `qmk info`
  // prints the board alone, its layouts each a list of Keys. A VIA
  // definition's layouts are a KLE `keymap` instead.
  if (
    isObject(doc.keyboards) ||
    (isObject(doc.layouts) &&
      Object.values(doc.layouts).some((layout) => isObject(layout) && Array.isArray(layout.layout)))
  ) {
    return { kind: "qmk-info", doc };
  }
  const zmk = zmkBinding(doc.layers);
  if (zmk !== undefined) return { kind: "zmk-keymap", binding: zmk };
  // A QMK keymap.json lists its layers as VIA's saved keymap does, but names
  // its board and layout, which VIA's never does.
  if (
    Array.isArray(doc.layers) &&
    (typeof doc.layout === "string" || typeof doc.keyboard === "string")
  ) {
    return { kind: "qmk-keymap", doc };
  }
  if (Array.isArray(doc.layers)) return { kind: "via-keymap", doc };
  if (Array.isArray(doc.layout)) return { kind: "vial-keymap", doc };
  return { kind: "unknown" };
}

/** The box a format's file belongs in, if it belongs in one. */
function boxOf(format: Format): Box | undefined {
  switch (format.kind) {
    case "definition":
    case "qmk-info":
      return "layout";
    case "via-keymap":
    case "vial-keymap":
    case "qmk-keymap":
    case "zmk-keymap":
      return "keymap";
    case "document":
      return format.doc.kind === "layout" || format.doc.kind === "keymap"
        ? format.doc.kind
        : undefined;
    default:
      return undefined;
  }
}

/** What a box's file was read as, said to the visitor; empty when the box is. */
function readAs(format: Format, box: Box): string {
  const read = ((): string => {
    switch (format.kind) {
      case "empty":
        return "";
      case "not-json":
        return `This isn't JSON, so it can't be read. Check the whole file was copied. (${format.reason})`;
      case "unknown":
        return "This JSON isn't a file the playground reads: a VIA, Vial or QMK file, or a chavi document.";
      case "document":
        return format.doc.kind === "layout"
          ? "Read as a chavi Layout."
          : format.doc.kind === "keymap"
            ? "Read as a chavi Keymap."
            : "Read as a chavi document of an unknown kind.";
      case "pair":
        return "Read as a chavi Layout and Keymap together.";
      case "definition":
        return "Read as a VIA definition or Vial vial.json.";
      case "via-keymap":
        return "Read as a keymap saved from VIA.";
      case "vial-keymap":
        return "Read as a keymap saved from Vial.";
      case "qmk-info":
        return "Read as a QMK info file.";
      case "qmk-keymap":
        return "Read as a QMK keymap.json.";
      case "zmk-keymap":
        return "Read as a ZMK keymap.json, which the playground doesn't import.";
    }
  })();
  const belongs = boxOf(format);
  return belongs === undefined || belongs === box
    ? read
    : `${read} That's fine: the boxes can be swapped.`;
}

/** How to read the files. */
export interface PlayOptions {
  /**
   * Split an imported board into Halves by matrix row, as `chavi import
   * --split` does. Without it, a QMK board whose info says it is split is
   * split anyway, as the command does.
   */
  split?: boolean;
}

/** A document to copy or download, under the name `chavi import --out` would write it. */
export interface JsonFile {
  /** The file name, as `<id>.layout.json` or `<id>.keymap.json`. */
  name: string;
  /** The document as JSON, two-space indented with a final newline, as the CLI prints it. */
  json: string;
}

/**
 * An issue with the file it was found in, as the CLI reports it: a box the
 * visitor filled (`Keymap`), or a document an Importer wrote
 * (`mnk65.layout.json`). Its `path` points into that file.
 */
export type FileIssue = { file: string } & Omit<Issue, "document">;

/**
 * Where things stand, for the status line: the sample still showing, a
 * file still to add or one that doesn't fit, or a board with errors,
 * warnings or neither.
 */
export type State = "sample" | "note" | "error" | "warning" | "ready";

/**
 * How a Layout reads, as `chavi lines` prints it, for checking by eye: the
 * Layout drawn with each Key's Line and place, and each Half ready to number.
 */
export interface Reading {
  /**
   * The Layout as a board of one Layer, each Key labelled with the Line it
   * is read in and its place in its Half's reading order, from 1, as `L0·1`.
   * Every other Line has the Role `alternate`, which the page shades, and a
   * Key `reading-order-unsure` names ends in `?`.
   */
  html: string;
  /** Each Half, left first, or the whole of a one-piece Layout. */
  halves: ReadingHalf[];
}

/** How one Half reads. */
export interface ReadingHalf {
  /** Which Half: left or right, or the whole of a one-piece Layout. */
  half: HalfName;
  /** The Keys `reading-order-unsure` names, by id, else `#index`, in reading order. */
  unsure: string[];
  /** What numbering this Half writes; none when its Keys name their Lines already. */
  numbered?: Numbered;
}

/**
 * What numbering a Half writes: the Layout, every Key of the Half given the
 * Line it is read in now, as `chavi lines --number` writes it. A chavi
 * Layout stays in the box it was given in, since the text is the visitor's.
 * An imported board's Layout goes in the Layout box, with the Keymap that
 * goes with it in the Keymap box, since both are new.
 */
export interface Numbered {
  /** The numbered Layout, as written, alone or in its pair, and its box. */
  layout: BoxText;
  /** For an imported board, its Keymap and the box it goes in. */
  keymap?: BoxText;
}

/** A box and the text to put in it. */
export interface BoxText {
  /** The box to write. */
  box: Box;
  /** Its new text, as the CLI prints a document. */
  text: string;
}

/** What the playground shows for the files given. */
export interface Outcome {
  /** The rendered board, when the files make one. */
  html?: string;
  /** How the Layout reads, once it can be read, with or without its Keymap. */
  reading?: Reading;
  /** Every issue found, warnings included. */
  issues: FileIssue[];
  /** The Layout and Keymap to copy or download, once they can be read. */
  documents: JsonFile[];
  /** One sentence on where things stand. */
  status: string;
  state: State;
  /** What each box's file was read as; empty for an empty box. */
  read: Record<Box, string>;
}

/** An {@link Outcome} before the status line and each box's reading are added. */
interface Made {
  html?: string;
  reading?: Reading;
  issues: FileIssue[];
  documents: JsonFile[];
  /** What is missing or doesn't fit; none when the files make a board or have errors. */
  note?: string;
}

/** A chavi document and where it came from: a box, or one half of a pair in one. */
interface Given {
  doc: Record<string, unknown>;
  /** The box it was given in. */
  box: Box;
  /** The pointer to the document in its file: empty, or `/layout` or `/keymap` in a pair. */
  at: string;
  /** The pair the document is half of, as written, when it is. */
  pair?: Record<string, unknown>;
}

const noted = (note: string): Made => ({ issues: [], documents: [], note });

/** Renders a board that has already validated, so render has nothing to throw for. */
const board = (layout: LayoutInput, keymap: KeymapInput): string =>
  render(layout, keymap, { id: "playground", headingLevel: 3 });

const mismatched =
  "These two don't go together. Use a definition with a saved keymap, a QMK info with its keymap.json, or a chavi Layout with a Keymap.";

/**
 * Reads the two boxes' files, either in either, and shows what they make.
 * Each file is parsed once, here, for both its format and the board.
 */
export function play(texts: Record<Box, string>, options: PlayOptions = {}): Outcome {
  const formats = { layout: detect(texts.layout), keymap: detect(texts.keymap) };
  const read = {
    layout: readAs(formats.layout, "layout"),
    keymap: readAs(formats.keymap, "keymap"),
  };
  if (formats.layout.kind === "empty" && formats.keymap.kind === "empty") {
    return {
      issues: [],
      documents: [],
      status: "The board below is a sample. Add your Layout and Keymap to see yours.",
      state: "sample",
      read,
    };
  }
  const made = make(formats, options);
  return { ...made, ...status(made), read };
}

function status({ html, issues, note }: Made): { status: string; state: State } {
  const errors = issues.filter(({ severity }) => severity === "error").length;
  const warnings = issues.length - errors;
  if (errors > 0) {
    return {
      status: `No board yet: fix the ${count(errors, "error")} listed under Issues.`,
      state: "error",
    };
  }
  if (html === undefined) return { status: note ?? "", state: "note" };
  return warnings > 0
    ? { status: `Your board is below, with ${count(warnings, "warning")}.`, state: "warning" }
    : { status: "Your board is below.", state: "ready" };
}

const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** A file an Importer reads, and the box it was given in. */
interface Input<Kind extends Format["kind"]> {
  format: Extract<Format, { kind: Kind }>;
  box: Box;
}

/** A file that places a board's Keys: a VIA or Vial definition, or a QMK info. */
type SourceKind = "definition" | "qmk-info";
/** A keymap an Importer reads with a source file. */
type SavedKind = "via-keymap" | "vial-keymap" | "qmk-keymap";

/** Each source file: the Importer's name for it, and what to add once it is given alone. */
const sources: Record<SourceKind, { input: string; add: string }> = {
  definition: {
    input: "definition",
    add: "Add the keymap you saved from VIA or Vial to see the board.",
  },
  "qmk-info": { input: "info", add: "Add the board's QMK keymap.json to see it." },
};

/**
 * Each keymap: the source file it goes with, what to add once it is given
 * alone, and the Importer that reads the two.
 */
const saves: Record<
  SavedKind,
  {
    source: SourceKind;
    add: string;
    import: (
      source: Record<string, unknown>,
      keymap: Record<string, unknown>,
      options: { split?: boolean },
    ) => ImportResult;
  }
> = {
  "via-keymap": {
    source: "definition",
    add: "Add the board's VIA definition to see it.",
    import: (definition, keymap, options) => importVia({ definition, keymap }, options),
  },
  "vial-keymap": {
    source: "definition",
    add: "Add the board's Vial vial.json to see it.",
    import: (definition, keymap, options) => importVial({ definition, keymap }, options),
  },
  "qmk-keymap": {
    source: "qmk-info",
    add: "Add the board's QMK info to see it.",
    import: (info, keymap, options) => importQmk({ info, keymap }, options),
  },
};

function make(formats: Record<Box, Format>, options: PlayOptions): Made {
  const positions: Input<SourceKind>[] = [];
  const saved: Input<SavedKind>[] = [];
  const documents: Given[] = [];
  for (const box of ["layout", "keymap"] as const) {
    const format = formats[box];
    const file = boxNames[box];
    switch (format.kind) {
      case "empty":
        break;
      case "not-json":
        return noted(`The ${file} can't be read: it isn't JSON.`);
      case "unknown":
        return noted(`The ${file} isn't a file the playground reads.`);
      case "zmk-keymap":
        return noted(
          `The ${file} is ZMK's: ${JSON.stringify(format.binding)} is a ZMK binding. chavi-viz imports QMK keymaps, not ZMK ones.`,
        );
      case "document":
        documents.push({ doc: format.doc, box, at: "" });
        break;
      case "pair":
        documents.push(
          { doc: format.layout, box, at: "/layout", pair: format.doc },
          { doc: format.keymap, box, at: "/keymap", pair: format.doc },
        );
        break;
      case "definition":
      case "qmk-info":
        positions.push({ format, box });
        break;
      case "via-keymap":
      case "vial-keymap":
      case "qmk-keymap":
        saved.push({ format, box });
        break;
    }
  }

  if (positions.length === 0 && saved.length === 0) return documentsOutcome(documents);
  if (documents.length > 0 || positions.length > 1 || saved.length > 1) {
    return noted(mismatched);
  }
  const [source] = positions;
  const [keymap] = saved;
  if (keymap === undefined) return noted(sources[source!.format.kind].add);
  const save = saves[keymap.format.kind];
  if (source === undefined) return noted(save.add);
  if (source.format.kind !== save.source) return noted(mismatched);
  // Left out unless ticked: QMK splits a board its info says is split
  // unless told false, and VIA and Vial read a missing split as false.
  const result = save.import(
    source.format.doc,
    keymap.format.doc,
    options.split === true ? { split: true } : {},
  );
  // The Importer starts an issue's path with the name of the input it is
  // about, so each name goes to the box that file was given in.
  const inputs = {
    [sources[source.format.kind].input]: boxNames[source.box],
    keymap: boxNames[keymap.box],
  };
  if (!result.ok) {
    return { issues: result.issues.map(inInput(inputs)), documents: [] };
  }
  const written = {
    layout: jsonFile(result.layout, "layout"),
    keymap: jsonFile(result.keymap, "keymap"),
  };
  // Numbering writes the documents into the boxes, so the boxes keep making
  // the board. The Keymap goes with the Layout, as the two must match. Both
  // replace the files the visitor gave, so each goes in the box named for it,
  // whichever box its file was in.
  const validated = validate(result.layout);
  return {
    html: board(result.layout, result.keymap),
    ...(validated.ok && validated.value.kind === "layout"
      ? {
          reading: readingOf(validated.value, { ...result.layout }, (numbered) => ({
            layout: { box: "layout", text: asJson(numbered) },
            keymap: { box: "keymap", text: written.keymap.json },
          })),
        }
      : {}),
    issues: result.issues.map((issue) =>
      issue.document === undefined
        ? inInput(inputs)(issue)
        : inFile(written[issue.document].name, "")(issue),
    ),
    documents: [written.layout, written.keymap],
  };
}

/** Places an issue in a file, its path under `at` there. */
const inFile =
  (file: string, at: string) =>
  ({ severity, code, path, message }: Issue): FileIssue => ({
    file,
    severity,
    code,
    path: `${at}${path}`,
    message,
  });

/**
 * Places an issue about an Importer's input in the file it is about. The
 * Importer starts its path with the input's name, as `/definition`, `/info`
 * or `/keymap`; `files` names each input's file.
 */
const inInput =
  (files: Record<string, string>) =>
  (issue: Issue): FileIssue => {
    const [, name, ...rest] = issue.path.split("/");
    const file = name === undefined ? undefined : files[name];
    return file === undefined
      ? inFile("input", "")(issue)
      : inFile(file, "")({ ...issue, path: rest.length === 0 ? "" : `/${rest.join("/")}` });
  };

/** A Layout and a Keymap, or one document alone, which is only checked. */
function documentsOutcome(given: readonly Given[]): Made {
  const results = given.map((one) => ({
    ...one,
    result: validate(one.doc),
    newest: migrate(one.doc),
  }));
  const issues = results.flatMap(({ box, at, result }) =>
    result.issues.map(inFile(boxNames[box], at)),
  );
  const migrated = results.flatMap(({ doc, newest }) =>
    newest.ok ? [jsonFile(newest.value, doc.kind === "keymap" ? "keymap" : "layout")] : [],
  );

  const layout = results.find(({ doc }) => doc.kind === "layout");
  const keymap = results.find(({ doc }) => doc.kind === "keymap");
  // A Layout reads without its Keymap, so it shows how it reads whatever the Keymap's state.
  const layouts = results.filter(({ doc }) => doc.kind === "layout").length;
  const withReading = layouts === 1 && layout !== undefined ? readingOfGiven(layout) : {};
  if (given.length !== 2 || layout === undefined || keymap === undefined) {
    const note =
      given.length !== 1
        ? mismatched
        : layout !== undefined
          ? "Add its Keymap to see the board."
          : keymap !== undefined
            ? "Add its Layout to see the board."
            : "A board takes a Layout and a Keymap.";
    return { ...withReading, issues, documents: migrated, note };
  }
  const failed = { ...withReading, issues, documents: migrated };
  if (
    !layout.result.ok ||
    layout.result.value.kind !== "layout" ||
    !keymap.result.ok ||
    keymap.result.value.kind !== "keymap"
  ) {
    return failed;
  }
  // check's issues all point into the Keymap.
  issues.push(
    ...check(layout.result.value, keymap.result.value).issues.map(
      inFile(boxNames[keymap.box], keymap.at),
    ),
  );
  if (issues.some(({ severity }) => severity === "error")) return failed;
  return {
    html: board(layout.result.value, keymap.result.value),
    ...withReading,
    issues,
    documents: migrated,
  };
}

/**
 * How a given Layout reads, when it is valid, each Half numbered in the box
 * it came from: as itself, or inside its pair. It is numbered as the newest
 * version, which migrate can always reach once validate has, as the CLI does.
 */
function readingOfGiven({
  box,
  pair,
  result,
  newest,
}: Given & {
  result: ReturnType<typeof validate>;
  newest: ReturnType<typeof migrate>;
}): Pick<Made, "reading"> {
  if (!result.ok || result.value.kind !== "layout" || !newest.ok) return {};
  return {
    reading: readingOf(result.value, newest.value, (numbered) => ({
      layout: { box, text: asJson(pair === undefined ? numbered : { ...pair, layout: numbered }) },
    })),
  };
}

/**
 * How a valid Layout reads, Line by Line, as `chavi lines` prints it.
 * `asWritten` is the document as written that `layout` was read from, and
 * `writes` says where a numbered copy of it goes.
 */
function readingOf(
  layout: Layout,
  asWritten: Record<string, unknown>,
  writes: (numbered: Record<string, unknown>) => Numbered,
): Reading {
  // Every Half is numbered, even one that names its Lines, which numbering
  // leaves as they are: the labels show the Lines numbering writes, so the
  // view and the button never disagree.
  const halves = readLines(layout).map((half) => ({
    ...half,
    numbered: numberHalf(asWritten, half),
  }));
  return {
    html: render(layout, linesKeymap(layout, halves), {
      id: "playground-reading",
      headingLevel: 3,
      legend: false,
    }),
    halves: halves.map(({ half, lines, unsure, numbered }) => ({
      half,
      unsure: unsure.map((k) => layout.keys[k]!.id ?? `#${k}`),
      ...(lines.some(({ line }) => line !== undefined) ? {} : { numbered: writes(numbered) }),
    })),
  };
}

/**
 * A Keymap of one Layer that labels each Key with the Line it is read in
 * and its place in its Half's reading order, as {@link Reading.html} says:
 * the Line `numbered`, the Layout with the Half numbered, gives it.
 */
function linesKeymap(
  layout: Layout,
  halves: readonly (HalfLines & { numbered: Record<string, unknown> })[],
): KeymapInput {
  const bindings: BindingInput[] = layout.keys.map(() => ({ none: true }));
  for (const { lines, unsure, numbered } of halves) {
    const numberedKeys = numbered.keys as { line: number }[];
    let place = 0;
    lines.forEach(({ keys }, index) => {
      for (const k of keys) {
        const n = numberedKeys[k]!.line;
        place += 1;
        const close = unsure.includes(k);
        bindings[k] = {
          tap: `L${n}·${place}${close ? "?" : ""}`,
          name: `Line ${n}, place ${place}${close ? ", a close call" : ""}`,
          ...(index % 2 === 1 ? { role: "alternate" } : {}),
        };
      }
    });
  }
  return {
    kind: "keymap",
    version: 1,
    id: "reading",
    name: "reading order",
    layout: layout.id,
    roles: [{ id: "alternate", label: "Every other Line" }],
    layers: [{ id: "lines", name: "Lines", bindings }],
  };
}

/** A document as the CLI prints it: two-space indented, with a final newline. */
const asJson = (doc: object): string => `${JSON.stringify(doc, null, 2)}\n`;

function jsonFile(doc: object, kind: DocumentKind): JsonFile {
  const id = (doc as { id?: unknown }).id;
  const name =
    typeof id === "string" && /^[\w.-]+$/.test(id) ? `${id}.${kind}.json` : `${kind}.json`;
  return { name, json: asJson(doc) };
}
