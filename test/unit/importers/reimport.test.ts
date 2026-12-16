// Re-importing over an earlier import the owner edited by hand: what the
// firmware hasn't changed keeps the owner's edits, and what it has wins,
// with a warning.
import { describe, expect, test } from "vite-plus/test";

import { importVial } from "../../../src/importers/vial.ts";
import { mergeWith } from "../../../src/importers/merge.ts";
import { merge } from "../../../src/importers/shared.ts";
import { importVia } from "../../../src/importers/via.ts";
import hiroSaved from "../../fixtures/saved/mnk65.layout.json" with { type: "json" };
import hiro from "../../fixtures/via/mnk65.json" with { type: "json" };
import kohakuSaved from "../../fixtures/saved/kohaku_solder_rgb.layout.json" with { type: "json" };
import kohaku from "../../fixtures/via/kohaku_solder_rgb.json" with { type: "json" };
import kyria from "../../fixtures/via/kyria.json" with { type: "json" };
import lily58 from "../../fixtures/via/lily58.json" with { type: "json" };
import lunakey from "../../fixtures/via/lunakey-mini.json" with { type: "json" };
import lumberjack from "../../fixtures/vial/lumberjack.json" with { type: "json" };
import lumberjackSavedText from "../../fixtures/saved/lumberjack.vil?raw";
import { withVersion0 } from "../../steps.ts";
import type { Fields } from "../../../src/fields.ts";
import { numberHalf, readLines } from "../../../src/lines.ts";
import { validate } from "../../../src/validate.ts";
import type {
  BindingInput,
  KeyInput,
  KeymapInput,
  Layout,
  LayoutInput,
} from "../../../src/types.ts";

/** Each issue as its severity, code, document and path. */
const found = (result: {
  issues: { severity: string; code: string; document?: string; path: string }[];
}) => result.issues.map(({ severity, code, document, path }) => [severity, code, document, path]);

/** A three-Key board whose first saved Layer reaches the second and third. */
const definition = {
  name: "Trio",
  matrix: { rows: 1, cols: 3 },
  layouts: { keymap: [["0,0", "0,1", "0,2"]] },
};
const saved = {
  layers: [
    ["KC_A", "MO(1)", "TG(2)"],
    ["KC_1", "KC_TRNS", "KC_2"],
    ["KC_UP", "KC_DOWN", "KC_TRNS"],
  ],
};

/** Imports the board, failing the test if it doesn't import. */
function imported(keymap: unknown = saved, options: Parameters<typeof importVia>[1] = {}) {
  const result = importVia({ definition, keymap }, options);
  if (!result.ok) throw new Error(`import failed: ${JSON.stringify(result.issues)}`);
  return result;
}

/** The ids the owner gave the three Layers, by the ids the import gave them. */
const layerIds: Record<string, string> = { "layer-0": "base", "layer-1": "num", "layer-2": "nav" };

/** A Binding with its Layer actions pointed at the owner's Layer ids, as renaming a Layer by hand does. */
function renamed(binding: BindingInput, ids: Record<string, string> = layerIds): BindingInput {
  if (binding === null || typeof binding !== "object" || "none" in binding) return binding;
  const { tap, hold } = binding;
  return {
    ...binding,
    ...(typeof tap === "object" ? { tap: { ...tap, layer: ids[tap.layer]! } } : {}),
    ...(typeof hold === "object" ? { hold: { layer: ids[hold.layer]! } } : {}),
  };
}

/** The first import, with the owner's hand edits: ids, names, Roles. */
function handEdited(): { layout: LayoutInput; keymap: KeymapInput } {
  const { layout, keymap } = imported();
  return {
    layout: {
      ...layout,
      id: "my-trio",
      keys: layout.keys.map((key, place) => ({ ...key, id: ["a", "fn", "nav"][place]! })),
    },
    keymap: {
      ...keymap,
      id: "my-trio-main",
      name: "Main",
      layout: "my-trio",
      roles: [{ id: "layer", label: "Layer keys" }],
      layers: keymap.layers.map((layer, place) => ({
        id: layerIds[layer.id]!,
        name: ["Base", "Numbers", "Navigation"][place]!,
        bindings: (layer.bindings as BindingInput[]).map((binding) => renamed(binding)),
      })),
    },
  };
}

