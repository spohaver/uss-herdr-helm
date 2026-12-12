#!/usr/bin/env bash
# A private Herdr for this checkout, to try a change without touching the
# person's window: its own app home (scripts/app-home.sh), its own herdr-core
# session, and a virtual display, so nothing appears on screen. Linux only.
# A developer tool, not a sandbox: it runs this checkout's code as you.
#
#   scripts/preview.sh start           install this checkout and start it (again: reinstall)
#   scripts/preview.sh shot x.png      any herdr-app command, against it:
#   scripts/preview.sh status          status, ls, do, check, shot
#   scripts/preview.sh stop            end it and its terminals
#   scripts/preview.sh remove          stop it and delete its app home
#
# Screenshots need Xvfb (apt install xvfb; XVFB=<path> names another copy).
# Without it the preview runs headless: status, ls and do work, shot doesn't.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
. "$REPO/scripts/app-home.sh"

usage() { sed -n '2,14p' "$0"; }
case "${1:-}" in
  ""|-h|--help) usage; exit 0 ;;
esac
if [[ "$(uname -s)" != Linux ]]; then
  echo "preview.sh needs Linux. Elsewhere: HERDR_APP_HOME=$PREVIEW_HOME scripts/install.sh, then open a Herdr on it." >&2
  exit 1
fi

# Everything below talks to the private app home and core, never the person's.
export HERDR_APP_HOME="$PREVIEW_HOME" HC_SESSION="helm-preview-$PREVIEW_NAME"
export HERDR_APP_NO_UPDATE=1 HERDR_TELEMETRY=0
unset HC_TERMINAL_SOCKET HC_TERMINAL_ID

running() { herdr-app status >/dev/null 2>&1; }

# Ends a process this script started: the pid must still be that program, with this
# preview's app home. The person's app is a herdr-app too, and a pid file left by a
# reboot or a crash can name a pid that has been used again.
end_pid() { # pid file, program name
  local pid
  [[ -f "$1" ]] || return 0
  pid="$(cat "$1")"
  if [[ "$(cat "/proc/$pid/comm" 2>/dev/null)" == "$2" ]] &&
     grep -qzxF "HERDR_APP_HOME=$PREVIEW_HOME" "/proc/$pid/environ" 2>/dev/null; then
    kill "$pid" 2>/dev/null || true
    for _ in $(seq 50); do [[ -d "/proc/$pid" ]] || break; sleep 0.1; done
  fi
  rm -f "$1"
}

stop() {
  local t
  end_pid "$PREVIEW_HOME/preview-app.pid" herdr-app
  end_pid "$PREVIEW_HOME/preview-x.pid" Xvfb
  # The private core keeps its terminals across restarts, so end them first (HC_SESSION is set above).
  for t in $(hc ls --all 2>/dev/null | python3 -c 'import json,sys; print(*[t["address"] for t in json.load(sys.stdin)["terminals"]])' 2>/dev/null); do
    hc kill "$t" >/dev/null 2>&1 || true
    hc rm "$t" >/dev/null 2>&1 || true
  done
  hc server stop >/dev/null 2>&1 || true
}

