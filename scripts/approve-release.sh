#!/bin/sh
# Approves a version CI staged on npm, then starts a deploy of the docs with it,
# which waits for the owner to approve it on GitHub. npm asks for 2FA here;
# anything after the version goes to `npm stage approve`.
#
#   scripts/approve-release.sh <version> [--otp=<code>]
set -eu

# shellcheck source=SCRIPTDIR/plain-version.sh
. "$(dirname "$0")/plain-version.sh"

usage='usage: scripts/approve-release.sh <version> [--otp=<code>]'
version=${1:?$usage}
shift
require_plain_version "$version"

serves() {
  [ "$(npm view "chavi-viz@$version" version --loglevel=error 2> /dev/null || true)" = "$version" ]
}

# Already served means it was approved on npmjs.com, or an earlier run stopped
# before moving docs-live.
if serves; then
  echo "npm already serves $version."
else
  staged=$(npm stage list chavi-viz --json)
  # `npm stage list` takes no version, so the match is made here.
  # shellcheck disable=SC2016 # the quoted text is JavaScript, not shell
  id=$(STAGED=$staged VERSION=$version node -e '
    const found = JSON.parse(process.env.STAGED).filter(
      (item) => item.packageName === "chavi-viz" && item.version === process.env.VERSION,
    );
    if (found.length !== 1) {
      console.error(`nothing staged for ${process.env.VERSION} to approve (found ${found.length})`);
      process.exit(1);
    }
    console.log(found[0].id);
  ')
  npm stage approve "$id" "$@"

  # The registry can take a moment to serve what it just accepted.
  attempt=0
  until serves; do
    attempt=$((attempt + 1))
    if [ "$attempt" -ge 24 ]; then
      echo "npm is not serving $version after approval: docs-live was not moved" >&2
      exit 1
    fi
    sleep 5
  done
fi

"$(dirname "$0")/sync-docs-live.sh" "$version"