describe("previous carries forward what the owner named", () => {
  test("the Keymap's id, name and Roles, its Layers' ids and names, and the Layout's ids", () => {
    const result = imported(saved, { previous: handEdited() });
    expect(found(result)).toEqual([]);
    expect(result.layout.id).toBe("my-trio");
    expect(result.layout.keys.map(({ id }) => id)).toEqual(["a", "fn", "nav"]);
    expect(result.keymap).toMatchObject({
      id: "my-trio-main",
      name: "Main",
      layout: "my-trio",
      roles: [{ id: "layer", label: "Layer keys" }],
    });
    expect(result.keymap.layers.map(({ id, name }) => [id, name])).toEqual([
      ["base", "Base"],
      ["num", "Numbers"],
      ["nav", "Navigation"],
    ]);
  });
});

describe("a Binding the owner edited", () => {
  /** The hand-edited import, with Bindings on the base Layer edited too. */
  function withBase(bindings: KeymapInput["layers"][number]["bindings"]) {
    const previous = handEdited();
    const [base, ...rest] = previous.keymap.layers;
    return {
      ...previous,
      keymap: { ...previous.keymap, layers: [{ ...base!, bindings }, ...rest] },
    };
  }
  const alpha: BindingInput = { tap: "Alpha", name: "The letter A", role: "layer", code: "KC_A" };
  const num: BindingInput = { tap: "Num", hold: { layer: "num" }, code: "MO(1)" };
  const nav: BindingInput = { tap: { layer: "nav", mode: "toggle" }, role: "layer", code: "TG(2)" };
  const edited = [alpha, num, nav];

  test("survives where its place and code are still the firmware's", () => {
    const result = imported(saved, { previous: withBase(edited) });
    expect(found(result)).toEqual([]);
    expect(result.keymap.layers[0]!.bindings).toEqual(edited);
  });

  test("gives way where the code changed, with binding-replaced", () => {
    const changed = { ...saved, layers: [["KC_B", "MO(1)", "TG(2)"], ...saved.layers.slice(1)] };
    const result = imported(changed, { previous: withBase(edited) });
    expect(found(result)).toEqual([
      ["warning", "binding-replaced", "keymap", "/layers/0/bindings/0"],
    ]);
    expect(result.keymap.layers[0]!.bindings).toEqual([
      { tap: "B", code: "KC_B" },
      ...edited.slice(1),
    ]);
  });

  test("gives way where it has no code, with binding-replaced unless it shows what the firmware's does", () => {
    const result = imported(saved, {
      previous: withBase(["Alpha", { hold: { layer: "num" } }, nav]),
    });
    expect(found(result)).toEqual([
      ["warning", "binding-replaced", "keymap", "/layers/0/bindings/0"],
    ]);
    // The hold written without its code shows what MO(1) does, so it takes its code back unwarned.
    expect(result.keymap.layers[0]!.bindings).toEqual([
      { tap: "A", code: "KC_A" },
      { hold: { layer: "num" }, code: "MO(1)" },
      nav,
    ]);
    // The second Layer's transparent Key was null before and after.
    expect(result.keymap.layers[1]!.bindings).toEqual([
      { tap: "1", code: "KC_1" },
      null,
      { tap: "2", code: "KC_2" },
    ]);
  });

  test("keyed by Key id is placed through the previous Layout", () => {
    const result = imported(saved, {
      previous: withBase({ a: alpha, fn: num, nav }),
    });
    expect(found(result)).toEqual([]);
    expect(result.keymap.layers[0]!.bindings).toEqual(edited);
  });
});

