#!/usr/bin/env bash
# Installs USS Herdr · Helm into a Herdr app home.
#
#   scripts/install.sh              install or update
#   scripts/install.sh --dry-run    show what would change, change nothing
#   scripts/install.sh --uninstall  remove the layout, theme and mod
#   scripts/install.sh --live       from a linked worktree: your own app home, not the worktree's
#
# The app home is ~/.config/herdr-app (HERDR_APP_HOME picks another). Run from a
# linked git worktree, it is the worktree's own copy instead (see
# scripts/preview.sh), so sessions don't replace each other's files.
# Anything it replaces or removes is first copied to <home>/backup-uss-herdr-helm-<time>/.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
. "$REPO/scripts/app-home.sh"
MODE="install"
LIVE=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) MODE="dry-run" ;;
    --uninstall) MODE="uninstall" ;;
    --live) LIVE=1 ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

HOME_APP="$(app_home "$LIVE")"
PRIVATE=0
[[ "$HOME_APP" == "$PREVIEW_HOME" ]] && PRIVATE=1
if [[ "$PRIVATE" == 1 ]]; then
  echo "Using this checkout's own app home, $HOME_APP (yours is left alone; --live installs into it)."
  [[ "$MODE" == "dry-run" ]] || mkdir -p "$HOME_APP"
elif [[ ! -d "$HOME_APP" ]]; then
  echo "No Herdr app home at $HOME_APP. Open the Herdr app once, or set HERDR_APP_HOME." >&2
  exit 1
fi

# What this package owns inside the app home.
FILES=(layouts/uss-herdr-helm.json layouts/uss-herdr-helm.svg themes/uss-herdr-helm.json)
# helm-sessions is Mission Control's Sessions mod (see NOTICE.md).
MODS=(helm-bridge helm-sessions)
# Mods earlier versions shipped and this one doesn't: removed on install (backed up first).
# GitHub, GitLab and Jira are helm-bridge's own views now.
RETIRED=(helm-github helm-gitlab helm-jira)
# hc files an earlier version put in ~/.config/herdr-core (the Captain is plain Claude Code now):
# removed on install, backed up first.
HC_RETIRED=(templates/captain.md captain-role.md)
HC_HOME="$HOME/.config/herdr-core"
[[ "$PRIVATE" == 1 ]] && HC_RETIRED=() # the person's, not a private copy's

STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$HOME_APP/backup-uss-herdr-helm-$STAMP"
backup() { # path relative to the app home
  [[ -e "$HOME_APP/$1" ]] || return 0
  if [[ "$MODE" == "dry-run" ]]; then echo "  would back up  $1"; return 0; fi
  mkdir -p "$BACKUP/$(dirname "$1")"
  cp -a "$HOME_APP/$1" "$BACKUP/$1"
}

if [[ "$MODE" == "uninstall" ]]; then
  for f in "${FILES[@]}"; do backup "$f"; rm -f "$HOME_APP/$f"; done
  for m in "${MODS[@]}" "${RETIRED[@]}"; do backup "mods/$m"; rm -rf "$HOME_APP/mods/$m"; done
  echo "Removed. Backup: $BACKUP"
  echo "Switch layouts with ctrl-shift-l if the helm was showing."
  exit 0
fi

echo "Installing USS Herdr · Helm into $HOME_APP"
for f in "${FILES[@]}"; do
  if [[ -e "$HOME_APP/$f" ]] && cmp -s "$REPO/$f" "$HOME_APP/$f"; then continue; fi
  backup "$f"
  if [[ "$MODE" == "dry-run" ]]; then echo "  would copy     $f"; else mkdir -p "$HOME_APP/$(dirname "$f")"; cp "$REPO/$f" "$HOME_APP/$f"; echo "  copied         $f"; fi
done
for m in "${MODS[@]}"; do
  if [[ -d "$HOME_APP/mods/$m" ]] && diff -rq -x '*.d.ts' -x jsconfig.json "$REPO/mods/$m" "$HOME_APP/mods/$m" >/dev/null 2>&1; then continue; fi
  backup "mods/$m"
  if [[ "$MODE" == "dry-run" ]]; then echo "  would copy     mods/$m/"; continue; fi
  mkdir -p "$HOME_APP/mods/$m"
  # Replace the mod's own files; Herdr's generated jsconfig.json and .d.ts files stay.
  rsync -a --delete --exclude '*.d.ts' --exclude jsconfig.json "$REPO/mods/$m/" "$HOME_APP/mods/$m/"
  echo "  copied         mods/$m/"
done
for m in "${RETIRED[@]}"; do
  [[ -d "$HOME_APP/mods/$m" ]] || continue
  backup "mods/$m"
  if [[ "$MODE" == "dry-run" ]]; then echo "  would remove   mods/$m/ (retired)"; continue; fi
  rm -rf "$HOME_APP/mods/$m"
  echo "  removed        mods/$m/ (retired)"
done
for f in ${HC_RETIRED[@]+"${HC_RETIRED[@]}"}; do # bash 3.2 (macOS) trips on an empty array
  [[ -e "$HC_HOME/$f" ]] || continue
  if [[ "$MODE" == "dry-run" ]]; then echo "  would remove   hc $f (retired)"; continue; fi
  mkdir -p "$BACKUP/hc"; cp -a "$HC_HOME/$f" "$BACKUP/hc/$(basename "$f")"; rm -f "$HC_HOME/$f"
  echo "  removed        hc $f (retired)"
done
[[ -d "$BACKUP" ]] && echo "Backup of replaced files: $BACKUP"


if [[ "$MODE" == "install" ]] && command -v herdr-app >/dev/null; then
  for m in "${MODS[@]}"; do
    herdr-app check "$HOME_APP/mods/$m" 2>&1 | grep -E '^check (passed|failed)' || true
  done
  echo
  if [[ "$PRIVATE" == 1 ]]; then
    echo "See it: scripts/preview.sh start, then scripts/preview.sh shot <file.png>"
  else
    echo "Show it: ctrl-shift-l in Herdr, or: herdr-app do layout.switch --name uss-herdr-helm"
  fi
fi
