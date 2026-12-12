#!/usr/bin/env bash
# Copies the files from a Herdr app home back into this repo, after editing them
# in place (Herdr hot-reloads its app home, so changes can be tried there). Then
# review with `git diff` and commit.
#
#   scripts/sync-from-herdr.sh          from the app home install.sh writes for this checkout
#   scripts/sync-from-herdr.sh --live   from a linked worktree: from your own app home
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
. "$REPO/scripts/app-home.sh"
LIVE=0
case "${1:-}" in
  --live) LIVE=1 ;;
  "") ;;
  -h|--help) sed -n '2,7p' "$0"; exit 0 ;;
  *) echo "unknown option: $1" >&2; exit 2 ;;
esac
HOME_APP="$(app_home "$LIVE")"
if [[ ! -d "$HOME_APP/mods/helm-bridge" ]]; then
  echo "Nothing installed in $HOME_APP. Run scripts/install.sh first." >&2
  exit 1
fi
echo "Copying from $HOME_APP"

for f in layouts/uss-herdr-helm.json layouts/uss-herdr-helm.svg themes/uss-herdr-helm.json; do
  cp "$HOME_APP/$f" "$REPO/$f"
done
for m in helm-bridge helm-sessions; do
  rsync -a --delete --exclude '*.d.ts' --exclude jsconfig.json "$HOME_APP/mods/$m/" "$REPO/mods/$m/"
done

git -C "$REPO" status --short
