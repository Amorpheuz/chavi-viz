# shellcheck shell=sh
# Sourced by the release scripts. Only X.Y.Z passes: the releases here have no
# prereleases, and the value goes on to name a git ref.
require_plain_version() {
  if ! printf '%s\n' "$1" | grep -Eq '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'; then
    echo "'$1' is not a plain version (X.Y.Z)" >&2
    exit 2
  fi
}
