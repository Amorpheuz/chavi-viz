// The Bindings stage: the keycodes a saved keymap holds at each Key's matrix
// position, to the Bindings that show them, through a keycode table.
import { isFields } from "../fields.ts";
import { count, Issues, type Issue, type IssueCode } from "../issues.ts";
import type { LayerMode, NoneBinding, TapHoldBinding } from "../types.ts";
import type { KeycodeTable, KeyLabel, Labels } from "./keycodes.ts";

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
 * One of Vial's tap dances, as a saved keymap holds it: the keycode each
 * slot sends.
 */
export interface TapDance {
  tap: unknown;
  hold: unknown;
  doubleTap: unknown;
  tapHold: unknown;
}

/** The names the Bindings stage reads beside the firmware's table. */
export interface KeycodeNames {
  /** Custom keycodes, `CUSTOM(n)` or `USERnn`, by n: the definition's names for them. */
  custom?: readonly (KeyLabel | undefined)[] | undefined;
  /** The owner's Labels by source spelling, read before the table. */
  labels?: Labels | undefined;
  /** Vial's tap dances, `TD(n)` by n; one the saved keymap lacks is undefined. */
  tapDances?: readonly (TapDance | undefined)[] | undefined;
}

/**
 * Each Layer's Bindings, one per Key in the order given, from the keycode
 * at the Key's matrix position. A code the table names becomes a tap with
 * its Label; a Layer key becomes a Layer action; a layer-tap, a mod-tap or
 * a Space Cadet Shift becomes a tap and a hold; a modified key reads as its
 * modifiers and the key, `Ctrl+A`; a macro reads `Mn`; `ANY(x)` reads as
 * `x` does. Every such Binding keeps its code. The owner's `labels` are
 * read first: one for a keycode reaches it inside any code, and one for a
 * whole code replaces what its tap shows, but neither changes what a
 * Binding does, so a Layer action still reads as its Layer. Transparent on
 * the base Layer, with nothing below it, does nothing. A code that can't
 * be read, or that names a Layer the keymap doesn't have, shows as written
 * with an `unknown-keycode` warning; what else is lost is warned about too.
 */
export function readBindings(
  keys: readonly { row: number; col: number }[],
  layers: readonly SourceLayer[],
  table: KeycodeTable,
  { custom = [], labels = {}, tapDances = [] }: KeycodeNames = {},
): { layers: ImportedBinding[][]; issues: Issue[] } {
  const issues = new Issues();
  const own: Lookup = (spelling) => ownLabel(labels, spelling);
  const read = layers.map(({ codes }, place) =>
    keys.map(({ row, col }) => {
      const source = codes[row]?.[col];
      if (source === undefined) return { none: true } as const;
      const at = { place, layerCount: layers.length, table, own, custom, tapDances };
      const reading = translate(source.code, at);
      if ("unknown" in reading) {
        const code = String(source.code);
        issues.warning("unknown-keycode", source.path, reading.unknown);
        return { tap: code, code };
      }
      for (const { code, message } of reading.lost ?? []) {
        issues.warning(code, source.path, message);
      }
      return reading.binding;
    }),
  );
  return { layers: read, issues: issues.list };
}

/** Finds a keycode's Label by its spelling. */
export type Lookup = (spelling: string) => KeyLabel | undefined;

/** The owner's Label for a spelling, when `labels` gives one that can be read. */
export function ownLabel(labels: Labels, spelling: string): KeyLabel | undefined {
  return Object.hasOwn(labels, spelling) ? readLabel(labels[spelling]) : undefined;
}

/** A Label as an owner writes one, text or `{ label, name? }`, or undefined when it isn't one. */
export function readLabel(label: unknown): KeyLabel | undefined {
  if (typeof label === "string") return { label };
  if (!isFields(label) || typeof label.label !== "string") return undefined;
  if (label.name === undefined) return { label: label.label };
  return typeof label.name === "string" ? { label: label.label, name: label.name } : undefined;
}

/**
 * Where a keycode is read: its Layer's place, how many Layers there are,
 * the firmware's table, the owner's Labels, the custom keycodes' names, and
 * the tap dances.
 */
export interface Context {
  place: number;
  layerCount: number;
  table: KeycodeTable;
  own: Lookup;
  custom: readonly (KeyLabel | undefined)[];
  tapDances?: readonly (TapDance | undefined)[];
}

/** Something a Binding can't show, warned about with its issue code. */
export interface Lost {
  code: IssueCode;
  message: string;
}

/**
 * A keycode read: its Binding, with what was lost when something was, or
 * why it can't be read at all.
 */
