# chavi-viz site

The documentation site for chavi-viz, built with Starlight. Every page also has a Markdown copy at its URL without the trailing slash, plus `.md`.

It builds against the packed tarball, not the source. The tarball is unpacked
into `site/node_modules/chavi-viz` instead of being declared in package.json,
because a `file:` tarball's integrity hash in the lockfile would break frozen
installs on every source change.

Build it locally with `pnpm --filter chavi-viz-site run build`, which packs the
root package first. To use a tarball you already have, pass its path:
`pnpm --filter chavi-viz-site run build path/to/chavi-viz.tgz`.

After the build, a check fails it unless `dist` holds the schemas the package
ships, the headers that serve them, the example board, a search index, the
Credits page, and `llms.txt` and `llms-full.txt` (the latter naming a known issue code).

Run the site's tests with `pnpm --filter chavi-viz-site test`.

Installing runs `astro sync` (the `prepare` script), which writes the types
for `astro:content` into `site/.astro`. The root `vp check` needs them. If
they're missing, run `pnpm --filter chavi-viz-site exec astro sync`.
