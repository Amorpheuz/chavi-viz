// The Merge stage: a fresh import laid over an earlier one the owner may
// have edited, keeping the owner's names wherever the firmware still has
// what they named.
import { isFields, type Fields } from "../fields.ts";
import { Issues, type Issue } from "../issues.ts";
import { upgrade, type Step } from "../migrate.ts";
import { geometryRows } from "../reading.ts";
import type {
  BindingInput,
  Key,
  KeyInput,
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
  /** The earlier Layout, as the owner has it now. */
  layout?: unknown;
  /** The earlier Keymap, as the owner has it now. */
  keymap?: unknown;
}

/** The documents an Importer has just written. */
export interface Fresh {
  /** The Layout the Importer wrote. */
  layout: LayoutInput;
  /** The Keymap the Importer wrote. */
  keymap: KeymapInput;
}

/**
 * {@link merge} through a history of the caller's: the tests', since
 * version 1 has none. With `checkOrder`, the previous Layout's Keys are
 * first checked against the fresh ones for Key order, and an error it
 * returns stops the merge; see `keyOrderBreak` in `./key-order.ts`.
 */
export function mergeWith(
  previous: Previous,
  fresh: Fresh,
  history: readonly Step[],
  checkOrder?: (previous: readonly unknown[], fresh: readonly KeyInput[]) => Issue[],
): ImportResult {
  const issues: Issue[] = [];
  const failed = () => issues.some(({ severity }) => severity === "error");
  const layout = upgraded(previous.layout, "/previous/layout", history, issues);
  const keymap = upgraded(previous.keymap, "/previous/keymap", history, issues);
  if (failed()) return { ok: false, issues };

  const guessed = new Issues("layout");
  const before = layout === undefined ? undefined : keysOf(layout);
  if (before !== undefined && checkOrder !== undefined) {
    issues.push(...checkOrder(before, fresh.layout.keys));
    if (failed()) return { ok: false, issues };
  }
  const matches = matchKeys(before, fresh.layout.keys);
  if (before !== undefined) issues.push(...unmatchedWarnings(before, matches, keymap));
  const mergedLayout = mergeLayout(layout, fresh.layout, matches, guessed);
  const replaced = new Issues("keymap");
  const mergedKeymap = mergeKeymap(keymap, fresh.keymap, mergedLayout.id, matches, replaced);
  issues.push(...guessed.list, ...replaced.list, ...validateDocuments(mergedLayout, mergedKeymap));
  return failed()
    ? { ok: false, issues }
    : { ok: true, layout: mergedLayout, keymap: mergedKeymap, issues };
}

/**
 * A fresh import's Keymap on a Layout the owner keeps, through a history
 * of the caller's as {@link mergeWith} has it. The kept Layout is upgraded
 * to the newest version and is otherwise the result's Layout unchanged,
 * and the Keymap names its id. The kept Layout's Keys must be the fresh
 * import's Keys in the same order, whatever their positions, as
 * `checkKept` checks first; an error it returns stops the import. So its
 * k-th Key is paired with the fresh k-th Key, by place, not shape, and an
 * earlier Keymap's edits carry over through those pairs, as
 * {@link mergeWith} carries them over through its matches. The Keymap
 * takes `keymapId`, else the kept Layout's id with `-keymap`, unless the
 * earlier Keymap's id wins. Issues in the kept Layout, its upgrade's and
 * Validate's, are reported under `/keepLayout`.
 */
export function keepWith(
  kept: unknown,
  previousKeymap: unknown,
  fresh: Fresh,
  history: readonly Step[],
  checkKept: (kept: readonly unknown[], fresh: readonly KeyInput[]) => Issue[],
  keymapId?: string,
): ImportResult {
  const issues: Issue[] = [];
  const failed = () => issues.some(({ severity }) => severity === "error");
  const layout = upgraded(kept, "/keepLayout", history, issues);
  const keymap = upgraded(previousKeymap, "/previous/keymap", history, issues);
  if (failed() || layout === undefined) return { ok: false, issues };
  if (layout.kind !== "layout") {
    const wrong = new Issues();
    wrong.error(
      "wrong-kind",
      "/keepLayout/kind",
      "The kept Layout must be a Layout, not a keymap.",
    );
    return { ok: false, issues: [...issues, ...wrong.list] };
  }
  // A kept Layout whose Keys aren't a list fails Validate below.
  const keys = Array.isArray(layout.keys) ? (layout.keys as unknown[]) : undefined;
  if (keys !== undefined) {
    issues.push(...checkKept(keys, fresh.layout.keys));
    if (failed()) return { ok: false, issues };
  }
  const id = idOf(layout) ?? fresh.layout.id;
  const matches = fresh.layout.keys.map((_, place) => ({ place, key: keys?.[place] }));
  const replaced = new Issues("keymap");
  const mergedKeymap = mergeKeymap(
    keymap,
    { ...fresh.keymap, id: keymapId ?? `${id}-keymap` },
    id,
    matches,
    replaced,
  );
  // Upgrade has read the kept Layout's kind, and Validate reads the rest.
  const keptLayout = layout as unknown as LayoutInput;
  const validated = validateDocuments(keptLayout, mergedKeymap).map((issue) => {
    if (issue.document !== "layout") return issue;
    const { document: _document, ...rest } = issue;
    return { ...rest, path: `/keepLayout${issue.path}` };
  });
  issues.push(...replaced.list, ...validated);
  return failed()
    ? { ok: false, issues }
    : { ok: true, layout: keptLayout, keymap: mergedKeymap, issues };
}

