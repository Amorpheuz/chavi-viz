import { isFields, type Fields } from "./fields.ts";
import { Issues, type DocumentKind, type Result } from "./issues.ts";

/** The newest major format version this package reads. */
export const currentVersion = 1;

/**
 * Upgrades a document as written from one format version to the next. It
 * returns a new document and leaves the one it was given alone, and it sees
 * the document before anything else checks it, so it leaves alone whatever
 * it can't read. A field it would rename to a name the object already has
 * keeps its old name, so no value is lost and {@link validate} warns of it
 * where it is written. It needn't touch `version` or `$schema`.
 */
export type Step = (doc: Fields) => Fields;

/**
 * The format's history: the step up from each older version, oldest first,
 * the last reaching {@link currentVersion}. Version 1 is the first, so there
 * are none yet.
 */
export const steps: readonly Step[] = [];

/**
 * Upgrades a document to the newest format version, working on it as
 * written: shorthand, field order and unknown fields are kept, and only what
 * each version step needs changes, plus `version`. A document already at the
 * newest version comes back as it is. It never throws; a document whose
 * `kind` or `version` can't be read comes back as issues, and nothing else
 * in it is checked: that is {@link validate}'s work.
 */
export function migrate(doc: unknown): Result<Fields> {
  return migrateWith(doc, steps);
}

/** {@link migrate} through a history of the caller's: the tests', since version 1 has none. */
export function migrateWith(doc: unknown, history: readonly Step[]): Result<Fields> {
  const issues = new Issues();
  const upgraded = upgrade(doc, history, issues);
  return upgraded === undefined || issues.failed
    ? { ok: false, issues: issues.list }
    : { ok: true, value: upgraded.doc, issues: issues.list };
}

/** A document upgraded as written, with the kind it is. */
export interface Upgraded {
  kind: DocumentKind;
  doc: Fields;
  /** The version the document was written in, when it was older than the newest. */
  from?: number;
}

/**
 * Reads a document's `kind` and `version` and upgrades it. It returns
 * undefined when the rest of the document can't be read; a `version` with an
 * error is reported and the document comes back as it is, so the rest can
 * still be checked.
 */
export function upgrade(
  doc: unknown,
  history: readonly Step[],
  issues: Issues,
): Upgraded | undefined {
  if (!isFields(doc)) {
    issues.error("invalid-type", "", "A document must be an object.");
    return undefined;
  }
  const kind = doc.kind;
  if (kind === undefined) {
    issues.error("missing-field", "/kind", 'A document needs a "kind": "layout" or "keymap".');
    return undefined;
  }
  if (typeof kind !== "string") {
    issues.error("invalid-type", "/kind", '"kind" must be the string "layout" or "keymap".');
    return undefined;
  }
  if (kind !== "layout" && kind !== "keymap") {
    issues.error(
      "unknown-kind",
      "/kind",
      `"${kind}" is not a kind of document; use "layout" or "keymap".`,
    );
    return undefined;
  }
  const oldest = currentVersion - history.length;
  const version = readVersion(doc, oldest, issues);
  if (version === false) return undefined;
  if (version === undefined || version === currentVersion) return { kind, doc };
  let upgraded = doc;
  for (let step = version; step < currentVersion; step++) {
    upgraded = { ...history[step - oldest]!(upgraded), version: step + 1 };
  }
  const schema = schemaKind(upgraded.$schema, oldest);
  if (schema !== undefined) upgraded = { ...upgraded, $schema: schemaUrl(currentVersion, schema) };
  return { kind, doc: upgraded, from: version };
}

/** Where the schema of one kind of document, in one format version, is published. */
export const schemaUrl = (version: number, kind: DocumentKind): string =>
  `https://chavi.amorpheuz.dev/schema/v${version}/${kind}.json`;

/**
 * The kind of document a `$schema` names, when it is the URL of a schema
 * this package ships: one per kind for every version from `oldest`. An
 * author's own schema is anything else.
 */
function schemaKind($schema: unknown, oldest: number): DocumentKind | undefined {
  for (let version = oldest; version <= currentVersion; version++) {
    for (const kind of ["layout", "keymap"] as const) {
      if ($schema === schemaUrl(version, kind)) return kind;
    }
  }
  return undefined;
}

/**
 * The document's version, from `oldest`; undefined when it has an error,
 * and false when the rest of the document can't be read.
 */
function readVersion(doc: Fields, oldest: number, issues: Issues): number | false | undefined {
  const version = doc.version;
  if (version === undefined) {
    issues.error(
      "missing-field",
      "/version",
      `A document needs a "version"; this package writes ${currentVersion}.`,
    );
  } else if (typeof version !== "number") {
    issues.error("invalid-type", "/version", '"version" must be a number.');
  } else if (!Number.isInteger(version) || version < oldest) {
    issues.error("invalid-value", "/version", `"version" must be a whole number from ${oldest}.`);
  } else if (version > currentVersion) {
    issues.error(
      "unsupported-version",
      "/version",
      `This document is format version ${version}, but this package reads up to ${currentVersion}. Update chavi-viz to read it.`,
    );
    return false;
  } else {
    return version;
  }
  return undefined;
}
