#!/usr/bin/env node
// The chavi bin: validates, renders and migrates documents in scripts and CI.
// It is the one part of the package that may use Node's modules.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { parseArgs, type ParseArgsOptionDescriptor } from "node:util";

import {
  ChaviError,
  check,
  migrate,
  render,
  validate,
  type DocumentKind,
  type Issue,
  type IssueCode,
  type KeymapInput,
  type Layout,
  type LayoutInput,
  type RenderOptions,
} from "../index.ts";
import { isFields } from "../fields.ts";
import { readLabel } from "../importers/bindings.ts";
import { numberHalf, readLines, type HalfLines, type HalfName } from "../lines.ts";
import { importQmk } from "../importers/qmk.ts";
import { importVial } from "../importers/vial.ts";
import { zmkBinding, zmkReason } from "../importers/zmk.ts";
import { importVia, type ImportResult, type Labels, type LayoutOptions } from "../importers/via.ts";

type HeadingLevel = NonNullable<RenderOptions["headingLevel"]>;

/**
 * Why a command couldn't run at all, as opposed to finding issues. It exits 2.
 * Given a command line such as `chavi render`, the message ends by pointing
 * at its help.
 */
class UsageError extends Error {
  constructor(message: string, helpFor?: string) {
    super(helpFor === undefined ? message : `${message} Run ${helpFor} --help for usage.`);
  }
}

/**
 * An issue as the CLI reports it: the file it was found in stands where
 * `document` would, so both commands print one shape.
 */
type FileIssue = { file: string } & Omit<Issue, "document">;

const inFile =
  (file: string) =>
  ({ severity, code, path, message }: Issue): FileIssue => ({
    file,
    severity,
    code,
    path,
    message,
  });

const line = ({ file, path, severity, code, message }: FileIssue): string =>
  `${file}#${path}  ${severity}  ${code}  ${message}\n`;

/** Prints every issue to stderr and says whether they fail the command. */
function report(
  issues: readonly FileIssue[],
  { json, strict }: ReturnType<typeof reportingFrom>,
): boolean {
  process.stderr.write(json ? `${JSON.stringify(issues, null, 2)}\n` : issues.map(line).join(""));
  return issues.some(
    (issue) => issue.severity === "error" || (strict && !notStrict.has(issue.code)),
  );
}

/**
 * Warnings `--strict` lets through. `reading-order-unsure` says geometry's
 * reading is a close call, not that it is wrong, and numbering the Half
 * settles it, so failing on it would fail many a column-staggered split.
 */
const notStrict = new Set<IssueCode>(["reading-order-unsure"]);

/** The options every command that reports issues takes. */
const reporting = { json: { type: "boolean" }, strict: { type: "boolean" } } as const;

/** How {@link report} prints, from the values of {@link reporting}'s options. */
const reportingFrom = (values: { json?: boolean; strict?: boolean }) => ({
  json: values.json === true,
  strict: values.strict === true,
});

function read(file: string): unknown {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    throw new UsageError(`can't read ${file}: ${(error as Error).message}.`);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new UsageError(`${file} isn't JSON: ${(error as Error).message}.`);
  }
}

/** The parts of one of parseArgs' option tokens that say how it was written. */
interface OptionToken {
  rawName: string;
  value?: string | undefined;
  inlineValue?: boolean | undefined;
}

/** What is wrong with one option as written, or undefined when nothing is. */
function optionProblem(
  token: OptionToken,
  option: ParseArgsOptionDescriptor | undefined,
): string | undefined {
  const name = token.rawName;
  if (option === undefined) return `unknown option "${name}".`;
  if (option.type === "boolean") {
    return token.value === undefined ? undefined : `option "${name}" takes no value.`;
  }
  if (token.value === undefined) return `option "${name}" needs a value.`;
  if (!token.inlineValue && token.value.startsWith("-")) {
    return `option "${name}" needs a value, but the next argument is "${token.value}". If that is the value, write ${name}=${token.value}.`;
  }
  return undefined;
}

