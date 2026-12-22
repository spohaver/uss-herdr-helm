import { exec, appHome, readTextFile, writeTextFile, setShared } from "herdr";
import { adfMarkdown } from "./adf.js";

// Jira Cloud for the helm: settings, which project a folder shows, and a small reader
// (JQL search, plus the Agile API's boards, columns and active sprint for the top bar).
// HTTP goes through Herdr's own fetch, so there's no helper program to find on PATH.
// An "api" connection's email and API token come from environment variables the settings
// name; their values are read when a request is made and never stored or shown. A "twg"
// connection needs none: it runs Atlassian's twg program (kind: "twg", site), which keeps
// its own browser sign-in, and reads the same Jira data through its commands.
//
// Settings: <appHome>/integrations/jira.json, the format Mission Control's Jira mod used
// (and the helm migrated into this file):
//   { v: 1, revision, connections: { <id>: { id, kind: "api", site, auth: { kind:
//     "basic" | "bearer", usernameEnv?, tokenEnv }, cloudId? } | { id, kind: "twg", site } },
//     bindings: { '[machine,root]': { machine, repoRoot, jira: { connectionId, project?, jql? } } },
//     preferences, usageSources }

const GATEWAY = "https://api.atlassian.com";
export const MY_WORK_JQL = "assignee = currentUser() AND resolution = Unresolved ORDER BY updated DESC";
const FIELDS = "summary,status,priority,updated,issuetype,assignee";
const PAGE = 100;
export const MAX_ISSUES = 200;
export const MAX_LANE_ISSUES = 1000;

const settingsPath = () => `${appHome().replace(/\/+$/, "")}/integrations/jira.json`;
const empty = () => ({ v: 1, revision: 0, connections: {}, bindings: {}, preferences: {}, usageSources: {} });

async function readSettings() {
  let raw = await readTextFile(settingsPath());
  if (raw === null) {
    await migrate();
    raw = await readTextFile(settingsPath());
  }
  if (raw === null) return { value: empty(), raw: null };
  const value = JSON.parse(raw);
  if (value?.v !== 1) throw new JiraError("settings", "Jira settings are in a format this helm doesn't know.");
  return { value: { ...empty(), ...value }, raw };
}

// Jira's settings used to be in Mission Control's shared mission-control/config.json.
// When jira.json is missing, copy its Jira connections and bindings over once; the old
// file is never changed. Nothing to copy, or a file that doesn't parse: start empty.
const JIRA_KINDS = ["api", "cli", "mcp-stdio", "mcp-http"];
async function migrate() {
  try {
    const old = JSON.parse(await readTextFile(`${appHome().replace(/\/+$/, "")}/mission-control/config.json`) ?? "null");
    if (old?.v !== 1) return;
    const next = empty();
    for (const [key, b] of Object.entries(old.bindings ?? {})) {
      if (!b?.jira || !old.connections?.[b.jira.connectionId]) continue;
      const { github, gitlab, ...kept } = b;
      next.bindings[key] = kept;
      next.connections[b.jira.connectionId] = old.connections[b.jira.connectionId];
    }
    for (const [id, c] of Object.entries(old.connections ?? {})) if (JIRA_KINDS.includes(c?.kind)) next.connections[id] = c;
    if (!Object.keys(next.connections).length) return;
    await exec("mkdir", ["-p", "-m", "700", settingsPath().replace(/\/[^/]+$/, "")], { timeout: 5000 });
    await writeTextFile(settingsPath(), JSON.stringify(next, null, 2) + "\n", null);
  } catch { /* nothing usable to copy */ }
}

// Applies edit(settings) and writes it back, retrying if the file changed meanwhile.
export async function updateSettings(edit) {
  for (let i = 0; i < 4; i++) {
    const { value, raw } = await readSettings();
    edit(value);
    value.revision = (value.revision ?? 0) + 1;
    const dir = settingsPath().replace(/\/[^/]+$/, "");
    await exec("mkdir", ["-p", "-m", "700", dir], { timeout: 5000 });
    try { await writeTextFile(settingsPath(), JSON.stringify(value, null, 2) + "\n", raw); return value; }
    catch { /* changed under us: read again */ }
  }
  throw new JiraError("settings", "Jira settings kept changing; try again.");
}

export class JiraError extends Error {
  constructor(code, message, extra = {}) { super(message); this.code = code; Object.assign(this, extra); }
}

// --- which project a folder shows ------------------------------------------------

export const bindingKey = (machine, root) => JSON.stringify([machine ?? null, root]);

// A folder's checkout top and its main repo's top (a bead's worktree shares its repo's),
// each null outside git. One git call, remembered for 30 s per folder: the top bar, the
// panel and the overview all ask on every folder change.
const gitRoots = new Map();
async function rootsAt({ cwd, on }) {
  const key = `${on ?? ""}|${cwd}`, hit = gitRoots.get(key);
  if (hit && Date.now() - hit.at < 30000) return hit.value;
  const r = await exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir"], { cwd, on, timeout: 5000 }).catch(() => null);
  const [top, common] = r?.code === 0 ? r.stdout.trim().split("\n") : [];
  const value = { top: top || null, main: common?.endsWith("/.git") ? common.slice(0, -5) : null };
  gitRoots.set(key, { at: Date.now(), value });
  return value;
}
const plainRoot = (cwd) => cwd.replace(/\/+$/, "") || "/";

// The folders a binding could be keyed by: the checkout's top, the main repo's top (so
// a bead's worktree shows its repo's project), and the folder itself (plain folders).
async function rootsOf(loc) {
  const { top, main } = await rootsAt(loc);
  return [...new Set([top, main, plainRoot(loc.cwd)].filter(Boolean))];
}

// The settings and what they show for a folder: { scope: resolve(...), value }.
export async function scopeFor(loc) {
  const { value } = await readSettings();
  return { scope: resolve(value, loc, loc.cwd ? await rootsOf(loc) : []), value };
}

// { connection, binding, source: "repo" | "default", jql, label, project } or { none: reason };
// project is the one project shown, null for My work or a query.
// A repo's own binding wins. Otherwise the default: preferences.jiraDefault =
// { connectionId?, project? | jql? } (set by setup's "Every space"), else the only
// connection with "my work" (issues assigned to you, any project).
function resolve(settings, { on }, roots) {
  const connections = Object.values(settings.connections ?? {}).filter(usable);
  for (const root of roots) {
    const b = settings.bindings?.[bindingKey(on, root)];
    const c = b?.jira && settings.connections?.[b.jira.connectionId];
    if (usable(c)) {
      const jql = b.jira.jql?.trim() || projectJql(b.jira.project);
      const label = b.jira.project || (jql === MY_WORK_JQL ? "My work" : "JQL");
      return { connection: c, binding: b, source: "repo", jql, label, root, project: b.jira.jql?.trim() ? null : b.jira.project ?? null };
    }
  }
  if (!connections.length) return { none: "noconnection" };
  const c = defaultConnection(settings);
  if (!c) return { none: "ambiguous" };
  const d = settings.preferences?.jiraDefault ?? {};
  const jql = d.jql?.trim() || (d.project ? projectJql(d.project) : MY_WORK_JQL);
  return { connection: c, binding: null, source: "default", jql, label: d.jql?.trim() ? "JQL" : d.project || "My work", project: d.jql?.trim() ? null : d.project ?? null };
}

// The connection folders with no binding read: the one marked as the default, else the
// only one; null when there are none, or several and none marked.
export function defaultConnection(settings) {
  const connections = Object.values(settings.connections ?? {}).filter(usable);
  const marked = settings.preferences?.jiraDefault?.connectionId;
  return connections.find((x) => x.id === marked) ?? (connections.length === 1 ? connections[0] : null);
}

// A connection the reader can use: an API-token one or a twg one, with a site.
export const usable = (c) => (c?.kind === "api" || c?.kind === "twg") && Boolean(c.site);
export const isTwg = (c) => c?.kind === "twg";

const projectJql = (key) => `project = "${String(key).replace(/["\\]/g, "\\$&")}" ORDER BY updated DESC`;

// --- requests --------------------------------------------------------------------

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function base64(text) {
  const bytes = [];
  for (const ch of String(text)) {
    const n = ch.codePointAt(0);
    if (n < 0x80) bytes.push(n);
    else if (n < 0x800) bytes.push(0xc0 | (n >> 6), 0x80 | (n & 63));
    else if (n < 0x10000) bytes.push(0xe0 | (n >> 12), 0x80 | ((n >> 6) & 63), 0x80 | (n & 63));
    else bytes.push(0xf0 | (n >> 18), 0x80 | ((n >> 12) & 63), 0x80 | ((n >> 6) & 63), 0x80 | (n & 63));
  }
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b = 0, c = 0] = bytes.slice(i, i + 3), n = (a << 16) | (b << 8) | c;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? B64[n & 63] : "=");
  }
  return out;
}