/**
 * A document given to an import upgraded to the newest version, or
 * undefined when none was given. Its errors are reported under `at`, as
 * `/previous/layout`.
 */
function upgraded(
  doc: unknown,
  at: string,
  history: readonly Step[],
  found: Issue[],
): Fields | undefined {
  if (doc === undefined) return undefined;
  const issues = new Issues();
  const result = upgrade(doc, history, issues);
  found.push(...issues.list.map((issue) => ({ ...issue, path: `${at}${issue.path}` })));
  return result?.doc;
}

/** The id of a Key or Layer as written, if it has one. */
const idOf = (thing: unknown): string | undefined =>
  isFields(thing) && typeof thing.id === "string" ? thing.id : undefined;

/** A Keymap's Layers as written, or none without a Keymap. */
const layersOf = (keymap: Fields | undefined): unknown[] =>
  Array.isArray(keymap?.layers) ? (keymap.layers as unknown[]) : [];

/** A Layout's Keys as written. */
const keysOf = (layout: Fields | LayoutInput): unknown[] =>
  Array.isArray(layout.keys) ? (layout.keys as unknown[]) : [];

/**
 * The previous Key a fresh Key matches: its place in the previous
 * Layout's order, and the Key as written.
 */
interface PreviousKey {
  place: number;
  key: unknown;
}

/**
 * For each fresh Key, by its place, the previous Key it matches, or
 * undefined for a Key new since; see {@link matchKeys}.
 */
type KeyMatches = readonly (PreviousKey | undefined)[];

/**
 * Which previous Key each fresh Key matches: one with the same
 * {@link shapeOf}, wherever it sits in the order, Keys of one shape taken
 * in order. A layout option that adds or takes away a Key shifts the place
 * of every Key after it, so place alone would match the wrong Keys. A
 * previous Key of the fresh Key's own Half is matched first, then one of
 * another Half, so a board split since, or put back in one piece, keeps
 * its ids. Shape is safe only between imports from one source, whose Keys
 * come from the same definition. Without a previous Layout, each fresh
 * Key matches the Key at its own place, as the previous Keymap's Bindings
 * are then taken to be written on the fresh Layout.
 */
function matchKeys(
  previous: readonly unknown[] | undefined,
  fresh: readonly KeyInput[],
): KeyMatches {
  if (previous === undefined) return fresh.map((key, place) => ({ place, key }));
  const matches: (PreviousKey | undefined)[] = fresh.map(() => undefined);
  const taken = new Set<number>();
  const pass = (by: (key: unknown) => string | undefined) => {
    const unmatched = new Map<string, PreviousKey[]>();
    previous.forEach((key, place) => {
      const wanted = by(key);
      if (wanted === undefined || taken.has(place)) return;
      unmatched.set(wanted, [...(unmatched.get(wanted) ?? []), { place, key }]);
    });
    fresh.forEach((key, k) => {
      if (matches[k] !== undefined) return;
      const match = unmatched.get(by(key)!)?.shift();
      if (match === undefined) return;
      matches[k] = match;
      taken.add(match.place);
    });
  };
  pass((key) => {
    const shape = shapeOf(key);
    return shape === undefined ? undefined : `${shape} ${halfOf(key) ?? ""}`;
  });
  pass(shapeOf);
  return matches;
}

/** The Half a Key names, if it names one as text. */
const halfOf = (key: unknown): string | undefined =>
  isFields(key) && typeof key.half === "string" ? key.half : undefined;