/** Reads a command's options and files, taking a bad option as a {@link UsageError}. */
function parse<const O extends Record<string, ParseArgsOptionDescriptor>>(
  command: string,
  args: string[],
  options: O,
) {
  // Node's own messages for a bad option are long and some drop a quote, so
  // bad options are found first, without strict mode, and named in ours.
  const { tokens } = parseArgs({
    args,
    options,
    allowPositionals: true,
    strict: false,
    tokens: true,
  });
  for (const token of tokens) {
    if (token.kind !== "option") continue;
    const problem = optionProblem(
      token,
      Object.hasOwn(options, token.name) ? options[token.name] : undefined,
    );
    if (problem !== undefined) throw new UsageError(problem, `chavi ${command}`);
  }
  // The checks above cover every option error Node raises today. This catch
  // keeps any it adds later a usage error too.
  try {
    return parseArgs<{ args: string[]; options: O; allowPositionals: true }>({
      args,
      options,
      allowPositionals: true,
    });
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw new UsageError(error.message, `chavi ${command}`);
  }
}

function validateCommand(args: string[]): number {
  const { values, positionals: files } = parse("validate", args, reporting);
  if (files.length === 0) {
    throw new UsageError("validate needs at least one file.", "chavi validate");
  }
  const results = files.map((file) => {
    const doc = read(file);
    return { file, kind: kindOf(doc), result: validate(doc) };
  });
  const layouts = results.flatMap(({ result }) =>
    result.ok && result.value.kind === "layout" ? [result.value] : [],
  );
  // One Layout and one Keymap are a pair, so a Keymap naming another Layout
  // is the layout-mismatch render would report. Among more, ids pick the pairs.
  // Files count by the kind they declare, valid or not, so a broken second
  // Layout doesn't make the rest look like a pair.
  const declared = (kind: string) => results.filter((file) => file.kind === kind).length;
  const paired = declared("layout") === 1 && declared("keymap") === 1;
  const issues = results.flatMap(({ file, result }) => {
    const found = [...result.issues];
    if (result.ok && result.value.kind === "keymap") {
      const keymap = result.value;
      for (const layout of layouts.filter(({ id }) => paired || id === keymap.layout)) {
        found.push(...check(layout, keymap).issues);
      }
    }
    return found.map(inFile(file));
  });
  const failed = report(issues, reportingFrom(values));
  return failed ? 1 : 0;
}

/** The `kind` a document declares, whether or not it validates. */
const kindOf = (doc: unknown): unknown =>
  typeof doc === "object" && doc !== null && "kind" in doc ? doc.kind : undefined;

function renderCommand(args: string[]): number {
  const { values, positionals } = parse("render", args, {
    ...reporting,
    "heading-level": { type: "string" },
    id: { type: "string" },
    "no-legend": { type: "boolean" },
  });
  const [layoutFile, keymapFile] = positionals;
  if (positionals.length !== 2 || layoutFile === undefined || keymapFile === undefined) {
    throw new UsageError(
      "render needs a Layout file and a Keymap file, in that order.",
      "chavi render",
    );
  }
  const options: RenderOptions = { legend: values["no-legend"] !== true };
  const level = values["heading-level"];
  if (level !== undefined) {
    if (!/^[1-5]$/.test(level)) {
      throw new UsageError(
        `--heading-level must be a whole number from 1 to 5, not ${level}.`,
        "chavi render",
      );
    }
    options.headingLevel = Number(level) as HeadingLevel;
  }
  if (values.id !== undefined) {
    if (values.id === "" || /\s/.test(values.id)) {
      throw new UsageError(
        `--id must be non-empty and contain no whitespace, not ${JSON.stringify(values.id)}.`,
        "chavi render",
      );
    }
    options.id = values.id;
  }
  const layout = read(layoutFile) as LayoutInput;
  const keymap = read(keymapFile) as KeymapInput;
  // render names the document every issue points into.
  const files = { layout: layoutFile, keymap: keymapFile };
  let html: string | undefined;
  let issues: readonly Issue[];
  try {
    html = render(layout, keymap, options);
    issues = warnings(layout, keymap);
  } catch (error) {
    if (!(error instanceof ChaviError)) throw error;
    issues = error.issues;
  }
  const failed = report(
    issues.map((issue) => inFile(files[issue.document ?? "keymap"])(issue)),
    reportingFrom(values),
  );
  if (failed || html === undefined) return 1;
  process.stdout.write(`${html}\n`);
  return 0;
}

