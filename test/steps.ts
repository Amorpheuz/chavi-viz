// Format version 1 is the only one, so the machinery that upgrades older
// documents is proven on a version 0 that exists only here. Version 0 spelled
// a Key's `w` and `h` as `width` and `height`, and a Binding's `tap` as
// `label`. Like a real step, the one up from it works on the document as
// written, which may be malformed, and leaves alone whatever it can't read.
import { isFields, type Fields } from "../src/fields.ts";
import type { Step } from "../src/migrate.ts";

/**
 * The object with fields renamed where they stand, so its field order is
 * kept. A field whose new name the object already has keeps its own, as the
 * Step contract asks.
 */
const renamed = (object: Fields, names: Record<string, string>): Fields =>
  Object.fromEntries(
    Object.entries(object).map(([field, value]) => {
      const name = Object.hasOwn(names, field) ? names[field]! : field;
      return [Object.hasOwn(object, name) && name !== field ? field : name, value];
    }),
  );

/** Renames `label` to `tap` in each Binding object, in a list or keyed by Key id. */
function bindingsFrom0(bindings: unknown): unknown {
  const binding = (value: unknown) => (isFields(value) ? renamed(value, { label: "tap" }) : value);
  if (Array.isArray(bindings)) return bindings.map(binding);
  if (isFields(bindings)) {
    return Object.fromEntries(
      Object.entries(bindings).map(([key, value]) => [key, binding(value)]),
    );
  }
  return bindings;
}

const from0: Step = (doc) => {
  if (doc.kind === "layout" && Array.isArray(doc.keys)) {
    return {
      ...doc,
      keys: doc.keys.map((key: unknown) =>
        isFields(key) ? renamed(key, { width: "w", height: "h" }) : key,
      ),
    };
  }
  if (doc.kind === "keymap" && Array.isArray(doc.layers)) {
    return {
      ...doc,
      layers: doc.layers.map((layer: unknown) =>
        isFields(layer) && layer.bindings !== undefined
          ? { ...layer, bindings: bindingsFrom0(layer.bindings) }
          : layer,
      ),
    };
  }
  return doc;
};

/** The steps of a format whose history starts at version 0. */
export const withVersion0: readonly Step[] = [from0];
