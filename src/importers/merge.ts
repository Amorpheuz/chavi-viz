// The Merge stage: a fresh import laid over an earlier one the owner may
// have edited, keeping the owner's names wherever the firmware still has
// what they named.
import { isFields, type Fields } from "../fields.ts";
import { Issues, type DocumentKind, type Issue } from "../issues.ts";
import { upgrade, type Step } from "../migrate.ts";
import type {
  BindingInput,
  KeymapInput,
  LayerInput,
  LayoutInput,
  Role,
  TapHoldBinding,
} from "../types.ts";
import { validateDocuments } from "./documents.ts";
import type { ImportResult } from "./pipeline.ts";

/** An earlier import of the board, either document or both, in any format version. */
export interface Previous {
  layout?: unknown;
  keymap?: unknown;
}

/** The documents an Importer has just written. */
export interface Fresh {
  layout: LayoutInput;
  keymap: KeymapInput;
}

/** {@link merge} through a history of the caller's: the tests', since version 1 has none. */
export function mergeWith(
  previous: Previous,
  fresh: Fresh,
  history: readonly Step[],
): ImportResult {
  const issues: Issue[] = [];
  const failed = () => issues.some(({ severity }) => severity === "error");
  const layout = upgraded(previous.layout, "layout", history, issues);
  const keymap = upgraded(previous.keymap, "keymap", history, issues);
  if (failed()) return { ok: false, issues };

  const mergedLayout = mergeLayout(layout, fresh.layout);
  // Bindings keyed by Key id are placed by the Layout they were written on.
  const keyIds = keyIdsOf(layout ?? mergedLayout);
  const replaced = new Issues("keymap");
  const mergedKeymap = mergeKeymap(keymap, fresh.keymap, mergedLayout.id, keyIds, replaced);
  issues.push(...replaced.list, ...validateDocuments(mergedLayout, mergedKeymap));
  return failed()
    ? { ok: false, issues }
    : { ok: true, layout: mergedLayout, keymap: mergedKeymap, issues };
}

/**
 * A previous document upgraded to the newest version, or undefined when
 * none was given. Its errors are reported under `/previous/<kind>`.
 */
function upgraded(
  doc: unknown,
  kind: DocumentKind,
  history: readonly Step[],
  found: Issue[],
): Fields | undefined {
  if (doc === undefined) return undefined;
  const issues = new Issues();
  const result = upgrade(doc, history, issues);
  found.push(...issues.list.map((issue) => ({ ...issue, path: `/previous/${kind}${issue.path}` })));
  return result?.doc;
}

/** The id of a Key or Layer as written, if it has one. */
const idOf = (thing: unknown): string | undefined =>
  isFields(thing) && typeof thing.id === "string" ? thing.id : undefined;

/** Each Key's id as written, by its place. */
const keyIdsOf = (layout: Fields | LayoutInput): (string | undefined)[] =>
  (Array.isArray(layout.keys) ? (layout.keys as unknown[]) : []).map(idOf);

/** The fresh Layout under the previous Layout's id, each Key with the id the Key at its place had. */
function mergeLayout(previous: Fields | undefined, fresh: LayoutInput): LayoutInput {
  if (previous === undefined) return fresh;
  const keyIds = keyIdsOf(previous);
  return {
    ...fresh,
    id: idOf(previous) ?? fresh.id,
    keys: fresh.keys.map((key, place) => {
      const id = keyIds[place];
      return id === undefined ? key : { ...key, id };
    }),
  };
}

/**
 * The fresh Keymap under the previous Keymap's id, name and Roles, on the
 * merged Layout, each Layer with the id and name of the previous Layer it
 * matches, and each of its Bindings kept where its code is still the
 * firmware's.
 */
function mergeKeymap(
  previous: Fields | undefined,
  fresh: KeymapInput,
  layoutId: string,
  keyIds: readonly (string | undefined)[],
  issues: Issues,
): KeymapInput {
  if (previous === undefined) return { ...fresh, layout: layoutId };
  const previousLayers = (Array.isArray(previous.layers) ? previous.layers : []).filter(isFields);
  const matched = matchLayers(previousLayers, fresh.layers, keyIds);
  const ids = new Map(
    fresh.layers.map((layer, place) => [layer.id, idOf(matched[place]) ?? layer.id]),
  );
  const layers = fresh.layers.map((layer, place): LayerInput => {
    const match = matched[place];
    const name = match?.name;
    return {
      id: ids.get(layer.id)!,
      ...(typeof name === "string" ? { name } : {}),
      bindings: (layer.bindings as BindingInput[]).map((binding, key) => {
        const after = pointed(binding, ids);
        const before = bindingAt(match?.bindings, key, keyIds);
        if (before === undefined) return after;
        const had = code(before);
        if (had !== undefined && had === code(after)) return kept(before as BindingInput, after);
        if (had === undefined && equal(shown(before), shown(after))) return after;
        issues.warning(
          "binding-replaced",
          `/layers/${place}/bindings/${key}`,
          had === undefined
            ? `The firmware's ${describe(after)} replaces a Binding written without a code, which can't be told apart from a change.`
            : `The firmware's code here changed from ${had} to ${describe(after)}, so the fresh Binding replaces the edited one.`,
        );
        return after;
      }),
    };
  });
  const { id, name, roles } = previous;
  return {
    ...fresh,
    id: typeof id === "string" ? id : fresh.id,
    ...(typeof name === "string" ? { name } : {}),
    layout: layoutId,
    ...(Array.isArray(roles) ? { roles: roles as Role[] } : {}),
    layers,
  };
}