describe("Layers", () => {
  test("a renamed Layer the firmware empties drops out, the others keeping their names", () => {
    // Layer 1 is now all transparent and nothing reaches it, so it isn't imported.
    const emptied = {
      layers: [["KC_A", "KC_B", "TG(2)"], ["KC_TRNS", "KC_TRNS", "KC_TRNS"], saved.layers[2]!],
    };
    const result = imported(emptied, { previous: handEdited() });
    expect(found(result)).toEqual([
      ["warning", "binding-replaced", "keymap", "/layers/0/bindings/1"],
    ]);
    expect(result.keymap.layers.map(({ id, name }) => [id, name])).toEqual([
      ["base", "Base"],
      ["nav", "Navigation"],
    ]);
  });

  test("a kept Binding's Layer action names the Layer its code reaches", () => {
    const previous = handEdited();
    const [base, ...rest] = previous.keymap.layers;
    const bindings = base!.bindings as BindingInput[];
    // The owner pointed TG(2) at the wrong Layer by hand; its code says which it reaches.
    const wrong = { tap: { layer: "num", mode: "toggle" }, role: "layer", code: "TG(2)" } as const;
    const keymap = {
      ...previous.keymap,
      layers: [{ ...base!, bindings: [...bindings.slice(0, 2), wrong] }, ...rest],
    };
    const result = imported(saved, { previous: { ...previous, keymap } });
    expect((result.keymap.layers[0]!.bindings as BindingInput[])[2]).toEqual({
      ...wrong,
      tap: { layer: "nav", mode: "toggle" },
    });
  });
});

describe("ids", () => {
  test("previous ids win over the ones passed as id", () => {
    const ids = { layout: "passed", keymap: "passed-keymap" };
    const result = imported(saved, { id: ids, previous: handEdited() });
    expect([result.layout.id, result.keymap.id, result.keymap.layout]).toEqual([
      "my-trio",
      "my-trio-main",
      "my-trio",
    ]);
  });

  test("a document not given leaves its ids to id, or to the definition's name", () => {
    const { keymap } = handEdited();
    const passed = imported(saved, { id: { layout: "passed" }, previous: { keymap } });
    expect([passed.layout.id, passed.keymap.id, passed.keymap.layout]).toEqual([
      "passed",
      "my-trio-main",
      "passed",
    ]);
    const { layout } = handEdited();
    const named = imported(saved, { previous: { layout } });
    expect([named.layout.id, named.keymap.id, named.keymap.layout]).toEqual([
      "my-trio",
      "trio-keymap",
      "my-trio",
    ]);
  });
});

describe("merge, on documents already imported", () => {
  test("does what importing with previous does", () => {
    const previous = handEdited();
    expect(merge(previous, imported())).toEqual(imported(saved, { previous }));
  });

  test("upgrades previous to the newest version first", () => {
    const { layout, keymap } = handEdited();
    // Version 0 spelled a Key's w as width and a Binding's tap as label.
    const old = {
      layout: { ...layout, version: 0, keys: layout.keys.map((key) => ({ ...key, width: 1 })) },
      keymap: {
        ...keymap,
        version: 0,
        layers: [
          { ...keymap.layers[0]!, bindings: [{ label: "Alpha", code: "KC_A" }, null, null] },
          ...keymap.layers.slice(1),
        ],
      },
    };
    const result = mergeWith(old, imported(), withVersion0);
    if (!result.ok) throw new Error(`merge failed: ${JSON.stringify(result.issues)}`);
    expect(result.layout.keys.map(({ id }) => id)).toEqual(["a", "fn", "nav"]);
    expect(result.keymap.layers[0]!.bindings).toEqual([
      { tap: "Alpha", code: "KC_A" },
      { hold: { layer: "num" }, code: "MO(1)" },
      { tap: { layer: "nav", mode: "toggle" }, code: "TG(2)" },
    ]);
  });

  test("stops with an error under /previous where previous can't be read", () => {
    const { layout, keymap } = handEdited();
    const result = merge({ layout, keymap: { ...keymap, version: 2 } }, imported());
    expect(result.ok).toBe(false);
    expect(found(result)).toEqual([
      ["error", "unsupported-version", undefined, "/previous/keymap/version"],
    ]);
  });
});