export type Reading = { binding: ImportedBinding; lost?: Lost[] } | { unknown: string };

/**
 * The Binding for a code, or why it can't be read. The owner's Label for
 * the whole code replaces what its tap shows, and a code it names is no
 * longer unknown.
 */
export function translate(code: unknown, at: Context): Reading {
  const reading = readCode(code, at);
  const own = typeof code === "string" ? at.own(code) : undefined;
  if (own === undefined) return reading;
  const shown = { tap: own.label, ...spoken(own) };
  if ("unknown" in reading) return { binding: { ...shown, code: code as string } };
  const { binding } = reading;
  if (binding === null || "none" in binding || typeof binding.tap !== "string") return reading;
  const { tap: _tap, name: _name, ...rest } = binding;
  return { ...reading, binding: { ...shown, ...rest } };
}

/** The Binding for a code as the table and the owner's Labels for its keycodes read it. */
function readCode(code: unknown, at: Context): Reading {
  const lookup: Lookup = (spelling) => at.own(spelling) ?? at.table.get(spelling);
  const unknown = {
    unknown: `chavi-viz can't name the keycode ${JSON.stringify(code)}, so the Key shows it as written.`,
  };
  if (typeof code !== "string") return unknown;
  if (transparent.has(code)) return { binding: at.place === 0 ? { none: true } : null };
  if (none.has(code)) return { binding: { none: true } };
  /** A tap of a Label, remembering the code. */
  const tap = (label: KeyLabel): Reading => ({
    binding: { tap: label.label, ...spoken(label), code },
  });
  /** A custom keycode, by the definition's name for it. */
  const custom = (n: number): Reading => {
    const named = at.custom[n];
    if (named !== undefined) return tap(named);
    return {
      unknown: `The definition names no custom keycode ${n}, so the Key shows ${code} as written.`,
    };
  };

  // The owner's Label for the whole code is translate's to apply.
  const named = at.table.get(code);
  if (named !== undefined) return tap(named);
  // A macro as Vial spells it, `Mn`, or as QMK does, `QK_MACRO_n` or
  // `MC_n`, of which QMK defines 0 to 31.
  const macro = code.match(/^(?:M(\d+)|(?:QK_MACRO_|MC_)([12]?\d|3[01]))$/);
  if (macro !== null) return tap({ label: `M${Number(macro[1] ?? macro[2])}` });
  const user = code.match(/^USER(\d+)$/);
  if (user !== null) return custom(Number(user[1]));

  // A Space Cadet key reads as the mod-tap it acts as, keeping its own code.
  const call = readCall(spaceCadet.get(code) ?? code);
  if (call === undefined) return unknown;
  const { fn, args } = call;
  /** The Layer a Layer key's argument names, or why it can't be read. */
  const layer = (arg: string): { layer: string } | { unknown: string } => {
    // A keymap.c's name for a Layer, which `qmk c2json` keeps.
    if (/^[A-Za-z_]\w*$/.test(arg)) {
      return {
        unknown: `${JSON.stringify(code)} names its Layer ${arg}, and the file doesn't say which Layer that is, so the Key shows it as written. Give the Layer's number in its place.`,
      };
    }
    if (!/^\d+$/.test(arg)) return unknown;
    return Number(arg) < at.layerCount
      ? { layer: layerId(Number(arg)) }
      : {
          unknown: `${JSON.stringify(code)} names a Layer the saved keymap doesn't have, as it has ${count(at.layerCount, "Layer")}, so the Key shows it as written.`,
        };
  };
  const number = args.length === 1 && /^\d+$/.test(args[0]!) ? Number(args[0]) : undefined;

  // QMK Configurator wraps a code it has no button for as `ANY(x)`, which
  // reads as `x` does, the owner's Label for `x` included, and keeps the
  // whole text as its code. Wrappers inside it are taken off in a loop, up
  // to a few deep, so no nesting overflows the stack or takes long to read.
  if (fn === "ANY") {
    let inner = args;
    let wrapped = readCall(inner[0] ?? "");
    for (let depth = 1; wrapped?.fn === "ANY"; depth++) {
      if (depth === maxAnyDepth) return unknown;
      inner = wrapped.args;
      wrapped = readCall(inner[0] ?? "");
    }
    if (inner.length !== 1) return unknown;
    const reading = translate(inner[0], at);
    if ("unknown" in reading) return unknown;
    const { binding } = reading;
    if (binding === null || "none" in binding) return reading;
    return { ...reading, binding: { ...binding, code } };
  }

  if (fn === "MACRO" && number !== undefined) return tap({ label: `M${number}` });
  if (fn === "TD" && number !== undefined) return tapDance(code, number, at);
  if (fn === "CUSTOM" && number !== undefined) return custom(number);
  // `DF(n)` sets the default Layer until the board loses power; `PDF(n)` saves it.
  if ((fn === "DF" || fn === "PDF") && number !== undefined) {
    const sets = fn === "DF" ? "sets the default Layer" : "sets and saves the default Layer";
    return {
      binding: { tap: `${fn} ${number}`, code },
      lost: [
        {
          code: "default-layer-unsupported",
          message: `${code} ${sets}, which chavi-viz can't show, so the Key reads ${fn} ${number}.`,
        },
      ],
    };
  }
  if (args.length === 1 && fn in layerKeys) {
    const target = layer(args[0]!);
    if ("unknown" in target) return target;
    const mode = layerKeys[fn]!;
    if (mode === "hold") return { binding: { hold: target, code } };
    if (mode === "tap-toggle")
      return { binding: { tap: { ...target, mode: "toggle" }, hold: target, code } };
    return { binding: { tap: { ...target, mode }, code } };
  }
  if (fn === "LM" && args.length === 2) {
    const target = layer(args[0]!);
    if ("unknown" in target) return target;
    if (readMask(args[1]!) === undefined) return unknown;
    return {
      binding: { hold: target, code },
      lost: [
        {
          code: "layer-mod-dropped",
          message: `${code} holds a Layer with a modifier on, and chavi-viz shows only the Layer.`,
        },
      ],
    };
  }
  if (fn === "OSM" && args.length === 1) {
    const mask = readMask(args[0]!);
    return mask === undefined ? unknown : tap(modifierLabel(mask, lookup));
  }
  if (fn in modifierKeys) {
    const key = modified(code, lookup);
    return key === undefined ? unknown : tap(key);
  }

  // A tap and a hold: a layer-tap or a mod-tap, in QMK's long or short
  // form, or a layer-tap as Vial spells it, its Layer in the name: `LT1(kc)`.
  const vialLayerTap = fn.match(/^LT(\d+)$/);
  const short = fn in modTaps || vialLayerTap !== null;
  if (args.length !== (short ? 1 : 2)) return unknown;
  const [holdArg, tapArg] = short ? [vialLayerTap?.[1], args[0]] : args;
  const tapped = lookup(tapArg!);
  if (tapped === undefined) return unknown;
  const shown = { tap: tapped.label, ...spoken(tapped) };
  if (fn === "LT" || vialLayerTap !== null) {
    const target = layer(holdArg!);
    return "unknown" in target ? target : { binding: { ...shown, hold: target, code } };
  }
  const mask = fn === "MT" ? readMask(holdArg!) : modTaps[fn];
  if (mask === undefined) return unknown;
  return { binding: { ...shown, hold: modifierLabel(mask, lookup).label, code } };
}

