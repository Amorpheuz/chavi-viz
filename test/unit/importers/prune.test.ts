import { expect, test } from "vite-plus/test";

import { prune } from "../../../src/importers/prune.ts";

const ids = (layers: ReturnType<typeof prune>) => layers.map(({ id }) => id);

test("drop a Layer that is all transparent and that no Key reaches", () => {
  const layers = [
    { id: "layer-0", bindings: [{ tap: "A" }, { tap: "B" }] },
    { id: "layer-1", bindings: [null, null] },
    { id: "layer-2", bindings: [null, { tap: "C" }] },
  ];
  expect(ids(prune(layers))).toEqual(["layer-0", "layer-2"]);
});

test("keep an all-transparent Layer that a hold or a tap reaches", () => {
  const layers = [
    {
      id: "layer-0",
      bindings: [
        { hold: { layer: "layer-1" } },
        { tap: { layer: "layer-2", mode: "toggle" as const } },
      ],
    },
    { id: "layer-1", bindings: [null, null] },
    { id: "layer-2", bindings: [null, null] },
    { id: "layer-3", bindings: [null, null] },
  ];
  expect(ids(prune(layers))).toEqual(["layer-0", "layer-1", "layer-2"]);
});

test("a Layer with a none Binding is not all transparent", () => {
  const layers = [
    { id: "layer-0", bindings: [{ tap: "A" }] },
    { id: "layer-1", bindings: [{ none: true as const }] },
  ];
  expect(ids(prune(layers))).toEqual(["layer-0", "layer-1"]);
});
