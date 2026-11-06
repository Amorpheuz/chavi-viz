import assert from "node:assert/strict";
import { test } from "node:test";

import { toMarkdown } from "./markdown-copies.mjs";

const page = (body) => `---\ntitle: Hello\ndescription: A page.\n---\n\n${body}`;

test("a copy starts with the title and description, without frontmatter", () => {
  const md = toMarkdown(page("Body.\n"), true);
  assert.equal(md, "# Hello\n\nA page.\n\nBody.\n");
});

test("top-level imports and lone component tags are stripped from MDX", () => {
  const body = 'import A from "./A.astro";\n\nText.\n\n<A />\n\n<IssueList group="x" />\n\nMore.\n';
  assert.equal(toMarkdown(page(body), true), "# Hello\n\nA page.\n\nText.\n\nMore.\n");
});

test("imports and tags inside a fenced block are kept", () => {
  const body = 'Text.\n\n```tsx\nimport React from "react";\n<Board />\n```\n';
  assert.ok(
    toMarkdown(page(body), true).includes('```tsx\nimport React from "react";\n<Board />\n```'),
  );
});

test("wrappers go, and their content stays", () => {
  const body = [
    '<div class="not-content">',
    "  <ReactBoard />",
    "</div>",
    "",
    "<Tabs>",
    '<TabItem label="VoiceOver (macOS)">',
    "",
    "VO is Control and Option.",
    "",
    "</TabItem>",
    "</Tabs>",
    "",
    '<Aside type="caution">',
    "  Select by the names above.",
    "</Aside>",
    "",
  ].join("\n");
  assert.equal(
    toMarkdown(page(body), true),
    "# Hello\n\nA page.\n\n**VoiceOver (macOS)**\n\nVO is Control and Option.\n\n  Select by the names above.\n",
  );
});

test("link cards become a list of links", () => {
  const body = [
    "<CardGrid>",
    "  <LinkCard",
    '    title="Getting started"',
    '    description="From nothing to a board on your page."',
    '    href="/guides/getting-started/"',
    "  />",
    '  <LinkCard title="Example" description="A split board, rendered." href="/example/" />',
    "</CardGrid>",
    "",
  ].join("\n");
  assert.equal(
    toMarkdown(page(body), true),
    "# Hello\n\nA page.\n\n- [Getting started](/guides/getting-started/): From nothing to a board on your page.\n- [Example](/example/): A split board, rendered.\n",
  );
});

test("plain Markdown files are left as written", () => {
  const body = 'import A from "./A.md";\n<Tabs>\n  x\n</Tabs>\n';
  assert.ok(toMarkdown(page(body), false).includes('import A from "./A.md";\n<Tabs>'));
});
