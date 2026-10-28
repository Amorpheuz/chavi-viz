// What every Importer shares that a caller can use on its own: renaming an
// imported Keymap's Labels.
import { isFields } from "../fields.ts";
import type { BindingInput, KeymapInput, TapHoldBinding } from "../types.ts";
import { ownLabel, translate, type Lookup } from "./bindings.ts";
import { keycodes, type Labels } from "./keycodes.ts";

export type { KeyLabel, Labels } from "./keycodes.ts";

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
