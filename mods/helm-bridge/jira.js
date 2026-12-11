import { exec, appHome, readTextFile, writeTextFile } from "herdr";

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
export const PAGE = 50;
export const MAX_ISSUES = 200;

export const settingsPath = () => `${appHome().replace(/\/+$/, "")}/integrations/jira.json`;
const empty = () => ({ v: 1, revision: 0, connections: {}, bindings: {}, preferences: {}, usageSources: {} });

export async function readSettings() {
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

const bindingKey = (machine, root) => JSON.stringify([machine ?? null, root]);

// The folders a binding could be keyed by: the checkout's top, the main repo's top (so
// a bead's worktree shows its repo's project), and the folder itself (plain folders).
export async function rootsOf({ cwd, on }) {
  const roots = [];
  const git = async (args) => {
    const r = await exec("git", args, { cwd, on, timeout: 5000 }).catch(() => null);
    return r?.code === 0 ? r.stdout.trim() : null;
  };
  const top = await git(["rev-parse", "--show-toplevel"]);
  if (top) roots.push(top);
  const common = await git(["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (common?.endsWith("/.git")) roots.push(common.slice(0, -5));
  roots.push(cwd.replace(/\/+$/, "") || "/");
  return [...new Set(roots)];
}

// { connection, binding, source: "repo" | "default", jql, label, project } or { none: reason };
// project is the one project shown, null for My work or a query.
// A repo's own binding wins. Otherwise the default: preferences.jiraDefault =
// { connectionId?, project? | jql? } (set by setup's "Every space"), else the only
// connection with "my work" (issues assigned to you, any project).
export function resolve(settings, { on }, roots) {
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
  const marked = settings.preferences?.jiraDefault?.connectionId;
  const c = connections.find((x) => x.id === marked) ?? (connections.length === 1 ? connections[0] : null);
  if (!c) return { none: "ambiguous" };
  const d = settings.preferences?.jiraDefault ?? {};
  const jql = d.jql?.trim() || (d.project ? projectJql(d.project) : MY_WORK_JQL);
  return { connection: c, binding: null, source: "default", jql, label: d.jql?.trim() ? "JQL" : d.project || "My work", project: d.jql?.trim() ? null : d.project ?? null };
}

// A connection the reader can use: an API-token one or a twg one, with a site.
export const usable = (c) => (c?.kind === "api" || c?.kind === "twg") && Boolean(c.site);
export const isTwg = (c) => c?.kind === "twg";

export const projectJql = (key) => `project = "${String(key).replace(/["\\]/g, "\\$&")}" ORDER BY updated DESC`;

// --- requests --------------------------------------------------------------------

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export function base64(text) {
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
export async function bindingRoot({ cwd, on }) {
  const roots = await rootsOf({ cwd, on });
  const git = async (args) => {
    const r = await exec("git", args, { cwd, on, timeout: 5000 }).catch(() => null);
    return r?.code === 0 ? r.stdout.trim() : null;
  };
  const common = await git(["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (common?.endsWith("/.git")) return common.slice(0, -5);
  return roots[0];
}
export const bindingKeyOf = (machine, root) => bindingKey(machine, root);

// --- twg (Atlassian's Teamwork Graph CLI) ----------------------------------------

// Where the twg program is: on Herdr's PATH, else where its installers put it (a Herdr
// started from the Dock or the desktop menu has no shell PATH). Remembered once found.
let twgBin = null;
export async function twgPath() {
  if (twgBin) return twgBin;
  const find = 'for p in "$(command -v twg)" "$HOME/.local/bin/twg" /opt/homebrew/bin/twg /usr/local/bin/twg; do [ -n "$p" ] && [ -x "$p" ] && { printf %s "$p"; exit 0; }; done; exit 1';
  const r = await exec("sh", ["-c", find], { timeout: 5000 }).catch(() => null);
  if (r?.code === 0 && r.stdout.trim()) return (twgBin = r.stdout.trim());
  throw new JiraError("notwg", "Herdr can't find the twg program. Install it, then run: twg login");
}

// One twg command for a connection, as parsed JSON ({ data, pageInfo?, ... }). The sign-in
// is the program's own; only the site is passed.
async function twg(c, args) {
  const bin = await twgPath();
  const argv = ["--output", "json", "--output-summary", "none", "--site", site(c).replace(/^https?:\/\//, ""), ...args];
  const r = await exec(bin, argv, { timeout: 45000 }).catch((e) => {
    throw new JiraError("network", "Couldn't run twg.", { detail: String(e?.message ?? e) });
  });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* an error: read below */ }
  if (r.code === 0 && json) return json;
  const text = `${r.stderr ?? ""}\n${r.stdout ?? ""}`.trim();
  const detail = text.replace(/\s+/g, " ").slice(0, 300);
  if (/not (logged|signed)|log ?in|sign ?in|unauthori[sz]ed|\b401\b|expired|no (active )?(session|profile|credentials)|authenticat/i.test(text))
    throw new JiraError("auth", "twg isn't signed in to Jira. Run: twg login", { detail });
  if (/forbidden|\b403\b|permission/i.test(text)) throw new JiraError("forbidden", "This account can't see that in Jira.", { detail });
  if (/not found|\b404\b/i.test(text)) throw new JiraError("notfound", "Jira couldn't find that.", { detail });
  if (/\b429\b|rate.?limit/i.test(text)) throw new JiraError("ratelimit", "Jira is limiting requests; it refreshes again on its own.", { detail });
  if (/\bjql\b|\b400\b|bad request|invalid/i.test(text)) throw new JiraError("query", "Jira couldn't run the query.", { detail });
  throw new JiraError("http", "twg couldn't read Jira.", { detail });
}

// Checks a connection: who it signs in as, and its cloud ID when only Atlassian's gateway
// accepts the token (scoped tokens). { who, cloudId } or throws a JiraError.
export async function probe(c) {
  if (isTwg(c)) {
    // twg has no "who am I"; reading the person's own issues proves the sign-in works.
    const r = await twg(c, ["jira", "workitem", "query", "--jql", "assignee = currentUser()", "--fields", "assignee", "--limit", "1"]);
    const mine = r.data?.issues?.[0]?.assignee?.displayName;
    return { who: mine ?? site(c).replace(/^https?:\/\//, ""), cloudId: null };
  }
  try {
    const me = await get(c, "/rest/api/3/myself");
    return { who: me.displayName ?? me.emailAddress ?? "you", cloudId: c.cloudId ?? null };
  } catch (e) {
    if (e.code !== "auth" || c.cloudId) throw e;
    // A scoped token is refused by the site itself; the gateway takes it, by cloud ID.
    let info;
    try { info = await (await fetch(`${site(c)}/_edge/tenant_info`)).json(); } catch { throw e; }
    if (!/^[0-9a-f-]{36}$/i.test(info?.cloudId ?? "")) throw e;
    const through = { ...c, cloudId: info.cloudId.toLowerCase() };
    const me = await get(through, "/rest/api/3/myself");
    return { who: me.displayName ?? me.emailAddress ?? "you", cloudId: through.cloudId };
  }
}

// The site's projects the account can see, most recently active first.
export async function projects(c, query = "") {
  if (isTwg(c)) {
    const r = await twg(c, ["jira", "space", "query", ...(query ? ["--query", query] : [])]);
    return (r.data?.projects ?? []).map((p) => ({ key: p.key, name: p.name }));
  }
  const r = await get(c, "/rest/api/3/project/search", { maxResults: 100, orderBy: "-lastIssueUpdatedTime", query: query || undefined });
  return (r.values ?? []).map((p) => ({ key: p.key, name: p.name }));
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
// Scoped tokens only work through Atlassian's gateway, addressed by the site's cloud ID.
const base = (c) => (c.cloudId ? `${GATEWAY}/ex/jira/${c.cloudId.toLowerCase()}` : site(c));

export async function get(c, path, params = {}) {
  const qs = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
  const url = `${base(c)}${path}${qs ? `?${qs}` : ""}`;
  const headers = { Authorization: await authHeader(c), Accept: "application/json" };
  let r;
  try { r = await fetch(url, { headers }); }
  catch (e) { throw new JiraError("network", `Couldn't reach ${site(c)}.`, { detail: String(e?.message ?? e) }); }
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
  return r.json();
}

// The site's Sprint field (a custom field, its id differs per site), asked once per
// connection: the id, or null when the site has none (no Jira Software). Not cached on
// failure, so a blip doesn't hide sprints until Herdr restarts.
const sprintFields = new Map();
export async function sprintField(c) {
  const key = base(c);
  if (isTwg(c)) {
    // twg has no field list: find the field by what it holds, the sprints of an issue that
    // is or was in one. None found is remembered for 10 min only (a site may get sprints).
    const hit = sprintFields.get(`twg|${key}`);
    if (hit && (hit.id || Date.now() - hit.at < 600000)) return hit.id;
    try {
      const r = await twg(c, ["jira", "workitem", "query", "--jql", "sprint is not EMPTY ORDER BY updated DESC", "--fields", "*all", "--limit", "5"]);
      let id = null;
      for (const x of r.data?.issues ?? []) {
        id = Object.keys(x).find((k) => Array.isArray(x[k]) && x[k][0] && typeof x[k][0] === "object" && "state" in x[k][0] && "name" in x[k][0] && "id" in x[k][0]) ?? null;
        if (id) break;
      }
      sprintFields.set(`twg|${key}`, { id, at: Date.now() });
      return id;
    } catch { return null; }
  }
  if (sprintFields.has(key)) return sprintFields.get(key);
  try {
    const fields = await get(c, "/rest/api/3/field");
    const id = fields.find((f) => /gh-sprint$/.test(f.schema?.custom ?? ""))?.id ?? null;
    sprintFields.set(key, id);
    return id;
  } catch { return null; }
}

// The sprint an unfinished issue is in: its active one, else the next one planned; null
// (the backlog) when it is in none, or only in closed ones it was carried out of.
export function currentSprint(values) {
  const list = (Array.isArray(values) ? values : []).filter((v) => v && typeof v === "object");
  const pick = list.find((v) => v.state === "active") ?? list.find((v) => v.state === "future");
  return pick ? { name: pick.name ?? "", state: pick.state } : null;
}

// One shape per issue for the panel. sprintId is the site's Sprint field, if it has one.
const GROUP = { new: "todo", indeterminate: "progress", done: "done" };
export function normalize(c, x, sprintId = null) {
  const f = x.fields ?? x;   // the REST API nests fields; twg's query lists them on the issue
  return {
    sprint: sprintId ? currentSprint(f[sprintId]) : null,
    key: x.key, id: x.id, title: f.summary ?? "", url: `${site(c)}/browse/${x.key}`,
    status: f.status?.name ?? "", group: GROUP[f.status?.statusCategory?.key] ?? "todo",
    priority: f.priority?.name ?? null, type: f.issuetype?.name ?? null,
    assignee: f.assignee?.displayName ?? null, updated: Date.parse(f.updated ?? "") || 0,
  };
}

// Up to MAX_ISSUES issues for a JQL query, newest pages first: { issues, more, sprints },
// sprints being whether the site has sprints (each issue's sprint is then a { name, state }
// or null for the backlog).
export async function search(c, jql) {
  const issues = [];
  const sprintId = await sprintField(c);
  const fields = sprintId ? `${FIELDS},${sprintId}` : FIELDS;
  let token = null;
  for (let page = 0; page < MAX_ISSUES / PAGE; page++) {
    if (isTwg(c)) {
      const r = await twg(c, ["jira", "workitem", "query", "--jql", jql, "--fields", fields, "--limit", String(PAGE), ...(token ? ["--after", token] : [])]);
      for (const x of r.data?.issues ?? []) issues.push(normalize(c, x, sprintId));
      token = r.pageInfo?.hasNextPage ? r.pageInfo.nextCursor ?? null : null;
      if (!token) return { issues, more: false, sprints: Boolean(sprintId) };
      continue;
    }
    const r = await get(c, "/rest/api/3/search/jql", { jql, maxResults: PAGE, fields, nextPageToken: token });
    for (const x of r.issues ?? []) issues.push(normalize(c, x, sprintId));
    token = r.nextPageToken ?? null;
    if (!token || r.isLast === true) return { issues, more: false, sprints: Boolean(sprintId) };
  }
  return { issues, more: true, sprints: Boolean(sprintId) };
}

// The issue's description as plain text (Atlassian Document Format), for a bead.
export async function description(c, key) {
  const r = isTwg(c)
    ? { fields: { description: (await twg(c, ["jira", "workitem", "get", key, "--fields", "description"])).data?.[0]?.description } }
    : await get(c, `/rest/api/3/issue/${encodeURIComponent(key)}`, { fields: "description" });
  const parts = [];
  const walk = (n) => {
    if (!n || typeof n !== "object") return;
    if (n.type === "text" && typeof n.text === "string") parts.push(n.text);
    if (n.type === "hardBreak") parts.push("\n");
    for (const k of n.content ?? []) walk(k);
    if (["paragraph", "heading", "listItem", "codeBlock", "blockquote"].includes(n.type)) parts.push("\n");
  };
  walk(r.fields?.description);
  return parts.join("").replace(/\n{3,}/g, "\n\n").trim();
}

// --- Agile API (boards, columns, active sprint) ----------------------------------

// The project's boards, scrum first.
export async function boards(c, project) {
  if (isTwg(c)) {
    const r = await twg(c, ["jira", "board", "query", "--project", project]);
    return (r.data?.boards ?? []).sort((a, b) => (a.type === "scrum" ? 0 : 1) - (b.type === "scrum" ? 0 : 1));
  }
  const r = await get(c, "/rest/agile/1.0/board", { projectKeyOrId: project, maxResults: 50 });
  return (r.values ?? []).sort((a, b) => (a.type === "scrum" ? 0 : 1) - (b.type === "scrum" ? 0 : 1));
}

// A board's columns: [{ name, statuses: [status id] }].
export async function columns(c, boardId) {
  // twg's board scope carries the board's configuration: the same columnConfig.
  const r = isTwg(c) ? (await twg(c, ["jira", "board", "scope", "query", "--id", String(boardId)])).data
    : await get(c, `/rest/agile/1.0/board/${boardId}/configuration`);
  return (r.columnConfig?.columns ?? []).map((col) => ({ name: col.name, statuses: (col.statuses ?? []).map((s) => String(s.id)) }));
}

// The board's active sprint, or null (kanban boards have none).
export async function activeSprint(c, boardId) {
  try {
    if (isTwg(c)) return (await twg(c, ["jira", "board", "sprints", "query", "--board-id", String(boardId), "--state", "active"])).data?.sprints?.[0] ?? null;
    const r = await get(c, `/rest/agile/1.0/board/${boardId}/sprint`, { state: "active" });
    return r.values?.[0] ?? null;
  } catch (e) {
    if (e.code === "query" || e.code === "notfound") return null;
    throw e;
  }
}

const agileIssues = (r) => (r.issues ?? []).map((x) => {
  const f = x.fields ?? x;
  return { key: x.key, title: f.summary ?? "", statusId: String(f.status?.id ?? ""), status: f.status?.name ?? "" };
});

// A sprint's issues (optionally narrowed by JQL), with their status ids.
export async function sprintIssues(c, sprintId, jql) {
  if (isTwg(c)) return agileIssues((await twg(c, ["jira", "sprint", "workitems", "query", "--id", String(sprintId), ...(jql ? ["--jql", jql] : []), "--fields", "summary,status", "--max-results", "100"])).data ?? {});
  return agileIssues(await get(c, `/rest/agile/1.0/sprint/${sprintId}/issue`, { jql, fields: "summary,status", maxResults: 100 }));
}

// A board's issues (kanban boards, which have no sprints), narrowed by JQL.
export async function boardIssues(c, boardId, jql) {
  if (isTwg(c)) {
    // The board is its saved filter: ask for the filter's issues, narrowed by the query.
    const filter = (await twg(c, ["jira", "board", "scope", "query", "--id", String(boardId)])).data?.filter?.id;
    if (!filter) return [];
    const q = jql ? `filter = ${filter} AND (${jql})` : `filter = ${filter}`;
    return agileIssues((await twg(c, ["jira", "workitem", "query", "--jql", q, "--fields", "summary,status", "--limit", "100"])).data ?? {});
  }
  return agileIssues(await get(c, `/rest/agile/1.0/board/${boardId}/issue`, { jql, fields: "summary,status", maxResults: 100 }));
}

// Bead fields for a Jira issue.
export const beadType = (type) => (/bug/i.test(type ?? "") ? "bug" : /story|feature/i.test(type ?? "") ? "feature" : "task");
export const beadPriority = (p) => ({ highest: 0, high: 1, medium: 2, low: 3, lowest: 4 })[String(p ?? "").toLowerCase()] ?? 2;
