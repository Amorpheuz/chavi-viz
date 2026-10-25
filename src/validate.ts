import { Issues, pointerToken, type Result } from "./issues.ts";
import { matchedRole } from "./roles.ts";
import type {
  BindingInput,
  Half,
  Key,
  KeymapInput,
  LayerHold,
  LayerInput,
  LayerMode,
  LayerTap,
  Layout,
  NoneBinding,
  Role,
  TapHoldBinding,
} from "./types.ts";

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
    const keyIds = new Set<string>();
    const written = readList(doc, "keys", "", issues);
    const keys = written?.map((key, i) => readKey(key, `/keys/${i}`, keyIds, issues));
    if (written !== undefined) checkSplit(written, issues);
    if (id === undefined || keys === undefined || keys.includes(undefined)) return undefined;
    return { kind, version: 1, id, ...named, keys: keys as Key[] };
  }

  const layout = readId(doc, "layout", "", issues);
  // Roles are read first, so each Binding's role is checked as it is read.
  const roleIds = new Set<string>();
  const roles = doc.roles === undefined ? [] : readRoles(doc.roles, roleIds, issues);
  const seen = new Set<string>();
  const references: LayerReference[] = [];
  const layers = readList(doc, "layers", "", issues)?.map((layer, i) =>
    readLayer(layer, `/layers/${i}`, seen, { isBase: i === 0, issues, references, roleIds }),
  );
  // A Binding may name a Layer that comes after its own, so references are
  // checked once every Layer has been read.
  for (const { layer, path } of references) {
    if (!seen.has(layer))
      issues.error("unknown-layer", path, `No Layer in the Keymap has the id "${layer}".`);
  }
  if (
    id === undefined ||
    layout === undefined ||
    roles === undefined ||
    layers === undefined ||
    layers.includes(undefined)
  ) {
    return undefined;
  }
  // A match is judged against Bindings that are all valid, or not at all.
  if (!issues.failed) checkMatches(roles, layers as LayerInput[], issues);
  return {
    kind,
    version: 1,
    id,
    ...named,
    layout,
    ...(doc.roles === undefined ? {} : { roles }),
    layers: layers as LayerInput[],
  };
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

function readKey(key: unknown, path: string, seen: Set<string>, issues: Issues): Key | undefined {
  if (!isFields(key)) {
    issues.error("invalid-type", path, "A Key must be an object.");
    return undefined;
  }
  const x = readNumber(key, "x", path, issues);
  const y = readNumber(key, "y", path, issues);
  const w = readSize(key, "w", path, issues);
  const h = readSize(key, "h", path, issues);
  const r = key.r === undefined ? 0 : readNumber(key, "r", path, issues, "degrees");
  // The point a Key turns about matters only once it turns, so it is
  // required then, and otherwise kept as KLE writes it.
  const origin = (field: "rx" | "ry") => {
    if (key[field] !== undefined) return readNumber(key, field, path, issues);
    if (r !== undefined && r !== 0) {
      issues.error(
        "missing-field",
        `${path}/${field}`,
        `A rotated Key needs "${field}", the ${field.slice(1)} of the point it turns about, in key units.`,
      );
    }
    return undefined;
  };
  const rx = origin("rx");
  const ry = origin("ry");
  // Only the defaults use the Key's size, and a Key whose size has an error fails anyway.
  const second = readSecondRectangle(key, path, w ?? 1, h ?? 1, issues);
  const half = key.half === undefined ? undefined : readHalf(key, path, issues);
  const id = key.id === undefined ? undefined : readKeyId(key, path, issues);
  if (id !== undefined) {
    if (seen.has(id))
      issues.error("duplicate-id", `${path}/id`, `Another Key already has the id "${id}".`);
    seen.add(id);
  }
  if (x === undefined || y === undefined || w === undefined || h === undefined) return undefined;
  if (r === undefined) return undefined;
  // Each reader returns undefined on an error, so a field written but not read failed.
  const failed = Object.entries({ rx, ry, half, id }).some(
    ([field, value]) => key[field] !== undefined && value === undefined,
  );
  if (failed || second === undefined || (r !== 0 && (rx === undefined || ry === undefined))) {
    return undefined;
  }
  return {
    x,
    y,
    w,
    h,
    r,
    ...(rx === undefined ? {} : { rx }),
    ...(ry === undefined ? {} : { ry }),
    ...second,
    ...(half === undefined ? {} : { half }),
    ...(id === undefined ? {} : { id }),
  };
}

