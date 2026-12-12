#!/bin/sh
# The Captain's request to the helm: Jira, Issues and PRs/MRs through the panels' own code
# (liaison.js), and closing out a crew member (closeout.js). The request is JSON on standard
# input, or the first argument; the reply is printed:
# { "ok": true, "result": ... } or { "ok": false, "error": "..." }.
#
#   sh ask.sh <<'EOF'
#   { "op": "jira.list", "cwd": "/path/to/repo" }
#   EOF
set -eu

dir=$(mktemp -d "${TMPDIR:-/tmp}/helm-ask.XXXXXX")
req="$dir/request.json"
trap 'rm -f "$req" "$req.out" "$req.done"; rmdir "$dir"' EXIT
if [ $# -gt 0 ]; then printf '%s' "$1" > "$req"; else cat > "$req"; fi
herdr-app do "helm-bridge.ask:$req" >/dev/null

# The command is answered at once; the reply file appears when the work is done.
i=0
while [ ! -f "$req.done" ]; do
  i=$((i + 1))
  if [ "$i" -gt 360 ]; then
    echo '{ "ok": false, "error": "No answer from the helm in 3 minutes. Is it the shown layout? A change may still have happened: read before sending it again." }'
    exit 1
  fi
  sleep 0.5
done
cat "$req.out"
