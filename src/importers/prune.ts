// The Prune stage: leaves out the Layers a saved keymap holds only because
// the firmware has room for them.
import type { ImportedBinding } from "./bindings.ts";

/** A Layer as an Importer builds it: an id and one Binding per Key. */
export interface ImportedLayer {
  id: string;
  bindings: ImportedBinding[];
}

/**
 * The Layers, less every one that is all transparent and that no Layer
 * action reaches. Such a Layer changes nothing and can't be turned on, so
 * it is dropped silently.
 */
export function prune<L extends ImportedLayer>(layers: readonly L[]): L[] {
  const reached = new Set(
    layers.flatMap(({ bindings }) =>
      bindings.flatMap((binding) => {
        if (binding === null || "none" in binding) return [];
        return [binding.tap, binding.hold].flatMap((part) =>
          typeof part === "object" ? [part.layer] : [],
        );
      }),
    ),
  );
  return layers.filter(
    ({ id, bindings }) => reached.has(id) || bindings.some((binding) => binding !== null),
  );
}
