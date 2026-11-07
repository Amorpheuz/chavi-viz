// The playground's page: two files in, as pasted text or picked files, and
// the board, the issues and the JSON out. Nothing leaves the browser and
// nothing is kept: no request, no storage, nothing in the URL.
import { describe, detect, fileName, play, type Outcome } from "./play.ts";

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

/** Ids on the page start with this, apart from the board's own. */
const prefix = "chavi-playground";

/**
 * Builds the playground inside `root`. Whatever `root` holds already, such
 * as a sample board rendered at build time, shows until a file is given.
 */
export function mountPlayground(root: HTMLElement, options: PlaygroundOptions = {}): void {
  const sample = [...root.childNodes];
  const files = [0, 1].map((index) => fileInput(index, update));

  // The switch is there only when the page hands over Ink's stylesheet.
  const { theme } = options;
  const ink = h("input", { type: "checkbox", id: `${prefix}-ink` });
  ink.checked = theme?.disabled !== true;
  ink.addEventListener("change", () => {
    if (theme) theme.disabled = !ink.checked;
  });
  const split = h("input", { type: "checkbox", id: `${prefix}-split` });
  split.addEventListener("change", update);

  const status = h("p", { role: "status" });
  const board = h("div", { class: "not-content" });
  const issues = h("div");
  const json = h("div");

  root.replaceChildren(
    h("div", { class: `${prefix}-files` }, ...files.map(({ element }) => element)),
    h(
      "fieldset",
      {},
      h("legend", {}, "Options"),
      ...(theme ? [h("p", {}, ink, " ", h("label", { for: ink.id }, "Ink theme"))] : []),
      h(
        "p",
        {},
        split,
        " ",
        h("label", { for: split.id }, "Split an imported board into Halves by matrix row"),
      ),
    ),
    status,
    section("Board", board),
    section("Issues", issues),
    section("JSON", json),
  );
  update();

  function update(): void {
    const outcome = play(
      files.map(({ text }) => text.value),
      { split: split.checked },
    );
    const empty = files.every(({ text }) => text.value.trim() === "");
    board.replaceChildren(...(empty ? sample : []));
    if (outcome.html !== undefined) board.innerHTML = outcome.html;
    // Written only when it changes, so a screen reader isn't told it again on every keystroke.
    const said = summary(outcome, empty);
    if (status.textContent !== said) status.textContent = said;
    showIssues(issues, outcome);
    showDocuments(json, outcome);
  }
}

/** One file's box: a text area to paste into, a picker, and its format. */
function fileInput(index: number, changed: () => void) {
  const name = fileName(index);
  const id = `${prefix}-file-${index + 1}`;
  const text = h("textarea", {
    id,
    rows: "8",
    spellcheck: "false",
    autocomplete: "off",
    "aria-describedby": `${id}-format`,
  });
  const format = h("p", { id: `${id}-format` });
  const pick = h("input", {
    type: "file",
    id: `${id}-pick`,
    accept: ".json,.vil,application/json",
  });
  const show = () => {
    format.textContent = describe(detect(text.value));
  };
  text.addEventListener("input", () => {
    show();
    changed();
  });
  pick.addEventListener("change", async () => {
    const file = pick.files?.[0];
    if (file === undefined) return;
    text.value = await file.text();
    // Cleared, so picking the same file again after editing the text reads it again.
    pick.value = "";
    show();
    changed();
  });
  show();
  const element = h(
    "div",
    {},
    h("label", { for: id }, name),
    text,
    h("p", {}, h("label", { for: pick.id }, `Pick ${name.toLowerCase()}`), " ", pick),
    format,
  );
  return { element, text };
}

function section(title: string, body: HTMLElement): HTMLElement {
  const id = `${prefix}-${title.toLowerCase()}`;
  return h("section", { "aria-labelledby": id }, h("h2", { id }, title), body);
}

/** One sentence on what the files made, for the status line. */
function summary(outcome: Outcome, empty: boolean): string {
  if (empty) return "Paste or pick a file to begin. The board below is a sample.";
  const errors = outcome.issues.filter(({ severity }) => severity === "error").length;
  const warnings = outcome.issues.length - errors;
  const counted = [
    errors > 0 ? `${errors} error${errors === 1 ? "" : "s"}` : "",
    warnings > 0 ? `${warnings} warning${warnings === 1 ? "" : "s"}` : "",
  ].filter(Boolean);
  const found = counted.length > 0 ? ` ${counted.join(" and ")}.` : "";
  if (outcome.html !== undefined) return `The board is below.${found}`;
  return `${outcome.note ?? "No board: the files have errors."}${found}`;
}

function showIssues(into: HTMLElement, { issues }: Outcome): void {
  if (issues.length === 0) {
    into.replaceChildren(h("p", {}, "No issues."));
    return;
  }
  into.replaceChildren(
    h(
      "table",
      {},
      h(
        "thead",
        {},
        h("tr", {}, ...["Severity", "Code", "Where", "Message"].map((t) => h("th", {}, t))),
      ),
      h(
        "tbody",
        {},
        ...issues.map(({ severity, code, file, path, message }) =>
          h(
            "tr",
            {},
            h("td", {}, severity),
            h("td", {}, h("code", {}, code)),
            h("td", {}, h("code", {}, `${file}#${path}`)),
            h("td", {}, message),
          ),
        ),
      ),
    ),
  );
}

function showDocuments(into: HTMLElement, { documents }: Outcome): void {
  if (documents.length === 0) {
    into.replaceChildren(h("p", {}, "No JSON yet."));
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
          done.textContent = "The browser didn't allow copying; select the text instead.";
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
        h("pre", {}, h("code", {}, json)),
      );
    }),
  );
}
