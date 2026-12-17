// The playground's page: a Layout and a Keymap in, as pasted text or opened
// files, and the board, the issues and the JSON out. Nothing leaves the
// browser and nothing is kept: no request, no storage, nothing in the URL.
import type { HalfName } from "chavi-viz";

import { boxNames, play, type Box, type Numbered, type Outcome } from "./play.ts";

/** What the page hands the playground. */
export interface PlaygroundOptions {
  /** The Ink stylesheet, which the "Ink" switch turns on and off. */
  theme?: HTMLLinkElement | HTMLStyleElement | null;
}

type Child = Node | string;

/** An element with attributes and children. */
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Record<string, string> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

/** Ids and classes on the page start with this, apart from the board's own. */
const prefix = "chavi-playground";

/** What goes in each box, whichever app wrote it. */
const hints: Record<Box, string> = {
  layout: "A VIA definition, a Vial vial.json, a QMK info file, or a chavi Layout.",
  keymap:
    "A keymap saved from VIA (.layout.json) or Vial (.vil), a QMK keymap.json, or a chavi Keymap.",
};

/**
 * Builds the playground inside `root`. Whatever `root` holds already, such
 * as a sample board rendered at build time, shows until a file is given.
 */
export function mountPlayground(root: HTMLElement, options: PlaygroundOptions = {}): void {
  const sample = [...root.childNodes];
  const boxes = { layout: fileBox("layout", update), keymap: fileBox("keymap", update) };

  // The switch is there only when the page hands over Ink's stylesheet.
  const { theme } = options;
  const ink = h("input", { type: "checkbox", id: `${prefix}-ink` });
  ink.checked = theme?.disabled !== true;
  // Marked on the root, so the page can shade the reading board's Lines when Ink doesn't.
  const markInk = () => {
    root.dataset.ink = theme && ink.checked ? "on" : "off";
  };
  markInk();
  ink.addEventListener("change", () => {
    if (theme) theme.disabled = !ink.checked;
    markInk();
  });
  const split = h("input", {
    type: "checkbox",
    id: `${prefix}-split`,
    "aria-describedby": `${prefix}-split-hint`,
  });
  split.addEventListener("change", update);

  const status = h("p", { role: "status", class: `${prefix}-status` });
  const board = h("div", { class: "not-content" });
  const reading = h("div", { class: `${prefix}-reading` });
  // Says what numbering a Half did, since its button goes once it has.
  const numberedNote = h("p", { role: "status" });
  const issues = h("div");
  const json = h("div", { class: `${prefix}-json` });

  root.replaceChildren(
    h("div", { class: `${prefix}-boxes` }, boxes.layout.element, boxes.keymap.element),
    h(
      "fieldset",
      { class: `${prefix}-options` },
      h("legend", {}, "Options"),
      ...(theme ? [option(ink, "Ink theme")] : []),
      option(
        split,
        "Split into left and right Halves",
        h(
          "span",
          { id: `${prefix}-split-hint`, class: `${prefix}-hint` },
          "For a split keyboard imported from VIA, Vial or QMK. Its matrix rows decide which Half each Key is on. A QMK board whose info says it is split is split without it.",
        ),
      ),
    ),
    status,
    section("Board", board),
    section("Reading order", reading, numberedNote),
    section("Issues", issues),
    section("JSON", json),
  );
  // What the board, the reading view and the JSON show now. Each is redrawn
  // only when it changes, so an edit that changes none keeps the Layer the
  // visitor chose, an open "Show the JSON" and a "Copied." where they are.
  let shown: { board?: string; reading?: string; json?: string } = {};

  update();

  function update(): void {
    numberedNote.textContent = "";
    const outcome = play(
      { layout: boxes.layout.text.value, keymap: boxes.keymap.text.value },
      { split: split.checked },
    );
    const now = {
      board: outcome.state === "sample" ? "sample" : (outcome.html ?? ""),
      reading: JSON.stringify(outcome.reading ?? null),
      json: JSON.stringify(outcome.documents),
    };
    if (now.board !== shown.board) {
      board.replaceChildren(...(outcome.state === "sample" ? sample : []));
      if (outcome.html !== undefined) board.innerHTML = outcome.html;
    }
    if (now.reading !== shown.reading) showReading(reading, outcome, number);
    if (now.json !== shown.json) showDocuments(json, outcome);
    shown = now;
    // Written only when it changes, so a screen reader isn't told it again on every keystroke.
    if (status.textContent !== outcome.status) status.textContent = outcome.status;
    status.dataset.state = outcome.state;
    boxes.layout.read.textContent = outcome.read.layout;
    boxes.keymap.read.textContent = outcome.read.keymap;
    showIssues(issues, outcome);
  }

  /**
   * Writes a numbered Half into the boxes, so the boxes go on making the
   * board and the next edit keeps the numbers, then takes the visitor to the
   * box holding the Layout, whose Lines are theirs to correct.
   */
  function number(half: HalfName, { layout, keymap }: Numbered): void {
    for (const { box, text } of keymap === undefined ? [layout] : [layout, keymap]) {
      boxes[box].text.value = text;
    }
    update();
    boxes[layout.box].text.focus();
    const layoutBox = `${boxNames[layout.box]} box`;
    numberedNote.textContent =
      keymap === undefined
        ? `Numbered ${halfName(half)} in the ${layoutBox}. Correct any Line there.`
        : `Numbered ${halfName(half)} in the ${layoutBox}, as a chavi Layout, and put its chavi Keymap in the ${boxNames[keymap.box]} box. Correct any Line there.`;
  }
}

