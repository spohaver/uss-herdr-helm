# Which Herdr app home a checkout works on. Sourced by install.sh,
# sync-from-herdr.sh and preview.sh, which set REPO first.
#
# A linked git worktree has its own private app home, so sessions working side
# by side never replace each other's files, and the person's app home only gets
# a branch's files when someone asks for that (--live) or it has landed on main.

LIVE_HOME="$HOME/.config/herdr-app"

# A linked worktree's git dir is <common dir>/worktrees/<name>.
GIT_DIR_PATH="$(git -C "$REPO" rev-parse --absolute-git-dir 2>/dev/null || true)"
case "$GIT_DIR_PATH" in
  */worktrees/*) LINKED=1; PREVIEW_NAME="${GIT_DIR_PATH##*/}" ;;
  *) LINKED=0; PREVIEW_NAME=main ;;
esac
PREVIEW_HOME="${XDG_CACHE_HOME:-$HOME/.cache}/uss-herdr-helm/$PREVIEW_NAME"

# app_home <live: 0|1>: --live first, then HERDR_APP_HOME, then where this checkout belongs.
app_home() {
  if [[ "$1" == 1 ]]; then echo "${HERDR_APP_HOME:-$LIVE_HOME}"
  elif [[ -n "${HERDR_APP_HOME:-}" ]]; then echo "$HERDR_APP_HOME"
  elif [[ "$LINKED" == 1 ]]; then echo "$PREVIEW_HOME"
  else echo "$LIVE_HOME"
  fi
}
