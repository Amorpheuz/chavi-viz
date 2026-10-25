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
 * it to its Layout. Either leaves out any field it doesn't know, with an
 * `unknown-field` warning, since a newer package may have written it.
 */
export function validate(doc: unknown): Result<Layout | KeymapInput> {
  const issues = new Issues();
  const value = readDocument(doc, issues);
  return value === undefined || issues.failed
    ? { ok: false, issues: issues.list }
    : { ok: true, value, issues: issues.list };
}

/**
 * Reads one field's written value. It returns the value, checked, or
 * reports what is wrong with it and returns undefined. `field` is the
 * field's name, for messages, and `at` the pointer to its value.
 */
type Reader<T> = (value: unknown, at: string, field: string, issues: Issues) => T | undefined;

/**
 * One row of an object's field table: how the field's value is read, and
 * what leaving the field out means. A required field left out is a
 * missing-field error; a field with a default reads as its default.
 */
type Field<T> =
  | { rule: "required"; read: Reader<T>; missing: (field: string) => string }
  | { rule: "optional"; read: Reader<T> }
  | { rule: "default"; read: Reader<T>; fallback: T };

/** Every field an object may have, in the order they are read. */
type Table = Record<string, Field<unknown>>;

/** A table's fields once read. Only an optional field may be left without a value. */
type Values<T extends Table> = {
  [K in keyof T]: T[K] extends { read: Reader<infer V> }
    ? T[K] extends { rule: "optional" }
      ? V | undefined
      : V
    : never;
};

/** An object read by its table; when a field has an error, only the others have values. */
type Read<T extends Table> =
  | { ok: true; values: Values<T> }
  | { ok: false; values: Partial<Values<T>> };

const required = <T>(
  read: Reader<T>,
  missing = (field: string) => `"${field}" is required.`,
): Field<T> & { rule: "required" } => ({ rule: "required", read, missing });

const optional = <T>(read: Reader<T>): Field<T> & { rule: "optional" } => ({
  rule: "optional",
  read,
});

const withDefault = <T>(read: Reader<T>, fallback: T): Field<T> & { rule: "default" } => ({
  rule: "default",
  read,
  fallback,
});

/**
 * Reads an object by its field table, one field at a time in the table's
 * order. A field the table doesn't list is an `unknown-field` warning and
 * is left out of the values: a later format version may have added it.
 * `what` names the object in that warning, such as "A Key".
 */