/**
 * One box: its name, what goes in it, a text area to paste into, a picker,
 * and a line saying what its file was read as, which `update` fills.
 */
function fileBox(box: Box, changed: () => void) {
  const name = boxNames[box];
  const id = `${prefix}-${box}`;
  const text = h("textarea", {
    id,
    rows: "5",
    spellcheck: "false",
    autocomplete: "off",
    "aria-describedby": `${id}-hint ${id}-read`,
  });
  const read = h("p", { id: `${id}-read`, class: `${prefix}-read` });
  const pick = h("input", {
    type: "file",
    id: `${id}-pick`,
    accept: ".json,.vil,application/json",
  });
  text.addEventListener("input", changed);
  pick.addEventListener("change", async () => {
    const file = pick.files?.[0];
    if (file === undefined) return;
    text.value = await file.text();
    // Cleared, so opening the same file again after editing the text reads it again.
    pick.value = "";
    changed();
  });
  const element = h(
    "div",
    { class: `${prefix}-box` },
    h("label", { for: id, class: `${prefix}-name` }, name),
    h("p", { id: `${id}-hint`, class: `${prefix}-hint` }, hints[box]),
    text,
    h(
      "p",
      { class: `${prefix}-pick` },
      // The visible words start the name, and the rest tells the two pickers
      // apart. sr-only is Starlight's class, so the rest shows outside the site.
      h(
        "label",
        { for: pick.id },
        "Or open a file",
        h("span", { class: "sr-only" }, ` for the ${name}`),
      ),
      " ",
      pick,
    ),
    read,
  );
  return { element, text, read };
}

/** A checkbox with its label, and a hint under the label when it has one. */
function option(input: HTMLInputElement, label: string, hint?: HTMLElement): HTMLElement {
  return h(
    "p",
    { class: `${prefix}-option` },
    input,
    h("span", {}, h("label", { for: input.id }, label), ...(hint ? [h("br"), hint] : [])),
  );
}

function section(title: string, ...body: HTMLElement[]): HTMLElement {
  const id = `${prefix}-${title.toLowerCase().replaceAll(" ", "-")}`;
  return h("section", { "aria-labelledby": id }, h("h2", { id }, title), ...body);
}

/** A Half as a sentence names it. */
const halfName = (half: HalfName): string => (half === "whole" ? "the Layout" : `the ${half} Half`);