/**
 * The warnings a render passed over, since it returns only the HTML. Each
 * names its document, as the issues on a {@link ChaviError} do.
 */
function warnings(layout: LayoutInput, keymap: KeymapInput): Issue[] {
  const layoutResult = validate(layout);
  const keymapResult = validate(keymap);
  const issues = [
    ...layoutResult.issues.map((issue) => ({ ...issue, document: "layout" as const })),
    ...keymapResult.issues.map((issue) => ({ ...issue, document: "keymap" as const })),
  ];
  if (
    layoutResult.ok &&
    layoutResult.value.kind === "layout" &&
    keymapResult.ok &&
    keymapResult.value.kind === "keymap"
  ) {
    issues.push(...check(layoutResult.value, keymapResult.value).issues);
  }
  return issues;
}

function migrateCommand(args: string[]): number {
  const { values, positionals } = parse("migrate", args, { json: reporting.json });
  const [file] = positionals;
  if (positionals.length !== 1 || file === undefined) {
    throw new UsageError("migrate needs one file.", "chavi migrate");
  }
  const result = migrate(read(file));
  const failed = report(result.issues.map(inFile(file)), reportingFrom(values));
  if (failed || !result.ok) return 1;
  process.stdout.write(`${JSON.stringify(result.value, null, 2)}\n`);
  return 0;
}

function linesCommand(args: string[]): number {
  const { values, positionals } = parse("lines", args, {
    json: reporting.json,
    number: { type: "string" },
  });
  const [file] = positionals;
  if (positionals.length !== 1 || file === undefined) {
    throw new UsageError("lines needs one Layout file.", "chavi lines");
  }
  const half = values.number;
  if (half !== undefined && !halfNames.includes(half as HalfName)) {
    throw new UsageError(
      `--number takes left, right or whole, not ${JSON.stringify(half)}.`,
      "chavi lines",
    );
  }
  const doc = read(file);
  const result = validate(doc);
  if (result.ok && result.value.kind !== "layout") {
    throw new UsageError(`lines reads a Layout, and ${file} is a Keymap.`, "chavi lines");
  }
  const failed = report(result.issues.map(inFile(file)), reportingFrom(values));
  if (failed || !result.ok || result.value.kind !== "layout") return 1;
  const layout = result.value;
  const halves = readLines(layout);
  if (half === undefined) {
    process.stdout.write(printLines(layout, halves));
    return 0;
  }
  const lines = halves.find((found) => found.half === half);
  if (lines === undefined) {
    const has = halves.map((found) => found.half);
    throw new UsageError(
      has.includes("whole")
        ? `${file} is one piece, so --number takes whole, not ${half}.`
        : `${file} is split, so --number takes ${has.join(" or ")}, not ${half}.`,
      "chavi lines",
    );
  }
  // Numbered as the newest version, which migrate can always reach once validate has.
  const migrated = migrate(doc);
  if (!migrated.ok) return 1;
  process.stdout.write(`${JSON.stringify(numberHalf(migrated.value, lines), null, 2)}\n`);
  return 0;
}

/** What `--number` takes: a Half, or the whole of a one-piece Layout. */
const halfNames: readonly HalfName[] = ["left", "right", "whole"];

/**
 * Each Half's Lines, one to an output line, as its Half, where the Line
 * comes from (its `line` or geometry) and its Keys by id, else `#index`, a
 * Key `reading-order-unsure` names marked `?`. The columns line up.
 */