function readFields<T extends Table>(
  object: Fields,
  table: T,
  path: string,
  what: string,
  issues: Issues,
): Read<T> {
  for (const [field, value] of Object.entries(object)) {
    if (value === undefined || Object.hasOwn(table, field)) continue;
    issues.warning(
      "unknown-field",
      `${path}/${pointerToken(field)}`,
      `${what} has no field "${field}", so it is left out. Check its spelling, or update chavi-viz if a newer version added it.`,
    );
  }
  const values: Fields = {};
  let ok = true;
  for (const [field, rule] of Object.entries(table)) {
    const value = object[field];
    const at = `${path}/${pointerToken(field)}`;
    if (value === undefined) {
      if (rule.rule === "required") {
        issues.error("missing-field", at, rule.missing(field));
        ok = false;
      } else if (rule.rule === "default") {
        values[field] = rule.fallback;
      }
      continue;
    }
    const read = rule.read(value, at, field, issues);
    if (read === undefined) ok = false;
    else values[field] = read;
  }
  return { ok, values } as Read<T>;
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
  return kind === "layout" ? readLayout(doc, issues) : readKeymap(doc, issues);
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

/** Any value, for `kind` and `version`: they are read before the rest of a document, which depends on them. */
const readFirst = optional((value: unknown) => value);

/** The fields every document has. */
const documentFields = {
  $schema: optional(asString),
  kind: readFirst,
  version: readFirst,
  id: required(asId),
  name: optional(asString),
};

function readLayout(doc: Fields, issues: Issues): Layout | undefined {
  const keyIds = new Set<string>();
  const read = readFields(
    doc,
    {
      ...documentFields,
      keys: required(asList((key, at) => readKey(key, at, keyIds, issues), { nonEmpty: true })),
    },
    "",
    "A Layout",
    issues,
  );
  if (Array.isArray(doc.keys)) checkSplit(doc.keys, issues);
  if (!read.ok) return undefined;
  const { id, name, keys } = read.values;
  return { kind: "layout", version: 1, id, ...(name === undefined ? {} : { name }), keys };
}

function readKeymap(doc: Fields, issues: Issues): KeymapInput | undefined {
  const roleIds = new Set<string>();
  const layerIds = new Set<string>();
  const references: LayerReference[] = [];
  const read = readFields(
    doc,
    {
      ...documentFields,
      layout: required(asId),
      // Roles are read before Layers, so each Binding's role is checked as it is read.
      roles: optional(asList((role, at) => readRole(role, at, roleIds, issues))),
      layers: required(
        asList(
          (layer, at, _issues, i) =>
            readLayer(layer, at, layerIds, { layer: i, issues, references, roleIds }),
          { nonEmpty: true },
        ),
      ),
    },
    "",
    "A Keymap",
    issues,
  );
  // A Binding may name a Layer that comes after its own, so references are
  // checked once every Layer has been read.
  for (const { layer, path } of references) {
    if (!layerIds.has(layer))
      issues.error("unknown-layer", path, `No Layer in the Keymap has the id "${layer}".`);
  }
  // A match and a Layer's reach are judged on Bindings that are all valid, or not at all.
  if (!read.ok || issues.failed) return undefined;

  const { id, name, layout, roles } = read.values;
  const names = new Map(read.values.layers.map((layer) => [layer.id, layer.name ?? layer.id]));
  const layers = read.values.layers.map((layer): LayerInput => ({
    ...layer,
    bindings: shownBindings(layer.bindings, names),
  }));
  checkMatches(roles ?? [], layers, issues);
  checkReach(layers, references, issues);
  return {
    kind: "keymap",
    version: 1,
    id,
    ...(name === undefined ? {} : { name }),
    layout,
    ...(roles === undefined ? {} : { roles }),
    layers,
  };
}

/** A required number of key units, as a Key's `x` and `y` are. */
const keyPosition = required(asNumber(), (field) => `A Key needs "${field}", in key units.`);

/** The fields of a second rectangle, as KLE writes an ISO Enter. */
const secondRectangleFields = ["x2", "y2", "w2", "h2"] as const;

function readKey(key: unknown, path: string, seen: Set<string>, issues: Issues): Key | undefined {
  if (!isFields(key)) {
    issues.error("invalid-type", path, "A Key must be an object.");
    return undefined;
  }
  const read = readFields(
    key,
    {
      x: keyPosition,
      y: keyPosition,
      w: withDefault(asSize, 1),
      h: withDefault(asSize, 1),
      r: withDefault(asNumber("degrees"), 0),
      rx: optional(asNumber()),
      ry: optional(asNumber()),
      // A second rectangle's defaults depend on the Key's size, so they are
      // applied once the Key is read.
      x2: optional(asNumber()),
      y2: optional(asNumber()),
      w2: optional(asSize),
      h2: optional(asSize),
      half: optional(asHalf),
      id: optional(unique(asKeyId, seen, "Key")),
    },
    path,
    "A Key",
    issues,
  );
  // The point a Key turns about matters only once it turns, so it is
  // required then, and otherwise kept as KLE writes it.
  let turnable = true;
  if (read.values.r !== undefined && read.values.r !== 0) {
    for (const field of ["rx", "ry"] as const) {
      if (key[field] !== undefined) continue;
      issues.error(
        "missing-field",
        `${path}/${field}`,
        `A rotated Key needs "${field}", the ${field.slice(1)} of the point it turns about, in key units.`,
      );
      turnable = false;
    }
  }
  if (!read.ok || !turnable) return undefined;
  const { x, y, w, h, r, rx, ry, x2, y2, w2, h2, half, id } = read.values;
  // A second rectangle has all four fields once any is written: offset
  // from the Key and sized like it by default.
  const second = secondRectangleFields.some((field) => key[field] !== undefined)
    ? { x2: x2 ?? 0, y2: y2 ?? 0, w2: w2 ?? w, h2: h2 ?? h }
    : {};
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

// A Record, so a Half added to the type can't be missed here.
const halves: readonly string[] = Object.keys({
  left: true,
  right: true,
} satisfies Record<Half, true>);

/** The Halves above, as issue messages list them. */
const halfChoices = '"left" or "right"';

const isHalf = (value: unknown): value is Half =>
  typeof value === "string" && halves.includes(value);

/** A Key's Half: the side of a split keyboard it sits on. */
function asHalf(value: unknown, at: string, _field: string, issues: Issues): Half | undefined {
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
  const read = readFields(
    role,
    {
      id: required(unique(asId, seen, "Role")),
      label: required(
        asRoleLabel,
        () => 'A Role needs a "label", the text the Legend shows for it.',
      ),
      match: optional(asList(asMatchLabel, { of: "Labels" })),
    },
    path,
    "A Role",
    issues,
  );
  if (!read.ok) return undefined;
  const { id, label, match } = read.values;
  return { id, label, ...(match === undefined ? {} : { match }) };
}

/** A Role's `label`: the Legend's text for it, so it can't be empty. */
function asRoleLabel(
  value: unknown,
  at: string,
  field: string,
  issues: Issues,
): string | undefined {
  const label = asString(value, at, field, issues);
  if (label !== "") return label;
  issues.error("invalid-value", at, '"label" must be non-empty.');
  return undefined;
}

/** One of the Labels in a Role's `match`, which give a Binding the Role. */
function asMatchLabel(value: unknown, at: string, issues: Issues): string | undefined {
  if (typeof value === "string") return value;
  issues.error("invalid-type", at, 'Each Label in "match" must be a string.');
  return undefined;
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

/**
 * Warns of each Layer no Key reaches. The base Layer is always on, and every
 * Layer action on a Layer reached reaches its own Layer in turn.
 */
function checkReach(
  layers: readonly LayerInput[],
  references: readonly LayerReference[],
  issues: Issues,
): void {
  const reached = new Set([layers[0]!.id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const { from, layer } of references) {
      if (reached.has(layer) || !reached.has(layers[from]!.id)) continue;
      reached.add(layer);
      grew = true;
    }
  }
  layers.forEach(({ id }, i) => {
    if (reached.has(id)) return;
    issues.warning(
      "unreachable-layer",
      `/layers/${i}`,
      `No Key reaches the Layer "${id}": no Layer action names it on the base Layer, or on a Layer reached from there. Only its tab shows it.`,
    );
  });
}

/** What reading a Layer's Bindings needs to know beyond the Bindings themselves. */
interface BindingContext {
  /** The index of the Layer being read; 0 is the base. */
  layer: number;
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
  /** The index of the Layer the reference is written on. */
  from: number;
}

/**
 * A Binding holding a value this package doesn't know, as read. It is shown
 * as one Label once every Layer's name is known; see {@link shown}.
 */
interface Fallback {
  fallback: {
    tap: ReadTap | undefined;
    hold: string | LayerHold | undefined;
    role: string | undefined;
    name: string | undefined;
    code: string | undefined;
  };
}

/** A Binding as read, before any {@link Fallback} is shown as its Label. */
type ReadBinding = BindingInput | Fallback;

/** A Layer as read, before any {@link Fallback} is shown as its Label. */
interface ReadLayer {
  id: string;
  name?: string;
  bindings: ReadBinding[] | Record<string, ReadBinding>;
}

function readLayer(
  layer: unknown,
  path: string,
  seen: Set<string>,
  context: BindingContext,
): ReadLayer | undefined {
  const { issues } = context;
  if (!isFields(layer)) {
    issues.error("invalid-type", path, "A Layer must be an object.");
    return undefined;
  }
  const read = readFields(
    layer,
    {
      id: required(unique(asId, seen, "Layer")),
      name: optional(asString),
      bindings: required(asBindings(context), () => "A Layer needs its Bindings, one per Key."),
    },
    path,
    "A Layer",
    issues,
  );
  if (!read.ok) return undefined;
  const { id, name, bindings } = read.values;
  return { id, ...(name === undefined ? {} : { name }), bindings };
}

/** A list in key order, or an object keyed by Key id; check joins either to the Layout. */
const asBindings =
  (context: BindingContext): Reader<ReadLayer["bindings"]> =>
  (bindings, at, _field, issues) => {
    if (Array.isArray(bindings)) {
      // Array.from turns a hole in a sparse array into undefined, which map
      // would otherwise skip.
      const list = Array.from(bindings as unknown[], (binding, i) =>
        readBinding(binding, `${at}/${i}`, context),
      );
      return list.includes(undefined) ? undefined : (list as ReadBinding[]);
    }
    if (isFields(bindings)) {
      const entries = Object.entries(bindings).map(
        ([key, binding]) =>
          [key, readBinding(binding, `${at}/${pointerToken(key)}`, context)] as const,
      );
      return entries.some(([, binding]) => binding === undefined)
        ? undefined
        : (Object.fromEntries(entries) as Record<string, ReadBinding>);
    }
    issues.error(
      "invalid-type",
      at,
      '"bindings" must be a list in key order, or an object keyed by Key id.',
    );
    return undefined;
  };

/**
 * A Label, a Binding object, `null` for transparent, or `{ none: true }`.
 * Returns undefined only when the Binding has an error, since `null` is
 * itself a Binding.
 */
function readBinding(
  binding: unknown,
  path: string,
  context: BindingContext,
): ReadBinding | undefined {
  const { issues } = context;
  if (typeof binding === "string") return binding;
  if (binding === null) {
    if (context.layer !== 0) return null;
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

/** A field a none Binding can't carry, since it belongs to a Binding that does something. */
const conflicting = optional((_value, at, field, issues): undefined => {
  issues.error(
    "conflicting-field",
    at,
    `A none Binding does nothing, so it can't also have "${field}".`,
  );
  return undefined;
});

function readNone(binding: Fields, path: string, issues: Issues): NoneBinding | undefined {
  const read = readFields(
    binding,
    {
      none: required((value, at): true | undefined => {
        if (value === true) return true;
        issues.error(
          "invalid-value",
          at,
          '"none" can only be true. A Key that does something needs a Label.',
        );
        return undefined;
      }),
      tap: conflicting,
      hold: conflicting,
      role: conflicting,
      name: conflicting,
      code: conflicting,
    },
    path,
    "A none Binding",
    issues,
  );
  return read.ok ? { none: true } : undefined;
}

/**
 * A Binding object: a tap, a hold or both. Returns undefined if any field
 * has an error, and a {@link Fallback} if one holds a value this package
 * doesn't know.
 */
function readTapHold(
  binding: Fields,
  path: string,
  context: BindingContext,
): TapHoldBinding | Fallback | undefined {
  const { issues } = context;
  const read = readFields(
    binding,
    {
      tap: optional(asTap(context)),
      hold: optional(asHold(context)),
      role: optional(asRole(context.roleIds)),
      name: optional(asString),
      code: optional(asString),
    },
    path,
    "A Binding",
    issues,
  );
  if (binding.tap === undefined && binding.hold === undefined) {
    issues.error("missing-field", `${path}/tap`, 'A Binding needs a "tap", a "hold", or both.');
    return undefined;
  }
  if (!read.ok) return undefined;
  const { tap, hold, role, name, code } = read.values;
  if (typeof tap === "object" && tap.mode === unknownValue) {
    return { fallback: { tap, hold, role, name, code } };
  }
  return {
    ...(tap === undefined ? {} : { tap: tap as string | LayerTap }),
    ...(hold === undefined ? {} : { hold }),
    ...(role === undefined ? {} : { role }),
    ...(name === undefined ? {} : { name }),
    ...(code === undefined ? {} : { code }),
  };
}

/** A Binding's `role`: the id of a Role the Keymap declares. */
const asRole =
  (roleIds: ReadonlySet<string>): Reader<string> =>
  (value, at, field, issues) => {
    const role = asString(value, at, field, issues);
    if (role !== undefined && !roleIds.has(role)) {
      issues.error(
        "unknown-role",
        at,
        `No Role in the Keymap has the id "${role}". Declare it in "roles" first.`,
      );
    }
    return role;
  };

/**
 * Read in place of a value this package doesn't know, which a later format
 * version may write. It comes with an `unknown-value` warning, not an error.
 */
const unknownValue = Symbol("unknown value");

/** A tap as read: a Label, or a Layer action whose mode may be unknown. */
type ReadTap = string | LayerTap | { layer: string; mode: typeof unknownValue };

/** A tap Label, or a Layer action such as `{ layer: "nav", mode: "toggle" }`. */
const asTap =
  (context: BindingContext): Reader<ReadTap> =>
  (tap, at, _field, issues) => {
    if (typeof tap === "string") return tap;
    if (!isFields(tap)) {
      issues.error(
        "invalid-type",
        at,
        '"tap" must be a Label, or a Layer action such as { "layer": "nav", "mode": "toggle" }.',
      );
      return undefined;
    }
    const read = readFields(
      tap,
      {
        layer: required(asLayerReference(context)),
        mode: required(asMode, () => `A Layer action needs a "mode": ${modeChoices}.`),
      },
      at,
      "A Layer action",
      issues,
    );
    return read.ok ? { layer: read.values.layer, mode: read.values.mode } : undefined;
  };

/** A modifier's Label, or a Layer held active, such as `{ layer: "nav" }`. */
const asHold =
  (context: BindingContext): Reader<string | LayerHold> =>
  (hold, at, _field, issues) => {
    if (typeof hold === "string") return hold;
    if (!isFields(hold)) {
      issues.error(
        "invalid-type",
        at,
        '"hold" must be a modifier\'s Label, or a Layer such as { "layer": "nav" }.',
      );
      return undefined;
    }
    const read = readFields(
      hold,
      { layer: required(asLayerReference(context)) },
      at,
      "A Layer action",
      issues,
    );
    return read.ok ? { layer: read.values.layer } : undefined;
  };

/** A Layer action's `layer`: a Layer id, remembered to check once every Layer is read. */
const asLayerReference =
  (context: BindingContext): Reader<string> =>
  (value, at, field, issues) => {
    const layer = asId(value, at, field, issues);
    if (layer !== undefined) context.references.push({ layer, path: at, from: context.layer });
    return layer;
  };

// A Record, so a mode added to LayerMode can't be missed here.
const modes: readonly string[] = Object.keys({
  toggle: true,
  to: true,
  oneshot: true,
} satisfies Record<LayerMode, true>);

/** The modes above, as issue messages list them. */
const modeChoices = '"toggle", "to" or "oneshot"';

const isMode = (value: string): value is LayerMode => modes.includes(value);

/** A Layer action's `mode`. One this package doesn't know is a warning, since a later version may add it. */
function asMode(
  value: unknown,
  at: string,
  _field: string,
  issues: Issues,
): LayerMode | typeof unknownValue | undefined {
  if (typeof value !== "string") {
    issues.error("invalid-type", at, `"mode" must be ${modeChoices}.`);
    return undefined;
  }
  if (isMode(value)) return value;
  issues.warning(
    "unknown-value",
    at,
    `"${value}" is not a mode this package knows, so the Key shows its Layer's name and does nothing more. Use ${modeChoices}; a Layer active only while held is a "hold". If a newer version of chavi-viz added the mode, update it.`,
  );
  return unknownValue;
}

/** A Layer's name by its id: its `name`, else its id. */
type LayerNames = ReadonlyMap<string, string>;

/** A Layer's Bindings, each {@link Fallback} shown as its Label. */
function shownBindings(bindings: ReadLayer["bindings"], names: LayerNames): LayerInput["bindings"] {
  if (Array.isArray(bindings)) return bindings.map((binding) => shown(binding, names));
  return Object.fromEntries(
    Object.entries(bindings).map(([key, binding]) => [key, shown(binding, names)]),
  );
}

/**
 * A Binding as the board shows it. One holding a value this package
 * doesn't know shows a single Label: its tap's Label, else its target
 * Layer's name, else its spoken name. It keeps its Role and code, and with
 * none of those Labels it does nothing. An unknown Layer action mode is the
 * only such value in format version 1, so its Layer's name is the Label.
 */
function shown(binding: ReadBinding, names: LayerNames): BindingInput {
  if (binding === null || typeof binding !== "object" || !("fallback" in binding)) return binding;
  const { tap, hold, role, name, code } = binding.fallback;
  const action = typeof tap === "object" ? tap : typeof hold === "object" ? hold : undefined;
  const label =
    (typeof tap === "string" ? tap : undefined) ??
    (action === undefined ? undefined : names.get(action.layer)) ??
    name;
  if (label === undefined) return { none: true };
  return {
    tap: label,
    ...(role === undefined ? {} : { role }),
    // A spoken name that became the Label has nothing left to name.
    ...(name === undefined || name === label ? {} : { name }),
    ...(code === undefined ? {} : { code }),
  };
}

/**
 * A list, each item read by `item`. Returns undefined if any item has an
 * error. `of` names what the list holds, for messages, and a `nonEmpty`
 * list needs at least one item.
 */
const asList =
  <T>(
    item: (value: unknown, at: string, issues: Issues, i: number) => T | undefined,
    { nonEmpty = false, of }: { nonEmpty?: boolean; of?: string } = {},
  ): Reader<T[]> =>
  (list, at, field, issues) => {
    if (!Array.isArray(list)) {
      issues.error("invalid-type", at, `"${field}" must be a list${of ? ` of ${of}` : ""}.`);
    } else if (nonEmpty && list.length === 0) {
      issues.error("empty-list", at, `"${field}" needs at least one item.`);
    } else {
      // A hole becomes undefined, so the item's reader reports it.
      const items = Array.from(list as unknown[], (value, i) =>
        item(value, `${at}/${i}`, issues, i),
      );
      return items.includes(undefined) ? undefined : (items as T[]);
    }
    return undefined;
  };

/** An id that must be unique among its kind: `seen` holds the ids read so far. */
const unique =
  (read: Reader<string>, seen: Set<string>, noun: string): Reader<string> =>
  (value, at, field, issues) => {
    const id = read(value, at, field, issues);
    if (id !== undefined) {
      if (seen.has(id))
        issues.error("duplicate-id", at, `Another ${noun} already has the id "${id}".`);
      seen.add(id);
    }
    return id;
  };

/**
 * A Key's id: any non-empty string. It never becomes an anchor, so unlike
 * other ids it may hold spaces; keyed Bindings name the Key by it.
 */
function asKeyId(value: unknown, at: string, field: string, issues: Issues): string | undefined {
  const id = asString(value, at, field, issues);
  if (id !== "") return id;
  issues.error("invalid-value", at, `"${field}" must be non-empty.`);
  return undefined;
}

/** An id: a non-empty string with no whitespace, since ids become anchors. */
function asId(value: unknown, at: string, field: string, issues: Issues): string | undefined {
  const id = asString(value, at, field, issues);
  if (id === undefined || (id !== "" && !/\s/.test(id))) return id;
  issues.error("invalid-value", at, `"${field}" must be non-empty and contain no whitespace.`);
  return undefined;
}

function asString(value: unknown, at: string, field: string, issues: Issues): string | undefined {
  if (typeof value === "string") return value;
  issues.error("invalid-type", at, `"${field}" must be a string.`);
  return undefined;
}

/** A finite number: a Key's `x` in key units, say, or its `r` in degrees. */
function asNumber(units = "key units"): Reader<number> {
  return (value, at, field, issues) => {
    if (typeof value !== "number") {
      issues.error("invalid-type", at, `"${field}" must be a number of ${units}.`);
    } else if (!Number.isFinite(value)) {
      issues.error("invalid-value", at, `"${field}" must be a finite number.`);
    } else {
      return value;
    }
    return undefined;
  };
}

/** A width or height, which must be above 0. */
function asSize(value: unknown, at: string, field: string, issues: Issues): number | undefined {
  if (typeof value !== "number") {
    issues.error("invalid-type", at, `"${field}" must be a number of key units.`);
  } else if (!Number.isFinite(value) || value <= 0) {
    issues.error("invalid-value", at, `"${field}" must be above 0.`);
  } else {
    return value;
  }
  return undefined;
}