/**
 * The Layout drawn by how it reads, then each Half: how it is read, the
 * Keys a Line would settle, and a button to number it.
 */
function showReading(
  into: HTMLElement,
  { reading }: Outcome,
  number: (half: HalfName, numbered: Numbered) => void,
): void {
  if (reading === undefined) {
    into.replaceChildren(
      h(
        "p",
        {},
        "How the Layout reads shows here once one Layout can be read without errors, with or without its Keymap. A VIA definition, Vial vial.json or QMK info needs its keymap too.",
      ),
    );
    return;
  }
  const board = h("div", { class: "not-content" });
  board.innerHTML = reading.html;
  into.replaceChildren(
    h(
      "p",
      { class: `${prefix}-hint` },
      "Each Key shows the Line it is read in and its place in its Half's reading order: L0·1 is the first Key read, in Line 0. Every other Line is shaded. A Key ending in ? is a close call, which a Line would settle.",
    ),
    board,
    h(
      "ul",
      { class: `${prefix}-halves` },
      ...reading.halves.map(({ half, unsure, numbered }) => {
        const name = halfName(half);
        const capitalised = `${name[0]!.toUpperCase()}${name.slice(1)}`;
        const item = h(
          "li",
          {},
          h(
            "p",
            {},
            numbered === undefined
              ? `${capitalised} is read by the Lines its Keys name.`
              : `${capitalised} is read by where its Keys sit.`,
          ),
        );
        if (unsure.length > 0) {
          item.append(
            h(
              "p",
              { class: `${prefix}-unsure` },
              `Close calls, which a Line would settle: ${unsure.join(", ")}.`,
            ),
          );
        }
        if (numbered !== undefined) {
          const button = h("button", { type: "button" }, `Number ${name}`);
          button.addEventListener("click", () => number(half, numbered));
          item.append(h("p", {}, button));
        }
        return item;
      }),
    ),
  );
}

/** Each issue as its severity, code and location on one line, and its message under them. */
function showIssues(into: HTMLElement, { issues }: Outcome): void {
  if (issues.length === 0) {
    into.replaceChildren(h("p", {}, "No issues."));
    return;
  }
  into.replaceChildren(
    h(
      "ul",
      { class: `${prefix}-issues` },
      ...issues.map(({ severity, code, file, path, message }) =>
        h(
          "li",
          {},
          h(
            "p",
            {},
            h("strong", {}, severity === "error" ? "Error" : "Warning"),
            " ",
            h("code", {}, code),
            " in ",
            h("code", {}, `${file}#${path}`),
          ),
          h("p", {}, message),
        ),
      ),
    ),
  );
}

function showDocuments(into: HTMLElement, { documents }: Outcome): void {
  if (documents.length === 0) {
    into.replaceChildren(
      h(
        "p",
        {},
        "Your Layout and Keymap appear here, ready to copy or download, once both files are read.",
      ),
    );
    return;
  }
  into.replaceChildren(
    ...documents.map(({ name, json }) => {
      const done = h("span", { role: "status" });
      const copy = h("button", { type: "button" }, `Copy ${name}`);
      copy.addEventListener("click", async () => {
        // Emptied first, so a second copy is announced too.
        done.textContent = "";
        try {
          await navigator.clipboard.writeText(json);
          done.textContent = "Copied.";
        } catch {
          done.textContent =
            "The browser didn't allow copying. Show the JSON and select it instead.";
        }
      });
      const download = h("button", { type: "button" }, `Download ${name}`);
      download.addEventListener("click", () => {
        const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
        const link = h("a", { href: url, download: name });
        link.click();
        // Revoked later, since some browsers cancel a download whose URL goes at once.
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      });
      return h(
        "div",
        {},
        h("h3", {}, name),
        h("p", {}, copy, " ", download, " ", done),
        h("details", {}, h("summary", {}, "Show the JSON"), h("pre", {}, h("code", {}, json))),
      );
    }),
  );
}