/**
 * A `key-unmatched` warning, under `/previous/layout`, for each previous
 * Key no fresh Key matches that had something to lose: an id, or a
 * Binding other than a transparent one on some Layer of the previous
 * Keymap. A layout option that takes a Key away leaves one, and so does
 * a Key whose `x`, `y`, size or turn changed since.
 */
function unmatchedWarnings(
  previous: readonly unknown[],
  matches: KeyMatches,
  keymap: Fields | undefined,
): Issue[] {
  const matched = new Set(matches.flatMap((match) => (match === undefined ? [] : [match.place])));
  const layers = layersOf(keymap);
  const issues = new Issues();
  previous.forEach((key, place) => {
    if (matched.has(place)) return;
    const written = idOf(key);
    const id = written === "" ? undefined : written;
    // A Layer is named by its id, else by its number in the Keymap as written.
    const bound = layers.flatMap((layer, at) => {
      if (!isFields(layer)) return [];
      const binding = bindingAt(layer.bindings, { place, key });
      return binding === undefined || binding === null ? [] : [idOf(layer) ?? String(at)];
    });
    if (id === undefined && bound.length === 0) return;
    const bindings =
      bound.length === 0
        ? ""
        : bound.length === 1
          ? `, with its Binding on Layer ${bound[0]}`
          : `, with its Bindings on Layers ${listed(bound)}`;
    issues.warning(
      "key-unmatched",
      `/previous/layout/keys/${place}`,
      `Key ${id ?? place} of the previous Layout${described(key)} matches no Key of the fresh import with the same x, y, size and turn, so it is dropped${bindings}. Move your edits to the fresh Key that replaced it, if one did.`,
    );
  });
  return issues.list;
}

/**
 * Where a previous Key was and its size and turn, as ` (at x 13, y 0, 2
 * key units wide)`, or nothing for a Key without an `x` and `y`. The
 * message says so because `--out` writes over the file the warning's path
 * points into.
 */
export function described(key: unknown): string {
  if (shapeOf(key) === undefined) return "";
  // shapeOf has checked that x and y are numbers.
  const { x, y } = key as Fields & { x: number; y: number };
  const { w, h, r } = sizeOf(key as Fields);
  return ` (at x ${x}, y ${y}, ${w} key ${w === 1 ? "unit" : "units"} wide${h === 1 ? "" : ` and ${h} tall`}${r === 0 ? "" : `, turned ${r}°`})`;
}

