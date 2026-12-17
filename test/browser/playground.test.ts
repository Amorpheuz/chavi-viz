// The docs site's playground, mounted as the page mounts it: files go in as
// pasted text or picked files, and the board, the issues and the JSON come out.
import "../../src/base.css";

import axe from "axe-core";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { mountPlayground, type PlaygroundOptions } from "../../site/src/playground/mount.ts";
import themeCss from "../../src/theme.css?raw";
import { twin } from "../fixtures/index.ts";
import { qmkInfo } from "../fixtures/qmk-info.ts";
import dilemmaSaved from "../fixtures/saved/dilemma_4x6_4.layout.json?raw";
import lumberjackSaved from "../fixtures/saved/lumberjack.vil?raw";
import dilemma from "../fixtures/via/dilemma_4x6_4.json?raw";
import mnk65Saved from "../fixtures/saved/mnk65.layout.json?raw";
import lily58 from "../fixtures/qmk/lily58-rev1.json?raw";
import lily58Keymap from "../fixtures/saved/lily58.keymap.json?raw";
import lumberjack from "../fixtures/vial/lumberjack.json?raw";
import mnk65 from "../fixtures/via/mnk65.json?raw";

function mount(options?: PlaygroundOptions): HTMLElement {
  const root = document.createElement("div");
  document.body.append(root);
  mountPlayground(root, options);
  return root;
}

/**
 * Pastes text into a box as a browser does: the whole text in one input
 * event. userEvent.fill fires hundreds for a VIA definition in Chromium,
 * each rebuilding both boards, which runs a test past its timeout.
 */
const paste = async (box: "Layout" | "Keymap", text: string) => {
  const area = page.getByLabelText(box, { exact: true }).element() as HTMLTextAreaElement;
  area.value = text;
  area.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
};

const pick = async (box: "Layout" | "Keymap", picked: File) => {
  await userEvent.upload(page.getByLabelText(`Or open a file for the ${box}`), picked);
};

afterEach(() => {
  document.body.replaceChildren();
});

describe("a VIA board", () => {
  test("pasted as its definition and saved keymap shows the board and the imported JSON", async () => {
    const root = mount();
    await paste("Layout", mnk65);
    await paste("Keymap", mnk65Saved);

    const board = root.querySelector(".chavi");
    expect(board).not.toBeNull();
    expect(board!.querySelectorAll(".chavi-key").length).toBeGreaterThan(60);
    const json = [...root.querySelectorAll("pre")].map((pre) => pre.textContent);
    expect(json).toHaveLength(2);
    expect(JSON.parse(json[0]!)).toMatchObject({ kind: "layout", id: "mnk65" });
    expect(JSON.parse(json[1]!)).toMatchObject({ kind: "keymap", layout: "mnk65" });
  });

  test("alone, says which file to add", async () => {
    const root = mount();
    await paste("Layout", mnk65);
    expect(root.querySelector("[role=status]")?.textContent).toBe(
      "Add the keymap you saved from VIA or Vial to see the board.",
    );
    await paste("Keymap", "{ not json");
    expect(root.querySelector("[role=status]")?.textContent).toBe(
      "The Keymap can't be read: it isn't JSON.",
    );
  });

  test("issues about an input point into the box it was given in", async () => {
    const root = mount();
    await paste("Layout", mnk65);
    await paste("Keymap", mnk65Saved);
    const issue = [...root.querySelectorAll(".chavi-playground-issues li")].find((item) =>
      item.textContent.includes("layout-options-defaulted"),
    );
    expect(issue?.textContent).toContain("Layout#/layouts/labels");
  });

  test("of a split board is split by matrix row when asked", async () => {
    const root = mount();
    await paste("Layout", dilemma);
    await paste("Keymap", dilemmaSaved);
    const halves = () =>
      new Set([...root.querySelectorAll<HTMLElement>("[data-half]")].map((el) => el.dataset.half));
    expect(halves()).toEqual(new Set());

    await userEvent.click(page.getByLabelText("Split into left and right Halves"));
    expect(halves()).toEqual(new Set(["left", "right"]));
  });
});

