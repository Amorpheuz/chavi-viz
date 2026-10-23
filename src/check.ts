import { count, Issues, pointerToken, type Result } from "./issues.ts";
import type { Binding, BindingInput, Key, Keymap, KeymapInput, Layout } from "./types.ts";

/**
 * Joins a Keymap to its Layout: the Keymap must name the Layout, every Layer
 * written as a list must hold one Binding per Key, and every Layer keyed by
 * Key id must name real Keys. Both documents should already have passed
 * {@link validate}. Every issue points into the Keymap, so each has
 * `document: "keymap"`. On success the Keymap comes back normalised, with
 * every Layer's Bindings as a list in key order.
 */
export function check(layout: Layout, keymap: KeymapInput): Result<Keymap> {
  const issues = new Issues("keymap");
  if (keymap.layout !== layout.id) {
    issues.error(
      "layout-mismatch",
      "/layout",
      `The Keymap is for the Layout "${keymap.layout}", not "${layout.id}".`,
    );
  }
  const keyIds = new Set(layout.keys.flatMap((key) => key.id ?? []));
  keymap.layers.forEach(({ id, bindings }, i) => {
    const at = `/layers/${i}/bindings`;
    if (Array.isArray(bindings)) {
      if (bindings.length !== layout.keys.length) {
        issues.error(
          "binding-count-mismatch",
          at,
          `The Layer "${id}" has ${count(bindings.length, "Binding")}, but the Layout has ${count(layout.keys.length, "Key")}.`,
        );
      }
      return;
    }
    for (const keyId of Object.keys(bindings)) {
      if (!keyIds.has(keyId)) {
        issues.error(
          "unknown-key",
          `${at}/${pointerToken(keyId)}`,
          `The Layer "${id}" names the Key "${keyId}", but no Key in the Layout has that id.`,
        );
      }
    }
    if (i === 0) {
      // A Key with no id can't be named, so a keyed base Layer leaves it out.
      const missing = layout.keys.flatMap((key, k) =>
        bindingFor(key, bindings) !== undefined
          ? []
          : [key.id === undefined ? `Key ${k} (no id)` : `"${key.id}"`],
      );
      if (missing.length > 0) {
        issues.error(
          "transparent-on-base",
          at,
          `The base Layer has nothing below it to fall through to, but it leaves ${count(missing.length, "Key")} out: ${missing.join(", ")}.`,
        );
      }
    }
  });
  if (issues.failed) return { ok: false, issues: issues.list };

  return {
    ok: true,
    value: {
      ...keymap,
      layers: keymap.layers.map((layer) => ({
        ...layer,
        bindings: Array.isArray(layer.bindings)
          ? layer.bindings.map(normalise)
          : inKeyOrder(layout, layer.bindings),
      })),
    },
    issues: issues.list,
  };
}

/** Keyed Bindings as a list in key order, with every Key they leave out transparent. */
function inKeyOrder(layout: Layout, bindings: Record<string, BindingInput>): Binding[] {
  return layout.keys.map((key) => normalise(bindingFor(key, bindings) ?? null));
}

/** The Binding a keyed Layer gives a Key, or undefined when it leaves the Key out. */
function bindingFor(key: Key, bindings: Record<string, BindingInput>): BindingInput | undefined {
  return key.id !== undefined && Object.hasOwn(bindings, key.id) ? bindings[key.id] : undefined;
}

function normalise(binding: BindingInput): Binding {
  if (binding === null) return { transparent: true };
  if (typeof binding === "string") return { tap: binding };
  return { none: true };
}
