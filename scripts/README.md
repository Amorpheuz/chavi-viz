# Scripts

Tools kept beside the package. None of them is published to npm.

## extract-vial-definition.py

Recovers a Vial board's `vial.json` from its firmware, for a board whose definition was never published. Vial builds the definition into the firmware, compressed with xz, and this finds it and writes it out. It reads the file you would flash, a `.uf2`, an Intel `.hex` or a raw `.bin`, and needs only Python 3.9 or later:

```sh
python3 scripts/extract-vial-definition.py firmware.uf2 vial.json
chavi import vial vial.json saved.vil
```

Leave out `vial.json` to write the definition to stdout. A summary of what it found goes to stderr, and it exits 1 when the file can't be read or holds no Vial definition.

The definition belongs to whoever wrote it, usually the board's maker. Check its licence before you share it or commit it anywhere.

## gen-two-rectangles.ts

Writes the section of `src/theme.css` that draws a Key with a second rectangle, such as an ISO Enter, as one shape. The outline is worked out in CSS from the Key's custom properties, which written by hand would be a few hundred lines of near-identical coordinates. The section sits between two marker comments; edit the script, not the section, then regenerate and format:

```sh
vpx scripts/gen-two-rectangles.ts
vp fmt src/theme.css
```

`--check` exits 1 when the section is out of date, and a unit test fails the same way.

## gen-issue-codes.ts

Writes `site/src/content/docs/reference/issue-codes.md`, the docs site's list of issue codes, from the catalogue in `src/issues.ts`, the record in `site/src/issue-codes/docs.ts` and the known-bad corpus. Edit the record, then regenerate and format; a unit test fails when the page is out of date:

```sh
vpx scripts/gen-issue-codes.ts
vp fmt site/src/content/docs/reference/issue-codes.md
```

## packed-suite.sh

Installs a packed tarball into an empty folder, as a user would, and runs the packed suite there with Node, Bun or Deno. CI runs it on every pull request:

```sh
scripts/packed-suite.sh chavi-viz-0.0.0.tgz node
```

## approve-release.sh

Approves a version CI has staged on npm, confirms npm serves it, then fast-forwards `docs-live` to its tag, which starts a deploy of the docs. npm asks for 2FA; pass `--otp=<code>` to give it up front. A version already approved on npmjs.com skips straight to moving `docs-live`:

```sh
scripts/approve-release.sh 0.1.0
```

The docs deploy then waits for approval: open the CI run on `docs-live`, choose **Review deployments**, tick `docs` and approve. CI keeps the built site for a day, so after that reject the deploy instead and re-run all jobs. Don't leave it waiting: runs on `docs-live` go one at a time, so it holds up the next deploy.

## sync-docs-live.sh

Fast-forwards `docs-live` to a release's tag, never forcing it, and prints where to approve the deploy. The tag must exist on the remote and be on `main`, and GitHub takes the push only if `check`, `test`, `pack` and `site` passed on its commit. With no argument the release is npm's `latest`, which is how the daily workflow calls it, and a `latest` with no tag is left alone without failing:

```sh
scripts/sync-docs-live.sh [version]
```

## plain-version.sh

Not run on its own: `approve-release.sh` and `sync-docs-live.sh` source it to reject anything but an `X.Y.Z` version before it names a git ref or reaches npm.

## check-tarball.sh

Runs `publint` and `attw` over a packed tarball. CI and the release build both call it:

```sh
scripts/check-tarball.sh chavi-viz-0.0.0.tgz
```