// A variable from Herdr's environment (exec sees the same one the old helper did). null
// when unset or empty.
async function envVar(name) {
  if (!validVarName(name)) return null;
  const r = await exec("printenv", [name], { timeout: 5000 }).catch(() => null);
  const v = r?.code === 0 ? r.stdout.replace(/\r?\n$/, "") : "";
  return v ? v : null;
}

export const validVarName = (name) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name ?? "");

// Whether Herdr's environment has a non-empty variable, asked of a shell so the value
// itself never reaches the mod. null for a name that isn't a variable name.
export async function hasVar(name) {
  if (!validVarName(name)) return null;
  const r = await exec("sh", ["-c", `[ -n "\${${name}:-}" ]`], { timeout: 5000 }).catch(() => null);
  return r?.code === 0;
}

// "acme", "acme.atlassian.net" or a pasted URL -> "https://acme.atlassian.net"; null if
// it can't be a site.
export function normalizeSite(text) {
  let host = String(text ?? "").trim().replace(/^https?:\/\//i, "").replace(/[/?#].*$/, "").toLowerCase();
  if (!host) return null;
  if (!host.includes(".")) host += ".atlassian.net";
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host) ? `https://${host}` : null;
}

// The folder a "this repo" binding is kept under: the main checkout's top (so its bead
// worktrees share it), else the checkout's top, else the folder itself.
export async function bindingRoot(loc) {
  const { top, main } = await rootsAt(loc);
  return main ?? top ?? plainRoot(loc.cwd);
}

// --- twg (Atlassian's Teamwork Graph CLI) ----------------------------------------

// Where the twg program is: on Herdr's PATH, else where its installers put it (a Herdr
// started from the Dock or the desktop menu has no shell PATH). Remembered once found.
let twgBin = null;
async function twgPath() {
  if (twgBin) return twgBin;
  const find = 'for p in "$(command -v twg)" "$HOME/.local/bin/twg" /opt/homebrew/bin/twg /usr/local/bin/twg; do [ -n "$p" ] && [ -x "$p" ] && { printf %s "$p"; exit 0; }; done; exit 1';
  const r = await exec("sh", ["-c", find], { timeout: 5000 }).catch(() => null);
  if (r?.code === 0 && r.stdout.trim()) return (twgBin = r.stdout.trim());
  throw new JiraError("notwg", "Herdr can't find the twg program. Install it, then run: twg login");
}

// Whether this twg lists each move's screen: 1.6 asks Jira for them, and leaves a move's
// `fields` out when its screen has none. Asked only when no move lists any.
let twgScreens = null;
async function twgListsScreens() {
  if (twgScreens === null) {
    const r = await exec(await twgPath(), ["--version"], { timeout: 10000 }).catch(() => null);
    const [, major, minor] = /(\d+)\.(\d+)/.exec(r?.code === 0 ? r.stdout : "") ?? [];
    if (!major) return false;   // not remembered: asked again next time
    twgScreens = Number(major) > 1 || (Number(major) === 1 && Number(minor) >= 6);
  }
  return twgScreens;
}

// One twg command for a connection, as parsed JSON ({ data, pageInfo?, ... }). The sign-in
// is the program's own; only the site is passed. A change (write) maps its failures with
// writeError, so a refusal reads as "not allowed to change" rather than "can't see".
async function twg(c, args, write = false) {
  const bin = await twgPath();
  const argv = ["--output", "json", "--output-summary", "none", "--site", host(c), ...args];
  const r = await exec(bin, argv, { timeout: 45000 }).catch((e) => {
    throw new JiraError("network", "Couldn't run twg.", { detail: String(e?.message ?? e) });
  });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* an error: read below */ }
  if (r.code === 0 && json && json.ok !== false) return json;
  const text = `${r.stderr ?? ""}\n${r.stdout ?? ""}`.trim();
  if (write) {
    const status = Number(json?.error?.statusCode) || Number(/HTTP status:\s*(\d{3})/.exec(text)?.[1]) || null;
    const signedOut = /not (logged|signed)|log ?in|sign ?in|expired|no (active )?(session|profile|credentials)/i.test(text);
    throw writeError(c, signedOut && !status ? 401 : status, json?.error?.message ?? "", text);
  }
  const detail = text.replace(/\s+/g, " ").slice(0, 300);
  if (/not (logged|signed)|log ?in|sign ?in|unauthori[sz]ed|\b401\b|expired|no (active )?(session|profile|credentials)|authenticat/i.test(text))
    throw new JiraError("auth", "twg isn't signed in to Jira. Run: twg login", { detail });
  if (/forbidden|\b403\b|permission/i.test(text)) throw new JiraError("forbidden", "This account can't see that in Jira.", { detail });
  if (/not found|\b404\b/i.test(text)) throw new JiraError("notfound", "Jira couldn't find that.", { detail });
  if (/\b429\b|rate.?limit/i.test(text)) throw new JiraError("ratelimit", "Jira is limiting requests; it refreshes again on its own.", { detail });
  if (/\bjql\b|\b400\b|bad request|invalid/i.test(text)) throw new JiraError("query", "Jira couldn't run the query.", { detail });
  throw new JiraError("http", "twg couldn't read Jira.", { detail });
}

// The cloud ID the site gives for itself, or null when it can't be read.
async function tenantId(c) {
  try {
    const id = (await (await fetch(`${site(c)}/_edge/tenant_info`)).json())?.cloudId ?? "";
    return /^[0-9a-f-]{36}$/i.test(id) ? id.toLowerCase() : null;
  } catch { return null; }
}

// Checks a connection: who it signs in as, and its cloud ID when only Atlassian's gateway
// accepts the token (scoped tokens). A cloud ID that the site says isn't its own is left
// out, as it would sign in to another site; one that can't be compared is used as it is.
// { who, cloudId, otherId? } (otherId: the given one was left out) or throws a JiraError.
export async function probe(c) {
  if (isTwg(c)) {
    // twg has no "who am I"; reading the person's own issues proves the sign-in works.
    const r = await twg(c, ["jira", "workitem", "query", "--jql", "assignee = currentUser()", "--fields", "assignee", "--limit", "1"]);
    const mine = r.data?.issues?.[0]?.assignee?.displayName;
    return { who: mine ?? host(c), cloudId: null };
  }
  const myself = async (conn) => {
    const me = await get(conn, "/rest/api/3/myself");
    return { who: me.displayName ?? me.emailAddress ?? "you", cloudId: conn.cloudId ?? null };
  };
  const own = c.cloudId ? await tenantId(c) : null;
  const otherId = Boolean(own) && own !== c.cloudId.toLowerCase();
  const conn = otherId ? { ...c, cloudId: undefined } : c;
  try {
    return { ...await myself(conn), otherId };
  } catch (e) {
    if (e.code !== "auth" || conn.cloudId) throw e;
    // A scoped token is refused by the site itself; the gateway takes it, by cloud ID.
    const cloudId = own ?? await tenantId(c);
    if (!cloudId) throw e;
    return { ...await myself({ ...c, cloudId }), otherId };
  }
}

// The site's projects the account can see (or those matching a name or key), most recently
// active first: { list, more }. Jira pages the answer (100 at most), so every page is read
// until the last, up to MAX_PROJECTS; `more` is true when the site has more than that, so
// the caller searches by text instead of trusting the list to hold what's wanted. Once
// `stale()` is true nobody wants the answer, so no further page is asked for.
const MAX_PROJECTS = 5000;
export async function projects(c, query = "", stale = () => false) {
  const out = [];
  let more = false;
  for (;;) {
    const r = isTwg(c)
      ? (await twg(c, ["jira", "space", "query", "--sort-by", "-lastIssueUpdatedTime", "--limit", String(PAGE), "--start-at", String(out.length), ...(query ? [`--query=${query}`] : [])])).data
      : await get(c, "/rest/api/3/project/search", { maxResults: PAGE, startAt: out.length, orderBy: "-lastIssueUpdatedTime", query: query || undefined });
    const page = (isTwg(c) ? r?.projects : r?.values) ?? [];
    out.push(...page.map((p) => ({ key: p.key, name: p.name })));
    if (r?.isLast !== false || !page.length || stale()) break;
    if (out.length >= MAX_PROJECTS) { more = true; break; }
  }
  return { list: out, more };
}

async function authHeader(c) {
  const a = c.auth ?? {};
  const token = await envVar(a.tokenEnv);
  const user = a.kind === "bearer" ? "" : await envVar(a.usernameEnv);
  const missing = [a.kind !== "bearer" && !user ? a.usernameEnv : null, !token ? a.tokenEnv : null].filter(Boolean);
  if (missing.length) throw new JiraError("novars", `Herdr can't see ${missing.join(" or ")}.`, { vars: missing });
  return a.kind === "bearer" ? `Bearer ${token}` : `Basic ${base64(`${user}:${token}`)}`;
}

