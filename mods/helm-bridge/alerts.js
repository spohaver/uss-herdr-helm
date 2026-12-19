// What the watcher counts under Needs you, from data it already fetched: PRs/MRs merged
// from bead branches, failed checks on bead branches, and beads closed outside the
// helm's own buttons (by an agent, or by hand in a terminal). Pure: no herdr calls,
// so it can be tried in Node.
//
// An alert is { key, kind: "merged" | "failed" | "closed", id, title, url?, n?, at }:
// `id` is the bead id, `at` the event time in ms. It counts while at > the time the
// person last looked (opened the Needs you list).

const time = (iso) => { const t = Date.parse(iso ?? ""); return Number.isFinite(t) ? t : 0; };
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The repo's bead prefix: what most ids share before their last "-" ("uss-herdr-helm-l0v.1"
// -> "uss-herdr-helm"). null when there are no ids.
export function beadPrefix(ids) {
  const counts = new Map();
  for (const id of ids ?? []) {
    const p = String(id).replace(/-[^-]+$/, "");
    if (p && p !== id) counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  let best = null, most = 0;
  for (const [p, n] of counts) if (n > most) { best = p; most = n; }
  return best;
}

// A branch named after a bead, as Engage names them: "<prefix>-<hash>" or "<prefix>-<hash>.<n>".
export function beadOfBranch(branch, prefix) {
  if (!prefix || typeof branch !== "string") return null;
  return new RegExp(`^${escape(prefix)}-[a-z0-9]+(\\.[0-9]+)*$`).test(branch) ? branch : null;
}

const FAILED_RUN = new Set(["FAILURE", "TIMED_OUT", "STARTUP_FAILURE", "ERROR"]);

// gh pr list --json number,title,url,headRefName,mergedAt (merged) and
// number,title,url,headRefName,updatedAt,statusCheckRollup (open).
export function githubAlerts({ merged = [], open = [] }, prefix) {
  const out = [];
  for (const p of merged) {
    const id = beadOfBranch(p.headRefName, prefix);
    if (id && p.mergedAt) out.push({ key: `merged:${p.number}`, kind: "merged", id, title: p.title, url: p.url, n: `#${p.number}`, at: time(p.mergedAt) });
  }
  for (const p of open) {
    const id = beadOfBranch(p.headRefName, prefix);
    if (!id) continue;
    const failed = (p.statusCheckRollup ?? []).filter((c) => FAILED_RUN.has(String(c.conclusion ?? c.state ?? "").toUpperCase()));
    if (!failed.length) continue;
    const at = Math.max(...failed.map((c) => time(c.completedAt ?? c.startedAt ?? c.createdAt)), 0) || time(p.updatedAt);
    out.push({ key: `failed:${p.number}:${at}`, kind: "failed", id, title: p.title, url: failed[0].detailsUrl ?? failed[0].targetUrl ?? p.url, n: `#${p.number}`, at });
  }
  return out;
}

// glab mr list -F json (merged, and open) and glab ci list -F json (newest first).
// A pipeline belongs to a bead when it ran on its branch, or on its open MR
// (ref refs/merge-requests/<iid>/head, or the MR's head commit). Only the newest counts.
export function gitlabAlerts({ merged = [], open = [], pipelines = [] }, prefix) {
  const out = [];
  for (const m of merged) {
    const id = beadOfBranch(m.source_branch, prefix);
    if (id && m.merged_at) out.push({ key: `merged:${m.iid}`, kind: "merged", id, title: m.title, url: m.web_url, n: `!${m.iid}`, at: time(m.merged_at) });
  }
  const mrs = open.filter((m) => beadOfBranch(m.source_branch, prefix));
  const seen = new Set();
  for (const pl of pipelines) {
    const mr = mrs.find((m) => pl.ref === m.source_branch || pl.ref === `refs/merge-requests/${m.iid}/head` || (m.sha && pl.sha === m.sha));
    const id = mr?.source_branch ?? beadOfBranch(pl.ref, prefix);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (pl.status !== "failed") continue;
    out.push({ key: `failed:${pl.id}`, kind: "failed", id, title: mr?.title ?? id, url: pl.web_url, n: mr ? `!${mr.iid}` : `#${pl.id}`, at: time(pl.updated_at) });
  }
  return out;
}

// bd list --status closed: beads closed by anything but the helm's own buttons, which
// note each close in `here` ([{ id, at }]) as it happens. A note within a minute of the
// close is the helm's; a later close of the same bead (reopened, closed again) isn't.
export function closedAlerts(closed, here = []) {
  const mine = (id, at) => here.some((h) => h.id === id && Math.abs(h.at - at) < 60000);
  return (closed ?? []).filter((b) => b.closed_at && !mine(b.id, time(b.closed_at)))
    .map((b) => ({ key: `closed:${b.id}`, kind: "closed", id: b.id, title: b.title, at: time(b.closed_at) }));
}

// Why gh or glab failed, in a few words for the one line Needs you shows.
export function offReason(message) {
  const m = String(message ?? "");
  if (/^(gh|glab) not found$/.test(m)) return m;
  if (/rate limit|\b429\b|too many requests/i.test(m)) return "rate limited";
  if (/auth login|not logged in|\b401\b|unauthorized|unauthenticated|bad credentials|authentication/i.test(m)) return "signed out";
  if (/error connecting|dial tcp|no such host|could not resolve (host|proxy)|network is|connection (refused|reset)|timeout|didn't answer/i.test(m)) return "no network";
  return m.length > 90 ? `${m.slice(0, 89)}…` : m;
}

// Those newer than the last look, newest first.
export const pending = (alerts, since) => alerts.filter((a) => a.at > since).sort((a, b) => b.at - a.at);
