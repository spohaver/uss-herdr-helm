#!/bin/sh
# The Captain's way to launch crew from a machine with only Herdr core (no herdr-app here).
# It leaves a request in ~/.cache/herdr-helm/requests; the helm, on the owner's computer, looks
# there every 15 seconds while a Captain runs on this machine, runs the same engage as the
# queue's ▶ button and answers in a file next to the request. The reply is printed:
# { "ok": true|false, "status": "started"|"open"|"refused"|"asked"|"error", "text": "..." }.
# The helm copies this script to ~/.cache/herdr-helm/engage.sh when it starts the Captain.
#
#   sh engage.sh <bead id> <main checkout>
set -eu

if [ $# -ne 2 ]; then echo 'usage: sh engage.sh <bead id> <main checkout>' >&2; exit 2; fi
bead=$1
cwd=$2
case $bead in
  ''|-*|*[!A-Za-z0-9._-]*) echo '{ "ok": false, "status": "error", "text": "That is not a bead id." }'; exit 1 ;;
esac
esc=$(printf %s "$cwd" | sed 's/\\/\\\\/g; s/"/\\"/g')

umask 077
dir="$HOME/.cache/herdr-helm/requests"
mkdir -p "$dir"
name="req-$(date +%s)-$$"
tmp="$dir/.$name.tmp"
req="$dir/$name.json"
trap 'rm -f "$tmp" "$req" "$req.out" "$req.done"' EXIT

# Written aside and moved in, so the helm never reads half a request.
printf '{"type":"engage","bead":"%s","cwd":"%s"}\n' "$bead" "$esc" > "$tmp"
mv "$tmp" "$req"

i=0
while [ ! -f "$req.done" ]; do
  i=$((i + 1))
  if [ "$i" -gt 240 ]; then
    echo '{ "ok": false, "status": "error", "text": "No answer from the helm in 2 minutes, so the request was withdrawn. Is the helm the layout the owner is showing, with the Captain option on? Look at hc ls before asking again: it may have started." }'
    exit 1
  fi
  sleep 0.5
done
cat "$req.out"