const site = (c) => String(c.site).replace(/\/+$/, "");
const host = (c) => site(c).replace(/^https?:\/\//, "");
// Scoped tokens only work through Atlassian's gateway, addressed by the site's cloud ID.
const base = (c) => (c.cloudId ? `${GATEWAY}/ex/jira/${c.cloudId.toLowerCase()}` : site(c));

// One REST call. A GET is a read; any other method is a change, whose failures are mapped
// by writeError. Returns the parsed JSON, or null for an empty answer (204).
async function request(c, method, path, { params = {}, body } = {}) {
  const qs = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
  const url = `${base(c)}${path}${qs ? `?${qs}` : ""}`;
  const headers = { Authorization: await authHeader(c), Accept: "application/json" };
  const init = { method, headers };
  if (body !== undefined) { headers["Content-Type"] = "application/json"; init.body = JSON.stringify(body); }
  let r;
  try { r = await fetch(url, init); }
  catch (e) { throw new JiraError("network", `Couldn't reach ${site(c)}.`, { detail: String(e?.message ?? e) }); }
  if (method !== "GET" && !r.ok) {
    const text = await r.text().catch(() => "");
    let detail = "";
    try { const j = JSON.parse(text); detail = [...new Set([...(j.errorMessages ?? []), ...Object.values(j.errors ?? {}), j.message].filter((x) => typeof x === "string"))].join(" "); } catch { detail = text.slice(0, 200); }
    throw writeError(c, r.status, detail, text);
  }
  if (r.status === 401) throw new JiraError("auth", "Jira didn't accept the email and token.");
  if (r.status === 403) throw new JiraError("forbidden", "This account can't see that in Jira.");
  if (r.status === 404) throw new JiraError("notfound", "Jira couldn't find that.");
  if (r.status === 429) throw new JiraError("ratelimit", "Jira is limiting requests; it refreshes again on its own.");
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    let detail = "";
    try { const j = JSON.parse(body); detail = [...(j.errorMessages ?? []), ...Object.values(j.errors ?? {})].join(" "); } catch {}
    throw new JiraError(r.status === 400 ? "query" : "http", r.status === 400 ? "Jira couldn't run the query." : `Jira answered ${r.status}.`, { detail });
  }
  const text = await r.text();
  return text ? JSON.parse(text) : null;
}

const get = (c, path, params = {}) => request(c, "GET", path, { params });

// What a site's fields say, read once per connection and shared by every caller. A value
// that `has` what is asked is kept; "the site has none" is asked again after 10 min, and a
// failed read after 1 min, so a blip doesn't hide sprints or points until Herdr restarts.
// Changed sign-in settings (the variables' names; never their values) read at once.
const fieldReads = new Map();   // key -> { found?, at?, failedAt?, pending? }
const NONE_MS = 600000, FAILED_MS = 60000;
async function siteFields(c, has, read) {
  const key = JSON.stringify([c.kind, c.id, base(c), c.auth ?? null]);
  const hit = fieldReads.get(key) ?? {};
  fieldReads.set(key, hit);
  if (hit.found && (has(hit.found) || Date.now() - hit.at < NONE_MS)) return hit.found;
  if (hit.failedAt && Date.now() - hit.failedAt < FAILED_MS) return hit.found ?? null;
  hit.pending ??= read().then(
    (found) => Object.assign(hit, { found, at: Date.now(), failedAt: null }),
    () => { hit.failedAt = Date.now(); },
  ).then(() => { hit.pending = null; return hit.found ?? null; });
  return hit.pending;
}

// REST's list of every field on the site (large on big ones), reduced to what the helm uses:
// the Sprint field's id and every field named like story points, Jira Software's first.
const restFields = (c, has) => siteFields(c, has, async () => {
  const all = await get(c, "/rest/api/3/field");
  const points = all.filter((f) => f.custom && POINTS_NAME.test(f.name ?? ""));
  return {
    sprint: all.find((f) => /gh-sprint$/.test(f.schema?.custom ?? ""))?.id ?? null,
    points: [...points.filter((f) => /estimate/i.test(f.name)), ...points.filter((f) => !/estimate/i.test(f.name))].map((f) => f.id),
  };
});

// The site's Sprint field (a custom field, its id differs per site): the id, or null when
// the site has none (no Jira Software) or it couldn't be read.
// twg has no field list: the field is found by what it holds, the sprints of an issue that
// is or was in one.
const sprintKey = (x) => Object.keys(x).find((k) => Array.isArray(x[k]) && x[k][0] && typeof x[k][0] === "object" && "state" in x[k][0] && "name" in x[k][0] && "id" in x[k][0]) ?? null;
async function sprintField(c) {
  const has = (f) => Boolean(f.sprint);
  const found = isTwg(c)
    ? await siteFields(c, has, async () => ({ sprint: ((await twg(c, ["jira", "workitem", "query", "--jql", "sprint is not EMPTY ORDER BY updated DESC", "--fields", "*all", "--limit", "5"])).data?.issues ?? []).map(sprintKey).find(Boolean) ?? null }))
    : await restFields(c, has);
  return found?.sprint ?? null;
}

// The sprint an unfinished issue is in: its active one, else the next one planned; null
// (the backlog) when it is in none, or only in closed ones it was carried out of.
function currentSprint(values) {
  const list = (Array.isArray(values) ? values : []).filter((v) => v && typeof v === "object");
  const pick = list.find((v) => v.state === "active") ?? list.find((v) => v.state === "future");
  return pick ? { id: pick.id != null ? String(pick.id) : null, name: pick.name ?? "", state: pick.state } : null;
}

// One shape per issue for the panel. sprintId is the site's Sprint field, if it has one.
const GROUP = { new: "todo", indeterminate: "progress", done: "done" };
function normalize(c, x, sprintId = null) {
  const f = x.fields ?? x;   // the REST API nests fields; twg's query lists them on the issue
  return {
    sprint: sprintId ? currentSprint(f[sprintId]) : null,
    key: x.key, id: x.id, title: f.summary ?? "", url: `${site(c)}/browse/${x.key}`,
    status: f.status?.name ?? "", group: GROUP[f.status?.statusCategory?.key] ?? "todo",
    priority: f.priority?.name ?? null, type: f.issuetype?.name ?? null,
    assignee: f.assignee?.displayName ?? null, updated: Date.parse(f.updated ?? "") || 0,
  };
}

