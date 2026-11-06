import { count, Issues, pointerToken, type Result } from "./issues.ts";
import { matchedRole } from "./roles.ts";
import type { Binding, BindingInput, Key, Keymap, KeymapInput, Layout, Role } from "./types.ts";

/**
 * Joins a Keymap to its Layout: the Keymap must name the Layout, every Layer
 * written as a list must hold one Binding per Key, and every Layer keyed by
 * Key id must name real Keys. Both documents should already have passed
 * {@link validate}. Every issue points into the Keymap, so each has
 * `document: "keymap"`. On success the Keymap comes back normalised, with
 * every Layer's Bindings as a list in key order, each carrying the Role it
 * ends up with: its own `role`, else the one a {@link Role.match} gives it.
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
          `The base Layer has nothing below it to fall through to, but it leaves ${count(missing.length, "Key")} out: ${missing.join(", ")}. Give each a Binding, or { "none": true }.`,
        );
      }
    }
  });
  if (issues.failed) return { ok: false, issues: issues.list };

  const roles = keymap.roles ?? [];
  return {
    ok: true,
    value: {
      ...keymap,
      roles,
      layers: keymap.layers.map((layer) => ({
        ...layer,
        bindings: (Array.isArray(layer.bindings)
          ? layer.bindings
          : inKeyOrder(layout, layer.bindings)
        ).map((binding) => normalise(binding, roles)),
      })),
    },
    issues: issues.list,
  };
}

/** Keyed Bindings as a list in key order, with every Key they leave out transparent. */
function inKeyOrder(layout: Layout, bindings: Record<string, BindingInput>): BindingInput[] {
  return layout.keys.map((key) => bindingFor(key, bindings) ?? null);
}

/** The Binding a keyed Layer gives a Key, or undefined when it leaves the Key out. */
function bindingFor(key: Key, bindings: Record<string, BindingInput>): BindingInput | undefined {
  return key.id !== undefined && Object.hasOwn(bindings, key.id) ? bindings[key.id] : undefined;
}

function normalise(binding: BindingInput, roles: readonly Role[]): Binding {
  if (binding === null) return { transparent: true };
  const written = typeof binding === "string" ? { tap: binding } : binding;
  if ("none" in written) return written;
  const role = written.role ?? matchedRole(written, roles);
  return role === undefined ? written : { ...written, role };
}