describe("re-import Hiro (MNK65) from VIA", () => {
  const first = importVia({ definition: hiro, keymap: hiroSaved });
  if (!first.ok) throw new Error("expected Hiro to import");
  const ids = { "layer-0": "base", "layer-1": "fn", "layer-2": "media" };
  const ctrl = (first.keymap.layers[0]!.bindings as BindingInput[]).findIndex(
    (binding) => (binding as { code?: string } | null)?.code === "KC_LCTL",
  );
  const previous = {
    layout: first.layout,
    keymap: {
      ...first.keymap,
      roles: [{ id: "mod", label: "Modifiers" }],
      layers: first.keymap.layers.map((layer, place) => ({
        id: ids[layer.id as keyof typeof ids],
        name: ["Base", "Function", "Media"][place]!,
        bindings: (layer.bindings as BindingInput[]).map((binding, key) =>
          renamed(
            place === 0 && key === ctrl ? { ...(binding as object), role: "mod" } : binding,
            ids,
          ),
        ),
      })),
    },
  };
  // The owner moves Ctrl to the right one: the same Label, another code.
  const changed = structuredClone(hiroSaved);
  changed.layers[0]![changed.layers[0]!.indexOf("KC_LCTL")] = "KC_RCTL";
  const result = importVia({ definition: hiro, keymap: changed }, { previous });
  if (!result.ok) throw new Error(`re-import failed: ${JSON.stringify(result.issues)}`);

  test("keeps the owner's Layer names", () => {
    expect(result.keymap.layers.map(({ id, name }) => [id, name])).toEqual([
      ["base", "Base"],
      ["fn", "Function"],
      ["media", "Media"],
    ]);
  });

  test("and warns of a changed code, though its Label is the same", () => {
    expect(found(result)).toEqual([
      ["warning", "layout-options-defaulted", undefined, "/definition/layouts/labels"],
      ["warning", "binding-replaced", "keymap", `/layers/0/bindings/${ctrl}`],
    ]);
    expect((result.keymap.layers[0]!.bindings as BindingInput[])[ctrl]).toEqual({
      tap: "Ctrl",
      code: "KC_RCTL",
    });
  });
});

describe("re-import the Kohaku from VIA with a layout option turned on", () => {
  const first = importVia({ definition: kohaku, keymap: kohakuSaved });
  if (!first.ok) throw new Error("expected the Kohaku to import");
  // The owner names every Key and writes their own Label on the Key below Tab.
  const escape = (first.keymap.layers[0]!.bindings as BindingInput[]).findIndex(
    (binding) => (binding as { code?: string } | null)?.code === "MT(MOD_LCTL,KC_ESC)",
  );
  const label = { tap: "Escape", hold: "Control", code: "MT(MOD_LCTL,KC_ESC)" };
  const previous = {
    layout: { ...first.layout, keys: first.layout.keys.map((key, k) => ({ ...key, id: `k${k}` })) },
    keymap: {
      ...first.keymap,
      layers: first.keymap.layers.map((layer, place) =>
        place === 0
          ? { ...layer, bindings: (layer.bindings as BindingInput[]).with(escape, label) }
          : layer,
      ),
    },
  };
  // Split Backspace puts two 1U Keys in place of the 2U one, so every Key
  // after them moves up a place.
  const result = importVia(
    { definition: kohaku, keymap: kohakuSaved },
    { options: { "Split Backspace": true }, previous },
  );
  if (!result.ok) throw new Error(`re-import failed: ${JSON.stringify(result.issues)}`);
  const shape = ({ id: _id, ...key }: KeyInput) => JSON.stringify(key);
  const before = new Map(previous.layout.keys.map((key) => [shape(key), key.id]));
  /** The warning for the Backspace two key units wide, which two Keys replace. */
  const backspaceWarning = [["warning", "key-unmatched", undefined, "/previous/layout/keys/13"]];

  test("keeps each Key's id where its x, y, size and turn are unchanged, and the new Keys have none", () => {
    expect(found(result)).toEqual(backspaceWarning);
    const kept = result.layout.keys.filter((key) => before.has(shape(key)));
    expect(kept).toHaveLength(first.layout.keys.length - 1);
    for (const key of kept) expect(key.id).toBe(before.get(shape(key)));
    expect(result.layout.keys.filter((key) => !before.has(shape(key))).map(({ id }) => id)).toEqual(
      [undefined, undefined],
    );
  });

  test("and the owner's Label stays on the same Key, at its new place", () => {
    const place = result.layout.keys.findIndex(({ id }) => id === `k${escape}`);
    expect(place).toBe(escape + 1);
    expect((result.keymap.layers[0]!.bindings as BindingInput[])[place]).toEqual(label);
  });

  test("and so does a Label in Bindings keyed by Key id", () => {
    const keyed = {
      ...previous.keymap,
      layers: previous.keymap.layers.map((layer) => ({
        ...layer,
        bindings: Object.fromEntries(
          (layer.bindings as BindingInput[]).flatMap((binding, k) =>
            binding === null ? [] : [[`k${k}`, binding]],
          ),
        ),
      })),
    };
    const again = importVia(
      { definition: kohaku, keymap: kohakuSaved },
      { options: { "Split Backspace": true }, previous: { ...previous, keymap: keyed } },
    );
    if (!again.ok) throw new Error(`re-import failed: ${JSON.stringify(again.issues)}`);
    expect(found(again)).toEqual(backspaceWarning);
    expect(again.keymap).toEqual(result.keymap);
  });
});

