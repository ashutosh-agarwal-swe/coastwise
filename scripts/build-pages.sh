#!/usr/bin/env bash
# Puts the whole website together in _site: the latest release at the top, and this commit under staging/.
# Before the first release there is only this commit, which then goes to both. Run by .github/workflows/site.yml.
set -euo pipefail
npm run --silent package
live=dist/site
tag=$(gh release view --json tagName --jq .tagName 2>/dev/null || true)
if [ -n "$tag" ]; then
  [[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "The latest release is not a version: $tag" >&2; exit 1; }
  echo "Live: $tag"
  rm -rf .live && git worktree prune
  git worktree add --detach .live "refs/tags/$tag"
  (cd .live && node scripts/package.mjs)
  live=.live/dist/site
else
  echo "Live: this commit, as there is no release yet"
fi
rm -rf _site
cp -r "$live" _site
cp -r dist/staging _site/staging
stamp=$(node -p "require('./_site/version.json').files['index.html']")
echo "stamp=$stamp" >> "${GITHUB_OUTPUT:-/dev/stdout}"
