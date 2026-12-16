import { exec, readTextFile, appHome, shared, setShared, layoutOptions, checking } from "herdr";
import { captains } from "./captains.js";

// A Captain on a machine with only Herdr core cannot run `herdr-app do ...`, so it asks for
// a launch the other way round: engage.sh leaves a request file in ~/.cache/herdr-helm/requests
// on its own machine, and the helm (here, on the owner's computer) looks in that folder every
// POLL_MS, only while a Captain runs on that machine. A request runs the same path as the
// queue's ▶ (queue.js captainEngage: the same guard, the same refusals, the same question to
// the owner for a claimed bead) and is answered in `<request>.out`, then `<request>.done`:
// the request, .out and .done protocol of ask.sh, with the helm polling instead of being told.
//
// Everything in that folder is untrusted input, since anything on that machine can write there.
// The only request is { "type": "engage", "bead": <id>, "cwd": <a running Captain's checkout> }.
// The machine is the one the file was found on, never what the file says; nothing in it can
// confirm anything; a request that isn't exactly that is answered with an error and dropped.

export const POLL_MS = 15000;
const NAME = /^req-[A-Za-z0-9-]{1,48}\.json$/;
const BEAD = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const PER_POLL = 5;

// Prints one line per unanswered request, "<file>\t<content, newlines made spaces>", after
// dropping files that are too old: requests after 3 minutes (the Captain gave up long
// before), replies after 10. Symlinks are never read.
const LIST = [
  'd="$HOME/.cache/herdr-helm/requests"; [ -d "$d" ] || exit 0',
  `find "$d" -maxdepth 1 -type f \\( -name 'req-*.json' -mmin +3 -o -name 'req-*.out' -mmin +10 -o -name 'req-*.done' -mmin +10 \\) -exec rm -f {} + 2>/dev/null`,
  'for f in "$d"/req-*.json; do',
  '  [ -f "$f" ] && [ ! -L "$f" ] && [ ! -e "$f.done" ] || continue',
  `  printf '%s\\t' "\${f##*/}"; head -c 2048 "$f" | tr '\\n\\r' '  '; echo`,
  "done",
].join("\n");

// The reply, then the done marker, then the request itself goes.
const PUT = 'd="$HOME/.cache/herdr-helm/requests"; f="$d/$2"; printf %s "$1" > "$f.out" && : > "$f.done"; rm -f "$f"';

// Pure: one listing line and the checkouts of the Captains running on that machine ->
// { name, bead, cwd } for a good request, or { name, error }. Null for a line that has no
// usable file name (nothing to answer).
export function parseLine(line, repos) {
  const tab = line.indexOf("\t");
  const name = tab < 0 ? "" : line.slice(0, tab);
  if (!NAME.test(name)) return null;
  let r;
  try { r = JSON.parse(line.slice(tab + 1)); } catch { return { name, error: "The request is not valid JSON." }; }
  if (!r || typeof r !== "object" || Array.isArray(r)) return { name, error: "The request is not a JSON object." };
  if (r.type !== "engage") return { name, error: `The only request is "engage"; got ${JSON.stringify(String(r.type)).slice(0, 40)}.` };
  if (typeof r.bead !== "string" || !BEAD.test(r.bead)) return { name, error: `"bead" is a bead id.` };
  if (typeof r.cwd !== "string" || !repos.includes(r.cwd)) return { name, error: `"cwd" is not the checkout of a Captain running on this machine. Give the main checkout from your first message.` };
  return { name, bead: r.bead, cwd: r.cwd };
}

// Hands an engage to the queue (shared helm.captain), which does what its ▶ does. `reply` is the
// request file to answer once it has (null for the Captain's own `herdr-app do` command).
export function sendEngage({ id, on, cwd, reply = null }) {
  const reqs = shared("helm.captain")?.reqs ?? [];
  const seq = Math.max(Date.now(), ...reqs.map((r) => r.seq + 1));
  setShared("helm.captain", { reqs: [...reqs, { seq, id, on: on || null, cwd, reply }].slice(-20) });
}

// Answers a request file on machine `on`. `result` is { status, text } (or a bare error text).
export async function reply(on, name, result) {
  if (!on || !NAME.test(String(name))) return;
  const body = typeof result === "string" ? { ok: false, status: "error", text: result } : { ok: result.status === "started" || result.status === "open", ...result };
  await exec("sh", ["-c", PUT, "sh", `${JSON.stringify(body)}\n`, name], { on, timeout: 10000 }).catch(() => null);
}

// Puts one of the mod's scripts in the machine's ~/.cache/herdr-helm and returns its path
// there. Null when the copy failed, or (`needs`) when that program is missing there. The text
// rides as an argument, since a mod's exec takes none on standard input.
export async function putScript(on, file, needs = null) {
  const script = await readTextFile(`${appHome()}/mods/helm-bridge/${file}`).catch(() => null);
  if (!script) return null;
  const test = needs ? `command -v ${needs} >/dev/null && ` : "";
  const put = `${test}f="$HOME/.cache/herdr-helm/${file}" && mkdir -p "\${f%/*}" && printf %s "$1" > "$f" && printf %s "$f"`;
  const r = await exec("sh", ["-c", put, "sh", script], { on, timeout: 20000 }).catch(() => null);
  return r?.code === 0 && r.stdout.trim() ? r.stdout.trim() : null;
}

// The poller, started by the top bar.
export class Requests {
  constructor() { this.polling = false; this.queued = new Set(); }

  init(cx) {
    if (checking()) return;
    cx.timer.every(POLL_MS, (cx) => cx.spawn(async () => this.poll()));
  }

  // The remote machines with a Captain running, each with its Captains' checkouts. None: no
  // polling at all.
  machines() {
    const by = new Map();
    if (layoutOptions()?.captain !== true) return by;
    for (const c of captains(null, null).others) {
      if (!c.on || !c.dir) continue;
      by.set(c.on, [...(by.get(c.on) ?? []), c.dir]);
    }
    return by;
  }

  async poll() {
    if (this.polling) return;
    const machines = this.machines();
    if (!machines.size) { this.queued.clear(); return; }
    this.polling = true;
    try {
      for (const [on, repos] of machines) {
        const r = await exec("sh", ["-c", LIST], { on, timeout: 10000 }).catch(() => null);
        if (r?.code !== 0) continue;
        const seen = new Set();
        let taken = 0;
        for (const line of r.stdout.split("\n")) {
          const q = parseLine(line, repos);
          if (!q) continue;
          const key = `${on}\t${q.name}`;
          seen.add(key);
          // One already handed to the queue waits for its answer; its file goes then.
          if (this.queued.has(key) || taken >= PER_POLL) continue;
          taken++;
          if (q.error) { await reply(on, q.name, q.error); continue; }
          this.queued.add(key);
          sendEngage({ id: q.bead, on, cwd: q.cwd, reply: q.name });
        }
        for (const key of [...this.queued]) if (key.startsWith(`${on}\t`) && !seen.has(key)) this.queued.delete(key);
      }
    } finally { this.polling = false; }
  }
}