describe("re-import the Lily58 from VIA split, after importing it in one piece", () => {
  const keymap = {
    layers: [Array.from({ length: lily58.matrix.rows * lily58.matrix.cols }, () => "KC_A")],
  };
  const first = importVia({ definition: lily58, keymap });
  if (!first.ok) throw new Error("expected the Lily58 to import");
  // The owner names every Key and writes a Label on the first.
  const label = { tap: "Alpha", name: "The first Key", code: "KC_A" };
  const previous = {
    layout: { ...first.layout, keys: first.layout.keys.map((key, k) => ({ ...key, id: `k${k}` })) },
    keymap: {
      ...first.keymap,
      layers: first.keymap.layers.map((layer) => ({
        ...layer,
        bindings: (layer.bindings as BindingInput[]).with(0, label),
      })),
    },
  };
  const split = importVia({ definition: lily58, keymap }, { split: true });
  if (!split.ok) throw new Error("expected the Lily58 to import split");
  const result = importVia({ definition: lily58, keymap }, { split: true, previous });
  if (!result.ok) throw new Error(`re-import failed: ${JSON.stringify(result.issues)}`);
  const position = ({ x, y }: KeyInput) => `${x} ${y}`;
  const ids = new Map(previous.layout.keys.map((key) => [position(key), key.id]));

  test("keeps every Key's id and the owner's Label, each on its Key in its new Half", () => {
    // Only what importing it split raises anyway.
    expect(found(result)).toEqual(found(split));
    expect(result.layout.keys.map((key) => key.id)).toEqual(
      split.layout.keys.map((key) => ids.get(position(key))),
    );
    const place = result.layout.keys.findIndex(({ id }) => id === "k0");
    expect((result.keymap.layers[0]!.bindings as BindingInput[])[place]).toEqual(label);
  });

  test("and takes each Half's Lines from the fresh import, a Line belonging to its Half", () => {
    expect(result.layout.keys.map(({ line }) => line)).toEqual(
      split.layout.keys.map(({ line }) => line),
    );
  });
});