/** The fields of a Key's second rectangle. */
const secondRectangleFields = ["x2", "y2", "w2", "h2"] as const;

/**
 * A Key's second rectangle, as KLE writes an ISO Enter: all four fields once
 * any is written, offset from the Key and sized like it by default, or none.
 * Returns undefined if a field has an error. `w` and `h` are the Key's own
 * size, the defaults of `w2` and `h2`.
 */
function readSecondRectangle(
  key: Fields,
  path: string,
  w: number,
  h: number,
  issues: Issues,
): Pick<Key, (typeof secondRectangleFields)[number]> | undefined {
  if (secondRectangleFields.every((field) => key[field] === undefined)) return {};
  const offset = (field: "x2" | "y2") =>
    key[field] === undefined ? 0 : readNumber(key, field, path, issues);
  const x2 = offset("x2");
  const y2 = offset("y2");
  const w2 = readSize(key, "w2", path, issues, w);
  const h2 = readSize(key, "h2", path, issues, h);
  if (x2 === undefined || y2 === undefined || w2 === undefined || h2 === undefined) {
    return undefined;
  }
  return { x2, y2, w2, h2 };
}

// A Record, so a Half added to the type can't be missed here.
const halves: readonly string[] = Object.keys({
  left: true,
  right: true,
} satisfies Record<Half, true>);

/** The Halves above, as issue messages list them. */
const halfChoices = '"left" or "right"';

const isHalf = (value: unknown): value is Half =>
  typeof value === "string" && halves.includes(value);

/** A Key's optional Half: the side of a split keyboard it sits on. */
function readHalf(key: Fields, path: string, issues: Issues): Half | undefined {
  const value = key.half;
  const at = `${path}/half`;
  if (typeof value !== "string") {
    issues.error("invalid-type", at, `"half" must be ${halfChoices}.`);
  } else if (!isHalf(value)) {
    issues.error("invalid-value", at, `"${value}" is not a Half; use ${halfChoices}.`);
  } else {
    return value;
  }
  return undefined;
}

/**
 * A Layout is one piece or split, never partly both: once one Key names a
 * Half, every Key must, since a Key on neither would have no list to read in.
 */
function checkSplit(keys: unknown[], issues: Issues): void {
  const named = (key: unknown) => isFields(key) && key.half !== undefined;
  const first = keys.findIndex(named);
  if (first === -1) return;
  const half = (keys[first] as Fields).half;
  const which = isHalf(half) ? `the ${half} half` : "a Half";
  keys.forEach((key, i) => {
    if (isFields(key) && !named(key)) {
      issues.error(
        "missing-field",
        `/keys/${i}/half`,
        `Key ${first} is on ${which}, so the Layout is split and every Key needs a "half": ${halfChoices}.`,
      );
    }
  });
}

/** A Keymap's Roles, in order: the Legend. Returns undefined if any Role has an error. */
function readRoles(roles: unknown, seen: Set<string>, issues: Issues): Role[] | undefined {
  if (!Array.isArray(roles)) {
    issues.error("invalid-type", "/roles", '"roles" must be a list.');
    return undefined;
  }
  // A hole becomes undefined, so readRole reports it.
  const list = Array.from(roles as unknown[], (role, i) =>
    readRole(role, `/roles/${i}`, seen, issues),
  );
  return list.includes(undefined) ? undefined : (list as Role[]);
}

function readRole(
  role: unknown,
  path: string,
  seen: Set<string>,
  issues: Issues,
): Role | undefined {
  if (!isFields(role)) {
    issues.error("invalid-type", path, 'A Role must be an object with an "id" and a "label".');
    return undefined;
  }
  const id = readId(role, "id", path, issues);
  if (id !== undefined) {
    if (seen.has(id))
      issues.error("duplicate-id", `${path}/id`, `Another Role already has the id "${id}".`);
    seen.add(id);
  }
  const label = readRoleLabel(role, path, issues);
  const match = role.match === undefined ? undefined : readMatch(role.match, path, issues);
  if (id === undefined || label === undefined || (role.match !== undefined && !match)) {
    return undefined;
  }
  return { id, label, ...(match === undefined ? {} : { match }) };
}