/**
 * A Vial tap dance, `TD(n)`: its tap slot as the tap and its hold slot as
 * the hold, each read as a code on its own would be. A double tap or a tap
 * and hold, or a hold slot that does more than hold, is left out with a
 * `tap-dance-partial` warning; with no tap or hold left, the Key shows the
 * code. A tap dance with no slot set does nothing.
 */
function tapDance(code: string, n: number, at: Context): Reading {
  const entry = at.tapDances?.[n];
  if (entry === undefined) {
    return {
      unknown: `The saved keymap has no tap dance ${n}, so the Key shows ${code} as written.`,
    };
  }
  // A tap dance in a slot is never read, so one can't reach itself.
  const inner = { ...at, tapDances: [] };
  const lost: Lost[] = [];
  const partial = (what: string) =>
    lost.push({
      code: "tap-dance-partial",
      message: `${code} ${what}, which chavi-viz doesn't show.`,
    });
  /** A slot's Binding, undefined when unset, or why it can't be read. */
  const slot = (
    name: string,
    slotCode: unknown,
  ): TapHoldBinding | undefined | { unknown: string } => {
    if (!sends(slotCode)) return undefined;
    const reading = translate(slotCode, inner);
    if ("unknown" in reading) {
      return {
        unknown: `${code}'s ${name} slot holds ${JSON.stringify(slotCode)}, which chavi-viz can't name, so the Key shows ${code} as written.`,
      };
    }
    lost.push(...(reading.lost ?? []));
    const { binding } = reading;
    return binding === null || "none" in binding ? undefined : binding;
  };

  const tapped = slot("tap", entry.tap);
  if (tapped !== undefined && "unknown" in tapped) return tapped;
  const held = slot("hold", entry.hold);
  if (held !== undefined && "unknown" in held) return held;
  const binding: TapHoldBinding = {};
  if (tapped?.tap !== undefined) {
    binding.tap = tapped.tap;
    if (tapped.name !== undefined) binding.name = tapped.name;
  }
  if (tapped?.hold !== undefined) partial("holds something on its tap slot");
  if (held !== undefined) {
    if (held.tap === undefined && held.hold !== undefined) binding.hold = held.hold;
    else if (typeof held.tap === "string" && held.hold === undefined) binding.hold = held.tap;
    else partial("does more than hold on a hold");
  }
  if (sends(entry.doubleTap) || sends(entry.tapHold)) {
    partial("also does something on a double tap or a tap and hold");
  }
  if (binding.tap === undefined && binding.hold === undefined) {
    const set = [entry.tap, entry.hold, entry.doubleTap, entry.tapHold].some(sends);
    if (!set) return { binding: { none: true } };
    binding.tap = code;
  }
  return { binding: { ...binding, code }, lost };
}

