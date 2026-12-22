import { div } from "gpui-kit";
import { spaces, panes, focused, shared, setShared, layoutOptions, fonts, exec, window, run, layout, notify } from "herdr";

// Fonts ship in ./fonts and load with the mod. Roddenberry is optional: the person
// installs it themselves (its license doesn't allow shipping it), and it only replaces
// the display font when it is actually installed.
const BUNDLED_LABEL = "Chakra Petch";
function displayFont() {
  if (layoutOptions().display_font !== "roddenberry") return BUNDLED_LABEL;
  return fonts().find((f) => /^roddenberry/i.test(f)) ?? BUNDLED_LABEL;
}
export const LABEL_FONT = () => displayFont();
export const MONO = "ShureTechMono Nerd Font Propo";

// Nerd Font glyphs (drawn in MONO).
export const GLYPH = {
  refresh: "\u{f0450}",
  engage: "\u{f040a}",
  onscreen: "\u{f0379}",
  blocked: "\u{f073a}",
  chevronDown: "\u{f0140}",
  chevronRight: "\u{f0142}",
  close: "\u{f0156}",
  plus: "\u{f0415}",
  winMin: "\u{f05b0}",
  winMax: "\u{f05af}",
  winClose: "\u{f05ad}",
  branch: "\u{e725}",
  pencil: "\u{f03eb}",
  trash: "\u{f01b4}",
  check: "\u{f012c}",
  comment: "\u{f0188}",
  alert: "\u{f0026}",
  broom: "\u{f00e2}",
  captain: "\u{f0390}",
  review: "\u{f13b8}",
  stale: "\u{f0954}",
  person: "\u{f0004}",
  filter: "\u{f0232}",
  merge: "\u{f062c}",
};

// The error string of a JSON refusal, which bd prints under --json as an object (over many
// lines, so the line search below would stop at its opening brace). Warnings may come before it.
function jsonError(text) {
  const at = text.search(/^\{/m);
  if (at < 0) return null;
  try {
    const e = JSON.parse(text.slice(at))?.error;
    return typeof e === "string" && e.trim() ? e.trim() : null;
  } catch { return null; }
}

// Why bd failed: the error of its JSON refusal, else the line of its output that explains
// it, skipping its routine warnings.
export function bdErrorLine(r) {
  const json = jsonError(String(r.stderr ?? "")) ?? jsonError(String(r.stdout ?? ""));
  if (json) return json.split("\n")[0].replace(/^error:\s*/i, "");
  const lines = `${r.stderr}\n${r.stdout}`.split("\n").map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => /^error/i.test(l))?.replace(/^error:\s*/i, "")
    ?? lines.find((l) => !/^(warning|fix:|or:|hint|  )/i.test(l)) ?? "bd failed";
}

// Runs bd in a repo (on its machine). Arguments go straight to bd, never through a shell.
export async function bd(args, { cwd, on }, { json = true } = {}) {
  const r = await exec("bd", json ? [...args, "--json"] : args, { cwd, on, timeout: 20000 });
  if (r.code !== 0) throw new Error(bdErrorLine(r));
  if (!json) return r.stdout;
  const out = r.stdout.trim();
  return out ? JSON.parse(out) : null;
}

// bd before 1.3.3 runs commands that a cloned repo's .beads/.env names (beads issue 7878),
// and the helm runs bd by itself in whatever repo is focused.
const BD_SAFE = [1, 3, 3];
export function unsafeBd(version) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(version ?? ""));
  if (!m) return false;
  const i = BD_SAFE.findIndex((n, at) => Number(m[at + 1]) !== n);
  return i >= 0 && Number(m[i + 1]) < BD_SAFE[i];
}

const bdAsked = new Map();   // machine -> { at, ms, version: Promise }

// The version of bd on a machine when it is one of those, else null (also when bd doesn't
// say). Asked from the root folder, so that asking reads no repo's .beads.
export function oldBd(on) {
  const key = on ?? "", hit = bdAsked.get(key);
  if (hit && Date.now() - hit.at < hit.ms) return hit.version;
  const entry = { at: Date.now(), ms: 3600000 };
  entry.version = (async () => {
    try {
      const r = await exec("bd", ["version", "--json"], { cwd: "/", on, timeout: 10000 });
      const version = r.code === 0 ? JSON.parse(r.stdout).version : null;
      if (!unsafeBd(version)) return null;
      entry.ms = 60000;   // an upgrade shows within a minute
      return version;
    } catch {
      entry.ms = 60000;
      return null;
    }
  })();
  bdAsked.set(key, entry);
  return entry.version;
}

