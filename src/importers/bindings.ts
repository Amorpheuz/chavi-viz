// The Bindings stage: the keycodes a saved keymap holds at each Key's matrix
// position, to the Bindings that show them, through a keycode table.
import { Issues, type Issue } from "../issues.ts";
import type { LayerMode, NoneBinding, TapHoldBinding } from "../types.ts";
import type { KeycodeTable } from "./keycodes.ts";

/** One keycode as a saved keymap holds it, and a JSON Pointer to it. */
export interface SourceCode {
  code: unknown;
  path: string;
}

/** One Layer of a saved keymap: its keycodes by matrix row, then column. */
export interface SourceLayer {
  codes: readonly (readonly SourceCode[])[];
}

/** What an Importer writes for one Key on one Layer: `null` is transparent. */
export type ImportedBinding = TapHoldBinding | NoneBinding | null;

/** The id an Importer gives the Layer at a place in the saved keymap. */
export const layerId = (place: number): string => `layer-${place}`;

/**
 * Each Layer's Bindings, one per Key in the order given, from the keycode
 * at the Key's matrix position. A code the table names becomes a tap with
 * its Label; a Layer key becomes a Layer action; a layer-tap or mod-tap
 * becomes a tap and a hold. Every such Binding keeps its code. Transparent
 * on the base Layer, with nothing below it, does nothing. A code that can't
 * be read, or that names a Layer the keymap doesn't have, shows as written
 * with an `unknown-keycode` warning.
 */
export function readBindings(
  keys: readonly { row: number; col: number }[],
  layers: readonly SourceLayer[],
  table: KeycodeTable,
): { layers: ImportedBinding[][]; issues: Issue[] } {
  const issues = new Issues();
  const read = layers.map(({ codes }, place) =>
    keys.map(({ row, col }) => {
      const source = codes[row]?.[col];
      if (source === undefined) return { none: true } as const;
      const translated = translate(source.code, place, layers.length, table);
      if (typeof translated === "string") {
        const code = String(source.code);
        issues.warning("unknown-keycode", source.path, translated);
        return { tap: code, code };
      }
      return translated;
    }),
  );
  return { layers: read, issues: issues.list };
}

/** The Binding for a code, or why it can't be read. */
function translate(
  code: unknown,
  place: number,
  layerCount: number,
  table: KeycodeTable,
): ImportedBinding | string {
  const unknown = `chavi-viz can't name the keycode ${JSON.stringify(code)}, so the Key shows it as written.`;
  if (typeof code !== "string") return unknown;
  if (transparent.has(code)) return place === 0 ? { none: true } : null;
  if (none.has(code)) return { none: true };
  const named = table.get(code);
  if (named !== undefined) return { tap: named.label, ...spoken(named), code };

  const call = code.match(/^([A-Z]+)\((.*)\)$/s);
  if (call === null) return unknown;
  const [, fn, list] = call;
  const args = list!.split(",").map((arg) => arg.trim());
  const layer = (arg: string | undefined): string | undefined => {
    if (arg === undefined || !/^\d+$/.test(arg)) return undefined;
    return Number(arg) < layerCount ? layerId(Number(arg)) : undefined;
  };
  const missingLayer = `${JSON.stringify(code)} names a Layer the saved keymap doesn't have, as it has ${layerCount}, so the Key shows it as written.`;

  if (args.length === 1 && fn! in layerKeys) {
    if (!/^\d+$/.test(args[0]!)) return unknown;
    const target = layer(args[0]);
    if (target === undefined) return missingLayer;
    const mode = layerKeys[fn!];
    return mode === "hold"
      ? { hold: { layer: target }, code }
      : { tap: { layer: target, mode: mode! }, code };
  }
  if (args.length !== 2) return unknown;
  const tapped = table.get(args[1]!);
  if (tapped === undefined) return unknown;
  const tap = { tap: tapped.label, ...spoken(tapped) };
  if (fn === "LT") {
    if (!/^\d+$/.test(args[0]!)) return unknown;
    const target = layer(args[0]);
    if (target === undefined) return missingLayer;
    return { ...tap, hold: { layer: target }, code };
  }
  if (fn === "MT") {
    const hold = modifiers(args[0]!);
    return hold === undefined ? unknown : { ...tap, hold, code };
  }
  return unknown;
}

const spoken = ({ name }: { name?: string }): { name?: string } =>
  name === undefined ? {} : { name };

const transparent = new Set(["KC_TRNS", "KC_TRANSPARENT", "_______"]);
const none = new Set(["KC_NO", "XXXXXXX"]);

/** QMK's Layer keys, by how each reaches its Layer. */
const layerKeys: Record<string, LayerMode | "hold"> = {
  MO: "hold",
  TG: "toggle",
  TO: "to",
  OSL: "oneshot",
};

/**
 * QMK's modifier masks. A right-hand modifier is its left-hand one's bit
 * with 0x10 set; both read alike.
 */
const modMasks: Record<string, number> = {
  MOD_LCTL: 0x01,
  MOD_LSFT: 0x02,
  MOD_LALT: 0x04,
  MOD_LGUI: 0x08,
  MOD_RCTL: 0x11,
  MOD_RSFT: 0x12,
  MOD_RALT: 0x14,
  MOD_RGUI: 0x18,
  MOD_MEH: 0x07,
  MOD_HYPR: 0x0f,
};

/** The Label of a mask such as `MOD_LCTL | MOD_LSFT`: each modifier in a fixed order, joined by `+`. */
function modifiers(masks: string): string | undefined {
  let mask = 0;
  for (const name of masks.split("|").map((part) => part.trim())) {
    const bits = modMasks[name];
    if (bits === undefined) return undefined;
    mask |= bits;
  }
  const names = (["Ctrl", "Shift", "Alt", "GUI"] as const).filter((_, bit) => mask & (1 << bit));
  return names.join("+");
}