/** Whether a saved slot sends a keycode: set, and to neither none nor transparent. */
export const sends = (code: unknown): boolean =>
  typeof code === "string" && code !== "" && !none.has(code) && !transparent.has(code);

const spoken = ({ name }: { name?: string }): { name?: string } =>
  name === undefined ? {} : { name };

/** A call such as `LT(1,KC_SPC)`: its function and its arguments, split at the top level. */
function readCall(code: string): { fn: string; args: string[] } | undefined {
  const call = code.match(/^([A-Z][A-Z0-9_]*)\((.*)\)$/s);
  if (call === null) return undefined;
  const inside = call[2]!;
  const args: string[] = [];
  let depth = 0;
  let start = 0;
  // By index, slicing each argument once, so a long code is read in one pass.
  for (let i = 0; i < inside.length; i++) {
    const char = inside[i];
    if (char === "(") depth++;
    if (char === ")") depth--;
    if (depth < 0) return undefined;
    if (char === "," && depth === 0) {
      args.push(inside.slice(start, i).trim());
      start = i + 1;
    }
  }
  args.push(inside.slice(start).trim());
  return depth === 0 ? { fn: call[1]!, args } : undefined;
}

/**
 * A modified key such as `LCTL(LSFT(KC_A))`, as its modifiers and the key
 * joined by `+`, or undefined when either can't be read. QMK has 8
 * modifiers, so a key wrapped more than 8 deep isn't read, and no nesting
 * takes long to read.
 */
function modified(code: string, lookup: Lookup): KeyLabel | undefined {
  let mask = 0;
  let inner = code;
  let depth = 0;
  for (let call = readCall(inner); call !== undefined; call = readCall(inner)) {
    if (++depth > maxModifierDepth) return undefined;
    const bits = modifierKeys[call.fn];
    if (bits === undefined || call.args.length !== 1) return undefined;
    mask |= bits;
    inner = call.args[0]!;
  }
  const key = lookup(inner);
  return key === undefined ? undefined : joined([...modifierLabels(mask, lookup), key]);
}

/** Labels joined by `+`, with a spoken name when any of them has one. */
function joined(labels: readonly KeyLabel[]): KeyLabel {
  const label = labels.map(({ label }) => label).join("+");
  if (labels.every(({ name }) => name === undefined)) return { label };
  return { label, name: labels.map(({ label, name }) => name ?? label).join("+") };
}

/** How many modifier wrappers deep a key is read, one per modifier; one deeper shows as written. */
const maxModifierDepth = 8;

/** How many `ANY(` wrappers deep a code is read; one deeper shows as written. */
const maxAnyDepth = 8;

const transparent = new Set(["KC_TRNS", "KC_TRANSPARENT", "_______"]);
const none = new Set(["KC_NO", "XXXXXXX"]);

