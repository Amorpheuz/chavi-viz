import { describe, expect, test } from "vite-plus/test";

import type { BuiltKey } from "../../../src/importers/build.ts";
import { validateDocuments, writeDocuments } from "../../../src/importers/documents.ts";

const key = (fields: Partial<BuiltKey> = {}): BuiltKey => ({
  x: 0,
  y: 0,
  w: 1,
  h: 1,
  x2: 0,
  y2: 0,
  w2: 1,
  h2: 1,
  r: 0,
  rx: 0,
  ry: 0,
  row: 0,
  col: 0,
  path: "",
  ...fields,
});

const board = {
  name: "Kohaku Solder RGB",
  keys: [key()],
  layers: [{ id: "layer-0", bindings: [{ tap: "A", code: "KC_A" }] }],
};

describe("name the documents", () => {
  test("the Layout by a slug of the definition's name, and the Keymap after it", () => {
    const { layout, keymap } = writeDocuments(board);
    expect([layout.id, layout.name, keymap.id, keymap.layout]).toEqual([
      "kohaku-solder-rgb",
      "Kohaku Solder RGB",
      "kohaku-solder-rgb-keymap",
      "kohaku-solder-rgb",
    ]);
  });

  test.each([
    ["MNK65_STM32", "mnk65-stm32"],
    ["  Café  Ñoño!  ", "cafe-nono"],
    ["キーボード", "keyboard"],
  ])("%j is slugged %j", (name, id) => {
    expect(writeDocuments({ ...board, name }).layout.id).toBe(id);
  });

  test("the id option names either, and a Keymap is named after the Layout's id", () => {
    expect(ids(writeDocuments(board, { layout: "kohaku" }))).toEqual(["kohaku", "kohaku-keymap"]);
    expect(ids(writeDocuments(board, { keymap: "daily" }))).toEqual(["kohaku-solder-rgb", "daily"]);
  });
});

const ids = ({ layout, keymap }: ReturnType<typeof writeDocuments>) => [layout.id, keymap.id];

test("write the newest format version with a $schema line", () => {
  const { layout, keymap } = writeDocuments(board);
  expect(layout).toMatchObject({
    $schema: "https://chavi.amorpheuz.dev/schema/v1/layout.json",
    kind: "layout",
    version: 1,
  });
  expect(keymap).toMatchObject({
    $schema: "https://chavi.amorpheuz.dev/schema/v1/keymap.json",
    kind: "keymap",
    version: 1,
  });
});

describe("write each Key with only what differs from the defaults", () => {
  test.each([
    ["a plain Key", key({ x: 1, y: 2 }), { x: 1, y: 2 }],
    ["a wide one", key({ w: 2.25, w2: 2.25 }), { x: 0, y: 0, w: 2.25 }],
    ["a turned one", key({ r: 15, rx: 4, ry: 1 }), { x: 0, y: 0, r: 15, rx: 4, ry: 1 }],
    ["one turned back to 0", key({ rx: 4, ry: 1 }), { x: 0, y: 0 }],
    [
      "an ISO Enter",
      key({ w: 1.25, h: 2, x2: -0.25, w2: 1.5, h2: 1 }),
      { x: 0, y: 0, w: 1.25, h: 2, x2: -0.25, y2: 0, w2: 1.5, h2: 1 },
    ],
    ["sums KLE left uneven", key({ x: 0.1 + 0.2, y: -1e-12 }), { x: 0.3, y: 0 }],
  ])("%s", (_, built, written) => {
    expect(writeDocuments({ ...board, keys: [built] }).layout.keys).toEqual([written]);
  });
});

test("write each Layer by its id, with no name", () => {
  expect(writeDocuments(board).keymap.layers).toEqual([
    { id: "layer-0", bindings: [{ tap: "A", code: "KC_A" }] },
  ]);
});

describe("validate what was written", () => {
  test("documents written from a board pass", () => {
    const { layout, keymap } = writeDocuments(board);
    expect(validateDocuments(layout, keymap)).toEqual([]);
  });

  test("each issue names the document it points into", () => {
    const { layout, keymap } = writeDocuments(board, { layout: "my board" });
    expect(
      validateDocuments(layout, keymap).map(({ document, code, path }) => [document, code, path]),
    ).toEqual([
      ["layout", "invalid-value", "/id"],
      ["keymap", "invalid-value", "/id"],
      ["keymap", "invalid-value", "/layout"],
    ]);
  });
});
