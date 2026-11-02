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
import lumberjack from "../../fixtures/vial/lumberjack.json" with { type: "json" };
import lumberjackSavedText from "../../fixtures/saved/lumberjack.vil?raw";
import { withVersion0 } from "../../steps.ts";
import type { BindingInput, KeymapInput, LayoutInput } from "../../../src/types.ts";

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