/** QMK's Layer keys, by how each reaches its Layer. `TT` toggles on a tap and holds on a hold. */
const layerKeys: Record<string, LayerMode | "hold" | "tap-toggle"> = {
  MO: "hold",
  TG: "toggle",
  TO: "to",
  OSL: "oneshot",
  TT: "tap-toggle",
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

/**
 * A mask such as `MOD_LCTL | MOD_LSFT`, its names ORed, or undefined when
 * any name isn't one. VIA names a right-hand modifier by its own name and
 * its left twin's, and the OR reads that as the right-hand one.
 */
function readMask(masks: string): number | undefined {
  let mask = 0;
  for (const name of masks.split("|").map((part) => part.trim())) {
    const bits = modMasks[name];
    if (bits === undefined) return undefined;
    mask |= bits;
  }
  return mask;
}

/** Each modifier's keycode, in the order a Label lists them: Ctrl, Shift, Alt, GUI. */
const modifierCodes = {
  left: ["KC_LCTL", "KC_LSFT", "KC_LALT", "KC_LGUI"],
  right: ["KC_RCTL", "KC_RSFT", "KC_RALT", "KC_RGUI"],
};
const modifierWords = ["Ctrl", "Shift", "Alt", "GUI"];

/** The Label of each modifier in a mask, as its keycode reads, so the owner's labels reach it. */
function modifierLabels(mask: number, lookup: Lookup): KeyLabel[] {
  const codes = mask & 0x10 ? modifierCodes.right : modifierCodes.left;
  return codes.flatMap((code, bit) =>
    mask & (1 << bit) ? [lookup(code) ?? { label: modifierWords[bit]! }] : [],
  );
}

/** The Label of a mask's modifiers together, as `Ctrl+Shift`. */
const modifierLabel = (mask: number, lookup: Lookup): KeyLabel =>
  joined(modifierLabels(mask, lookup));

/**
 * QMK's names for modifiers, each a mask from its letters: C, S, A and G
 * for Ctrl, Shift, Alt and GUI, with a leading R for the right hand.
 */
const masksByName = (names: string): Record<string, number> =>
  Object.fromEntries(
    names.split(" ").map((entry) => {
      const [name, letters] = entry.split("=") as [string, string];
      const right = letters.startsWith("R") ? 0x10 : 0;
      const bits = ["C", "S", "A", "G"].reduce(
        (mask, letter, bit) => (letters.includes(letter, right ? 1 : 0) ? mask | (1 << bit) : mask),
        0,
      );
      return [name, bits | right];
    }),
  );

/** QMK's modified keys, such as `LCTL(kc)` and `MEH(kc)`, by the modifiers each adds. */
const modifierKeys = masksByName(
  "LCTL=C C=C LSFT=S S=S LALT=A A=A LOPT=A LGUI=G G=G LCMD=G LWIN=G " +
    "RCTL=RC RSFT=RS RALT=RA ROPT=RA ALGR=RA RGUI=RG RCMD=RG RWIN=RG " +
    "LCS=CS C_S=CS LCA=CA LCG=CG LSA=SA LSG=SG SGUI=SG SCMD=SG SWIN=SG LAG=AG " +
    "LCSG=CSG LCAG=CAG LSAG=SAG MEH=CSA HYPR=CSAG " +
    "RCS=RCS RCA=RCA RCG=RCG RSA=RSA RSG=RSG RAG=RAG RCSG=RCSG RCAG=RCAG RSAG=RSAG",
);

/**
 * QMK's Space Cadet Shift keys, by every spelling, and the mod-tap each acts
 * as: a parenthesis on a tap, Shift on a hold.
 */
const spaceCadet: ReadonlyMap<string, string> = new Map(
  (
    [
      ["SC_LSPO KC_LSPO QK_SPACE_CADET_LEFT_SHIFT_PARENTHESIS_OPEN", "LSFT_T(KC_LPRN)"],
      ["SC_RSPC KC_RSPC QK_SPACE_CADET_RIGHT_SHIFT_PARENTHESIS_CLOSE", "RSFT_T(KC_RPRN)"],
    ] as const
  ).flatMap(([spellings, modTap]) => spellings.split(" ").map((spelling) => [spelling, modTap])),
);

/** QMK's short mod-taps, such as `LCTL_T(kc)`, by the modifiers each holds. */
const modTaps = masksByName(
  "LCTL_T=C CTL_T=C LSFT_T=S SFT_T=S LALT_T=A ALT_T=A LOPT_T=A OPT_T=A " +
    "LGUI_T=G GUI_T=G LCMD_T=G CMD_T=G LWIN_T=G WIN_T=G " +
    "RCTL_T=RC RSFT_T=RS RALT_T=RA ROPT_T=RA ALGR_T=RA RGUI_T=RG RCMD_T=RG RWIN_T=RG " +
    "C_S_T=CS LCS_T=CS LCA_T=CA LSA_T=SA LSG_T=SG SGUI_T=SG SCMD_T=SG SWIN_T=SG LAG_T=AG " +
    "LCG_T=CG LCAG_T=CAG LSAG_T=SAG MEH_T=CSA HYPR_T=CSAG ALL_T=CSAG " +
    "RCS_T=RCS RCG_T=RCG RSA_T=RSA RSG_T=RSG RAG_T=RAG RCAG_T=RCAG",
);
