#!/bin/sh
# Fast-forwards docs-live to a release's tag, which starts a deploy of the docs.
# The deploy waits for the owner to approve it on GitHub. With no argument the
# release is whatever npm's `latest` is.
#
#   scripts/sync-docs-live.sh [version]
set -eu

# shellcheck source=SCRIPTDIR/plain-version.sh
. "$(dirname "$0")/plain-version.sh"

if [ $# -gt 0 ]; then
  version=$1
else
  # stderr kept apart, so a warning on success can't end up in the version.
  npm_err=$(mktemp)
  trap 'rm -f "$npm_err"' EXIT
  if ! version=$(npm view chavi-viz@latest version --loglevel=error 2> "$npm_err"); then
    if grep -q E404 "$npm_err"; then
      echo "chavi-viz is not on npm yet: nothing to sync."
      exit 0
    fi
    cat "$npm_err" >&2
    exit 1
  fi
fi
require_plain_version "$version"

runs="https://github.com/Amorpheuz/chavi-viz/actions/workflows/ci.yml?query=branch%3Adocs-live"

# What the remote says, never a local tag of the same name.
tag=refs/tags/v$version
# 2 means the remote has no such tag; anything else non-zero is an error.
tag_status=0
git ls-remote --exit-code origin "$tag" > /dev/null || tag_status=$?
if [ "$tag_status" -eq 2 ]; then
  # npm's latest can be untagged: the placeholder that claims the name is.
  if [ $# -eq 0 ]; then
    echo "npm's latest is $version, which has no tag: nothing to sync."
    exit 0
  fi
  echo "the remote has no tag v$version" >&2
  exit 1
elif [ "$tag_status" -ne 0 ]; then
  exit "$tag_status"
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
    echo "docs-live already has v$version. If its deploy is still waiting, approve it there:"
    echo "$runs"
    exit 0
  fi
fi

# Never forced, so a docs-live that has diverged fails here instead of being
# overwritten.
git push origin "$commit:refs/heads/docs-live"
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  echo "moved=true" >> "$GITHUB_OUTPUT"
fi

# CI keeps the built site for a day (docs-dist in ci.yml), and runs on docs-live
# one at a time.
cat << EOF
Once CI has built the docs, their deploy waits for your approval:
$runs
Approve it within a day. After that, reject it and re-run all jobs. Left waiting, it holds up the next deploy.
EOF