describe("the page", () => {
  test("shows the sample it was given until a file is pasted, and again once cleared", async () => {
    const root = document.createElement("div");
    root.innerHTML = '<section class="chavi" id="sample">sample</section>';
    document.body.append(root);
    mountPlayground(root);
    expect(root.querySelector("#sample")).not.toBeNull();

    await paste("Layout", JSON.stringify(twin.layout));
    expect(root.querySelector("#sample")).toBeNull();
    await paste("Layout", "");
    expect(root.querySelector("#sample")).not.toBeNull();
  });

  test("sends nothing, stores nothing and leaves the URL alone", async () => {
    const fetch = vi.spyOn(window, "fetch");
    const open = vi.spyOn(XMLHttpRequest.prototype, "open");
    const beacon = vi.spyOn(navigator, "sendBeacon");
    const url = location.href;
    const stored = [localStorage.length, sessionStorage.length];
    try {
      mount();
      await paste("Layout", mnk65);
      await paste("Keymap", mnk65Saved);
      await userEvent.click(page.getByRole("button", { name: "Download mnk65.layout.json" }));

      expect(fetch).not.toHaveBeenCalled();
      expect(open).not.toHaveBeenCalled();
      expect(beacon).not.toHaveBeenCalled();
      expect([localStorage.length, sessionStorage.length]).toEqual(stored);
      expect(location.href).toBe(url);
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe("chavi documents", () => {
  test("an edit that changes nothing keeps the Layer shown and the JSON open", async () => {
    const root = mount();
    const keymap = JSON.stringify(twin.keymap);
    await paste("Layout", JSON.stringify(twin.layout));
    await paste("Keymap", keymap);
    await userEvent.click(page.getByText("Nav", { exact: true }).first());
    const details = () => root.querySelector("details")!;
    details().open = true;

    await paste("Keymap", `${keymap}\n`);
    const checked = root.querySelector<HTMLInputElement>(".chavi-switch:checked");
    expect(checked?.id).toBe("playground-layer-nav");
    expect(details().open).toBe(true);
  });

  test("a Layout and a Keymap render, with Ink switched off and on", async () => {
    const theme = document.createElement("style");
    theme.textContent = themeCss;
    document.head.append(theme);
    try {
      const root = mount({ theme });
      await paste("Layout", JSON.stringify(twin.keymap));
      await paste("Keymap", JSON.stringify(twin.layout));
      // Ink sets the board's font stack, which starts with its media-symbol
      // face, then the UI face. Firefox quotes the face's name.
      const font = () => getComputedStyle(root.querySelector(".chavi")!).fontFamily;
      const ink = /^"?chavi-media"?, system-ui/;
      expect(font()).toMatch(ink);

      await userEvent.click(page.getByLabelText("Ink theme"));
      expect(font()).not.toMatch(ink);
      await userEvent.click(page.getByLabelText("Ink theme"));
      expect(font()).toMatch(ink);
    } finally {
      theme.remove();
    }
  });

  test("has no Ink switch when the page gives it no stylesheet", () => {
    const root = mount();
    expect(root.querySelector("fieldset")?.textContent).not.toContain("Ink");
  });

  test("issues show their code and where they point, and stop the board", async () => {
    const root = mount();
    await paste("Layout", JSON.stringify(twin.layout));
    await paste("Keymap", JSON.stringify({ ...twin.keymap, layout: "other" }));

    // The Layout still shows how it reads, on a board of its own.
    expect(root.querySelector("#playground")).toBeNull();
    expect(root.querySelector("#playground-reading")).not.toBeNull();
    const issue = [...root.querySelectorAll(".chavi-playground-issues li")].find((item) =>
      item.textContent.includes("layout-mismatch"),
    );
    expect(issue?.textContent).toContain("Error");
    expect(issue?.textContent).toContain("Keymap#/layout");
  });
});

describe("the Reading order view", () => {
  /** The Reading order section, and in it the Layout drawn by how it reads. */
  const reading = (root: HTMLElement) => {
    const section = root.querySelector<HTMLElement>(
      "section[aria-labelledby=chavi-playground-reading-order]",
    )!;
    return { section, board: section.querySelector(".chavi") };
  };

  /** Each Key's visible Label on the reading board, in reading order, with its shading. */
  const keys = (board: Element) =>
    [...board.querySelectorAll<HTMLElement>(".chavi-key")].map((key) => ({
      label: key.querySelector(".chavi-tap > [aria-hidden]")?.textContent,
      spoken: key.querySelector(".chavi-tap > .chavi-sr")?.textContent,
      shaded: key.dataset.role === "alternate",
    }));

  const box = (name: "Layout" | "Keymap") =>
    page.getByLabelText(name, { exact: true }).element() as HTMLTextAreaElement;

  test("axe finds nothing in the view, beside the board, with Halves to number", async () => {
    const root = mount();
    await paste("Layout", dilemma);
    await paste("Keymap", dilemmaSaved);
    await userEvent.click(page.getByLabelText("Split into left and right Halves"));
    expect(reading(root).board).not.toBeNull();

    // The section alone, since the page's own styles, which size its buttons, aren't loaded here.
    const results = await axe.run(reading(root).section, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
      },
    });
    expect(
      results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      ),
    ).toEqual([]);
  });

  test("numbers each Key of a Layout alone with its Line and place, shading every other Line", async () => {
    const root = mount();
    expect(reading(root).section.textContent).toContain(
      "How the Layout reads shows here once one Layout can be read without errors",
    );

    await paste(
      "Layout",
      JSON.stringify({
        kind: "layout",
        version: 1,
        id: "square",
        keys: [
          { x: 1, y: 1 },
          { x: 0, y: 0 },
          { x: 0, y: 1 },
          { x: 1, y: 0 },
        ],
      }),
    );
    const { board } = reading(root);
    expect(board).not.toBeNull();
    expect(keys(board!)).toEqual([
      { label: "L0·1", spoken: "Line 0, place 1", shaded: false },
      { label: "L0·2", spoken: "Line 0, place 2", shaded: false },
      { label: "L1·3", spoken: "Line 1, place 3", shaded: true },
      { label: "L1·4", spoken: "Line 1, place 4", shaded: true },
    ]);
    // Its own ids, apart from the main board's.
    expect(board!.id).toBe("playground-reading");
  });

  test("lists the Keys a Line would settle, and numbers a Half into the boxes", async () => {
    const root = mount();
    await paste("Layout", dilemma);
    await paste("Keymap", dilemmaSaved);
    await userEvent.click(page.getByLabelText("Split into left and right Halves"));

    const { section } = reading(root);
    const warned = section.querySelector(".chavi-playground-unsure");
    expect(warned?.textContent).toContain("#8, #9");
    expect(
      keys(reading(root).board!).filter(({ label }) => label?.endsWith("?")).length,
    ).toBeGreaterThan(0);

    await userEvent.click(page.getByRole("button", { name: "Number the right Half" }));

    const layout = JSON.parse(box("Layout").value) as {
      kind: string;
      keys: { half: string; line?: number }[];
    };
    expect(layout.kind).toBe("layout");
    expect(
      layout.keys.filter((key) => key.half === "right").every((key) => key.line !== undefined),
    ).toBe(true);
    expect(
      layout.keys.filter((key) => key.half === "left").some((key) => key.line !== undefined),
    ).toBe(false);
    expect(JSON.parse(box("Keymap").value)).toMatchObject({ kind: "keymap" });

    // The boxes now make the board, and the right Half reads by the Lines it names.
    expect(root.querySelector("#playground")).not.toBeNull();
    expect(page.getByRole("button", { name: "Number the right Half" }).query()).toBeNull();
    expect(page.getByRole("button", { name: "Number the left Half" }).query()).not.toBeNull();
    expect(section.textContent).toContain("The right Half is read by the Lines its Keys name.");
    expect(document.activeElement).toBe(box("Layout"));
    expect(section.querySelector("[role=status]")?.textContent).toBe(
      "Numbered the right Half in the Layout box, as a chavi Layout, and put its chavi Keymap in the Keymap box. Correct any Line there.",
    );
    // The JSON shown is the numbered Layout.
    const shown = JSON.parse(root.querySelector("pre")!.textContent) as typeof layout;
    expect(shown.keys.find((key) => key.half === "right")?.line).toBeTypeOf("number");
  });

  test("puts a swapped import's documents in the boxes named for them", async () => {
    const root = mount();
    await paste("Layout", dilemmaSaved);
    await paste("Keymap", dilemma);
    await userEvent.click(page.getByLabelText("Split into left and right Halves"));

    await userEvent.click(page.getByRole("button", { name: "Number the right Half" }));

    const layout = JSON.parse(box("Layout").value) as {
      kind: string;
      keys: { half: string; line?: number }[];
    };
    expect(layout.kind).toBe("layout");
    expect(
      layout.keys.filter((key) => key.half === "right").every((key) => key.line !== undefined),
    ).toBe(true);
    expect(JSON.parse(box("Keymap").value)).toMatchObject({ kind: "keymap" });
    expect(document.activeElement).toBe(box("Layout"));
    expect(reading(root).section.querySelector("[role=status]")?.textContent).toBe(
      "Numbered the right Half in the Layout box, as a chavi Layout, and put its chavi Keymap in the Keymap box. Correct any Line there.",
    );
    expect(root.textContent).not.toContain("can be swapped");
  });

  test("numbers a chavi Layout in the box it is in, keeping what it says and the other box", async () => {
    mount();
    const keymap = JSON.stringify(twin.keymap);
    // Swapped, with a field chavi-viz doesn't know.
    await paste("Layout", keymap);
    await paste("Keymap", JSON.stringify({ ...twin.layout, note: "mine" }));

    await userEvent.click(page.getByRole("button", { name: "Number the left Half" }));

    expect(box("Layout").value).toBe(keymap);
    const numbered = JSON.parse(box("Keymap").value) as {
      note: string;
      keys: { half: string; id: string; line?: number }[];
    };
    expect(numbered.note).toBe("mine");
    expect(numbered.keys.map(({ id }) => id)).toEqual(twin.layout.keys.map(({ id }) => id));
    expect(
      numbered.keys.filter((key) => key.half === "left").every((key) => key.line !== undefined),
    ).toBe(true);
    expect(document.activeElement).toBe(box("Keymap"));
    expect(
      page.getByText("Numbered the left Half in the Keymap box. Correct any Line there.").query(),
    ).not.toBeNull();
  });

  test("numbers a Layout and Keymap pasted together as one, keeping them together", async () => {
    mount();
    await paste("Layout", JSON.stringify({ layout: twin.layout, keymap: twin.keymap }));

    await userEvent.click(page.getByRole("button", { name: "Number the right Half" }));

    const pair = JSON.parse(box("Layout").value) as {
      layout: { keys: { half: string; line?: number }[] };
      keymap: unknown;
    };
    expect(pair.keymap).toEqual(twin.keymap);
    expect(
      pair.layout.keys.filter((key) => key.half === "right").every((key) => key.line !== undefined),
    ).toBe(true);
    expect(box("Keymap").value).toBe("");
  });
});

describe("a Vial board", () => {
  test("picked as files, saved keymap first, is told apart by content", async () => {
    const root = mount();
    await pick("Layout", new File([lumberjackSaved], "lumberjack.vil"));
    await pick("Keymap", new File([lumberjack], "vial.json"));

    await expect.poll(() => root.querySelector(".chavi")).not.toBeNull();
    expect(root.textContent).toContain(
      "Read as a keymap saved from Vial. That's fine: the boxes can be swapped.",
    );
    expect(root.textContent).toContain("Read as a VIA definition or Vial vial.json.");
    const names = [...root.querySelectorAll("h3")].map((heading) => heading.textContent);
    expect(names).toEqual(expect.arrayContaining(["lumberjack.layout.json"]));
  });

  test("picking the same file again after clearing its text reads it again", async () => {
    mount();
    const vil = new File([lumberjackSaved], "lumberjack.vil");
    const text = page.getByLabelText("Layout", { exact: true });
    await pick("Layout", vil);
    await expect.element(text).toHaveValue(lumberjackSaved);
    await userEvent.clear(text);
    await pick("Layout", vil);
    await expect.element(text).toHaveValue(lumberjackSaved);
  });
});

describe("a QMK board", () => {
  const halves = (root: HTMLElement) =>
    new Set([...root.querySelectorAll<HTMLElement>("[data-half]")].map((el) => el.dataset.half));

  // QMK publishes a board's info inside a `keyboards` wrapper; `qmk info` prints the board alone.
  test.each([
    ["published", lily58],
    ["printed by qmk info", JSON.stringify(qmkInfo(JSON.parse(lily58)))],
  ])(
    "whose info, %s, says it is split shows two Halves with the split box unticked",
    async (_, info) => {
      const root = mount();
      await paste("Layout", info);
      await paste("Keymap", lily58Keymap);

      expect(page.getByLabelText("Split into left and right Halves").element()).not.toBeChecked();
      expect(root.querySelector(".chavi")).not.toBeNull();
      expect(halves(root)).toEqual(new Set(["left", "right"]));
    },
  );

  test("its keymap.json alone is read as QMK's, not as a keymap saved from VIA", async () => {
    const root = mount();
    await paste("Keymap", lily58Keymap);
    expect(root.textContent).toContain("Read as a QMK keymap.json.");
    expect(root.querySelector("[role=status]")?.textContent).toBe(
      "Add the board's QMK info to see it.",
    );
  });

  // ZMK editors write a binding as text, or as an object whose value is the behaviour alone.
  test.each([
    ["as text", ["&kp A", "&kp B"], "&kp A"],
    [
      "as objects",
      [
        { value: "&kp", params: [{ value: "A", params: [] }] },
        { value: "&kp", params: [{ value: "B", params: [] }] },
      ],
      "&kp",
    ],
  ])(
    "a ZMK editor's keymap.json alone, its bindings %s, is said to be ZMK's, not sent to find a QMK info",
    async (_, layer, binding) => {
      const root = mount();
      const zmk = { ...JSON.parse(lily58Keymap), layers: [layer] };
      await paste("Keymap", JSON.stringify(zmk));
      expect(root.textContent).toContain(
        "Read as a ZMK keymap.json, which the playground doesn't import.",
      );
      expect(root.querySelector("[role=status]")?.textContent).toBe(
        `The Keymap is ZMK's: "${binding}" is a ZMK binding. chavi-viz imports QMK keymaps, not ZMK ones.`,
      );
    },
  );

  test("issues about its info point into the box the info was given in", async () => {
    // Without a row count, the info's declared split can't be made.
    const info = JSON.parse(lily58) as { keyboards: Record<string, Record<string, unknown>> };
    delete info.keyboards["lily58/rev1"]!.matrix_size;
    delete info.keyboards["lily58/rev1"]!.matrix_pins;
    const root = mount();
    await paste("Keymap", JSON.stringify(info));
    await paste("Layout", lily58Keymap);

    expect(root.querySelector(".chavi")).not.toBeNull();
    const issue = [...root.querySelectorAll(".chavi-playground-issues li")].find((item) =>
      item.textContent.includes("split-ignored"),
    );
    expect(issue?.textContent).toContain("Keymap#/keyboards/lily58~1rev1/matrix_size");
  });
});