function printLines(layout: Layout, halves: readonly HalfLines[]): string {
  const entries = halves.flatMap(({ half, lines, unsure }) =>
    lines.map(({ line, keys }) => ({
      half,
      from: line === undefined ? "geometry" : `line ${line}`,
      keys: keys
        .map((k) => `${layout.keys[k]!.id ?? `#${k}`}${unsure.includes(k) ? "?" : ""}`)
        .join(" "),
    })),
  );
  const width = (column: "half" | "from") =>
    Math.max(...entries.map((entry) => entry[column].length));
  return entries
    .map(
      (entry) =>
        `${entry.half.padEnd(width("half"))}  ${entry.from.padEnd(width("from"))}  ${entry.keys}\n`,
    )
    .join("");
}

function importCommand(args: string[]): number {
  const { values, positionals } = parse("import", args, {
    ...reporting,
    option: { type: "string", multiple: true },
    labels: { type: "string" },
    split: { type: "boolean" },
    "previous-layout": { type: "string" },
    "previous-keymap": { type: "string" },
    "keep-layout": { type: "string" },
    out: { type: "string" },
  });
  const [format, positionsFile, savedFile, ...rest] = positionals;
  if (format === undefined) {
    throw new UsageError(`import needs a format: ${formatList}.`, "chavi import");
  }
  if (!isFormat(format)) {
    throw new UsageError(
      `import takes ${formatList}, not ${JSON.stringify(format)}.`,
      "chavi import",
    );
  }
  const from: ImportFormat = importFormats[format];
  for (const flag of formatFlags) {
    const refusal = from.refuses?.[flag];
    if (refusal !== undefined && values[flag] !== undefined) {
      throw new UsageError(refusal, "chavi import");
    }
  }
  const keptFile = values["keep-layout"];
  if (keptFile !== undefined && values["previous-layout"] !== undefined) {
    throw new UsageError(
      "--keep-layout takes the place of --previous-layout: the kept Layout is the Layout.",
      "chavi import",
    );
  }
  if (keptFile !== undefined && values.split === true) {
    throw new UsageError(
      "--keep-layout takes no --split: the kept Layout keeps its own Halves.",
      "chavi import",
    );
  }
  if (from.loneFile !== undefined && positionsFile !== undefined && savedFile === undefined) {
    const hint = from.loneFile(read(positionsFile));
    if (hint !== undefined) throw new UsageError(hint);
  }
  if (positionsFile === undefined || savedFile === undefined || rest.length > 0) {
    throw new UsageError(from.filesNeeded, "chavi import");
  }
  const options: LayoutOptions = {};
  for (const option of values.option ?? []) {
    const equals = option.indexOf("=");
    if (equals === -1) options[option] = true;
    else options[option.slice(0, equals)] = option.slice(equals + 1);
  }
  const labels = values.labels === undefined ? undefined : readLabels(values.labels);
  const shared = {
    options,
    ...(labels === undefined ? {} : { labels }),
    // Left out unless asked for: QMK splits a board its info declares
    // split unless told false, and there is no flag to say that.
    ...(values.split === true ? { split: true } : {}),
    ...(keptFile === undefined ? {} : { keepLayout: read(keptFile) }),
  };
  const positions = read(positionsFile);
  const saved = read(savedFile);
  const importer = (previous?: Previous): ImportResult =>
    from.run(positions, saved, previous === undefined ? shared : { ...shared, previous });
  const previousFiles: DocumentFiles = {
    ...(values["previous-layout"] === undefined ? {} : { layout: values["previous-layout"] }),
    ...(values["previous-keymap"] === undefined ? {} : { keymap: values["previous-keymap"] }),
  };
  // A kept Layout is the Layout, so with --out only the Keymap file is
  // taken as previous and written; the kept file is never rewritten, even
  // when it is the folder's Layout file.
  const kinds = keptFile === undefined ? documentKinds : (["keymap"] as const);
  // With --out, the files a fresh import would write that are already
  // there are the previous import, unless one was named, so running the
  // same command again re-imports in place.
  const alreadyInOut = values.out === undefined ? {} : alreadyThere(values.out, importer());
  for (const kind of kinds) {
    const file = alreadyInOut[kind];
    if (previousFiles[kind] === undefined && file !== undefined) previousFiles[kind] = file;
  }
  const previous = Object.fromEntries(
    Object.entries(previousFiles).map(([kind, file]) => [kind, read(file)]),
  );
  const result = importer(Object.keys(previous).length === 0 ? undefined : previous);
  // An issue about an input file points into that file; one about a
  // document written is named by its kind.
  const files = {
    [from.positionsPath]: positionsFile,
    "/keymap": savedFile,
    ...(keptFile === undefined ? {} : { "/keepLayout": keptFile }),
    ...(previousFiles.layout === undefined ? {} : { "/previous/layout": previousFiles.layout }),
    ...(previousFiles.keymap === undefined ? {} : { "/previous/keymap": previousFiles.keymap }),
  };
  const issues = result.issues.map(({ document, ...issue }): FileIssue => {
    for (const [prefix, file] of Object.entries(files)) {
      if (document === undefined && issue.path.startsWith(prefix)) {
        return inFile(file)({ ...issue, path: issue.path.slice(prefix.length) });
      }
    }
    return inFile(document ?? "input")(issue);
  });
  const failed = report(issues, reportingFrom(values));
  if (failed || !result.ok) return 1;
  const { layout, keymap } = result;
  if (values.out === undefined) {
    process.stdout.write(`${JSON.stringify({ layout, keymap }, null, 2)}\n`);
    return 0;
  }
  mkdirSync(values.out, { recursive: true });
  // A file re-imported in place is written back where it was read, even
  // if the owner has since changed the id inside it.
  const out = values.out;
  const written = { layout, keymap };
  for (const kind of kinds) {
    const readBack = previousFiles[kind] === alreadyInOut[kind] ? alreadyInOut[kind] : undefined;
    const file = readBack ?? join(out, `${written[kind].id}.${kind}.json`);
    writeFileSync(file, `${JSON.stringify(written[kind], null, 2)}\n`);
  }
  return 0;
}

/**
 * A QMK keyboard name as QMK's own schema allows it, a folder path under
 * qmk_firmware's keyboards folder (the "keyboard" pattern in its
 * data/schemas/definitions.jsonschema). Only such a name is put in a
 * command or a link, so neither can carry a space, a dot or a query.
 */
const qmkKeyboard = /^[0-9a-z][0-9a-z_/]*$/;

/**
 * The board a QMK keymap.json names, when the document is one and the name
 * is one QMK allows; otherwise undefined.
 */
function keymapBoard(doc: unknown): string | undefined {
  if (!isFields(doc) || !("layers" in doc)) return undefined;
  const { keyboard } = doc;
  return typeof keyboard === "string" && qmkKeyboard.test(keyboard) ? keyboard : undefined;
}

/**
 * How to get the info for a keymap.json given alone. chavi fetches
 * nothing, so it says where the file is.
 */
const infoNeeded = (keyboard: string): string =>
  `import qmk needs the board's QMK info before its keymap.json. With QMK set up, print it with
  qmk info -kb ${keyboard} -f json > info.json
or download QMK's file for the board:
  https://keyboards.qmk.fm/v1/keyboards/${keyboard}/info.json
The link needs the board's current name, while qmk info follows old names too.`;

/** An earlier import, as the previous-file options and --out read it. */
interface Previous {
  layout?: unknown;
  keymap?: unknown;
}

/** What the import command hands every format's Importer. */
interface ImportRunOptions {
  /** The --option values, for the formats that take them. */
  options: LayoutOptions;
  labels?: Labels;
  /** Left out unless --split is given, so QMK can split a board its info declares split. */
  split?: boolean;
  previous?: Previous;
  /** The --keep-layout file's document, for the formats that take one. */
  keepLayout?: unknown;
}

/** The import options only some formats take. */
const formatFlags = ["option", "keep-layout"] as const;

/**
 * The usage error for --keep-layout on VIA or Vial, which take none: QMK
 * lists nearly every turned Key flat, and a VIA or Vial definition doesn't.
 */
const noKeepLayout = (format: string, name: string): string =>
  `import ${format} takes no --keep-layout: ${name} turns Keys itself, so a re-import keeps your edits with --out or --previous-layout.`;

/** One format chavi import reads: what it takes and how it runs. */
interface ImportFormat {
  /** Its name in prose, as the help names it. */
  name: string;
  /** The usage error when its two files aren't given. */
  filesNeeded: string;
  /** The {@link formatFlags} it doesn't take, each with its usage error. */
  refuses?: Partial<Record<(typeof formatFlags)[number], string>>;
  /** Where its first file's issues point: their path's prefix. */
  positionsPath: string;
  /**
   * Given only one file, what to say about it instead of the usage error,
   * or undefined to say the usage error: how to get the file that's
   * missing, or that the one given is another firmware's.
   */
  loneFile?: (doc: unknown) => string | undefined;
  /** Imports the two files, positions first, as read. */
  run: (positions: unknown, saved: unknown, options: ImportRunOptions) => ImportResult;
}

/** The formats chavi import reads, each by the name its command line gives. */
const importFormats = {
  via: {
    name: "VIA",
    filesNeeded: "import via needs a definition file and a saved keymap, in that order.",
    refuses: { "keep-layout": noKeepLayout("via", "VIA") },
    positionsPath: "/definition",
    run: (definition, keymap, options) => importVia({ definition, keymap }, options),
  },
  vial: {
    name: "Vial",
    filesNeeded: "import vial needs a vial.json and a saved .vil, in that order.",
    refuses: { "keep-layout": noKeepLayout("vial", "Vial") },
    positionsPath: "/definition",
    run: (definition, keymap, options) => importVial({ definition, keymap }, options),
  },
  qmk: {
    name: "QMK",
    filesNeeded: "import qmk needs the board's QMK info and a keymap.json, in that order.",
    refuses: { option: "import qmk takes no --option: the keymap.json names its layout." },
    positionsPath: "/info",
    loneFile: (doc) => {
      const zmk = zmkBinding(doc);
      if (zmk !== undefined) {
        return `import qmk takes a QMK keymap.json, and this one is ZMK's: ${zmkReason(zmk.binding)}`;
      }
      const keyboard = keymapBoard(doc);
      return keyboard === undefined ? undefined : infoNeeded(keyboard);
    },
    // --option is refused above, and importQmk reads no layout options.
    run: (info, keymap, options) => importQmk({ info, keymap }, options),
  },
} satisfies Record<string, ImportFormat>;

type FormatName = keyof typeof importFormats;

const formatNames = Object.keys(importFormats) as FormatName[];

const isFormat = (name: string): name is FormatName => Object.hasOwn(importFormats, name);

/** Words as a list in prose, as in "a, b or c". */
const inProse = (words: readonly string[], last: "and" | "or"): string =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} ${last} ${words.at(-1)}`;

/** The formats as their command line gives them: "via, vial or qmk". */
const formatList = inProse(formatNames, "or");

const documentKinds: readonly DocumentKind[] = ["layout", "keymap"];

/** A file for either kind of document, or both. */
type DocumentFiles = Partial<Record<DocumentKind, string>>;

/**
 * The files in `out` that a fresh import would write, `<id>.layout.json`
 * and `<id>.keymap.json`, that are already there.
 */
function alreadyThere(out: string, fresh: ImportResult): DocumentFiles {
  if (!fresh.ok) return {};
  const found: DocumentFiles = {};
  for (const kind of documentKinds) {
    const file = join(out, `${fresh[kind].id}.${kind}.json`);
    if (existsSync(file)) found[kind] = file;
  }
  return found;
}

/** An owner's Labels file: keycodes to Labels, each text or `{ label, name? }`. */
function readLabels(file: string): Labels {
  const labels = read(file);
  if (!isFields(labels) || Object.values(labels).some((label) => readLabel(label) === undefined)) {
    throw new UsageError(
      `${file} must map keycodes to Labels, as { "KC_LGUI": "⌘" } or { "KC_LALT": { "label": "⌥", "name": "Option" } }.`,
      "chavi import",
    );
  }
  return labels as Labels;
}

const exitStatus = `Exit status:
  0  no issues, or warnings alone
  1  any error, or with --strict any warning but reading-order-unsure
  2  chavi couldn't run: a bad option, or a file it can't read or that isn't JSON