/** A Role's `label`: the Legend's text for it, so it can't be empty. */
function readRoleLabel(role: Fields, path: string, issues: Issues): string | undefined {
  const value = role.label;
  const at = `${path}/label`;
  if (value === undefined) {
    issues.error("missing-field", at, 'A Role needs a "label", the text the Legend shows for it.');
  } else if (typeof value !== "string") {
    issues.error("invalid-type", at, '"label" must be a string.');
  } else if (value === "") {
    issues.error("invalid-value", at, '"label" must be non-empty.');
  } else {
    return value;
  }
  return undefined;
}

/** A Role's `match`: the Labels that give a Binding the Role. */
function readMatch(match: unknown, path: string, issues: Issues): string[] | undefined {
  const at = `${path}/match`;
  if (!Array.isArray(match)) {
    issues.error("invalid-type", at, '"match" must be a list of Labels.');
    return undefined;
  }
  // A hole becomes undefined, which is not a Label.
  const labels = Array.from(match as unknown[]);
  let valid = true;
  labels.forEach((label, i) => {
    if (typeof label !== "string") {
      issues.error("invalid-type", `${at}/${i}`, 'Each Label in "match" must be a string.');
      valid = false;
    }
  });
  return valid ? (labels as string[]) : undefined;
}

/**
 * Warns of each `match` that gives its Role to no Binding: none shows one of
 * its Labels first, or each that does has its own `role` or is taken by an
 * earlier Role's `match`.
 */
function checkMatches(roles: Role[], layers: LayerInput[], issues: Issues): void {
  const reached = new Set<string>();
  for (const { bindings } of layers) {
    for (const binding of Object.values(bindings)) {
      if (binding === null || (typeof binding === "object" && "none" in binding)) continue;
      const tapHold = typeof binding === "string" ? { tap: binding } : binding;
      if (tapHold.role !== undefined) continue;
      const role = matchedRole(tapHold, roles);
      if (role !== undefined) reached.add(role);
    }
  }
  roles.forEach(({ id, match }, i) => {
    if (match === undefined || reached.has(id)) return;
    issues.warning(
      "unused-match",
      `/roles/${i}/match`,
      `The Role "${id}" matches no Binding. A match reaches a Binding whose first Label it lists, unless the Binding has its own "role" or an earlier Role lists that Label too.`,
    );
  });
}

/** What reading a Layer's Bindings needs to know beyond the Bindings themselves. */
interface BindingContext {
  isBase: boolean;
  issues: Issues;
  /** Every Layer a Binding names, collected to check once all Layers are read. */
  references: LayerReference[];
  /** The ids of the Keymap's Roles, which a Binding's `role` must name. */
  roleIds: ReadonlySet<string>;
}

interface LayerReference {
  layer: string;
  /** Where the reference is written: the pointer to its `layer` field. */
  path: string;
}

function readLayer(
  layer: unknown,
  path: string,
  seen: Set<string>,
  context: BindingContext,
): LayerInput | undefined {
  const { issues } = context;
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
  const bindings = readBindings(layer, path, context);
  if (id === undefined || bindings === undefined) return undefined;
  return { id, ...(name === undefined ? {} : { name }), bindings };
}

