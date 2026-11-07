// What the playground makes of the files a visitor gives it: each file's
// format, read from its content, then the board, the issues and the JSON.
// It runs entirely in the browser, through the package's own exports.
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

/** How a format reads to a visitor. */
function describe(format: Format): string {
  switch (format.kind) {
    case "empty":
      return "Empty.";
    case "not-json":
      return `Not JSON: ${format.reason}`;
    case "unknown":
      return "Not a format the playground knows.";
    case "document":
      return format.doc.kind === "layout"
        ? "A chavi Layout."
        : format.doc.kind === "keymap"
          ? "A chavi Keymap."
          : "A chavi document of an unknown kind.";
    case "pair":
      return "A chavi Layout and Keymap.";
    case "definition":
      return "A board's VIA definition or Vial vial.json.";
    case "via-keymap":
      return "A keymap saved from VIA.";
    case "vial-keymap":
      return "A keymap saved from Vial (.vil).";
  }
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
 * An issue with the file it was found in, as the CLI reports it: a file the
 * visitor gave (`File 2`), or a document an Importer wrote
 * (`mnk65.layout.json`). Its `path` points into that file.
 */
export type FileIssue = { file: string } & Omit<Issue, "document">;

/** What the playground shows for the files given. */
export interface Outcome {
  /** The rendered board, when the files make one. */
  html?: string;
  /** Every issue found, warnings included. */
  issues: FileIssue[];
  /** The Layout and Keymap to copy or download, once they can be read. */
  documents: JsonFile[];
  /** What is missing or doesn't fit, for the visitor; none when the board renders. */
  note?: string;
  /** How each file reads, in the order given: its format, as a sentence. */
  formats: string[];
}

/** An {@link Outcome} before each file's format is added to it. */
type Made = Omit<Outcome, "formats">;

/** A chavi document and where it came from: a file, or one half of a pair in one. */
interface Given {
  doc: Record<string, unknown>;
  file: string;
  /** The pointer to the document in its file: empty, or `/layout` or `/keymap` in a pair. */
  at: string;
}

/** The name a visitor sees for the text box at `index`. */
export const fileName = (index: number): string => `File ${index + 1}`;

const noted = (note: string): Made => ({ issues: [], documents: [], note });

/** Renders a board that has already validated, so render has nothing to throw for. */
const board = (layout: LayoutInput, keymap: KeymapInput): string =>
  render(layout, keymap, { id: "playground", headingLevel: 3 });

/**
 * Reads the files given, in any order, and shows what they make. Each file
 * is parsed once, here, for both its format and the board.
 */
export function play(texts: readonly string[], options: PlayOptions = {}): Outcome {
  const formats = texts.map(detect);
  return { ...made(formats, options), formats: formats.map(describe) };
}

function made(formats: readonly Format[], options: PlayOptions): Made {
  const definitions: { doc: Record<string, unknown>; file: string }[] = [];
  const saved: { format: Extract<Format, { kind: "via-keymap" | "vial-keymap" }>; file: string }[] =
    [];
  const documents: Given[] = [];
  for (const [index, format] of formats.entries()) {
    const file = fileName(index);
    switch (format.kind) {
      case "empty":
        break;
      case "not-json":
      case "unknown":
        return noted(`${file} can't be read. ${describe(format)}`);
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

  if (definitions.length === 0 && saved.length === 0) {
    return documents.length === 0
      ? noted("Paste or pick a file to begin.")
      : documentsOutcome(documents);
  }
  if (documents.length > 0) {
    return noted("Give either a VIA or Vial board's two files or chavi documents, not both.");
  }
  const [definition] = definitions;
  const [keymap] = saved;
  if (
    definitions.length > 1 ||
    saved.length > 1 ||
    definition === undefined ||
    keymap === undefined
  ) {
    return noted(
      "An import takes two files: the board's definition (VIA's, or Vial's vial.json) and a keymap saved from VIA or Vial.",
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
      given.length === 1
        ? layout !== undefined
          ? "Add the Keymap to see the board."
          : keymap !== undefined
            ? "Add the Layout to see the board."
            : "A board takes a Layout and a Keymap."
        : "A board takes one Layout and one Keymap.";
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
