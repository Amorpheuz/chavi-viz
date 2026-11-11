#!/bin/sh
# Lints a packed tarball's manifest and types, for CI and the release build.
#
#   scripts/check-tarball.sh <chavi-viz-x.y.z.tgz>
set -eu

tarball=${1:?usage: scripts/check-tarball.sh <chavi-viz-x.y.z.tgz>}
pnpm exec publint --strict "$tarball"
# attw checks types, which a stylesheet has none of. The tarball goes first,
# since --exclude-entrypoints takes every argument after it.
pnpm exec attw "$tarball" --profile esm-only --exclude-entrypoints ./base.css ./theme.css
