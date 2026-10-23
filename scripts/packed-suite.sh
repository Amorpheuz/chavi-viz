#!/bin/sh
# Installs a packed tarball into an empty folder, as a user would, and runs the
# packed suite there with one runtime.
#
#   scripts/packed-suite.sh <chavi-viz-x.y.z.tgz> <node|bun|deno>
set -eu

tarball=$(realpath "$1")
runtime=$2
suite=$(realpath "$(dirname "$0")/../test/packed")

dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
cp "$suite"/*.test.mjs "$dir"
cd "$dir"
printf '{ "private": true, "type": "module" }\n' > package.json
npm install --no-audit --no-fund --ignore-scripts "$tarball"

case $runtime in
  node) node --test ;;
  bun) bun test ;;
  # The suite checks behaviour, not types; Deno's checker would want
  # @types/node for the node: imports.
  deno) deno test --no-check --allow-read ;;
  *) echo "unknown runtime: $runtime" >&2; exit 2 ;;
esac
