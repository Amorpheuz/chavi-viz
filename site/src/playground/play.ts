// What the playground makes of the two files a visitor gives it: each file's
// format, read from its content, then the board, the issues and the JSON,
// with one line saying where things stand. It runs entirely in the browser,
// through the package's own exports.
import {
  check,
  migrate,
  render,
  validate,
  type DocumentKind,
  type Issue,
  type KeymapInput,
  type LayoutInput,
} from "chavi-viz";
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
  | { kind: "pair"; layout: Record<string, unknown>; keymap: Record<string, unknown> }
  /** A board's VIA definition or its Vial `vial.json`: the two are alike. */
  | { kind: "definition"; doc: Record<string, unknown> }
  /** A keymap saved from VIA, a `.layout.json`. */
  | { kind: "via-keymap"; doc: Record<string, unknown> }
  /** A keymap saved from Vial, a `.vil`. */
  | { kind: "vial-keymap"; doc: Record<string, unknown> };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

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
    return { kind: "pair", layout: doc.layout, keymap: doc.keymap };
  }
  if (isObject(doc.matrix) && isObject(doc.layouts)) return { kind: "definition", doc };
  if (Array.isArray(doc.layers)) return { kind: "via-keymap", doc };
  if (Array.isArray(doc.layout)) return { kind: "vial-keymap", doc };
  return { kind: "unknown" };
}

/** The box a format's file belongs in, if it belongs in one. */
function boxOf(format: Format): Box | undefined {
  switch (format.kind) {
    case "definition":
      return "layout";
    case "via-keymap":
    case "vial-keymap":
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
        return "This JSON isn't a file the playground reads: a VIA or Vial file, or a chavi document.";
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
    }
  })();
  const belongs = boxOf(format);
  return belongs === undefined || belongs === box
    ? read
    : `${read} That's fine: the boxes can be swapped.`;
}

/** How to read the files. */
export interface PlayOptions {
  /** Split an imported board into Halves by matrix row, as `chavi import --split` does. */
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

/** What the playground shows for the files given. */
export interface Outcome {
  /** The rendered board, when the files make one. */
  html?: string;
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
  issues: FileIssue[];
  documents: JsonFile[];
  /** What is missing or doesn't fit; none when the files make a board or have errors. */
  note?: string;
}

/** A chavi document and where it came from: a box, or one half of a pair in one. */
interface Given {
  doc: Record<string, unknown>;
  file: string;
  /** The pointer to the document in its file: empty, or `/layout` or `/keymap` in a pair. */
  at: string;
}

const noted = (note: string): Made => ({ issues: [], documents: [], note });

/** Renders a board that has already validated, so render has nothing to throw for. */
const board = (layout: LayoutInput, keymap: KeymapInput): string =>
  render(layout, keymap, { id: "playground", headingLevel: 3 });

const mismatched =
  "These two don't go together. Use a definition with a saved keymap, or a chavi Layout with a Keymap.";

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

function make(formats: Record<Box, Format>, options: PlayOptions): Made {
  const definitions: { doc: Record<string, unknown>; file: string }[] = [];
  const saved: { format: Extract<Format, { kind: "via-keymap" | "vial-keymap" }>; file: string }[] =
    [];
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
      case "document":
        documents.push({ doc: format.doc, file, at: "" });
        break;
      case "pair":
        documents.push(
          { doc: format.layout, file, at: "/layout" },
          { doc: format.keymap, file, at: "/keymap" },
        );
        break;
      case "definition":
        definitions.push({ doc: format.doc, file });
        break;
      case "via-keymap":
      case "vial-keymap":
        saved.push({ format, file });
        break;
    }
  }

  if (definitions.length === 0 && saved.length === 0) return documentsOutcome(documents);
  if (documents.length > 0 || definitions.length > 1 || saved.length > 1) {
    return noted(mismatched);
  }
  const [definition] = definitions;
  const [keymap] = saved;
  if (keymap === undefined) {
    return noted("Add the keymap you saved from VIA or Vial to see the board.");
  }
  if (definition === undefined) {
    return noted(
      keymap.format.kind === "via-keymap"
        ? "Add the board's VIA definition to see it."
        : "Add the board's Vial vial.json to see it.",
    );
  }
  const importer = keymap.format.kind === "via-keymap" ? importVia : importVial;
  const result = importer(
    { definition: definition.doc, keymap: keymap.format.doc },
    { split: options.split === true },
  );
  if (!result.ok) {
    return { issues: result.issues.map(inInput(definition.file, keymap.file)), documents: [] };
  }
  const written = {
    layout: jsonFile(result.layout, "layout"),
    keymap: jsonFile(result.keymap, "keymap"),
  };
  return {
    html: board(result.layout, result.keymap),
    issues: result.issues.map((issue) =>
      issue.document === undefined
        ? inInput(definition.file, keymap.file)(issue)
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
 * Importer starts its path with the input's name, `/definition` or `/keymap`.
 */
const inInput =
  (definition: string, keymap: string) =>
  (issue: Issue): FileIssue => {
    const [, name, ...rest] = issue.path.split("/");
    const file = name === "definition" ? definition : name === "keymap" ? keymap : undefined;
    return file === undefined
      ? inFile("input", "")(issue)
      : inFile(file, "")({ ...issue, path: rest.length === 0 ? "" : `/${rest.join("/")}` });
  };

/** A Layout and a Keymap, or one document alone, which is only checked. */
function documentsOutcome(given: readonly Given[]): Made {
  const results = given.map((one) => ({ ...one, result: validate(one.doc) }));
  const issues = results.flatMap(({ file, at, result }) => result.issues.map(inFile(file, at)));
  const migrated = given.flatMap(({ doc }) => {
    const result = migrate(doc);
    const kind = doc.kind === "keymap" ? "keymap" : "layout";
    return result.ok ? [jsonFile(result.value, kind)] : [];
  });

  const layout = results.find(({ doc }) => doc.kind === "layout");
  const keymap = results.find(({ doc }) => doc.kind === "keymap");
  if (given.length !== 2 || layout === undefined || keymap === undefined) {
    const note =
      given.length !== 1
        ? mismatched
        : layout !== undefined
          ? "Add its Keymap to see the board."
          : keymap !== undefined
            ? "Add its Layout to see the board."
            : "A board takes a Layout and a Keymap.";
    return { issues, documents: migrated, note };
  }
  const failed = { issues, documents: migrated };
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
    ...check(layout.result.value, keymap.result.value).issues.map(inFile(keymap.file, keymap.at)),
  );
  if (issues.some(({ severity }) => severity === "error")) return failed;
  return {
    html: board(layout.result.value, keymap.result.value),
    issues,
    documents: migrated,
  };
}

function jsonFile(doc: object, kind: DocumentKind): JsonFile {
  const id = (doc as { id?: unknown }).id;
  const name =
    typeof id === "string" && /^[\w.-]+$/.test(id) ? `${id}.${kind}.json` : `${kind}.json`;
  return { name, json: `${JSON.stringify(doc, null, 2)}\n` };
}
