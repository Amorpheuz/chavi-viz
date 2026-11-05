// Writes a Markdown copy of every docs page next to its HTML, so
// /guides/coding-agents/ also has /guides/coding-agents.md. It exists because
// starlight-llms-txt has no per-page output, only the one llms-full.txt.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Raw page text to Markdown. `mdx` strips imports and lone component tags outside code fences. */
export function toMarkdown(raw, mdx) {
  const [, front = "", rest = raw] = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/) ?? [];
  const field = (name) =>
    front.match(new RegExp(`^${name}:\\s*(.*)$`, "m"))?.[1].replace(/^(["'])(.*)\1$/, "$2");
  let fenced = false;
  const body = rest.split("\n").filter((line) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced || !mdx) return true;
    return !/^import\s.+from\s.+;?$/.test(line) && !/^<[A-Z][\w.]*(\s[^>]*)?\/>\s*$/.test(line);
  });
  const head = [`# ${field("title")}`, field("description")].filter(Boolean).join("\n\n");
  return `${head}\n\n${body
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()}\n`;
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
