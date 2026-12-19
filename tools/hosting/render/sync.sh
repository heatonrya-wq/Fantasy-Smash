#!/usr/bin/env bash
# Copy the committed API from this checkout into the Render staging repository and commit it there. Pushing that commit deploys it.
# Usage: bash tools/hosting/render/sync.sh <path to the staging repository>
set -euo pipefail
from="$(git rev-parse --show-toplevel)"; to="$1"; here=tools/hosting/render
git -C "$to" remote get-url origin | grep -q fantasy-smash-render-staging || { echo "not the Render staging repository: $to" >&2; exit 1; }
[ -z "$(git -C "$to" status --porcelain)" ] || { echo "uncommitted changes in $to" >&2; exit 1; }
git -C "$to" rm -rqf --ignore-unmatch .
git -C "$from" archive HEAD .dockerignore package.json package-lock.json apps/api/Dockerfile apps/api/package.json apps/api/src apps/web/package.json db/migrations db/seed/demo-season.json | tar -x -C "$to"
git -C "$from" show "HEAD:$here/render.yaml" > "$to/render.yaml"
git -C "$from" show "HEAD:$here/start-render-staging.ts" > "$to/apps/api/src/start-render-staging.ts"
git -C "$to" add -A
git -C "$to" commit -q -m "Update the staging API to Fantasy Smash $(git -C "$from" rev-parse --short HEAD)"
git -C "$to" show --stat --format='%h %s' HEAD | tail -20
