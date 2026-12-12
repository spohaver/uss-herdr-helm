#!/usr/bin/env bash
# Copies the live files from the Herdr app home back into this repo, after
# editing them in place (Herdr hot-reloads ~/.config/herdr-app, so that's where
# changes get tried). Then review with `git diff` and commit.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HOME_APP="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
HC_TEMPLATES="${HC_TEMPLATES_DIR:-$HOME/.config/herdr-core/templates}"

for f in layouts/uss-herdr-helm.json layouts/uss-herdr-helm.svg themes/uss-herdr-helm.json; do
  cp "$HOME_APP/$f" "$REPO/$f"
done
for m in helm-bridge helm-sessions; do
  rsync -a --delete --exclude '*.d.ts' --exclude jsconfig.json "$HOME_APP/mods/$m/" "$REPO/mods/$m/"
done
# hc templates (the Captain's) live beside hc's own settings.
mkdir -p "$REPO/templates"
for t in captain.md; do
  [[ -e "$HC_TEMPLATES/$t" ]] && cp "$HC_TEMPLATES/$t" "$REPO/templates/$t"
done

git -C "$REPO" status --short