// The host and path in an origin URL: { host, path }, both null when it isn't one.
// Handles https://host/path, ssh://git@host:port/path and git@host:path, with or
// without ".git". A web address keeps a port of its own in the host ("host:8443"); an ssh
// port says nothing about where the web and API are, so it's dropped.
const WEB_PORTS = { http: "80", https: "443" };
export function parseOrigin(url) {
  const u = String(url ?? "").trim();
  const full = u.match(/^([a-z+]+):\/\/(?:[^@/]+@)?([^/:]+)(?::(\d+))?\/(.+)$/i);
  const m = full ?? u.match(/^(?:[^@]+@)?([^:/]+):(.+)$/);
  if (!m) return { host: null, path: null };
  const [name, path] = full ? [full[2], full[4]] : [m[1], m[2]];
  const usual = full ? WEB_PORTS[full[1].toLowerCase()] : null, port = full?.[3];
  return { host: `${name}${usual && port && port !== usual ? `:${port}` : ""}`.toLowerCase(), path: path.replace(/\.git\/?$/, "").replace(/\/+$/, "") };
}

// Which service a host is: "github", "gitlab" or null. github.com, gitlab.com, and any
// other host gh or glab is signed in to on that machine (GitHub Enterprise, self-hosted
// GitLab). A name says nothing: anyone can have "github" in theirs. Asking about a host
// nobody signed in to sends it nothing. A signed-in host prints as a line of its own
// whether or not the sign-in works just now (expired token, host down), and that line,
// not the exit code, is the answer.
const PUBLIC_HOSTS = { "github.com": "github", "gitlab.com": "gitlab" };
const asked = new Map();   // "machine host" -> { at, kind: Promise }
const SIGNED_MS = 3600000, UNSIGNED_MS = 60000;   // a new sign-in shows within a minute

async function signedIn(cli, host, on) {
  const r = await exec(cli, ["auth", "status", "--hostname", host], { on, timeout: 20000 });
  return `${r.stdout}\n${r.stderr}`.split("\n").some((line) => line.trimEnd().toLowerCase() === host);
}

export function hostKind(host, on) {
  if (!host) return Promise.resolve(null);
  if (Object.hasOwn(PUBLIC_HOSTS, host)) return Promise.resolve(PUBLIC_HOSTS[host]);
  const key = `${on ?? ""} ${host}`, hit = asked.get(key);
  if (hit && Date.now() - hit.at < hit.ms) return hit.kind;
  const entry = { at: Date.now(), ms: SIGNED_MS };
  entry.kind = (async () => {
    for (const [cli, kind] of [["gh", "github"], ["glab", "gitlab"]]) {
      try { if (await signedIn(cli, host, on)) return kind; } catch { /* no CLI, or no answer */ }
    }
    entry.ms = UNSIGNED_MS;
    return null;
  })();
  asked.set(key, entry);
  return entry.kind;
}

// Where glab's sign-in for `name` sends its API calls (its api_host), or null.
export async function apiHost(name, on) {
  const r = await exec("glab", ["config", "get", "api_host", "--host", name], { on, timeout: 10000 }).catch(() => null);
  return r?.code === 0 ? r.stdout.trim().toLowerCase() || null : null;
}

// The repo behind an origin URL, on the machine it's on: { kind, host, path }. For a host
// with a port that neither CLI is signed in to as written, the sign-in by name alone
// serves when it gets there: glab's when its api_host is that host and port, and gh's
// anyway, since gh has no way to name a port.
export async function originRepo(url, on) {
  const { host, path } = parseOrigin(url);
  const kind = await hostKind(host, on);
  const name = host?.replace(/:\d+$/, "");
  if (!kind && name !== host) {
    const byName = await hostKind(name, on);
    if (byName === "github" || (byName === "gitlab" && await apiHost(name, on) === host)) return { kind: byName, host: name, path };
  }
  return { kind, host, path };
}

// Opens a web or mail link in this computer's browser (never on a remote machine).
// Links come from text other people write, so anything else (a file, a local path,
// another app's scheme) is only shown: the desktop opener would hand it to that app.
export async function openLink(url) {
  const link = String(url ?? "").trim();
  if (!/^(https?:\/\/|mailto:)/i.test(link)) {
    notify({ title: "Link not opened", level: "warning", timeout: 10000,
      body: `Only web and mail links open from here: ${link.length > 300 ? `${link.slice(0, 300)}…` : link}` });
    return;
  }
  const platform = window()?.platform;
  const cmd = platform === "macos" ? "open" : platform === "windows" ? "explorer.exe" : "xdg-open";
  try { await exec(cmd, [link], { timeout: 10000 }); } catch { /* nothing to do: no browser */ }
}