/** A list in key order, or an object keyed by Key id; check joins either to the Layout. */
function readBindings(
  layer: Fields,
  path: string,
  context: BindingContext,
): LayerInput["bindings"] | undefined {
  const { issues } = context;
  const bindings = layer.bindings;
  const at = `${path}/bindings`;
  if (bindings === undefined) {
    issues.error("missing-field", at, "A Layer needs its Bindings, one per Key.");
    return undefined;
  }
  if (Array.isArray(bindings)) {
    // Array.from turns a hole in a sparse array into undefined, which map
    // would otherwise skip.
    const list = Array.from(bindings as unknown[], (binding, i) =>
      readBinding(binding, `${at}/${i}`, context),
    );
    return list.includes(undefined) ? undefined : (list as BindingInput[]);
  }
  if (isFields(bindings)) {
    const entries = Object.entries(bindings).map(
      ([key, binding]) =>
        [key, readBinding(binding, `${at}/${pointerToken(key)}`, context)] as const,
    );
    return entries.some(([, binding]) => binding === undefined)
      ? undefined
      : (Object.fromEntries(entries) as Record<string, BindingInput>);
  }
  issues.error(
    "invalid-type",
    at,
    '"bindings" must be a list in key order, or an object keyed by Key id.',
  );
  return undefined;
}

/**
 * A Label, a Binding object, `null` for transparent, or `{ none: true }`.
 * Returns undefined only when the Binding has an error, since `null` is
 * itself a Binding.
 */
function readBinding(
  binding: unknown,
  path: string,
  context: BindingContext,
): BindingInput | undefined {
  const { issues } = context;
  if (typeof binding === "string") return binding;
  if (binding === null) {
    if (!context.isBase) return null;
    issues.error(
      "transparent-on-base",
      path,
      "The base Layer has nothing below it to fall through to, so its Bindings can't be transparent.",
    );
    return undefined;
  }
  if (!isFields(binding)) {
    issues.error(
      "invalid-type",
      path,
      'A Binding must be a Label, an object, null for transparent, or { "none": true }.',
    );
    return undefined;
  }
  return "none" in binding ? readNone(binding, path, issues) : readTapHold(binding, path, context);
}

/** The fields of a Binding that does something, which a none Binding can't carry. */
const doingFields = ["tap", "hold", "role", "name", "code"];

function readNone(binding: Fields, path: string, issues: Issues): NoneBinding | undefined {
  let valid = binding.none === true;
  if (!valid) {
    issues.error(
      "invalid-value",
      `${path}/none`,
      '"none" can only be true. A Key that does something needs a Label.',
    );
  }
  for (const field of doingFields) {
    if (binding[field] !== undefined) {
      issues.error(
        "conflicting-field",
        `${path}/${field}`,
        `A none Binding does nothing, so it can't also have "${field}".`,
      );
      valid = false;
    }
  }
  return valid ? { none: true } : undefined;
}

/** A Binding object: a tap, a hold or both. Returns undefined if any field has an error. */
function readTapHold(
  binding: Fields,
  path: string,
  context: BindingContext,
): TapHoldBinding | undefined {
  const { issues } = context;
  if (binding.tap === undefined && binding.hold === undefined) {
    issues.error("missing-field", `${path}/tap`, 'A Binding needs a "tap", a "hold", or both.');
    return undefined;
  }
  const tap = binding.tap === undefined ? undefined : readTap(binding.tap, `${path}/tap`, context);
  const hold =
    binding.hold === undefined ? undefined : readHold(binding.hold, `${path}/hold`, context);
  const role = readOptionalString(binding, "role", path, issues);
  if (role !== undefined && !context.roleIds.has(role)) {
    issues.error(
      "unknown-role",
      `${path}/role`,
      `No Role in the Keymap has the id "${role}". Declare it in "roles" first.`,
    );
  }
  const name = readOptionalString(binding, "name", path, issues);
  const code = readOptionalString(binding, "code", path, issues);
  // Each reader returns undefined on an error, so a field written but not read failed.
  const failed = Object.entries({ tap, hold, role, name, code }).some(
    ([field, value]) => binding[field] !== undefined && value === undefined,
  );
  if (failed) return undefined;
  return {
    ...(tap === undefined ? {} : { tap }),
    ...(hold === undefined ? {} : { hold }),
    ...(role === undefined ? {} : { role }),
    ...(name === undefined ? {} : { name }),
    ...(code === undefined ? {} : { code }),
  };
}

