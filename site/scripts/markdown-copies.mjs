// Writes a Markdown copy of every docs page next to its HTML, so
// /guides/coding-agents/ also has /guides/coding-agents.md. It exists because
// starlight-llms-txt has no per-page output, only the one llms-full.txt.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const attributes = (tag) =>
  Object.fromEntries([...tag.matchAll(/(\w+)="([^"]*)"/g)].map(([, name, value]) => [name, value]));

// MDX outside code fences: imports go; a LinkCard becomes a link in a list, a
// TabItem a bold label, and every other component or wrapper tag on a line of
// its own goes, leaving what it wraps.
function plain(text) {
  return text
    .replace(/^import\s.+from\s.+;?$/gm, "")
    .replace(/^[ \t]*<LinkCard\b([^>]*)\/>[ \t]*$/gm, (_, tag) => {
      const { title, href, description } = attributes(tag);
      return `- [${title}](${href})${description ? `: ${description}` : ""}`;
    })
    .replace(/^[ \t]*<TabItem\b([^>]*)>[ \t]*$/gm, (_, tag) => `**${attributes(tag).label}**`)
    .replace(/^[ \t]*<\/?(?:[A-Z][\w.]*|div)\b[^>]*>[ \t]*$/gm, "");
}

/** Raw page text to Markdown. For `mdx`, components and imports outside code fences become plain Markdown. */
export function toMarkdown(raw, mdx) {
  const [, front = "", rest = raw] = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/) ?? [];
  const field = (name) =>
    front.match(new RegExp(`^${name}:\\s*(.*)$`, "m"))?.[1].replace(/^(["'])(.*)\1$/, "$2");
  // Split on fenced blocks, kept whole at the odd indices.
  const parts = rest.split(/^([ \t]*(?:```|~~~)[^\n]*\n[\s\S]*?^[ \t]*(?:```|~~~)[ \t]*$)/m);
  const body = parts
    .map((part, i) => (i % 2 === 1 || !mdx ? part : plain(part)))
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const head = [`# ${field("title")}`, field("description")].filter(Boolean).join("\n\n");
  return `${head}\n\n${body}\n`;
}

export function markdownCopies() {
  return {
    name: "chavi-markdown-copies",
    hooks: {
      "astro:build:done": async ({ dir }) => {
        const root = new URL("../src/content/docs/", import.meta.url);
        const files = await readdir(root, { recursive: true });
        for (const file of files.filter((name) => /\.mdx?$/.test(name))) {
          const slug = file.replace(/\.mdx?$/, "");
          const out = path.join(fileURLToPath(dir), slug === "index" ? "index.md" : `${slug}.md`);
          await mkdir(path.dirname(out), { recursive: true });
          const raw = await readFile(new URL(file, root), "utf8");
          await writeFile(out, toMarkdown(raw, file.endsWith(".mdx")));
        }
      },
    },
  };
}
