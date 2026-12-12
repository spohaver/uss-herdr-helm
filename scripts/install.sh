#!/usr/bin/env bash
# Installs USS Herdr · Helm into a Herdr app home (default ~/.config/herdr-app).
#
#   scripts/install.sh              install or update
#   scripts/install.sh --dry-run    show what would change, change nothing
#   scripts/install.sh --uninstall  remove the layout, theme and mod
#
# Anything it replaces or removes is first copied to <home>/backup-uss-herdr-helm-<time>/.
# It also puts the Captain's hc template in ~/.config/herdr-core/templates and its role
# (the system prompt the template loads) in ~/.config/herdr-core/captain-role.md.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HOME_APP="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
# hc's templates (the Captain's) live beside its own settings, not in the app home.
HC_TEMPLATES="$HOME/.config/herdr-core/templates"
TEMPLATES=(captain.md)
# The Captain's role, loaded by the template as a system prompt (the path is in captain.md).
HC_ROLES="$HOME/.config/herdr-core"
ROLES=(captain-role.md)
MODE="install"
case "${1:-}" in
  --dry-run) MODE="dry-run" ;;
  --uninstall) MODE="uninstall" ;;
  "") ;;
  -h|--help) sed -n '2,8p' "$0"; exit 0 ;;
  *) echo "unknown option: $1" >&2; exit 2 ;;
esac

if [[ ! -d "$HOME_APP" ]]; then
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
  for t in "${TEMPLATES[@]}"; do
    [[ -e "$HC_TEMPLATES/$t" ]] || continue
    mkdir -p "$BACKUP/hc-templates"; cp -a "$HC_TEMPLATES/$t" "$BACKUP/hc-templates/$t"; rm -f "$HC_TEMPLATES/$t"
  done
  for t in "${ROLES[@]}"; do
    [[ -e "$HC_ROLES/$t" ]] || continue
    mkdir -p "$BACKUP/hc-templates"; cp -a "$HC_ROLES/$t" "$BACKUP/hc-templates/$t"; rm -f "$HC_ROLES/$t"
  done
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
# hc templates: backed up beside the rest, under hc-templates/.
for t in "${TEMPLATES[@]}"; do
  if [[ -e "$HC_TEMPLATES/$t" ]] && cmp -s "$REPO/templates/$t" "$HC_TEMPLATES/$t"; then continue; fi
  if [[ "$MODE" == "dry-run" ]]; then echo "  would copy     hc template $t"; continue; fi
  if [[ -e "$HC_TEMPLATES/$t" ]]; then mkdir -p "$BACKUP/hc-templates"; cp -a "$HC_TEMPLATES/$t" "$BACKUP/hc-templates/$t"; fi
  mkdir -p "$HC_TEMPLATES"; cp "$REPO/templates/$t" "$HC_TEMPLATES/$t"
  echo "  copied         hc template $t"
done
for t in "${ROLES[@]}"; do
  if [[ -e "$HC_ROLES/$t" ]] && cmp -s "$REPO/templates/$t" "$HC_ROLES/$t"; then continue; fi
  if [[ "$MODE" == "dry-run" ]]; then echo "  would copy     hc role $t"; continue; fi
  if [[ -e "$HC_ROLES/$t" ]]; then mkdir -p "$BACKUP/hc-templates"; cp -a "$HC_ROLES/$t" "$BACKUP/hc-templates/$t"; fi
  mkdir -p "$HC_ROLES"; cp "$REPO/templates/$t" "$HC_ROLES/$t"
  echo "  copied         hc role $t"
done
[[ -d "$BACKUP" ]] && echo "Backup of replaced files: $BACKUP"


if [[ "$MODE" == "install" ]] && command -v herdr-app >/dev/null; then
  for m in "${MODS[@]}"; do
    herdr-app check "$HOME_APP/mods/$m" 2>&1 | grep -E '^check (passed|failed)' || true
  done
  echo
  echo "Show it: ctrl-shift-l in Herdr, or: herdr-app do layout.switch --name uss-herdr-helm"
fi
