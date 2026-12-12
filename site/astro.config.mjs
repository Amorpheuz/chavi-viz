import react from "@astrojs/react";
import starlight from "@astrojs/starlight";
import svelte from "@astrojs/svelte";
import vue from "@astrojs/vue";
import { defineConfig } from "astro/config";
import starlightLlmsTxt from "starlight-llms-txt";

import { markdownCopies } from "./scripts/markdown-copies.mjs";
import { schemas } from "./scripts/schemas-integration.mjs";

export default defineConfig({
  site: "https://chavi.amorpheuz.dev",
  integrations: [
    starlight({
      title: "chavi-viz",
      logo: { light: "./src/assets/mark-light.svg", dark: "./src/assets/mark-dark.svg", alt: "" },
      head: [
        {
          tag: "link",
          attrs: { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
        },
        {
          tag: "meta",
          attrs: { property: "og:image", content: "https://chavi.amorpheuz.dev/social.png" },
        },
        {
          tag: "meta",
          attrs: {
            property: "og:image:alt",
            content:
              "chavi-viz: Keyboard layouts and keymaps as accessible HTML. Beside it, the corner of a keyboard around a solid ISO Enter.",
          },
        },
      ],
      customCss: ["./src/styles/ink.css"],
      plugins: [
        starlightLlmsTxt({
          projectName: "chavi-viz",
          description:
            "chavi-viz renders a keyboard's Layout and Keymap as accessible, no-JavaScript HTML: the board drawn Key by Key, each Layer on its own, and a Legend of its Roles. The package returns a string you can put in React, Vue, Svelte, Astro or a static file. Importers read VIA and Vial files and write the Layout and Keymap, and a re-import keeps hand edits.",
          // Applies to llms-small.txt only; the plugin cannot exclude pages from llms-full.txt.
          exclude: ["changelog", "credits"],
          rawContent: true,
          details:
            "Every page also has a Markdown copy at its URL without the trailing slash, plus `.md`, for example https://chavi.amorpheuz.dev/guides/coding-agents.md.",
        }),
      ],
      sidebar: [
        { label: "Introduction", link: "/" },
        { label: "Getting started", slug: "guides/getting-started" },
        { label: "Example", slug: "example" },
        { label: "Playground", slug: "playground" },
        {
          label: "Recipes",
          items: ["recipes/react", "recipes/vue", "recipes/svelte", "recipes/html"],
        },
        { label: "Guides", items: ["guides/reading-order", "guides/coding-agents"] },
        {
          label: "Reference",
          items: [
            "reference/format",
            "reference/api",
            "reference/importers",
            "reference/cli",
            "reference/css",
            "reference/schemas",
            "reference/issue-codes",
          ],
        },
        { slug: "changelog" },
        { slug: "credits" },
      ],
    }),
    react(),
    svelte(),
    vue(),
    schemas(),
    markdownCopies(),
  ],
});
