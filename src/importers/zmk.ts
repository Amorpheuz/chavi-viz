// ZMK keymap editors write a keymap.json with QMK's field names, but their
// bindings are ZMK's, as `&kp A`. Both the QMK Importer and the command line
// tell such a file apart before reading it as QMK's.
import { isFields } from "../fields.ts";

/**
 * The first ZMK binding in a keymap.json's `layers`, with a JSON Pointer to
 * it within the keymap: text starting with `&`, or an object whose `value`
 * does, as ZMK editors write them. Undefined when there is none, which no
 * QMK keycode starts with.
 */
export function zmkBinding(keymap: unknown): { path: string; binding: string } | undefined {
  if (!isFields(keymap) || !Array.isArray(keymap.layers)) return undefined;
  for (const [place, layer] of keymap.layers.entries()) {
    if (!Array.isArray(layer)) continue;
    for (const [k, code] of layer.entries()) {
      const binding = isFields(code) ? code.value : code;
      if (typeof binding === "string" && binding.startsWith("&")) {
        return { path: `/layers/${place}/${k}`, binding };
      }
    }
  }
  return undefined;
}

/** Why a ZMK keymap.json isn't read, naming the binding that shows it is ZMK's. */
export const zmkReason = (binding: string): string =>
  `${JSON.stringify(binding)} is a ZMK binding. chavi-viz imports QMK keymaps, not ZMK ones.`;
