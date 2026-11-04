import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

import { schemas } from "./scripts/schemas-integration.mjs";

export default defineConfig({
  site: "https://chavi.amorpheuz.dev",
  integrations: [
    starlight({
      title: "chavi-viz",
      sidebar: [{ label: "Example", slug: "example" }, { slug: "credits" }],
    }),
    schemas(),
  ],
});
