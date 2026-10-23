import { count, Issues, type Result } from "./issues.ts";
import type { Keymap, KeymapInput, Layout } from "./types.ts";

/**
 * Joins a Keymap to its Layout: the Keymap must name the Layout, and every
 * Layer must hold one Binding per Key. Both documents should already have
 * passed {@link validate}. Every issue points into the Keymap, so each has
 * `document: "keymap"`. On success the Keymap comes back normalised.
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
  keymap.layers.forEach((layer, i) => {
    if (layer.bindings.length !== layout.keys.length) {
      issues.error(
        "binding-count-mismatch",
        `/layers/${i}/bindings`,
        `The Layer "${layer.id}" has ${count(layer.bindings.length, "Binding")}, but the Layout has ${count(layout.keys.length, "Key")}.`,
      );
    }
  });
  if (issues.failed) return { ok: false, issues: issues.list };

  return {
    ok: true,
    value: {
      ...keymap,
      layers: keymap.layers.map((layer) => ({
        ...layer,
        bindings: layer.bindings.map((tap) => ({ tap })),
      })),
    },
    issues: issues.list,
  };
}
