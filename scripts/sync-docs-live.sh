#!/bin/sh
# Fast-forwards docs-live to a release's tag, which deploys the docs. With no
# argument the release is whatever npm's `latest` is.
#
#   scripts/sync-docs-live.sh [version]
set -eu

# shellcheck source=SCRIPTDIR/plain-version.sh
. "$(dirname "$0")/plain-version.sh"

if [ $# -gt 0 ]; then
  version=$1
elif ! version=$(npm view chavi-viz@latest version --loglevel=error 2>&1); then
  case $version in
    *E404*)
      echo "chavi-viz is not on npm yet: nothing to sync."
      exit 0
      ;;
  esac
  echo "$version" >&2
  exit 1
fi
require_plain_version "$version"

# What the remote says, never a local tag of the same name.
tag=refs/tags/v$version
found=0
git ls-remote --exit-code origin "$tag" > /dev/null || found=$?
if [ "$found" -eq 2 ]; then
  # npm's latest can be untagged: the placeholder that claims the name is.
  if [ $# -eq 0 ]; then
    echo "npm's latest is $version, which has no tag: nothing to sync."
    exit 0
  fi
  echo "the remote has no tag v$version" >&2
  exit 1
elif [ "$found" -ne 0 ]; then
  exit "$found"
fi
git fetch --quiet origin "+$tag:$tag"
commit=$(git rev-parse "$tag^{commit}")

git fetch --quiet origin +refs/heads/main:refs/remotes/origin/main
if ! git merge-base --is-ancestor "$commit" refs/remotes/origin/main; then
  echo "v$version is not on main" >&2
  exit 1
fi

if git ls-remote --exit-code origin refs/heads/docs-live > /dev/null; then
  git fetch --quiet origin +refs/heads/docs-live:refs/remotes/origin/docs-live
  if git merge-base --is-ancestor "$commit" refs/remotes/origin/docs-live; then
    echo "docs-live already has v$version."
    exit 0
  fi
fi

# Never forced, so a docs-live that has diverged fails here instead of being
# overwritten.
git push origin "$commit:refs/heads/docs-live"
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  echo "moved=true" >> "$GITHUB_OUTPUT"
fi
