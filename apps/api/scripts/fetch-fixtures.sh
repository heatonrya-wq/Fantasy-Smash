#!/usr/bin/env bash
# Downloads sample Slippi replays from the slippi-js repo (LGPL-3.0) for parser tests. Not committed.
set -euo pipefail
dest="$(cd "$(dirname "$0")/.." && pwd)/test/fixtures"
tmp="$(mktemp -d)"
git clone -q --depth 1 --filter=blob:none --sparse https://github.com/project-slippi/slippi-js.git "$tmp/repo"
git -C "$tmp/repo" sparse-checkout set slp
for f in doubles.slp sheik_vs_ics_yoshis.slp test.slp ranked_game1_tiebreak.slp unranked_game1.slp; do
  cp "$tmp/repo/slp/$f" "$dest/$f"
done
rm -rf "$tmp"
echo "fixtures in $dest"