// The helm's own closes (brief Close, Respond, Dismiss, an epic's ✓): the watcher leaves
// these out of Needs you, which counts beads closed by agents. Kept for a week, last 100.
export function noteClosed(id) {
  const now = Date.now();
  const kept = (shared("helm.closedHere") ?? []).filter((h) => h.id !== id && now - h.at < 7 * 86400000);
  setShared("helm.closedHere", [...kept, { id, at: now }].slice(-100));
}

// A tracker issue as a bead: the open bead whose external ref is `ref`, else a new one.
// Returns { bead, made }. Throws bd's error (no database included) for the caller to say.
export async function importBead(loc, { ref, title, type = "task", priority = 2, description = "" }) {
  const found = (await bd(["list", "--external-ref", ref, "--all", "--limit", "0"], loc)) ?? [];
  const open = found.find((b) => b.status !== "closed");
  if (open) return { bead: open, made: false };
  const bead = await bd(["create", "--title", title, "-t", type, "-p", String(priority), "--external-ref", ref,
    ...(description ? ["--description", description] : [])], loc);
  return { bead, made: true };
}

// Hands a bead to the queue's Engage (shared helm.engage) and shows Beads, where it runs.
export function engageBead(bead) {
  requestRefresh();
  setShared("helm.engage", { id: bead.id, title: bead.title, labels: bead.labels ?? [], at: Date.now() });
  run("layout.select", { stack: "helm-work", child: "beads" });
}

// bd's no-database error, in the queue's words.
export const noDatabase = (msg, cwd) => /no beads database|not initialized|bd init/i.test(String(msg))
  ? `No beads database in ${cwd}. Start one with bd init (or bd init --shared-server).` : String(msg);

// Asks every queue copy to reload now (after a write).
export const requestRefresh = () => setShared("helm.refresh", Date.now());

export const PRIORITY = ["P0 · Critical", "P1 · High", "P2 · Normal", "P3 · Low", "P4 · Backlog"];

// Small uppercase instrument label.
export const label = (text, color, size = 10.5) =>
  div().font_family(LABEL_FONT()).font_weight(600).text_size(size).text_color(color).child(String(text).toUpperCase());

// Where the queue reads beads from: the focused pane's folder, else the shown space's.
export function location() {
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder || null, on: space?.machine ?? null };
}

// What the queue mod last published: { ready, active, blocked, titles: {id: title}, cwd, on, at, error }.
export const queue = () => shared("helm.queue") ?? null;

// The queue's published counts, only when they are for the folder shown now (they lag a
// moved folder, and Herdr keeps them across restarts); else null. Titles may be read
// from queue() freely: worktrees of one repo share a database.
export function queueHere(loc = location()) {
  const q = queue();
  return q && q.cwd === loc.cwd && (q.on ?? null) === (loc.on ?? null) ? q : null;
}

// A node of the layout tree by id.
export function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// Whether the window is visible and the work column shows this source, for pollers that
// cost an API call and only matter while their panel is on screen.
export const workShown = (id) => window()?.visible !== false && find(layout(), "helm-work")?.active === id;

// "5m", "3h", "12d", "4mo" since a time (ms, or an ISO string); "" when it isn't one.
export function ago(when) {
  const t = typeof when === "number" ? when : Date.parse(when ?? "");
  if (!t || !Number.isFinite(t)) return "";
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h`;
  const d = Math.round(h / 24);
  return d < 60 ? `${d}d` : `${Math.round(d / 30)}mo`;
}

// Any space's working folder, as location() is for the shown one: a pane of its shown tab
// that has a folder, else the space's own folder.
export function spaceLocation(s) {
  const tab = s.tabs?.find((t) => t.active) ?? s.tabs?.[0];
  const mine = tab ? panes().filter((p) => p.tab === tab.id && p.cwd) : [];
  const pane = mine.find((p) => p.focused) ?? mine[0];
  return { cwd: pane?.cwd || s.folder || null, on: s.machine ?? null };
}

// A tab belongs to a bead when its name is the bead's id, or "<id>-plan" for the agent
// planning an epic's child beads.
export const PLAN_SUFFIX = "-plan";
export function beadForTab(tab) {
  const q = queue();
  if (!tab?.named || !q?.titles) return null;
  if (q.titles[tab.name] !== undefined) return tab.name;
  const id = tab.name.endsWith(PLAN_SUFFIX) ? tab.name.slice(0, -PLAN_SUFFIX.length) : null;
  return id && q.titles[id] !== undefined ? id : null;
}
