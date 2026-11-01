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

## packed-suite.sh

Installs a packed tarball into an empty folder, as a user would, and runs the packed suite there with Node, Bun or Deno. CI runs it on every pull request:

```sh
scripts/packed-suite.sh chavi-viz-0.0.0.tgz node
```