// Does this JQL limit the list to some assignee (assignee = x, assignee in (...))? Unassigned
// issues then never load. Quoted text is ignored; `assignee = EMPTY` is already unassigned.
export const narrowsAssignee = (jql) =>
  /\bassignee\s*(=|in\b)(?!\s*(?:empty|null)\b|\s*\(\s*(?:empty|null)\b)/i.test(String(jql ?? "").replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""'));

// The JQL for the unassigned issues of the project(s) a query names, or null when it
// narrows by no assignee or names no project (My work spans every project: nothing to widen).
export function unassignedJql(jql) {
  if (!narrowsAssignee(jql)) return null;
  const clauses = [...String(jql).matchAll(/\bproject\s*(=|in)\s*("(?:[^"\\]|\\.)*"|'[^']*'|\([^)]*\)|[^\s)]+)/gi)].map((m) => `project ${m[1]} ${m[2]}`);
  return clauses.length ? `(${clauses.join(" OR ")}) AND assignee is EMPTY ORDER BY updated DESC` : null;
}

// Up to MAX_ISSUES issues for a JQL query, newest pages first: { issues, more, sprints },
// sprints being whether the site has sprints (each issue's sprint is then a { name, state }
// or null for the backlog).
export async function search(c, jql) {
  const issues = [];
  const sprintId = await sprintField(c);
  const fields = sprintId ? `${FIELDS},${sprintId}` : FIELDS;
  // One page, and the cursor for the next (null at the end), for either kind.
  const page = async (token) => {
    if (isTwg(c)) {
      const r = await twg(c, ["jira", "workitem", "query", `--jql=${jql}`, "--fields", fields, "--limit", String(PAGE), ...(token ? ["--after", token] : [])]);
      return { list: r.data?.issues, next: r.pageInfo?.hasNextPage ? r.pageInfo.nextCursor ?? null : null };
    }
    const r = await get(c, "/rest/api/3/search/jql", { jql, maxResults: PAGE, fields, nextPageToken: token });
    return { list: r.issues, next: r.isLast === true ? null : r.nextPageToken ?? null };
  };
  let token = null;
  for (let i = 0; i < MAX_ISSUES / PAGE; i++) {
    const { list, next } = await page(token);
    for (const x of list ?? []) issues.push(normalize(c, x, sprintId));
    if (!(token = next)) break;
  }
  return { issues, more: Boolean(token), sprints: Boolean(sprintId) };
}

// Atlassian Document Format (what Jira stores a description or a comment as) as readable
// plain text: paragraphs split by a blank line, lists with bullets or numbers, quotes with
// "> ", tables a row a line, mentions as @name, links as "text (url)". A plain string (some
// twg answers) comes back as it is. Anything it doesn't know contributes its text.
export function adfText(doc) {
  if (typeof doc === "string") return doc.trim();
  const inline = (n) => {
    if (!n || typeof n !== "object") return "";
    switch (n.type) {
      case "text": {
        const href = n.marks?.find((m) => m.type === "link")?.attrs?.href, text = n.text ?? "";
        return href && href !== text ? `${text} (${href})` : text;
      }
      case "hardBreak": return "\n";
      case "mention": return n.attrs?.text ?? "@someone";
      case "emoji": return n.attrs?.text ?? n.attrs?.shortName ?? "";
      case "inlineCard": case "blockCard": case "embedCard": return n.attrs?.url ?? "";
      case "status": return `[${n.attrs?.text ?? ""}]`;
      case "date": { const ms = Number(n.attrs?.timestamp); return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : ""; }
      case "media": case "mediaInline": case "mediaSingle": case "mediaGroup": return "[attachment]";
      default: return (n.content ?? []).map(inline).join("");
    }
  };
  // The lines of a list item, the marker on the first and the rest lined up under it.
  const item = (marker, n) => {
    const lines = (n.content ?? []).map(block).filter(Boolean).join("\n").split("\n");
    return lines.map((l, i) => (i ? " ".repeat(marker.length) : marker) + l).join("\n");
  };
  const block = (n) => {
    if (!n || typeof n !== "object") return "";
    const kids = n.content ?? [];
    switch (n.type) {
      case "bulletList": return kids.map((k) => item("\u2022 ", k)).join("\n");
      case "orderedList": return kids.map((k, i) => item(`${(n.attrs?.order ?? 1) + i}. `, k)).join("\n");
      case "taskList": return kids.map((k) => item(k.attrs?.state === "DONE" ? "\u2611 " : "\u2610 ", k)).join("\n");
      case "blockquote": return kids.map(block).filter(Boolean).join("\n\n").split("\n").map((l) => `> ${l}`).join("\n");
      case "rule": return "\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500";
      case "table": return kids.map((row) => (row.content ?? []).map((cell) => (cell.content ?? []).map(block).filter(Boolean).join(" ").replace(/\s*\n\s*/g, " ")).join(" | ")).join("\n");
      case "paragraph": case "heading": case "codeBlock": case "text": return inline(n);
      case "mediaSingle": case "mediaGroup": return "[attachment]";
      default: return kids.some((k) => k?.type && !/^(text|hardBreak|mention|emoji|inlineCard|status|date|mediaInline)$/.test(k.type))
        ? kids.map(block).filter(Boolean).join("\n\n") : inline(n);
    }
  };
  return block(doc).replace(/\n{3,}/g, "\n\n").trim();
}

// The issue's description as plain text, for a bead.
export async function description(c, key) {
  const doc = isTwg(c)
    ? (await twg(c, ["jira", "workitem", "get", key, "--fields", "description"])).data?.[0]?.description
    : (await get(c, `/rest/api/3/issue/${encodeURIComponent(key)}`, { fields: "description" })).fields?.description;
  return adfText(doc);
}

// One issue for the brief: its fields, description as text and comments, oldest first
// (so the newest is last). `sprints` says whether the site has sprints; `sprint` is the
// active or next one, else the latest it was in (closed), else null (the backlog).
// Comments are best effort: a failure leaves `comments` null and the reason in
// `commentsError`, not a blank brief. REST reads the newest COMMENTS, with `commentsCut`
// true when there are older ones; twg reads every page itself, and when one fails it
// still answers, with the reason in `warnings` and the comments empty or short of the
// newest, so those are dropped and it counts as a failure.
const DETAIL = "summary,status,priority,issuetype,assignee,reporter,labels,description,created,updated,subtasks";
const COMMENTS = 100;

// Whether the issue is assigned to the connection's own account (never a typed or fixed
// id): REST compares the assignee with /myself; twg has no "who am I", so Jira itself
// answers `assignee = currentUser()` for this key. Unassigned is never mine; a failed
// check is false (the brief then offers Assign to me, which is harmless when already so).
async function assignedToMe(c, key, assignee) {
  if (!assignee) return false;
  try {
    if (isTwg(c)) {
      const r = await twg(c, ["jira", "workitem", "query", "--jql", `key = ${needKey(key)} AND assignee = currentUser()`, "--fields", "assignee", "--limit", "1"]);
      return Boolean(r.data?.issues?.length);
    }
    return Boolean(assignee.accountId) && assignee.accountId === await accountId(c);
  } catch { return false; }
}

// `markdown` adds what the brief draws, Jira's formatting as Markdown (adf.js):
// `descriptionMd` and each comment's `bodyMd`.
export async function issue(c, key, { markdown = false } = {}) {
  const k = needKey(key), sprintId = await sprintField(c);
  const pointsId = await storyPointsField(c, k);
  const fields = [DETAIL, sprintId, pointsId].filter(Boolean).join(",");
  let x, raw = null, commentsError = null, commentsCut = false;
  if (isTwg(c)) {
    const r = await twg(c, ["jira", "workitem", "get", k, "--comments", "--fields", fields]);
    x = r.data?.[0];
    const failed = r.warnings?.map(String).find((w) => w.startsWith("Could not fetch Jira comments:"));
    // The reason can end in a whole error page (a gateway's HTML): that's left out.
    if (failed) commentsError = failed.replace(/^[^:]*:\s*/, "").replace(/\.? Issue data returned without full comments\.$/, "")
      .replace(/:\s*(<[\s\S]*)?$/, "").replace(/\s+/g, " ").slice(0, 300);
    else raw = x?.comments ?? x?.comment?.comments ?? [];
  } else {
    x = await get(c, issuePath(k), { fields });
    try {
      // The newest 100 when there are more.
      const first = await get(c, `${issuePath(k)}/comment`, { orderBy: "created", maxResults: COMMENTS });
      raw = first.total > COMMENTS && first.comments?.length < first.total
        ? (await get(c, `${issuePath(k)}/comment`, { orderBy: "created", startAt: first.total - COMMENTS, maxResults: COMMENTS })).comments
        : first.comments;
      commentsCut = first.total > (raw?.length ?? 0);
    } catch (e) { commentsError = e?.message ?? String(e); }
  }
  if (!x?.key) throw new JiraError("notfound", `Jira couldn't find ${k}, or this account can't see it.`);
  const f = x.fields ?? x;   // the REST API nests fields; twg lists them on the issue
  const spr = (Array.isArray(f[sprintId]) ? f[sprintId] : []).filter((v) => v && typeof v === "object");
  const last = [...spr].reverse().find((v) => v.state === "closed");
  const stamp = (v) => Date.parse(v ?? "") || 0;
  const mine = await assignedToMe(c, x.key, f.assignee);
  // Best effort, as the comments: a failure leaves `watchers` null and says why.
  let watching = null, watchersError = null;
  try { watching = await watchers(c, x.key); } catch (e) { watchersError = e?.message ?? String(e); }
  return {
    key: x.key, id: x.id, title: f.summary ?? "", url: `${site(c)}/browse/${x.key}`, project: x.key.split("-")[0],
    status: f.status?.name ?? "", group: GROUP[f.status?.statusCategory?.key] ?? "todo",
    type: f.issuetype?.name ?? null, priority: f.priority?.name ?? null,
    assignee: f.assignee?.displayName ?? null, assigneeId: f.assignee?.accountId ?? null, mine,
    reporter: f.reporter?.displayName ?? null, labels: Array.isArray(f.labels) ? f.labels : [],
    sprints: Boolean(sprintId), sprint: currentSprint(spr) ?? (last ? { id: last.id != null ? String(last.id) : null, name: last.name ?? "", state: "closed" } : null),
    created: stamp(f.created), updated: stamp(f.updated), description: adfText(f.description),
    ...(markdown ? { descriptionMd: adfMarkdown(f.description) } : {}),
    // pointsField is null when the site has no story points field (the brief hides the control).
    pointsField: pointsId, points: pointsId && typeof f[pointsId] === "number" ? f[pointsId] : null,
    comments: raw && raw.map((m) => ({
      id: m.id ?? null, author: m.author?.displayName ?? m.author?.name ?? (typeof m.author === "string" ? m.author : "Someone"),
      authorId: m.author?.accountId ?? null, at: stamp(m.created), body: adfText(m.body),
      ...(markdown ? { bodyMd: adfMarkdown(m.body) } : {}),
    })).sort((a, b) => a.at - b.at),
    // How many subtasks it has (a delete takes them with it).
    subtasks: Array.isArray(f.subtasks) ? f.subtasks.length : 0,
    commentsCut, commentsError, watchers: watching, watchersError,
  };
}

// --- Agile API (boards, columns, active sprint) ----------------------------------

// Every page of an Agile API list, `items(r)` of each, up to `max`: { list, more }.
async function agilePages(max, read, items) {
  const list = [];
  for (;;) {
    const r = await read(list.length);
    const page = items(r) ?? [];
    list.push(...page);
    const end = !page.length || r.isLast === true || (typeof r.total === "number" ? list.length >= r.total : r.isLast !== false && page.length < 50);
    if (end) return { list, more: false };
    if (list.length >= max) return { list, more: true };
  }
}

// The project's boards, the one the helm uses first: scrum before the rest, then a board
// that lives in the project (not another's that only takes in its issues), then the oldest
// (lowest id). The top bar's lanes and the sprints offered all come from boards()[0].
export async function boards(c, project) {
  const { list } = await agilePages(500,
    async (startAt) => (isTwg(c)
      ? (await twg(c, ["jira", "board", "query", `--project=${project}`, "--start-at", String(startAt), "--max-results", "50"])).data
      : await get(c, "/rest/agile/1.0/board", { projectKeyOrId: project, startAt, maxResults: 50 })) ?? {},
    (r) => r.boards ?? r.values);
  const rank = (b) => [b.type === "scrum" ? 0 : 1, same(b.location?.projectKey, project) ? 0 : 1, Number(b.id)];
  return list.sort((a, b) => {
    const x = rank(a), y = rank(b);
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
}

// twg's board scope: the board's configuration (columnConfig, as the REST API's) and its
// saved filter. Boards change rarely, and a kanban's lanes need it twice (columns, then
// the filter's issues every refresh): remembered for 30 min.
const boardScopes = new Map();
async function boardScope(c, boardId) {
  const key = `${site(c)}|${boardId}`, hit = boardScopes.get(key);
  if (hit && Date.now() - hit.at < 1800000) return hit.value;
  const value = (await twg(c, ["jira", "board", "scope", "query", "--id", String(boardId)])).data ?? {};
  boardScopes.set(key, { at: Date.now(), value });
  return value;
}

// A board's columns: [{ name, statuses: [status id] }].
export async function columns(c, boardId) {
  const r = isTwg(c) ? await boardScope(c, boardId) : await get(c, `/rest/agile/1.0/board/${boardId}/configuration`);
  return (r.columnConfig?.columns ?? []).map((col) => ({ name: col.name, statuses: (col.statuses ?? []).map((s) => String(s.id)) }));
}

// The board's active sprint, or null (kanban boards have none).
export async function activeSprint(c, boardId) {
  try {
    const list = isTwg(c)
      ? (await twg(c, ["jira", "board", "sprints", "query", "--board-id", String(boardId), "--state", "active"])).data?.sprints
      : (await get(c, `/rest/agile/1.0/board/${boardId}/sprint`, { state: "active" })).values;
    return list?.[0] ?? null;
  } catch (e) {
    if (e.code === "query" || e.code === "notfound") return null;
    throw e;
  }
}

const agileIssues = (r) => (r.issues ?? []).map((x) => {
  const f = x.fields ?? x;
  return { key: x.key, title: f.summary ?? "", statusId: String(f.status?.id ?? ""), status: f.status?.name ?? "" };
});

// A sprint's issues (optionally narrowed by JQL), with their status ids: { issues, more },
// `more` when there are over MAX_LANE_ISSUES.
export async function sprintIssues(c, sprintId, jql) {
  const { list, more } = await agilePages(MAX_LANE_ISSUES,
    async (startAt) => (isTwg(c)
      ? (await twg(c, ["jira", "sprint", "workitems", "query", "--id", String(sprintId), ...(jql ? [`--jql=${jql}`] : []), "--fields", "summary,status", "--start-at", String(startAt), "--max-results", String(PAGE)])).data
      : await get(c, `/rest/agile/1.0/sprint/${sprintId}/issue`, { jql, fields: "summary,status", startAt, maxResults: PAGE })) ?? {},
    (r) => r.issues);
  return { issues: agileIssues({ issues: list }), more };
}

// A board's issues (kanban boards, which have no sprints), narrowed by JQL, as sprintIssues.
export async function boardIssues(c, boardId, jql) {
  if (isTwg(c)) {
    // The board is its saved filter: ask for the filter's issues, narrowed by the query.
    const filter = (await boardScope(c, boardId)).filter?.id;
    if (!filter) return { issues: [], more: false };
    const q = jql ? `filter = ${filter} AND (${jql})` : `filter = ${filter}`;
    const list = [];
    let token = null;
    do {
      const r = await twg(c, ["jira", "workitem", "query", `--jql=${q}`, "--fields", "summary,status", "--limit", String(PAGE), ...(token ? ["--after", token] : [])]);
      list.push(...(r.data?.issues ?? []));
      token = r.pageInfo?.hasNextPage ? r.pageInfo.nextCursor ?? null : null;
    } while (token && list.length < MAX_LANE_ISSUES);
    return { issues: agileIssues({ issues: list }), more: Boolean(token) };
  }
  const { list, more } = await agilePages(MAX_LANE_ISSUES,
    (startAt) => get(c, `/rest/agile/1.0/board/${boardId}/issue`, { jql, fields: "summary,status", startAt, maxResults: PAGE }),
    (r) => r.issues);
  return { issues: agileIssues({ issues: list }), more };
}

// Bead fields for a Jira issue.
export const beadType = (type) => (/bug/i.test(type ?? "") ? "bug" : /story|feature/i.test(type ?? "") ? "feature" : "task");
export const beadPriority = (p) => ({ highest: 0, high: 1, medium: 2, low: 3, lowest: 4 })[String(p ?? "").toLowerCase()] ?? 2;

// --- changes ---------------------------------------------------------------------
//
// One function per change, each taking the connection: it runs the REST call for an "api"
// connection or the matching twg workitem command for a "twg" one, so a panel never cares
// which. A failure is a JiraError whose message is fit to show as it is (code: "readonly" |
// "auth" | "forbidden" | "notfound" | "invalid" | "ratelimit" | "network" | "http", plus
// `detail` and the HTTP `status` when known). A success bumps helm.jira.changed, which
// every Jira view watches, so the panel, the top bar and the overview read Jira again.
//
// A token that can only read can't be told from one that can write without writing, so the
// first change it attempts fails with code "readonly" and a message saying so; access()
// asks Jira what the account itself may do, to hide what it never may.

// A Jira failure of a change -> the JiraError to throw. `status` is the HTTP status (null
// when unknown), `detail` Jira's own words, `text` the whole answer.
function writeError(c, status, detail, text = "") {
  const clean = String(detail ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  const extra = { status, detail: clean || String(text).replace(/\s+/g, " ").trim().slice(0, 300) };
  const tw = isTwg(c);
  // Atlassian refuses a scoped token that lacks the write scope with "scope does not match".
  if ((status === 401 || status === 403) && /scope/i.test(text))
    return new JiraError("readonly", tw
      ? "twg's sign-in can read Jira but isn't allowed to change it. Run: twg login, and allow write access."
      : "This API token can read Jira but isn't allowed to change it. Make one that can write (a scoped token needs write:jira-work).", extra);
  if (status === 401) return new JiraError("auth", tw ? "twg isn't signed in to Jira. Run: twg login" : "Jira didn't accept the email and token.", extra);
  if (status === 403) return new JiraError("forbidden", "This account isn't allowed to make that change in Jira.", extra);
  if (status === 404) return new JiraError("notfound", "Jira couldn't find that issue, or this account can't see it.", extra);
  if (status === 429) return new JiraError("ratelimit", "Jira is limiting requests; try again in a moment.", extra);
  if (status === 400 || status === 409 || status === 422)
    return new JiraError("invalid", clean ? `Jira didn't accept that: ${clean}` : "Jira didn't accept that change.", extra);
  return new JiraError("http", clean ? `Jira couldn't make that change: ${clean}` : "Jira couldn't make that change.", extra);
}

const KEY = /^[A-Za-z][A-Za-z0-9_]*-\d+$/;
function needKey(key) {
  if (!KEY.test(String(key ?? ""))) throw new JiraError("invalid", `"${key ?? ""}" isn't a Jira issue key.`);
  return String(key).toUpperCase();
}
const issuePath = (key) => `/rest/api/3/issue/${encodeURIComponent(needKey(key))}`;
const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

// Plain text as an Atlassian Document Format doc (what REST wants for a comment or a
// description): blank lines split paragraphs, single newlines are line breaks.
export const adf = (text) => ({
  type: "doc", version: 1,
  content: String(text ?? "").replace(/\r\n?/g, "\n").split(/\n{2,}/).filter((p) => p.trim()).map((p) => ({
    type: "paragraph",
    content: p.split("\n").flatMap((line, i) => [...(i ? [{ type: "hardBreak" }] : []), ...(line ? [{ type: "text", text: line }] : [])]),
  })),
});
const needText = (text, what) => {
  if (!String(text ?? "").trim()) throw new JiraError("invalid", `Write ${what} first.`);
  return String(text);
};

// A change succeeded: tell every Jira view to read again.
const changed = (value) => { setShared("helm.jira.changed", Date.now()); return value; };

// The signed-in account's id (REST). Kept under a fingerprint of the credential itself (two
// FNV-1a hashes; the credential isn't kept), so variables now holding another account's
// get that account's id.
const accounts = new Map();
const fingerprint = (text) => [0x811c9dc5, 0x01000193].map((seed) =>
  [...text].reduce((h, ch) => Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0, seed).toString(16)).join("");
async function accountId(c) {
  const key = `${base(c)}|${fingerprint(await authHeader(c))}`;
  if (!accounts.has(key)) {
    const id = (await get(c, "/rest/api/3/myself")).accountId;
    if (!id) throw new JiraError("http", "Jira didn't say which account this is.");
    accounts.set(key, id);
  }
  return accounts.get(key);
}

// What the account may do: { create, edit, comment, transition, assign, watchers, delete }
// as booleans for an issue (or for a project, to create in), or null when this connection
// can't be asked (twg has no such command; its changes report a refusal when tried).
// This is the account's own permissions: a read-only token still shows true here.
const PERMISSIONS = { create: "CREATE_ISSUES", edit: "EDIT_ISSUES", comment: "ADD_COMMENTS", transition: "TRANSITION_ISSUES", assign: "ASSIGN_ISSUES", watchers: "MANAGE_WATCHERS", delete: "DELETE_ISSUES" };
export async function access(c, { key, project } = {}) {
  if (isTwg(c)) return null;
  const r = await get(c, "/rest/api/3/mypermissions", {
    permissions: Object.values(PERMISSIONS).join(","),
    issueKey: key ? needKey(key) : undefined, projectKey: key ? undefined : project,
  });
  return Object.fromEntries(Object.entries(PERMISSIONS).map(([k, p]) => [k, r?.permissions?.[p]?.havePermission === true]));
}

// Assigns the issue: who is "me", "none" (or null) to unassign, or an account id.
export async function assign(c, key, who = "me") {
  const none = who === null || who === "none";
  if (isTwg(c)) await twg(c, ["jira", "workitem", "update", `--id=${needKey(key)}`, `--assignee=${none ? "none" : who}`], true);
  else await request(c, "PUT", `${issuePath(key)}/assignee`, { body: { accountId: none ? null : who === "me" ? await accountId(c) : who } });
  return changed();
}

// Adds a comment (plain text; blank lines make paragraphs): { id } of the new comment when known.
export async function addComment(c, key, text) {
  needText(text, "a comment");
  if (isTwg(c)) {
    const r = await twg(c, ["jira", "workitem", "comment", "create", `--issue-id=${needKey(key)}`, `--body=${text}`, "--body-format=plain"], true);
    return changed({ id: r.data?.id ?? r.data?.comment?.id ?? null });
  }
  const r = await request(c, "POST", `${issuePath(key)}/comment`, { body: { body: adf(text) } });
  return changed({ id: r?.id ?? null });
}

// --- story points ----------------------------------------------------------------
//
// The story points field is a custom field whose id differs per site, and a site may have
// two ("Story Points", a plain number, and "Story point estimate", Jira Software's), only
// one of them on a given issue's edit screen. Found by name, never by a fixed id, and
// remembered so the brief doesn't ask on every read.
const POINTS_NAME = /^story point(s| estimate)?$/i;
const pointsCache = new Map();   // twg: `${kind}|${site}` -> { id }

// The field to read and set for an issue, or null when the site has none (the control is
// then hidden, never an error). REST: of the site's candidates, the one on this issue's
// edit screen (asked only when there are two); when none is on the screen the first is
// still returned, so a save says Jira's own reason. twg has no field list: the issue's own
// editable fields name it, remembered per site once seen; an issue whose screen lacks it
// uses the remembered one, and with none remembered twg can't tell "no field on this site"
// from "not on this screen", so the control is hidden.
export async function storyPointsField(c, key) {
  if (!isTwg(c)) {
    const ids = (await restFields(c, (f) => f.points?.length > 0))?.points ?? [];
    if (ids.length < 2) return ids[0] ?? null;
    try {
      const screen = (await get(c, `${issuePath(key)}/editmeta`))?.fields ?? {};
      return ids.find((id) => id in screen) ?? ids[0];
    } catch { return ids[0]; }
  }
  const k = `${c.kind}|${base(c)}`, hit = pointsCache.get(k);
  if (hit?.id) return hit.id;
  try {
    const fields = (await twg(c, ["jira", "workitem", "field", "update-metadata", `--id=${needKey(key)}`])).data?.fields ?? [];
    const hits = fields.filter((f) => POINTS_NAME.test(f.name ?? ""));
    const id = (hits.find((f) => /estimate/i.test(f.name)) ?? hits[0])?.id ?? null;
    if (id) pointsCache.set(k, { id });
    return id;
  } catch { return null; }
}

// Typed story points -> a number (0 or more, decimals allowed), or null for "none" (an
// empty box clears them). Anything else is refused here, before Jira is asked.
export function parsePoints(text) {
  if (typeof text === "number") {
    if (Number.isFinite(text) && text >= 0) return text;
  } else {
    const t = String(text ?? "").trim();
    if (!t) return null;
    if (/^\d+([.,]\d+)?$/.test(t)) return Number(t.replace(",", "."));
  }
  throw new JiraError("invalid", "Story points are a number, 0 or more (such as 3 or 0.5). Leave it empty for none.");
}

// Sets the story points (a number, 0 or more) or clears them (null, or an empty string).
// Text is checked (parsePoints) before anything is sent. The field Jira then refuses (not
// on the issue's screen) is Jira's own plain reason.
export async function setStoryPoints(c, key, points) {
  const n = parsePoints(points);
  const field = await storyPointsField(c, needKey(key));
  if (!field) throw new JiraError("invalid", "No story points field for that issue: the site has none, or its fields couldn't be read.");
  if (isTwg(c) && n !== null) await twg(c, ["jira", "workitem", "update", `--id=${needKey(key)}`, `--story-points=${n}`], true);
  else if (isTwg(c)) await twg(c, ["jira", "workitem", "update", `--id=${needKey(key)}`, `--fields-json=${JSON.stringify({ [field]: null })}`], true);
  else await request(c, "PUT", issuePath(key), { body: { fields: { [field]: n } } });
  return changed();
}

// The moves open to the issue from where it is, as Jira offers them right now (never a
// guessed list): [{ id, name, to, group, resolution, fields }], `to` the status it lands
// in, group todo | progress | done. `resolution` is null when the move's screen has no
// resolution, else { required, values } with the site's own allowed values for it (names).
// `fields` are the screen's other fields Jira insists on (required, no default of its own):
// [{ id, name, kind: "choice" | "text" | "number" | "other", values: [{ id, name }] }]; a
// field of kind "other" is one the helm can't ask for (a person, several values), so the
// move is refused with the reason instead (see transition()).
// twg lists a move's screen fields too, but not their defaults, so there the resolution is
// optional and the other fields aren't asked for. An older twg that may list no screens
// marks its moves `unlisted`: a move to a done status offers a resolution from Jira Cloud's
// usual names, and whatever is given is sent (Jira refuses what it won't take).
const TWG_GROUP = { "to do": "todo", "in progress": "progress", done: "done" };
export const transitions = (c, key) => movesFrom(c, key, false);

// One screen field of a REST move -> the field the form asks for.
function screenField(id, f) {
  const values = (f.allowedValues ?? []).map((v) => ({ id: v.id ?? null, name: v.name ?? v.value ?? String(v.id ?? "") })).filter((v) => v.name);
  const type = f.schema?.type;
  const kind = type === "array" ? "other" : values.length ? "choice" : type === "string" ? "text" : type === "number" ? "number" : "other";
  return { id, name: f.name ?? id, kind, values };
}

// `write` maps a failure as a change's would (the lookup is the first step of making one).
async function movesFrom(c, key, write) {
  if (isTwg(c)) {
    const r = await twg(c, ["jira", "workitem", "transitions", "query", `--id=${needKey(key)}`], write);
    const list = r.data?.transitions ?? [];
    const screens = list.some((t) => Array.isArray(t.fields)) || await twgListsScreens();
    return list.map((t) => {
      const group = TWG_GROUP[String(t.category ?? "").toLowerCase()] ?? "todo";
      const res = t.fields?.find((f) => f.fieldId === "resolution");
      const listed = res ? { required: false, values: (res.allowedValues ?? []).map((v) => v.name).filter(Boolean) } : null;
      return { id: String(t.id), name: t.name ?? t.toName ?? "", to: t.toName ?? t.name ?? "", group,
        resolution: screens ? listed : group === "done" ? { required: false, values: null } : null,
        fields: [], ...(screens ? {} : { unlisted: true }) };
    });
  }
  const r = await get(c, `${issuePath(key)}/transitions`, { expand: "transitions.fields" });
  return (r?.transitions ?? []).filter((t) => t.isAvailable !== false).map((t) => {
    const screen = t.fields && typeof t.fields === "object" ? t.fields : {};
    const res = screen.resolution;
    return {
      id: String(t.id), name: t.name ?? "", to: t.to?.name ?? t.name ?? "",
      group: GROUP[t.to?.statusCategory?.key] ?? "todo",
      resolution: res ? { required: res.required === true && res.hasDefaultValue !== true, values: (res.allowedValues ?? []).map((v) => v.name).filter(Boolean) } : null,
      // The comment has its own box; the resolution has its own row.
      fields: Object.entries(screen).filter(([id, f]) => id !== "resolution" && id !== "comment" && f?.required === true && f.hasDefaultValue !== true)
        .map(([id, f]) => screenField(id, f)),
    };
  });
}

// The resolutions to offer for a move: its screen's own allowed values, else the site's
// whole list (REST), else Jira Cloud's usual names (twg can't list them).
export async function resolutions(c, move) {
  if (move?.resolution?.values?.length) return move.resolution.values;
  if (isTwg(c)) return ["Done", "Won't Do", "Duplicate", "Cannot Reproduce"];
  return ((await get(c, "/rest/api/3/resolution")) ?? []).map((r) => r.name).filter(Boolean);
}

// Moves the issue to a status: `to` is a move's id, the status it lands in, or the move's
// name. resolution (a name), comment (plain text) and fields ({ id: value }, for the
// screen's other required fields: a choice's name, text, or a number) go with it when
// given, a resolution only when the move's screen has one (else it is left out, and the
// move returned says `dropped: ["resolution"]`). Nothing is filled in for the
// caller: a move whose screen needs a resolution or a field that isn't given, or a field the
// helm can't ask for, is refused with the reason.
export async function transition(c, key, { to, resolution, comment, fields = {} } = {}) {
  const moves = await movesFrom(c, key, true);
  const move = moves.find((t) => t.id === String(to)) ?? moves.find((t) => same(t.to, to)) ?? moves.find((t) => same(t.name, to));
  if (!move) throw new JiraError("invalid", `Jira has no move to "${to}" from this issue's status.`);
  if (move.resolution?.required && !String(resolution ?? "").trim()) throw new JiraError("invalid", `Choose a resolution first: ${move.to} needs one.`);
  const extra = {};
  for (const f of move.fields) {
    if (f.kind === "other") throw new JiraError("invalid", `Moving to ${move.to} needs "${f.name}", which the helm can't fill in. Make this move in Jira.`);
    const v = fields[f.id];
    if (v === undefined || v === null || !String(v).trim()) throw new JiraError("invalid", `Fill in "${f.name}" first: ${move.to} needs it.`);
    if (f.kind === "choice") {
      const hit = f.values.find((x) => same(x.name, v) || (x.id !== null && String(x.id) === String(v)));
      if (!hit) throw new JiraError("invalid", `"${v}" isn't one of the choices Jira allows for "${f.name}".`);
      extra[f.id] = hit.id !== null ? { id: String(hit.id) } : { name: hit.name };
    } else if (f.kind === "number") {
      if (!Number.isFinite(Number(v))) throw new JiraError("invalid", `"${f.name}" is a number.`);
      extra[f.id] = Number(v);
    } else extra[f.id] = String(v).trim();
  }
  // Jira refuses a resolution on a move whose screen has none.
  const takes = Boolean(move.resolution || move.unlisted);
  const set = { ...extra, ...(resolution && takes ? { resolution: { name: resolution } } : {}) };
  const note = String(comment ?? "").trim();
  if (isTwg(c))
    await twg(c, ["jira", "workitem", "transition", `--id=${needKey(key)}`, `--transition-id=${move.id}`,
      ...(Object.keys(set).length ? [`--fields-json=${JSON.stringify(set)}`] : []),
      ...(note ? [`--transition-comment=${note}`, "--transition-comment-format=plain"] : [])], true);
  else await request(c, "POST", `${issuePath(key)}/transitions`, { body: {
    transition: { id: move.id },
    ...(Object.keys(set).length ? { fields: set } : {}),
    ...(note ? { update: { comment: [{ add: { body: adf(note) } }] } } : {}),
  } });
  return changed(resolution && !takes ? { ...move, dropped: ["resolution"] } : move);
}

// The sprints an issue of `project` can be moved into: the active and planned sprints of
// the project's board (boards()[0], the one the top bar shows), active first, as { boards
// (how many boards the project has), scrum (how many of them are scrum), sprints: [{ id,
// name, state, board }] }. Reads only; no change is made.
export async function sprintChoices(c, project) {
  const all = await boards(c, project);
  const board = all[0]?.type === "scrum" ? all[0] : null;
  const lists = !board ? [] : await Promise.all(["active", "future"].map(async (state) => (isTwg(c)
    ? (await twg(c, ["jira", "board", "sprints", "query", "--board-id", String(board.id), "--state", state, "--max-results", "50"])).data?.sprints
    : (await get(c, `/rest/agile/1.0/board/${board.id}/sprint`, { state, maxResults: 50 })).values) ?? []));
  const sprints = lists.flat().map((x) => ({ id: String(x.id), name: x.name ?? `Sprint ${x.id}`, state: x.state, board: board.name }));
  return { boards: all.length, scrum: all.filter((b) => b.type === "scrum").length, sprints };
}

// Puts the issue in a sprint (the sprint's id), taking it out of the one it was in.
export async function addToSprint(c, key, sprintId) {
  if (!/^\d+$/.test(String(sprintId ?? ""))) throw new JiraError("invalid", "Pick a sprint first.");
  try {
    if (isTwg(c)) await twg(c, ["jira", "workitem", "update", `--id=${needKey(key)}`, `--sprint=${sprintId}`], true);
    else await request(c, "POST", `/rest/agile/1.0/sprint/${sprintId}/issue`, { body: { issues: [needKey(key)] } });
  } catch (e) {
    // The sprint may be gone (or closed) since the list was read; say so, not "issue".
    if (e.code === "notfound") e.message = "Jira couldn't find that sprint, or this account can't see it.";
    throw e;
  }
  return changed();
}

// Takes the issue out of its sprint, back to the backlog.
export async function removeFromSprint(c, key) {
  if (isTwg(c)) await twg(c, ["jira", "workitem", "update", `--id=${needKey(key)}`, "--sprint=none"], true);
  else await request(c, "POST", "/rest/agile/1.0/backlog/issue", { body: { issues: [needKey(key)] } });
  return changed();
}

// Who watches the issue: { count, mine, list } where `count` is Jira's own watcher count,
// `mine` whether the connection's own account is among them, and `list` the watchers as
// [{ accountId, name }] (null when Jira doesn't show this account the names: viewing them
// is its own permission, so the count is all there is).
export async function watchers(c, key) {
  const r = isTwg(c)
    ? (await twg(c, ["jira", "workitem", "watcher", "query", `--issue-id=${needKey(key)}`])).data
    : await get(c, `${issuePath(key)}/watchers`);
  const list = Array.isArray(r?.watchers) ? r.watchers.map((w) => ({ accountId: w.accountId, name: w.displayName ?? w.accountId })) : null;
  return { count: Number.isFinite(r?.watchCount) ? r.watchCount : list?.length ?? 0, mine: r?.isWatching === true, list };
}

// Watching someone else (or taking them off) needs the project's Manage watchers
// permission; Jira's own words for the refusal name an account id, so say it plainly.
const watchRefused = (e, who) => {
  if (who !== "me" && e?.code === "forbidden")
    e.message = "This account isn't allowed to change who else watches issues here. Jira needs the Manage watchers permission in the project for that.";
  return e;
};

// Adds a watcher: who is "me" or an account id. Someone already watching stays watching.
export async function watch(c, key, who = "me") {
  try {
    if (isTwg(c)) await twg(c, ["jira", "workitem", "watcher", "add", `--id=${needKey(key)}`, ...(who === "me" ? [] : [`--watcher-id=${who}`])], true);
    else await request(c, "POST", `${issuePath(key)}/watchers`, who === "me" ? {} : { body: who });
  } catch (e) { throw watchRefused(e, who); }
  return changed();
}

// Removes a watcher: who is "me" or an account id. Someone who isn't watching is left as
// they are (Jira itself answers that with success).
export async function unwatch(c, key, who = "me") {
  try {
    if (isTwg(c)) await twg(c, ["jira", "workitem", "watcher", "remove", `--id=${needKey(key)}`, ...(who === "me" ? [] : [`--watcher-id=${who}`])], true);
    else await request(c, "DELETE", `${issuePath(key)}/watchers`, { params: { accountId: who === "me" ? await accountId(c) : who } });
  } catch (e) { throw watchRefused(e, who); }
  return changed();
}

// People matching a typed name or email, for picking one: [{ accountId, name, email }],
// at most 20, people only (REST skips the site's app accounts and deactivated users).
// Never a guess: the caller lists them all and the person chooses.
export async function findUsers(c, text) {
  const q = String(text ?? "").trim();
  if (!q) throw new JiraError("invalid", "Type a name or an email first.");
  if (isTwg(c)) {
    const r = (await twg(c, ["user", "search", `--name=${q}`, "--limit", "20"])).data;
    return (Array.isArray(r) ? r : []).map((u) => ({ accountId: u.accountId, name: u.name ?? u.accountId, email: u.email ?? null })).filter((u) => u.accountId);
  }
  const r = await get(c, "/rest/api/3/user/search", { query: q, maxResults: 20 });
  return (Array.isArray(r) ? r : []).filter((u) => u.accountType === "atlassian" && u.active !== false)
    .map((u) => ({ accountId: u.accountId, name: u.displayName ?? u.accountId, email: u.emailAddress ?? null }));
}

// --- what creating needs ---------------------------------------------------------

const needProject = (project) => {
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(String(project ?? ""))) throw new JiraError("invalid", `"${project ?? ""}" isn't a Jira project key.`);
  return String(project).toUpperCase();
};

// The issue types a project offers to create (not sub-tasks, which need a parent):
// [{ id, name }].
export async function issueTypes(c, project) {
  const list = isTwg(c)
    ? (await twg(c, ["jira", "space", "issue-types", `--id-or-key=${needProject(project)}`])).data?.issueTypes
    : await get(c, `/rest/api/3/issue/createmeta/${encodeURIComponent(needProject(project))}/issuetypes`, { maxResults: 100 })
      .then((r) => r?.issueTypes ?? r?.values);
  return (list ?? []).filter((t) => !t.subtask).map((t) => ({ id: String(t.id), name: t.name ?? "" }));
}

// Fields the dialog fills in itself (or Jira does), so they are never asked for twice.
const OWN_FIELDS = new Set(["summary", "description", "project", "issuetype", "reporter", "assignee", "labels", "parent", "attachment", "issuelinks", "timetracking"]);
const OWN_CUSTOM = /(gh-sprint|gh-lexo-rank|gh-epic-link|gh-epic-label)$/;

// How to ask for a field: text | rich (text Jira keeps as a document) | number | date |
// option | options | list (comma-separated words) | unsupported.
function fieldKind(f) {
  const s = f.schema ?? {}, custom = s.custom ?? "";
  switch (s.type) {
    case "string": return custom.endsWith(":textarea") || s.system === "environment" ? "rich" : "text";
    case "number": return "number";
    case "date": return "date";
    case "option": case "priority": return "option";
    case "array":
      if (["option", "component", "version"].includes(s.items) || f.acceptedInput === "multi-option") return "options";
      return s.items === "string" ? "list" : "unsupported";
    default: return "unsupported";
  }
}

// The fields creating an issue of this type in this project must be given, beyond what the
// dialog already asks (summary, description, assignee, sprint): [{ id, name, kind, options:
// [{ id, name }] }]. Ids are Jira's own (customfield_10042, priority, components), never
// display names. Optional fields aren't asked. A field Jira fills with a default isn't
// asked either (REST says; twg doesn't, so a defaulted one is asked there).
export async function createFields(c, project, type) {
  let list;
  if (isTwg(c)) {
    list = (await twg(c, ["jira", "workitem", "field", "create-metadata", `--space=${needProject(project)}`, `--type=${type.id ?? type.name}`])).data?.fields;
    list = (list ?? []).map((f) => ({ ...f, id: f.id ?? f.key }));
  } else {
    const r = await get(c, `/rest/api/3/issue/createmeta/${encodeURIComponent(needProject(project))}/issuetypes/${encodeURIComponent(type.id)}`, { maxResults: 200 });
    list = (r?.fields ?? r?.values ?? []).map((f) => ({ ...f, id: f.fieldId ?? f.key }));
  }
  return list
    .filter((f) => f.id && f.required === true && !f.hasDefaultValue && !OWN_FIELDS.has(f.id) && !OWN_CUSTOM.test(f.schema?.custom ?? ""))
    .map((f) => ({
      id: f.id, name: f.name ?? f.id, kind: fieldKind(f),
      options: (f.allowedValues ?? []).map((o) => ({ id: o.id === undefined ? null : String(o.id), name: o.value ?? o.name ?? String(o.id) })),
    }));
}

// The sprints an issue can be put in at creation: as sprintChoices; [] when the project
// has no scrum board.
export async function openSprints(c, project) {
  return (await sprintChoices(c, needProject(project))).sprints;
}

// A field's value from what was typed or picked ({ text } or { picked: [option] }), in the
// form Jira takes it; throws a JiraError saying what's wrong with it. REST's rich text is a
// document; twg is given plain text.
export function fieldValue(c, field, input) {
  const text = String(input?.text ?? "").trim(), picked = input?.picked ?? [];
  const need = () => { throw new JiraError("invalid", `${field.name} needs a value.`); };
  const option = (o) => (o.id ? { id: o.id } : { value: o.name });
  switch (field.kind) {
    case "text": return text || need();
    case "rich": return text ? (isTwg(c) ? text : adf(text)) : need();
    case "number": {
      const n = Number(text);
      if (!text || !Number.isFinite(n)) throw new JiraError("invalid", `${field.name} is a number.`);
      return n;
    }
    case "date":
      if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(text))) throw new JiraError("invalid", `${field.name} is a date, as 2026-03-31.`);
      return text;
    case "option":
      if (!field.options.length) return text ? { value: text } : need();
      return picked[0] ? option(picked[0]) : need();
    case "options": return picked.length ? picked.map(option) : need();
    case "list": return text ? text.split(",").map((w) => w.trim().replace(/\s+/g, "-")).filter(Boolean) : need();
    default: throw new JiraError("invalid", `${field.name} is required, but the helm can't fill in a field of that kind. Make the issue in Jira.`);
  }
}

// Creates an issue: { project (key), type (name), summary, description?, assignee? ("me" or
// an account id), priority? (name), labels? [], parent? (key), fields? ({ <field id>: value },
// as fieldValue makes them), sprint? (id) } -> { key, id, url, sprintError }. The sprint is a
// second step (the issue exists by then): if it fails the issue is still made, and
// `sprintError` says why.
export async function createIssue(c, f = {}) {
  const summary = needText(f.summary, "a summary").trim();
  if (!f.project || !f.type) throw new JiraError("invalid", "Pick a project and an issue type first.");
  const labels = (f.labels ?? []).map((l) => String(l).trim().replace(/\s+/g, "-")).filter(Boolean);
  const extra = f.fields ?? {};
  let made;
  try {
  if (isTwg(c)) {
    const r = await twg(c, ["jira", "workitem", "create", `--space=${f.project}`, `--type=${f.type}`, `--summary=${summary}`,
      ...(f.description?.trim() ? [`--description=${f.description}`, "--description-format=plain"] : []),
      ...(f.assignee ? [`--assignee=${f.assignee}`] : []), ...(f.priority ? [`--priority=${f.priority}`] : []),
      ...(labels.length ? [`--labels=${labels.join(",")}`] : []), ...(f.parent ? [`--parent=${needKey(f.parent)}`] : []),
      ...(Object.keys(extra).length ? [`--fields-json=${JSON.stringify(extra)}`] : [])], true);
    // twg answers { data: { success, issue: { id, key, self } } } (checked against twg 1.5.0).
    const issue = r.data?.issue ?? r.data;
    made = { key: KEY.test(issue?.key ?? "") ? issue.key : null, id: issue?.id ?? null };
  } else {
    const r = await request(c, "POST", "/rest/api/3/issue", { body: { fields: {
      ...extra,
      project: { key: f.project }, issuetype: { name: f.type }, summary,
      ...(f.description?.trim() ? { description: adf(f.description) } : {}),
      ...(f.assignee ? { assignee: { accountId: f.assignee === "me" ? await accountId(c) : f.assignee } } : {}),
      ...(f.priority ? { priority: { name: f.priority } } : {}),
      ...(labels.length ? { labels } : {}), ...(f.parent ? { parent: { key: needKey(f.parent) } } : {}),
    } } });
    made = { key: r?.key ?? null, id: r?.id ?? null };
  }
  } catch (e) {
    // A "not found" here is the project (or the parent), never the issue being made.
    if (e.code === "notfound") e.message = "Jira couldn't find that project, or this account can't create issues in it.";
    throw e;
  }
  if (!made.key) {
    changed();
    throw new JiraError("http", "Jira made the issue but didn't say which key it has; look for it in the list.");
  }
  let sprintError = null;
  if (f.sprint) await addToSprint(c, made.key, f.sprint).catch((e) => { sprintError = e.message; });
  return changed({ ...made, url: `${site(c)}/browse/${made.key}`, sprintError });
}

// Deletes the issue for good (and its subtasks when `subtasks`). The caller confirms first.
export async function deleteIssue(c, key, { subtasks = false } = {}) {
  if (isTwg(c)) await twg(c, ["jira", "workitem", "delete", `--id=${needKey(key)}`, ...(subtasks ? ["--delete-subtasks=true"] : [])], true);
  else await request(c, "DELETE", issuePath(key), { params: { deleteSubtasks: subtasks ? "true" : undefined } });
  return changed();
}