/**
 * The Binding a previous Layer had at a Key's place: from a list by place,
 * or from Bindings keyed by Key id, where a Key left out is transparent.
 * Undefined when the Layer had nothing there to lose.
 */
function bindingAt(
  bindings: unknown,
  place: number,
  keyIds: readonly (string | undefined)[],
): unknown {
  if (Array.isArray(bindings)) return bindings[place];
  if (!isFields(bindings)) return undefined;
  const id = keyIds[place];
  return id !== undefined && Object.hasOwn(bindings, id) ? bindings[id] : null;
}

/** The firmware code a Binding remembers, if any. */
const code = (binding: unknown): string | undefined =>
  isFields(binding) && typeof binding.code === "string" ? binding.code : undefined;

/** What a Binding shows and does, with the code it came from left out and a bare Label as a tap. */
function shown(binding: unknown): unknown {
  if (typeof binding === "string") return { tap: binding };
  if (!isFields(binding)) return binding;
  const { code: _code, ...rest } = binding;
  return rest;
}

/**
 * An edited Binding kept over the fresh one with its code, each Layer
 * action naming the Layer the code reaches, as the fresh one does.
 */
function kept(before: BindingInput, after: BindingInput): BindingInput {
  if (!isFields(before) || "none" in before || !isFields(after) || "none" in after) return before;
  const { tap, hold } = before as TapHoldBinding;
  const fresh = after as TapHoldBinding;
  return {
    ...before,
    ...(typeof tap === "object" && typeof fresh.tap === "object"
      ? { tap: { ...tap, layer: fresh.tap.layer } }
      : {}),
    ...(typeof hold === "object" && typeof fresh.hold === "object" ? { hold: fresh.hold } : {}),
  };
}

/** A fresh Binding as a warning names it: by its code, else as what it does. */
function describe(binding: BindingInput): string {
  const written = code(binding);
  if (written !== undefined) return written;
  return binding === null ? "transparent Binding" : "Binding that does nothing";
}

/** Whether two JSON values are the same, whatever order their fields are in. */
function equal(a: unknown, b: unknown): boolean {
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((item, i) => equal(item, b[i]));
  }
  if (isFields(a) && isFields(b)) {
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => Object.hasOwn(b, key) && equal(a[key], b[key]))
    );
  }
  return a === b;
}

/** The Layer a Binding's tap or hold acts on, by id, if it is a Layer action. */
function layerOf(binding: unknown, slot: "tap" | "hold"): string | undefined {
  const action = isFields(binding) ? binding[slot] : undefined;
  return isFields(action) && typeof action.layer === "string" ? action.layer : undefined;
}

/**
 * The previous Layer each fresh Layer matches, by place in the fresh list.
 * Prune can drop a Layer from either import, so a Layer's place says
 * little. In turn:
 *
 * 1. A previous Layer whose id is still a fresh Layer's, as one the owner
 *    didn't rename, stays with that Layer.
 * 2. The two base Layers match.
 * 3. Where matched Layers hold a Binding with one code on both sides, the
 *    Layers its Layer actions name match too, and so on from those.
 * 4. The rest match in order.
 *
 * A previous id only ever lands on the fresh Layer of that id, or on one
 * whose id no previous Layer has, so no two Layers end up with one id.
 */
function matchLayers(
  previous: readonly Fields[],
  fresh: readonly LayerInput[],
  keyIds: readonly (string | undefined)[],
): (Fields | undefined)[] {
  const matched: (number | undefined)[] = fresh.map(() => undefined);
  const taken = new Set<number>();
  const found: number[] = [];
  const pair = (place: number | undefined, had: number | undefined) => {
    if (place === undefined || had === undefined || had === -1) return;
    if (matched[place] !== undefined || taken.has(had)) return;
    matched[place] = had;
    taken.add(had);
    found.push(place);
  };
  fresh.forEach(({ id }, place) =>
    pair(
      place,
      previous.findIndex((layer) => idOf(layer) === id),
    ),
  );
  if (fresh.length > 0 && previous.length > 0) pair(0, 0);

  const freshPlace = new Map(fresh.map(({ id }, place) => [id, place]));
  const previousPlace = new Map(previous.map((layer, had) => [idOf(layer), had]));
  for (let next = 0; next < found.length; next++) {
    const place = found[next]!;
    const before = previous[matched[place]!]!.bindings;
    const bindings = fresh[place]!.bindings as BindingInput[];
    bindings.forEach((after, key) => {
      const binding = bindingAt(before, key, keyIds);
      if (code(binding) === undefined || code(binding) !== code(after)) return;
      for (const slot of ["tap", "hold"] as const) {
        const reached = layerOf(binding, slot);
        pair(freshPlace.get(layerOf(after, slot) ?? ""), previousPlace.get(reached) ?? -1);
      }
    });
  }

  const rest = previous.map((_, had) => had).filter((had) => !taken.has(had));
  return matched.map((had) => {
    const match = had ?? rest.shift();
    return match === undefined ? undefined : previous[match];
  });
}

/** A fresh Binding with its Layer actions pointed at the merged Layer ids. */
function pointed(binding: BindingInput, ids: ReadonlyMap<string, string>): BindingInput {
  if (binding === null || typeof binding !== "object" || "none" in binding) return binding;
  const { tap, hold } = binding;
  const to = (layer: string) => ids.get(layer) ?? layer;
  return {
    ...binding,
    ...(typeof tap === "object" ? { tap: { ...tap, layer: to(tap.layer) } } : {}),
    ...(typeof hold === "object" ? { hold: { layer: to(hold.layer) } } : {}),
  };
}