describe("a fresh Key matches the previous Key", () => {
  /** A one-row Key of a Half, with an id if it has one. */
  const key = (x: number, half: "left" | "right", id?: string): KeyInput => ({
    x,
    y: 0,
    half,
    ...(id === undefined ? {} : { id }),
  });
  /** A Keymap of one Layer on the Layout `pair`. */
  const keymap = (bindings: KeymapInput["layers"][number]["bindings"]): KeymapInput => ({
    kind: "keymap",
    version: 1,
    id: "pair-keymap",
    name: "Pair",
    layout: "pair",
    layers: [{ id: "base", bindings }],
  });

  test("of its Half with the same shape, wherever either sits in the order", () => {
    // Both Halves have Keys at x 0 and 1. The fresh import lists the right
    // Half first and adds a Key to it.
    const previous = {
      layout: {
        kind: "layout",
        version: 1,
        id: "pair",
        name: "Pair",
        keys: [
          key(0, "left", "l0"),
          key(1, "left", "l1"),
          key(0, "right", "r0"),
          key(1, "right", "r1"),
        ],
      } satisfies LayoutInput,
      keymap: keymap({
        l0: { tap: "Alpha", code: "KC_A" },
        l1: { tap: "Bravo", code: "KC_B" },
        r0: { tap: "Charlie", code: "KC_C" },
        r1: { tap: "Delta", code: "KC_D" },
      }),
    };
    const fresh = {
      layout: {
        ...previous.layout,
        keys: [key(0, "right"), key(1, "right"), key(2, "right"), key(0, "left"), key(1, "left")],
      },
      keymap: keymap(
        ["C", "D", "E", "A", "B"].map((letter) => ({ tap: letter, code: `KC_${letter}` })),
      ),
    };
    const result = merge(previous, fresh);
    if (!result.ok) throw new Error(`merge failed: ${JSON.stringify(result.issues)}`);
    expect(found(result)).toEqual([]);
    expect(result.layout.keys.map(({ id }) => id)).toEqual(["r0", "r1", undefined, "l0", "l1"]);
    expect(result.keymap.layers[0]!.bindings).toEqual([
      { tap: "Charlie", code: "KC_C" },
      { tap: "Delta", code: "KC_D" },
      { tap: "E", code: "KC_E" },
      { tap: "Alpha", code: "KC_A" },
      { tap: "Bravo", code: "KC_B" },
    ]);
  });

  test("or none, and a previous Key that had something to lose warns, with key-unmatched", () => {
    const fn = { tap: "B", hold: { layer: "fn" }, code: "LT(1,KC_B)" } as const;
    // The owner moved l0 a quarter unit by hand. The Key at x 5 had no id and was transparent.
    const previous = {
      layout: {
        kind: "layout",
        version: 1,
        id: "pair",
        name: "Pair",
        keys: [{ ...key(0, "left", "l0"), x: 0.25 }, key(1, "left", "l1"), key(5, "right")],
      } satisfies LayoutInput,
      keymap: {
        ...keymap({}),
        layers: [
          { id: "base", bindings: { l0: { tap: "Alpha", code: "KC_A" }, l1: fn } },
          { id: "fn", bindings: { l0: { tap: "One", code: "KC_1" } } },
        ],
      },
    };
    const fresh = {
      layout: { ...previous.layout, keys: [key(0, "left"), key(1, "left")] },
      keymap: {
        ...keymap([]),
        layers: [
          { id: "base", bindings: [{ tap: "A", code: "KC_A" }, fn] },
          { id: "fn", bindings: [{ tap: "1", code: "KC_1" }, null] },
        ],
      },
    };
    const result = merge(previous, fresh);
    if (!result.ok) throw new Error(`merge failed: ${JSON.stringify(result.issues)}`);
    expect(found(result)).toEqual([
      ["warning", "key-unmatched", undefined, "/previous/layout/keys/0"],
    ]);
    expect(result.issues[0]!.message).toContain("Key l0 ");
    expect(result.issues[0]!.message).toContain("Bindings on Layers base and fn");
    expect(result.layout.keys.map(({ id }) => id)).toEqual([undefined, "l1"]);
    expect(result.keymap.layers.map(({ bindings }) => bindings)).toEqual(
      fresh.keymap.layers.map(({ bindings }) => bindings),
    );
  });

  test("and key-unmatched names the Key, where it was and its Layers as written", () => {
    // An empty id names nothing, and a Layer without an id is named by its number as written.
    const previous = {
      layout: {
        kind: "layout",
        version: 1,
        id: "pair",
        name: "Pair",
        keys: [key(0, "left"), { ...key(5, "left", ""), w: 2, h: 2, r: 15 }],
      } satisfies LayoutInput,
      keymap: { ...keymap({}), layers: ["junk", { bindings: ["A", "B"] }] },
    };
    const fresh = {
      layout: { ...previous.layout, keys: [key(0, "left")] },
      keymap: keymap([{ tap: "A", code: "KC_A" }]),
    };
    const result = merge(previous, fresh);
    if (!result.ok) throw new Error(`merge failed: ${JSON.stringify(result.issues)}`);
    expect(found(result)).toContainEqual([
      "warning",
      "key-unmatched",
      undefined,
      "/previous/layout/keys/1",
    ]);
    expect(result.issues.find(({ code }) => code === "key-unmatched")!.message).toMatch(
      /^Key 1 of the previous Layout \(at x 5, y 0, 2 key units wide and 2 tall, turned 15°\) .* on Layer 1\./,
    );
  });
});