/** Some names as a sentence lists them: `a`, `a and b`, `a, b and c`. */
function listed(names: readonly string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/**
 * The fresh Layout under the previous Layout's id, each Key with the id of
 * the previous Key it matches, and each Half with the previous Layout's
 * Lines where it had them; see {@link carryLines}.
 */
function mergeLayout(
  previous: Fields | undefined,
  fresh: LayoutInput,
  matches: KeyMatches,
  issues: Issues,
): LayoutInput {
  if (previous === undefined) return fresh;
  return {
    ...fresh,
    id: idOf(previous) ?? fresh.id,
    keys: carryLines(matches, fresh.keys, issues).map((key, k) => {
      const id = idOf(matches[k]?.key);
      return id === undefined ? key : { ...key, id };
    }),
  };
}

/**
 * The fresh Keys with the previous Layout's Lines, Half by Half. Each
 * fresh Key takes the Line of the previous Key it matches, if that Key
 * was of the same Half. A fresh Key without such a match, in a Half where
 * matched Keys have Lines, takes the Line of the row geometry reads it in
 * among the matched Keys: the Line most of them in that row have, the
 * lowest on a tie, or, in a row of its own, the nearest row's, the upper
 * on a tie. Each such Key gets a `lines-guessed` warning. A Half the
 * previous Layout gave no Lines, or none that matched, keeps the fresh
 * import's, so an author's numbering always wins over the Importer's.
 */
function carryLines(matches: KeyMatches, fresh: KeyInput[], issues: Issues): KeyInput[] {
  const keys = [...fresh];
  for (const half of new Set(fresh.map((key) => key.half))) {
    const members = fresh.flatMap((key, k) => (key.half === half ? [k] : []));
    const carried = new Map<number, number>();
    for (const k of members) {
      // A Line belongs to its Half, so a Key that changed Half doesn't take it.
      const before = matches[k]?.key;
      if (halfOf(before) !== half) continue;
      const line = lineOf(isFields(before) ? before : undefined);
      if (line !== undefined) carried.set(k, line);
    }
    if (carried.size === 0) continue;

    const placed = fresh.map(withDefaults);
    const matched = [...carried.keys()];
    for (const k of members) {
      if (carried.has(k)) {
        keys[k] = { ...fresh[k]!, line: carried.get(k)! };
        continue;
      }
      // Read among the matched Keys alone, so other new Keys don't sway it.
      const rows = geometryRows(
        placed,
        [...matched, k].toSorted((a, b) => a - b),
      );
      const linesIn = rows.map((row) => row.flatMap((m) => (m === k ? [] : [carried.get(m)!])));
      const row = rows.findIndex((keysIn) => keysIn.includes(k));
      const line = commonest(linesIn[row]!) ?? commonest(nearest(linesIn, row));
      keys[k] = { ...fresh[k]!, line: line! };
      issues.warning(
        "lines-guessed",
        `/keys/${k}/line`,
        `Key ${k} is new since the previous import, so its Line, ${line}, is a guess: the Line of the Keys geometry reads it beside. Check it.`,
      );
    }
  }
  return keys;
}

/** A Key as written, with its size and turn filled in as validate fills them. */
const withDefaults = (key: KeyInput): Key => ({
  ...key,
  w: key.w ?? 1,
  h: key.h ?? 1,
  r: key.r ?? 0,
});

/**
 * A Key's `x`, `y`, size and turn, with its second rectangle, every
 * default filled in, as one string to match Keys by; undefined for a Key
 * without an `x` and `y`.
 */
export function shapeOf(key: unknown): string | undefined {
  if (!isFields(key) || typeof key.x !== "number" || typeof key.y !== "number") return undefined;
  const { w, h, r } = sizeOf(key);
  const turn = [r, numberOr(key.rx, 0), numberOr(key.ry, 0)];
  const second = [
    numberOr(key.x2, 0),
    numberOr(key.y2, 0),
    numberOr(key.w2, w),
    numberOr(key.h2, h),
  ];
  return [key.x, key.y, w, h, ...turn, ...second].join(" ");
}

/** A Key's size and turn as written, each default filled in as validate fills it. */
function sizeOf(key: Fields): { w: number; h: number; r: number } {
  return { w: numberOr(key.w, 1), h: numberOr(key.h, 1), r: numberOr(key.r, 0) };
}

/** A value written as a number, else the fallback. */
const numberOr = (value: unknown, fallback: number): number =>
  typeof value === "number" ? value : fallback;

/** The Line a previous Key names, if it names one validate would take. */
const lineOf = (key: Fields | undefined): number | undefined =>
  key !== undefined && Number.isInteger(key.line) && (key.line as number) >= 0
    ? (key.line as number)
    : undefined;

/** The Line most often among some, the lowest on a tie; undefined for none. */
function commonest(lines: readonly number[]): number | undefined {
  const counts = new Map<number, number>();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  return [...counts].toSorted(([a, m], [b, n]) => n - m || a - b)[0]?.[0];
}

/** The Lines of the row nearest the `row`-th that has any, the upper on a tie. */
function nearest(linesIn: readonly number[][], row: number): number[] {
  const rows = linesIn.flatMap((lines, r) => (lines.length > 0 ? [r] : []));
  const closest = rows.reduce((best, r) => (Math.abs(r - row) < Math.abs(best - row) ? r : best));
  return linesIn[closest]!;
}

/**
 * The fresh Keymap under the previous Keymap's id, name and Roles, on the
 * merged Layout, each Layer with the id and name of the previous Layer it
 * matches, and each of its Bindings kept where its code is still the
 * firmware's at the same Key.
 */
function mergeKeymap(
  previous: Fields | undefined,
  fresh: KeymapInput,
  layoutId: string,
  matches: KeyMatches,
  issues: Issues,
): KeymapInput {
  if (previous === undefined) return { ...fresh, layout: layoutId };
  const previousLayers = layersOf(previous).filter(isFields);
  const matched = matchLayers(previousLayers, fresh.layers, matches);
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
        const before = bindingAt(match?.bindings, matches[key]);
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
 * The Binding a previous Layer had at a previous Key: from a list by the
 * Key's place, or from Bindings keyed by its id, where a Key left out is
 * transparent. Undefined when the Layer had nothing there to lose, as at
 * a Key new since.
 */
function bindingAt(bindings: unknown, previous: PreviousKey | undefined): unknown {
  if (previous === undefined) return undefined;
  if (Array.isArray(bindings)) return bindings[previous.place];
  if (!isFields(bindings)) return undefined;
  const id = idOf(previous.key);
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
  matches: KeyMatches,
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
      const binding = bindingAt(before, matches[key]);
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
