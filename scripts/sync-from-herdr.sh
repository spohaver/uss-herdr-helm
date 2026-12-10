#!/usr/bin/env bash
# Copies the live files from the Herdr app home back into this repo, after
# editing them in place (Herdr hot-reloads ~/.config/herdr-app, so that's where
# changes get tried). Then review with `git diff` and commit.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HOME_APP="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"

for f in layouts/uss-herdr-helm.json layouts/uss-herdr-helm.svg themes/uss-herdr-helm.json; do
  cp "$HOME_APP/$f" "$REPO/$f"
done
rsync -a --delete --exclude '*.d.ts' --exclude jsconfig.json "$HOME_APP/mods/helm-bridge/" "$REPO/mods/helm-bridge/"

git -C "$REPO" status --short