describe("re-import the Lumberjack from Vial", () => {
  const vil = (): { layout: string[][][] } => JSON.parse(lumberjackSavedText);
  const first = importVial({ definition: lumberjack, keymap: vil() });
  if (!first.ok) throw new Error("expected the Lumberjack to import");
  const ids = { "layer-0": "base", "layer-1": "lower", "layer-2": "raise" };
  const [base, ...rest] = first.keymap.layers.map((layer) => ({
    ...layer,
    id: ids[layer.id as keyof typeof ids],
    bindings: (layer.bindings as BindingInput[]).map((binding) => renamed(binding, ids)),
  }));
  // The owner names the Esc Key and the Keymap, and spells out the 1.
  const escape = { tap: "Esc", name: "Escape", role: "mod", code: "KC_ESCAPE" };
  const previous = {
    layout: {
      ...first.layout,
      keys: first.layout.keys.map((key, place) => ({ ...key, id: `k${place}` })),
    },
    keymap: {
      ...first.keymap,
      name: "Daily",
      roles: [{ id: "mod", label: "Modifiers" }],
      layers: [
        {
          ...base!,
          bindings: [
            escape,
            { tap: "One", code: "KC_1" },
            ...(base!.bindings as BindingInput[]).slice(2),
          ],
        },
        ...rest,
      ],
    },
  };
  // Then changes the firmware's 1, at matrix row 0, column 1, to a !.
  const changed = vil();
  changed.layout[0]![0]![1] = "KC_EXLM";
  const result = importVial({ definition: lumberjack, keymap: changed }, { previous });
  if (!result.ok) throw new Error(`re-import failed: ${JSON.stringify(result.issues)}`);

  test("keeps the owner's names, Roles, ids and the Binding the firmware didn't change", () => {
    expect(result.keymap).toMatchObject({ name: "Daily", roles: previous.keymap.roles });
    expect(result.keymap.layers.map(({ id }) => id)).toEqual(["base", "lower", "raise"]);
    expect(result.layout.keys.slice(0, 3).map(({ id }) => id)).toEqual(["k0", "k1", "k2"]);
    expect((result.keymap.layers[0]!.bindings as BindingInput[])[0]).toEqual(escape);
  });

  test("and warns where the firmware changed the Binding, taking the fresh one", () => {
    expect(found(result).filter(([, code]) => code === "binding-replaced")).toEqual([
      ["warning", "binding-replaced", "keymap", "/layers/0/bindings/1"],
    ]);
    expect((result.keymap.layers[0]!.bindings as BindingInput[])[1]).toEqual({
      tap: "!",
      code: "KC_EXLM",
    });
  });

  test("and is the import otherwise, Layer actions pointing at the owner's Layers", () => {
    const fresh = importVial({ definition: lumberjack, keymap: changed });
    if (!fresh.ok) throw new Error("expected the changed Lumberjack to import");
    const bindings = (layout: (typeof result)["keymap"]) =>
      layout.layers.map((layer) => (layer.bindings as BindingInput[]).slice(2));
    expect(bindings(result.keymap)).toEqual(
      bindings(fresh.keymap).map((layer) => layer.map((binding) => renamed(binding, ids))),
    );
  });
});