`;

const reportingHelp = `  --json                 Print the issues to stderr as one JSON array instead,
                         each issue with the file it was found in
  --strict               Fail on warnings too, except reading-order-unsure,
                         which numbering the Half settles
  -h, --help             Show this help`;

const help = `Usage: chavi <command> [options]

Validates, renders and migrates Layouts and Keymaps, numbers a Half's Lines,
and imports ${inProse(
  formatNames.map((format) => importFormats[format].name),
  "and",
)} boards.

Commands:
  validate <file>...           Validate Layout and Keymap files
  render <layout> <keymap>     Write a Keymap on its Layout as HTML to stdout
  migrate <file>               Write a Layout or Keymap in the newest format
                               version to stdout
  lines <layout>               Print how each Half reads, Line by Line, or
                               with --number write it numbered to stdout
  import via <definition> <saved>
                               Import a VIA board's definition and a keymap
                               saved from VIA as a Layout and a Keymap
  import vial <vial.json> <saved.vil>
                               Import a Vial board's definition and a keymap
                               saved from Vial as a Layout and a Keymap
  import qmk <info> <keymap>   Import a QMK board's info and a keymap.json as
                               a Layout and a Keymap

Run chavi <command> --help for a command's options.

Issues go to stderr, one per line:
  file#/json/pointer  severity  code  message