start() {
  "$REPO/scripts/install.sh"
  if running; then echo "Preview already running: it reloads what was just installed."; return; fi
  stop
  # The person's integration setup (which Jira, which project), once; a window wide
  # enough for the helm; and no first-run welcome over it.
  if [[ -d "$LIVE_HOME/integrations" && ! -e "$PREVIEW_HOME/integrations" ]]; then
    cp -a "$LIVE_HOME/integrations" "$PREVIEW_HOME/integrations"
  fi
  [[ -e "$PREVIEW_HOME/window.json" ]] ||
    echo '{"state":"windowed","bounds":[0,0,1920,1100]}' > "$PREVIEW_HOME/window.json"
  [[ -e "$PREVIEW_HOME/shared.json" ]] ||
    echo '{"frame.welcomed":"skipped"}' > "$PREVIEW_HOME/shared.json"

  local xvfb display="" auth="$PREVIEW_HOME/preview-xauth"
  xvfb="${XVFB:-$(command -v Xvfb || true)}"
  rm -f "$auth"
  if [[ -n "$xvfb" ]]; then
    # A cookie, so no other account can watch or drive the preview's display. One
    # entry for any host and number: Xvfb picks the number as it starts.
    (umask 077; python3 -I -c 'import os, struct, sys
name = b"MIT-MAGIC-COOKIE-1"
sys.stdout.buffer.write(struct.pack(">4H", 0xFFFF, 0, 0, len(name)) + name + struct.pack(">H", 16) + os.urandom(16))' > "$auth")
    : > "$PREVIEW_HOME/preview-display"
    setsid "$xvfb" -displayfd 3 -screen 0 1920x1100x24 -nolisten tcp -auth "$auth" \
      3> "$PREVIEW_HOME/preview-display" > "$PREVIEW_HOME/preview-x.log" 2>&1 &
    echo $! > "$PREVIEW_HOME/preview-x.pid"
    for _ in $(seq 100); do [[ -s "$PREVIEW_HOME/preview-display" ]] && break; sleep 0.1; done
    if [[ ! -s "$PREVIEW_HOME/preview-display" ]]; then
      echo "Xvfb didn't start: see $PREVIEW_HOME/preview-x.log" >&2; stop; exit 1
    fi
    display=":$(cat "$PREVIEW_HOME/preview-display")"
  else
    echo "No Xvfb: running headless, so shot won't work (apt install xvfb)."
  fi

  # Never the person's display: the virtual one, or none at all. Nor the session of
  # an agent running this script, which preview terminals would otherwise join.
  local v clean=(env -u DISPLAY -u WAYLAND_DISPLAY)
  for v in $(compgen -e); do
    case "$v" in
      CLAUDECODE|CLAUDE_PID|CLAUDE_EFFORT|AI_AGENT|GIT_EDITOR|HC_SCOPE|OSC7577_TOKEN|\
      CLAUDE_CODE_CHILD_*|CLAUDE_CODE_SESSION_*|CLAUDE_CODE_MESSAGING_*|CLAUDE_CODE_ENTRYPOINT|CLAUDE_CODE_EXECPATH)
        clean+=(-u "$v") ;;
    esac
  done
  clean+=(XAUTHORITY="$auth")
  [[ -z "$display" ]] || clean+=(DISPLAY="$display")

  # herdr-core asks the systemd user manager for the desktop's environment each time
  # it opens a terminal, and that DISPLAY beats the core's. So the preview's core
  # gets a busctl, first in its PATH, that fails that one query.
  local bin="$PREVIEW_HOME/preview-bin" busctl
  busctl="$(PATH="${PATH//"$bin:"/}" command -v busctl || true)"
  mkdir -p "$bin"
  if [[ -n "$busctl" ]]; then
    cat > "$bin/busctl" <<SHIM
#!/bin/sh
# Written by scripts/preview.sh.
case "\$*" in *"org.freedesktop.systemd1.Manager Environment"*) exit 1 ;; esac
exec $(printf '%q' "$busctl") "\$@"
SHIM
    chmod +x "$bin/busctl"
  fi

  # Terminals get the core's environment, so start the core here. One the app starts
  # drops HERDR_APP_HOME, and herdr-app in its terminals then drives the person's window.
  # With no virtual display the core still gets a DISPLAY, one nothing serves: the core
  # leaves that out of terminals, while an unset one is filled in by systemd.
  "${clean[@]}" PATH="$bin:$PATH" DISPLAY="${display:-:9999}" WAYLAND_DISPLAY=helm-preview-none \
    hc server start >/dev/null
  # Ask a terminal what it got: a herdr-core that finds the display some other way
  # must not hand out the person's.
  local got
  got="$("${clean[@]}" hc run --name display-check --no-parent --no-notify --timeout 20 \
    sh -c 'echo "DISPLAY=$DISPLAY"' || true)"
  hc rm display-check >/dev/null 2>&1 || true
  if [[ "$got" != "DISPLAY=$display" ]]; then
    echo "Not starting: a preview terminal should get DISPLAY=$display, but answered '$got'." >&2
    stop; exit 1
  fi
  "${clean[@]}" setsid herdr-app > "$PREVIEW_HOME/preview-app.log" 2>&1 &
  echo $! > "$PREVIEW_HOME/preview-app.pid"
  for _ in $(seq 150); do running && break; sleep 0.2; done
  if ! running; then
    echo "The preview didn't start: see $PREVIEW_HOME/preview-app.log" >&2; stop; exit 1
  fi
  herdr-app do layout.switch --name uss-herdr-helm >/dev/null
  herdr-app do space.new --name "$PREVIEW_NAME" --folder "$REPO" >/dev/null
  echo "Preview running. scripts/preview.sh shot <file.png>; scripts/preview.sh stop when done."
}

case "$1" in
  start) start ;;
  stop) stop ;;
  remove) stop; rm -rf "$PREVIEW_HOME" ;;
  *) exec herdr-app "$@" ;;
esac
