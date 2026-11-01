#!/bin/sh
# Installs a packed tarball into an empty folder, as a user would, and runs the
# packed suite there with one runtime.
#
#   scripts/packed-suite.sh <chavi-viz-x.y.z.tgz> <node|bun|deno>
set -eu

usage='usage: scripts/packed-suite.sh <chavi-viz-x.y.z.tgz> <node|bun|deno>'
tarball=${1:?$usage}
runtime=${2:?$usage}
case $runtime in
  node | bun | deno) ;;
  *) echo "$usage" >&2; exit 2 ;;
esac
if [ ! -f "$tarball" ]; then
  echo "no such tarball: $tarball" >&2
  exit 2
fi
tarball=$(realpath "$tarball")
suite=$(realpath "$(dirname "$0")/../test/packed")

dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
cp "$suite"/*.test.mjs "$suite"/*.json "$suite"/*.vil "$dir"
cd "$dir"
printf '{ "private": true, "type": "module" }\n' > package.json
npm install --no-audit --no-fund --ignore-scripts "$tarball"

case $runtime in
  node) node --test ;;
  bun) bun test ;;
  # The suite checks behaviour, not types; Deno's checker would want
  # @types/node for the node: imports. It runs the chavi bin as a process,
  # which needs the environment to pass on to it.
  deno) deno test --no-check --allow-read --allow-run --allow-env ;;
esac