describe("a Half's Lines", () => {
  /** A saved keymap for a VIA board: one Layer of A, the size of its matrix. */
  const filled = (definition: { matrix: { rows: number; cols: number } }) => ({
    layers: [Array(definition.matrix.rows * definition.matrix.cols).fill("KC_A")],
  });

  /** Imports a VIA board, failing the test if it doesn't import. */
  function via(
    definition: typeof kyria | typeof lunakey,
    options: Parameters<typeof importVia>[1],
  ) {
    const result = importVia({ definition, keymap: filled(definition) }, options);
    if (!result.ok) throw new Error(`import failed: ${JSON.stringify(result.issues)}`);
    return result;
  }

  /**
   * The Kyria as first imported, with every Key given a Line by hand: the
   * Line `chavi lines --number` fills in, plus 10, so no rule of chavi-viz's
   * would make the same numbers up.
   */
  function handNumbered(): LayoutInput {
    const { layout } = via(kyria, { options: { "Far Left 2U": false } });
    const valid = validate(layout);
    if (!valid.ok) throw new Error("expected the Kyria to validate");
    const lines = readLines(valid.value as Layout)[0]!;
    const numbered = numberHalf(layout as unknown as Fields, lines) as unknown as LayoutInput;
    return { ...numbered, keys: numbered.keys.map((key) => ({ ...key, line: key.line! + 10 })) };
  }

  /** A Key's place and size, as matching Keys compares them. */
  const shape = ({ line: _line, ...key }: KeyInput) => JSON.stringify(key);

  test("carry over Key by Key when an option changes the geometry, warning at a new Key", () => {
    const previous = handNumbered();
    const result = via(kyria, { options: { "Far Left 2U": true }, previous: { layout: previous } });
    const before = new Map(previous.keys.map((key) => [shape(key), key.line]));
    const fresh = result.layout.keys.flatMap((key, k) => (before.has(shape(key)) ? [] : [k]));
    expect(fresh).toHaveLength(1);
    result.layout.keys.forEach((key, k) => {
      if (k !== fresh[0]) expect(key.line).toBe(before.get(shape(key)));
    });
    // The 2U Key in place of two 1U Keys takes a Line the owner already wrote.
    expect(previous.keys.map(({ line }) => line)).toContain(result.layout.keys[fresh[0]!]!.line);
    expect(found(result)).toEqual([
      ["warning", "lines-guessed", "layout", `/keys/${fresh[0]}/line`],
    ]);
  });

  test("carry over whole with no geometry change, whether the owner wrote them or not", () => {
    const previous = handNumbered();
    const again = via(kyria, { options: { "Far Left 2U": false }, previous: { layout: previous } });
    expect(again.layout.keys.map(({ line }) => line)).toEqual(
      previous.keys.map(({ line }) => line),
    );
    expect(found(again)).toEqual([]);

    const first = via(lunakey, { split: true });
    const reimported = via(lunakey, { split: true, previous: { layout: first.layout } });
    expect(reimported.layout.keys).toEqual(first.layout.keys);
  });

  test("written by the owner win over the Importer's", () => {
    const first = via(lunakey, { split: true });
    // The owner reads the left Half's thumbs first.
    const thumbs = (key: KeyInput) => key.half === "left" && key.line === 3;
    const owned = {
      ...first.layout,
      keys: first.layout.keys.map((key) =>
        thumbs(key)
          ? { ...key, line: 0 }
          : key.half === "left"
            ? { ...key, line: key.line! + 1 }
            : key,
      ),
    };
    const result = via(lunakey, { split: true, previous: { layout: owned } });
    expect(result.layout.keys.map(({ line }) => line)).toEqual(owned.keys.map(({ line }) => line));
  });

  test("come from the fresh import for a Half that had none", () => {
    const first = via(lunakey, { split: true });
    const unnumbered = {
      ...first.layout,
      keys: first.layout.keys.map(({ line: _line, ...key }) => key),
    };
    const result = via(lunakey, { split: true, previous: { layout: unnumbered } });
    expect(result.layout.keys).toEqual(first.layout.keys);
  });
});