/** A tap Label, or a Layer action such as `{ layer: "nav", mode: "toggle" }`. */
function readTap(
  tap: unknown,
  path: string,
  context: BindingContext,
): string | LayerTap | undefined {
  if (typeof tap === "string") return tap;
  if (!isFields(tap)) {
    context.issues.error(
      "invalid-type",
      path,
      '"tap" must be a Label, or a Layer action such as { "layer": "nav", "mode": "toggle" }.',
    );
    return undefined;
  }
  const layer = readLayerReference(tap, path, context);
  const mode = readMode(tap, path, context.issues);
  return layer === undefined || mode === undefined ? undefined : { layer, mode };
}

/** A modifier's Label, or a Layer held active, such as `{ layer: "nav" }`. */
function readHold(
  hold: unknown,
  path: string,
  context: BindingContext,
): string | LayerHold | undefined {
  if (typeof hold === "string") return hold;
  if (!isFields(hold)) {
    context.issues.error(
      "invalid-type",
      path,
      '"hold" must be a modifier\'s Label, or a Layer such as { "layer": "nav" }.',
    );
    return undefined;
  }
  const layer = readLayerReference(hold, path, context);
  return layer === undefined ? undefined : { layer };
}

/** A Layer action's `layer`: a Layer id, remembered to check once every Layer is read. */
function readLayerReference(
  action: Fields,
  path: string,
  context: BindingContext,
): string | undefined {
  const layer = readId(action, "layer", path, context.issues);
  if (layer !== undefined) context.references.push({ layer, path: `${path}/layer` });
  return layer;
}

// A Record, so a mode added to LayerMode can't be missed here.
const modes: readonly string[] = Object.keys({
  toggle: true,
  to: true,
  oneshot: true,
} satisfies Record<LayerMode, true>);

/** The modes above, as issue messages list them. */
const modeChoices = '"toggle", "to" or "oneshot"';

const isMode = (value: string): value is LayerMode => modes.includes(value);

function readMode(tap: Fields, path: string, issues: Issues): LayerMode | undefined {
  const value = tap.mode;
  const at = `${path}/mode`;
  if (value === undefined) {
    issues.error("missing-field", at, `A Layer action needs a "mode": ${modeChoices}.`);
  } else if (typeof value !== "string") {
    issues.error("invalid-type", at, `"mode" must be ${modeChoices}.`);
  } else if (!isMode(value)) {
    issues.error(
      "invalid-value",
      at,
      `"${value}" is not a mode; use ${modeChoices}. A Layer active only while held is a "hold".`,
    );
  } else {
    return value;
  }
  return undefined;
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

/**
 * A Key's optional id: any non-empty string. It never becomes an anchor, so
 * unlike other ids it may hold spaces; keyed Bindings name the Key by it.
 */
function readKeyId(key: Fields, path: string, issues: Issues): string | undefined {
  const value = key.id;
  const at = `${path}/id`;
  if (typeof value !== "string") {
    issues.error("invalid-type", at, '"id" must be a string.');
  } else if (value === "") {
    issues.error("invalid-value", at, '"id" must be non-empty.');
  } else {
    return value;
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

/** A required finite number: a Key's `x` in key units, say, or its `r` in degrees. */
function readNumber(
  key: Fields,
  field: string,
  path: string,
  issues: Issues,
  units = "key units",
): number | undefined {
  const value = key[field];
  const at = `${path}/${field}`;
  if (value === undefined) {
    issues.error("missing-field", at, `A Key needs "${field}", in ${units}.`);
  } else if (typeof value !== "number") {
    issues.error("invalid-type", at, `"${field}" must be a number of ${units}.`);
  } else if (!Number.isFinite(value)) {
    issues.error("invalid-value", at, `"${field}" must be a finite number.`);
  } else {
    return value;
  }
  return undefined;
}

/** An optional width or height: defaults to `fallback`, 1 unless given, and must be above 0. */
function readSize(
  key: Fields,
  field: string,
  path: string,
  issues: Issues,
  fallback = 1,
): number | undefined {
  const value = key[field];
  const at = `${path}/${field}`;
  if (value === undefined) return fallback;
  if (typeof value !== "number") {
    issues.error("invalid-type", at, `"${field}" must be a number of key units.`);
  } else if (!Number.isFinite(value) || value <= 0) {
    issues.error("invalid-value", at, `"${field}" must be above 0.`);
  } else {
    return value;
  }
  return undefined;
}