${exitStatus}`;

const commands: Record<string, { help: string; run: (args: string[]) => number }> = {
  validate: {
    help: `Usage: chavi validate [--json] [--strict] <file>...

Validates each Layout and Keymap file on its own, then checks a Keymap against
its Layout: the Keymap names it, it has one Binding per Key, and it uses only
Key ids the Layout has. Given one Layout and one Keymap, it checks them as a
pair, so a Keymap that names another Layout is an error. Given more, it checks
each Keymap against the Layout whose id it names, if that Layout is given.

Options:
${reportingHelp}

${exitStatus}`,
    run: validateCommand,
  },
  render: {
    help: `Usage: chavi render [options] <layout> <keymap>

Validates a Layout and a Keymap, checks the Keymap against the Layout, and
writes the board's HTML to stdout. Nothing is written when an error, or with
--strict a warning, stops it.

Options:
  --heading-level <1-5>  The heading level of the board's title (default 2)
  --id <id>              A prefix for every id on the board (default the
                         Keymap's id)
  --no-legend            Leave out the Legend of the Keymap's Roles
${reportingHelp}

${exitStatus}`,
    run: renderCommand,
  },
  migrate: {
    help: `Usage: chavi migrate [--json] <file>

Upgrades a Layout or Keymap file to the newest format version and writes it
to stdout, leaving the file alone. Only what each version changed is
rewritten, along with "version" and any chavi-viz "$schema"; shorthand, field
order and unknown fields are kept. A file already in the newest version comes
out with the same fields, indented by two spaces. Nothing is written when its
"kind" or "version" has an error; run chavi validate to check the rest.

Options:
  --json                 Print the issues to stderr as one JSON array instead,
                         each issue with the file it was found in
  -h, --help             Show this help

${exitStatus}`,
    run: migrateCommand,
  },
  lines: {
    help: `Usage: chavi lines [--number <left|right|whole>] [--json] <layout>

Prints how each Half of a Layout reads, one Line to an output line: its Half
(left, right, or whole on a one-piece Layout), where the Line comes from
("line N" when the Keys name it, "geometry" when their positions read it)
and its Keys in reading order, each by its id, or #index without one. A Key
marked ? is one reading-order-unsure names: a Line would settle it.

  left   line 0    esc q w e r t
  right  geometry  y u i? o p

Keys turned together can make geometry read a row out of left-to-right order.
Such a row prints as more than one Line, so that numbering keeps its order.

Options:
  --number <half>        Write the Layout to stdout instead, every Key of that
                         Half given the Line it is read in now, ready to
                         correct: geometry's from 0, top first, or the Line it
                         names. Key order, shorthand and unknown fields are
                         kept. The file is left alone
  --json                 Print the issues to stderr as one JSON array instead,
                         each issue with the file it was found in
  -h, --help             Show this help

Issues go to stderr as chavi validate prints them. Nothing is written when
the Layout has an error.

${exitStatus}`,
    run: linesCommand,
  },
  import: {
    help: `Usage: chavi import via [options] <definition> <saved>
       chavi import vial [options] <vial.json> <saved.vil>
       chavi import qmk [options] <info> <keymap>

Imports a board from its VIA definition and a keymap saved from VIA's Save +
Load pane (a .layout.json), from its Vial definition and a keymap saved
from Vial's File menu (a .vil), or from its QMK info and a keymap.json, as a
chavi-viz Layout and Keymap, and writes them to stdout as
{ "layout": …, "keymap": … }. Nothing is written when an error, or with
--strict a warning, stops it. Each issue names the file it points into, or
the document written ("layout" or "keymap").

A Vial board's vial.json is built into its firmware. If you don't have it,
scripts/extract-vial-definition.py in chavi-viz's repository recovers it
from a firmware file:
https://github.com/Amorpheuz/chavi-viz/tree/main/scripts

A QMK board's info is what qmk info -kb <keyboard> -f json prints, or QMK's
file at https://keyboards.qmk.fm/v1/keyboards/<keyboard>/info.json. Given
only a keymap.json, chavi import qmk prints both for the board it names.
chavi fetches nothing.

Options:
  --option <name[=choice]>
                         A layout option fitted, by the definition's label:
                         a toggle by its name, or name=true|false (or
                         yes|no, on|off or 1|0; an empty value is
                         false), a list by name=choice, as in
                         --option "ISO Enter" --option "Bottom Row=6.25U".
                         Repeat it for each. VIA doesn't save them, so any
                         left out takes its first choice; Vial does, so any
                         left out keeps the choice the .vil saved. QMK takes
                         none, since the keymap.json names its layout
  --labels <file>        A JSON file of your own Labels by keycode, as the
                         saved keymap spells it, read before chavi-viz's:
                         { "KC_LGUI": "⌘", "MACRO(0)": "Sign off" }, or with
                         a spoken name, { "KC_LALT": { "label": "⌥",
                         "name": "Option" } }. A keycode's Label reaches it
                         inside other codes too, as in LGUI(KC_C). Vial
                         spells a macro M0, and a code it saved as hex is
                         read in QMK's spelling, as LM(1,MOD_LSFT)
  --split                Split the board into Halves by matrix row: the first
                         half of the rows is the left Half. It fails when
                         those rows don't sit wholly left of the rest.
                         Without --split, a QMK board whose info declares it
                         split is split anyway, or kept one piece with a
                         split-ignored warning when its rows don't part it
  --previous-layout <file>
  --previous-keymap <file>
                         An earlier import you've edited since. Keys are
                         matched to its Keys by x, y, size and turn, so a
                         layout option that adds or takes away a Key moves no
                         others, and nor does turning --split on or off. The
                         ids you gave the Layout, its Keys and the Keymap,
                         the Keymap's name and Roles, each Layer's id and
                         name, and each Binding whose keycode the saved
                         keymap still has are kept. Where the keycode
                         changed, the fresh Binding wins, with a
                         binding-replaced warning. A Half's Lines are kept
                         Key by Key, within the Half; a new Key takes the
                         Line of the row it reads in among them, with a
                         lines-guessed warning. An earlier Key that no new
                         Key matches, as when an option takes a Key away, is
                         dropped with its edits, with a key-unmatched warning
                         if it had an id or a Binding other than a
                         transparent one
  --keep-layout <file>   QMK only: a Layout you've corrected by hand, as
                         by turning Keys QMK lists flat, to import onto
                         instead of the one the info gives. It comes out
                         unchanged but for an upgrade to the newest format
                         version, its file left alone, and the Keymap
                         names it and gives its Bindings in its Key order.
                         Its Keys must be the layout's, in its LAYOUT
                         order, so change only their positions. An earlier
                         Keymap's edits are kept Key by Key in that order.
                         Not with --previous-layout or --split
  --out <dir>            Write <layout-id>.layout.json and
                         <keymap-id>.keymap.json into the folder instead.
                         Files already there with those names are the
                         earlier import, unless --previous-layout or
                         --previous-keymap names one, and are written back
                         in place, so running the same command again
                         re-imports without losing your edits. With
                         --keep-layout, only the Keymap file is read and
                         written
${reportingHelp}

${exitStatus}`,
    run: importCommand,
  },
};

const isHelp = (arg: string): boolean => arg === "--help" || arg === "-h";

function main([command, ...args]: string[]): number {
  if (command === undefined) {
    process.stderr.write(help);
    return 2;
  }
  if (command === "help" || isHelp(command)) {
    process.stdout.write(help);
    return 0;
  }
  try {
    const entry = Object.hasOwn(commands, command) ? commands[command] : undefined;
    if (entry === undefined) {
      throw new UsageError(`unknown command ${JSON.stringify(command)}.`, "chavi");
    }
    if (args.some(isHelp)) {
      process.stdout.write(entry.help);
      return 0;
    }
    return entry.run(args);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    process.stderr.write(`chavi: ${error.message}\n`);
    return 2;
  }
}

process.exitCode = main(process.argv.slice(2));
