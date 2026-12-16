// What every Importer shares that a caller can use on its own: renaming an
// imported Keymap's Labels, and laying a fresh import over an earlier one.
import { isFields } from "../fields.ts";
import { steps } from "../migrate.ts";
import type { BindingInput, KeymapInput, TapHoldBinding } from "../types.ts";
import { ownLabel, translate, type Lookup } from "./bindings.ts";
import { keycodes, type Labels } from "./keycodes.ts";
import { mergeWith, type Fresh, type Previous } from "./merge.ts";
import type { ImportResult } from "./pipeline.ts";

export type { KeyLabel, Labels } from "./keycodes.ts";
export type { Fresh, Previous } from "./merge.ts";
export type { ImportResult } from "./pipeline.ts";

/**
 * A fresh import laid over an earlier one the owner has edited since, as
 * an Importer's `previous` option does. `previous` is upgraded to the
 * newest format version first. Each fresh Key is matched to a previous
 * Key with the same `x y w h r rx ry` and second rectangle, wherever it
 * sits in the order, one of its own Half first, so a layout option that
 * adds or takes away a Key moves nothing else, and nor does splitting the
 * board into Halves or putting it back in one piece. The Layout's id and
 * each matched Key's id carry forward, and so do the Keymap's id, name
 * and Roles and each Layer's id and name. A previous Layer stays with the
 * fresh Layer of its id, the base Layers match, and so do the Layers a
 * Layer action reaches from a Binding whose code is the same on both
 * sides; the rest match in order. A Binding carries forward where its
 * code is still the one the firmware has at the Key it matches, its Layer
 * actions naming the Layer that code reaches. Elsewhere the fresh Binding
 * wins, with a `binding-replaced` warning wherever the code changed, or
 * wherever a Binding written without a code showed or did something else;
 * a Key with no match takes the fresh one. Bindings keyed by Key id are
 * placed through the previous Layout. Each matched Key of the same Half
 * takes its Line too. A fresh Key with no such match, in a Half whose
 * matched Keys have Lines, takes the Line of the row geometry reads it in
 * among them, with a `lines-guessed` warning. A previous Key that no
 * fresh Key matches is dropped, with a `key-unmatched` warning if it had
 * an id or a Binding other than a transparent one under
 * `/previous/layout`. The fresh import's own Lines are used only for a
 * Half that had none, so the author's numbering always wins. The result
 * is validated as an import's is, and a previous document whose version
 * can't be read is an error under `/previous/layout` or
 * `/previous/keymap`. A `previous` of any content is safe, but `previous`
 * and `fresh` must themselves be objects, and `fresh` an Importer's own
 * documents; otherwise it throws a `TypeError`.
 */
export function merge(previous: Previous, fresh: Fresh): ImportResult {
  return mergeWith(previous, fresh, steps);
}

/**
 * A copy of an imported Keymap with the owner's Labels in place, keyed by
 * the firmware code each Binding remembers, as an Importer's `labels`
 * option does: a whole code's Label, such as `{ "MACRO(0)": "Sign off" }`,
 * replaces what its tap shows, and one for a keycode, such as
 * `{ "KC_LGUI": "⌘" }`, reaches it inside any code, as in `LGUI(KC_C)` or
 * a mod-tap's hold. Neither changes what a Binding does. A Label replaces
 * the spoken name chavi-viz gave, unless it brings its own. A Binding no
 * label reaches is left as it is, hand edits and all, and so are the
 * Layers its Layer actions name and its Role.
 */
export function relabel(keymap: KeymapInput, labels: Labels): KeymapInput {
  const rename = (binding: BindingInput): BindingInput =>
    isFields(binding) && typeof binding.code === "string" && !("none" in binding)
      ? renamed(binding, labels)
      : binding;
  return {
    ...keymap,
    layers: keymap.layers.map((layer) => {
      const { bindings } = layer;
      if (Array.isArray(bindings)) return { ...layer, bindings: bindings.map(rename) };
      if (!isFields(bindings)) return layer;
      const keyed = Object.entries(bindings).map(([key, binding]) => [key, rename(binding)]);
      return { ...layer, bindings: Object.fromEntries(keyed) as Record<string, BindingInput> };
    }),
  };
}

/** A Binding with its Labels read again from its code through the owner's labels. */
function renamed(binding: TapHoldBinding, labels: Labels): TapHoldBinding {
  let reached = false;
  const own: Lookup = (spelling) => {
    const label = ownLabel(labels, spelling);
    if (label !== undefined) reached = true;
    return label;
  };
  // Only Labels are read again: the Layers its Layer actions name come
  // from the Binding, and a custom keycode it can't name it leaves alone.
  const reading = translate(binding.code, {
    place: 1,
    layerCount: Number.POSITIVE_INFINITY,
    table: keycodes,
    own,
    custom: [],
  });
  if (!reached || "unknown" in reading) return binding;
  const fresh = reading.binding;
  if (fresh === null || "none" in fresh) return binding;
  // A Layer action keeps the Layer the Keymap names, which may have been
  // renamed since the import; where the two disagree on what a slot is,
  // the Binding was edited by hand, and stays as it is.
  const tap = slot(fresh.tap, binding.tap);
  const hold = slot(fresh.hold, binding.hold);
  if (tap === mismatch || hold === mismatch) return binding;
  const { tap: _tap, hold: _hold, name: _name, ...kept } = binding;
  return {
    ...(tap === undefined ? {} : { tap }),
    ...(fresh.name === undefined ? {} : { name: fresh.name }),
    ...(hold === undefined ? {} : { hold }),
    ...kept,
  };
}

const mismatch = Symbol("mismatch");

/** A tap or hold read again: a Label as read, or the Layer action the Binding has. */
function slot<T>(fresh: string | T | undefined, had: string | T | undefined) {
  if (typeof fresh !== "object" || fresh === null) return fresh;
  return typeof had === "object" && had !== null ? had : mismatch;
}
