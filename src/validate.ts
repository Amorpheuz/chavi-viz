import { Issues, type Result } from "./issues.ts";
import type { Key, KeymapInput, LayerInput, Layout } from "./types.ts";

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The newest major format version this package reads. */
const currentVersion = 1;

/**
 * Checks one document's own shape, switching on its `kind`. It never throws:
 * every problem comes back as an issue. A Layout comes back with its
 * defaults applied; a Keymap comes back as written, and {@link check} joins
 * it to its Layout.
 */
export function validate(doc: unknown): Result<Layout | KeymapInput> {
  const issues = new Issues();
  const value = readDocument(doc, issues);
  return value === undefined || issues.failed
    ? { ok: false, issues: issues.list }
    : { ok: true, value, issues: issues.list };
}

function readDocument(doc: unknown, issues: Issues): Layout | KeymapInput | undefined {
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
  if (!readVersion(doc, issues)) return undefined;

  const id = readId(doc, "id", "", issues);
  const name = readOptionalString(doc, "name", "", issues);
  const named = name === undefined ? {} : { name };

  if (kind === "layout") {
    const keys = readList(doc, "keys", "", issues)?.map((key, i) =>
      readKey(key, `/keys/${i}`, issues),
    );
    if (id === undefined || keys === undefined || keys.includes(undefined)) return undefined;
    return { kind, version: 1, id, ...named, keys: keys as Key[] };
  }

  const layout = readId(doc, "layout", "", issues);
  const seen = new Set<string>();
  const layers = readList(doc, "layers", "", issues)?.map((layer, i) =>
    readLayer(layer, `/layers/${i}`, seen, issues),
  );
  if (
    id === undefined ||
    layout === undefined ||
    layers === undefined ||
    layers.includes(undefined)
  ) {
    return undefined;
  }
  return { kind, version: 1, id, ...named, layout, layers: layers as LayerInput[] };
}

/** False when the rest of the document can't be read. */
function readVersion(doc: Fields, issues: Issues): boolean {
  const version = doc.version;
  if (version === undefined) {
    issues.error(
      "missing-field",
      "/version",
      `A document needs a "version"; this package writes ${currentVersion}.`,
    );
  } else if (typeof version !== "number") {
    issues.error("invalid-type", "/version", '"version" must be a number.');
  } else if (!Number.isInteger(version) || version < 1) {
    issues.error("invalid-value", "/version", '"version" must be a whole number from 1.');
  } else if (version > currentVersion) {
    issues.error(
      "unsupported-version",
      "/version",
      `This document is format version ${version}, but this package reads up to ${currentVersion}. Update chavi-viz to read it.`,
    );
    return false;
  }
  return true;
}

function readKey(key: unknown, path: string, issues: Issues): Key | undefined {
  if (!isFields(key)) {
    issues.error("invalid-type", path, "A Key must be an object.");
    return undefined;
  }
  const x = readCoordinate(key, "x", path, issues);
  const y = readCoordinate(key, "y", path, issues);
  const w = readSize(key, "w", path, issues);
  const h = readSize(key, "h", path, issues);
  if (x === undefined || y === undefined || w === undefined || h === undefined) return undefined;
  return { x, y, w, h };
}

function readLayer(
  layer: unknown,
  path: string,
  seen: Set<string>,
  issues: Issues,
): LayerInput | undefined {
  if (!isFields(layer)) {
    issues.error("invalid-type", path, "A Layer must be an object.");
    return undefined;
  }
  const id = readId(layer, "id", path, issues);
  if (id !== undefined) {
    if (seen.has(id))
      issues.error("duplicate-id", `${path}/id`, `Another Layer already has the id "${id}".`);
    seen.add(id);
  }
  const name = readOptionalString(layer, "name", path, issues);
  const bindings = readBindings(layer, path, issues);
  if (id === undefined || bindings === undefined) return undefined;
  return { id, ...(name === undefined ? {} : { name }), bindings };
}

function readBindings(layer: Fields, path: string, issues: Issues): string[] | undefined {
  const bindings = layer.bindings;
  if (bindings === undefined) {
    issues.error("missing-field", `${path}/bindings`, "A Layer needs its Bindings, one per Key.");
    return undefined;
  }
  if (!Array.isArray(bindings)) {
    issues.error(
      "invalid-type",
      `${path}/bindings`,
      '"bindings" must be a list, one per Key in key order.',
    );
    return undefined;
  }
  let ok = true;
  // Array.from turns a hole in a sparse array into undefined, which forEach
  // would otherwise skip.
  const list: unknown[] = Array.from(bindings);
  list.forEach((binding, i) => {
    if (typeof binding !== "string") {
      issues.error(
        "invalid-type",
        `${path}/bindings/${i}`,
        "A Binding must be a string, the Label shown on a tap.",
      );
      ok = false;
    }
  });
  return ok ? (list as string[]) : undefined;
}

/** A required array with at least one item. */
function readList(doc: Fields, field: string, path: string, issues: Issues): unknown[] | undefined {
  const list = doc[field];
  const at = `${path}/${field}`;
  if (list === undefined) {
    issues.error("missing-field", at, `"${field}" is required.`);
  } else if (!Array.isArray(list)) {
    issues.error("invalid-type", at, `"${field}" must be a list.`);
  } else if (list.length === 0) {
    issues.error("empty-list", at, `"${field}" needs at least one item.`);
  } else {
    // A hole becomes undefined, so the item's reader reports it.
    return Array.from(list);
  }
  return undefined;
}

/** A required id: a non-empty string with no whitespace, since ids become anchors. */
function readId(doc: Fields, field: string, path: string, issues: Issues): string | undefined {
  const value = doc[field];
  const at = `${path}/${field}`;
  if (value === undefined) {
    issues.error("missing-field", at, `"${field}" is required.`);
  } else if (typeof value !== "string") {
    issues.error("invalid-type", at, `"${field}" must be a string.`);
  } else if (value === "" || /\s/.test(value)) {
    issues.error("invalid-value", at, `"${field}" must be non-empty and contain no whitespace.`);
  } else {
    return value;
  }
  return undefined;
}

function readOptionalString(
  doc: Fields,
  field: string,
  path: string,
  issues: Issues,
): string | undefined {
  const value = doc[field];
  if (value !== undefined && typeof value !== "string") {
    issues.error("invalid-type", `${path}/${field}`, `"${field}" must be a string.`);
    return undefined;
  }
  return value;
}

function readCoordinate(
  key: Fields,
  field: string,
  path: string,
  issues: Issues,
): number | undefined {
  const value = key[field];
  const at = `${path}/${field}`;
  if (value === undefined) {
    issues.error("missing-field", at, `A Key needs "${field}", in key units.`);
  } else if (typeof value !== "number") {
    issues.error("invalid-type", at, `"${field}" must be a number of key units.`);
  } else if (!Number.isFinite(value)) {
    issues.error("invalid-value", at, `"${field}" must be a finite number.`);
  } else {
    return value;
  }
  return undefined;
}

/** An optional width or height: defaults to 1 and must be above 0. */
function readSize(key: Fields, field: string, path: string, issues: Issues): number | undefined {
  const value = key[field];
  const at = `${path}/${field}`;
  if (value === undefined) return 1;
  if (typeof value !== "number") {
    issues.error("invalid-type", at, `"${field}" must be a number of key units.`);
  } else if (!Number.isFinite(value) || value <= 0) {
    issues.error("invalid-value", at, `"${field}" must be above 0.`);
  } else {
    return value;
  }
  return undefined;
}
