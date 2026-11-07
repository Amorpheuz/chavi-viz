// The playground's page: a Layout and a Keymap in, as pasted text or opened
// files, and the board, the issues and the JSON out. Nothing leaves the
// browser and nothing is kept: no request, no storage, nothing in the URL.
import { boxNames, play, type Box, type Outcome } from "./play.ts";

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
  layout: "A VIA definition, a Vial vial.json, or a chavi Layout.",
  keymap: "A keymap saved from VIA (.layout.json) or Vial (.vil), or a chavi Keymap.",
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
  ink.addEventListener("change", () => {
    if (theme) theme.disabled = !ink.checked;
  });
  const split = h("input", {
    type: "checkbox",
    id: `${prefix}-split`,
    "aria-describedby": `${prefix}-split-hint`,
  });
  split.addEventListener("change", update);

  const status = h("p", { role: "status", class: `${prefix}-status` });
  const board = h("div", { class: "not-content" });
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
          "For a split keyboard imported from VIA or Vial. Its matrix rows decide which Half each Key is on.",
        ),
      ),
    ),
    status,
    section("Board", board),
    section("Issues", issues),
    section("JSON", json),
  );
  // What the board and the JSON show now. Each is redrawn only when it
  // changes, so an edit that changes neither keeps the Layer the visitor
  // chose, an open "Show the JSON" and a "Copied." where they are.
  let shown: { board?: string; json?: string } = {};

  update();

  function update(): void {
    const outcome = play(
      { layout: boxes.layout.text.value, keymap: boxes.keymap.text.value },
      { split: split.checked },
    );
    const now = {
      board: outcome.state === "sample" ? "sample" : (outcome.html ?? ""),
      json: JSON.stringify(outcome.documents),
    };
    if (now.board !== shown.board) {
      board.replaceChildren(...(outcome.state === "sample" ? sample : []));
      if (outcome.html !== undefined) board.innerHTML = outcome.html;
    }
    if (now.json !== shown.json) showDocuments(json, outcome);
    shown = now;
    // Written only when it changes, so a screen reader isn't told it again on every keystroke.
    if (status.textContent !== outcome.status) status.textContent = outcome.status;
    status.dataset.state = outcome.state;
    boxes.layout.read.textContent = outcome.read.layout;
    boxes.keymap.read.textContent = outcome.read.keymap;
    showIssues(issues, outcome);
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

function section(title: string, body: HTMLElement): HTMLElement {
  const id = `${prefix}-${title.toLowerCase()}`;
  return h("section", { "aria-labelledby": id }, h("h2", { id }, title), body);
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
