import { cli as run, glApi, glPages } from "./hostcli.js";

// One pull or merge request, read through gh or glab (see hostcli.js) and put in one
// shape for both hosts.

const GH_FIELDS = "number,title,body,state,isDraft,author,headRefName,baseRefName,additions,deletions,changedFiles,files,"
  + "reviewDecision,latestReviews,reviewRequests,statusCheckRollup,mergeable,mergeStateStatus,labels,assignees,comments,"
  + "url,createdAt,updatedAt,mergedAt,closedAt,headRefOid";

export const refOf = (repo, n) => (repo.kind === "gitlab" ? `!${n}` : `#${n}`);

export async function loadReview(repo, n, where) {
  return repo.kind === "github" ? github(repo, n, where) : gitlab(repo, n, where);
}

// --- GitHub ------------------------------------------------------------------------

const GH_CHECK = (c) => {
  if (c.__typename === "StatusContext" || c.context) {
    const s = String(c.state ?? "").toUpperCase();
    return { name: c.context, group: null, url: c.targetUrl ?? null,
      state: s === "SUCCESS" ? "pass" : s === "FAILURE" || s === "ERROR" ? "fail" : "pending" };
  }
  const status = String(c.status ?? "").toUpperCase(), con = String(c.conclusion ?? "").toUpperCase();
  const state = status !== "COMPLETED" ? (status === "IN_PROGRESS" ? "running" : "pending")
    : con === "SUCCESS" ? "pass" : ["FAILURE", "TIMED_OUT", "STARTUP_FAILURE", "ERROR", "ACTION_REQUIRED"].includes(con) ? "fail"
    : con === "CANCELLED" ? "canceled" : "skipped";
  return { name: c.name, group: c.workflowName || null, url: c.detailsUrl ?? null, state };
};

const GH_MERGE = {
  CLEAN: [true, "Ready to merge"], HAS_HOOKS: [true, "Ready to merge"], UNSTABLE: [true, "Mergeable, some checks not passing"],
  DIRTY: [false, "Conflicts with the base branch"], BEHIND: [false, "Behind the base branch"],
  BLOCKED: [false, "Blocked: required reviews or checks"], DRAFT: [false, "Draft: mark it ready first"], UNKNOWN: [null, "Checking mergeability"],
};

async function github(repo, n, where) {
  const x = await run("gh", ["pr", "view", String(n), "-R", `${repo.host}/${repo.path}`, "--json", GH_FIELDS], where);
  const state = String(x.state ?? "").toLowerCase();
  const reviewers = new Map();
  // A team has no login; its slug is "org/slug" (its name is only for reading).
  for (const r of x.reviewRequests ?? []) reviewers.set(r.login ?? r.slug ?? r.name, "requested");
  for (const r of x.latestReviews ?? []) {
    const s = String(r.state ?? "").toUpperCase();
    reviewers.set(r.author?.login ?? "?", s === "APPROVED" ? "approved" : s === "CHANGES_REQUESTED" ? "changes" : s === "DISMISSED" ? "dismissed" : "commented");
  }
  const decision = String(x.reviewDecision ?? "").toUpperCase();
  const [mergeOk, mergeText] = x.mergeable === "CONFLICTING" ? [false, "Conflicts with the base branch"] : GH_MERGE[x.mergeStateStatus] ?? [null, ""];
  return {
    kind: "github", n: x.number, ref: refOf(repo, x.number), title: x.title, url: x.url, state, draft: x.isDraft === true, sha: x.headRefOid ?? null,
    author: x.author?.login ?? "", head: x.headRefName, base: x.baseRefName,
    created: x.createdAt, updated: x.updatedAt, mergedAt: x.mergedAt, closedAt: x.closedAt,
    size: { additions: x.additions ?? 0, deletions: x.deletions ?? 0, files: x.changedFiles ?? (x.files ?? []).length },
    files: (x.files ?? []).map((f) => ({ path: f.path, additions: f.additions ?? 0, deletions: f.deletions ?? 0 })),
    review: decision === "APPROVED" ? "approved" : decision === "CHANGES_REQUESTED" ? "changes" : decision === "REVIEW_REQUIRED" ? "required" : null,
    reviewers: [...reviewers].map(([name, s]) => ({ name, state: s })),
    checks: (x.statusCheckRollup ?? []).map(GH_CHECK),
    pipeline: null,
    merge: state === "open" ? { ok: mergeOk, text: mergeText } : null,
    labels: (x.labels ?? []).map((l) => l.name), assignees: (x.assignees ?? []).map((a) => a.login),
    body: x.body ?? "",
    comments: (x.comments ?? []).map((c) => ({ author: c.author?.login ?? "", at: c.createdAt, body: c.body ?? "" })),
  };
}

// --- GitLab ------------------------------------------------------------------------

const GL_JOB = { success: "pass", failed: "fail", running: "running", pending: "pending", created: "pending", waiting_for_resource: "pending",
  preparing: "pending", scheduled: "pending", manual: "manual", skipped: "skipped", canceled: "canceled" };

const GL_MERGE = {
  mergeable: [true, "Ready to merge"], conflict: [false, "Conflicts with the target branch"], need_rebase: [false, "Needs a rebase"],
  ci_must_pass: [false, "Blocked: the pipeline must pass"], ci_still_running: [false, "Waiting for the pipeline"],
  discussions_not_resolved: [false, "Blocked: unresolved discussions"], draft_status: [false, "Draft: mark it ready first"],
  not_approved: [false, "Blocked: needs approval"], requested_changes: [false, "Blocked: changes requested"],
  blocked_status: [false, "Blocked by another merge request"], merge_request_blocked: [false, "Blocked by another merge request"],
  status_checks_must_pass: [false, "Blocked: status checks must pass"], security_policy_violations: [false, "Blocked: security policy violations"],
  security_policy_pipeline_check: [false, "Blocked: security policy pipelines must pass"],
  locked_paths: [false, "Blocked: paths locked by someone else"], locked_lfs_files: [false, "Blocked: LFS files locked by someone else"],
  jira_association_missing: [false, "Blocked: the title or description must name a Jira issue"],
  title_regex: [false, "Blocked: the title doesn't match the project's pattern"],
  commits_status: [false, "Blocked: no source branch or no commits"], merge_time: [false, "Blocked until its merge time"],
  checking: [null, "Checking mergeability"], unchecked: [null, "Checking mergeability"],
  preparing: [null, "Checking mergeability"], approvals_syncing: [null, "Checking approvals"], broken_status: [false, "Can't be merged"],
};

async function gitlab(repo, n, where) {
  const ref = `https://${repo.host}/${repo.path}`;
  const api = (path) => glApi(repo, path, where);
  const x = await run("glab", ["mr", "view", String(n), "-R", ref, "-F", "json"], where);
  // The rest is optional: a part that fails leaves its section empty, not the brief.
  // Notes come newest first, so a list too long to read whole loses its oldest.
  const none = { items: [], cut: false };
  const list = (path) => glPages(repo, path, where).catch(() => none);
  const [notes, approvals, jobs, diffs] = await Promise.all([
    list(`merge_requests/${n}/notes?sort=desc`),
    api(`merge_requests/${n}/approvals`).catch(() => null),
    x.head_pipeline?.id ? list(`pipelines/${x.head_pipeline.id}/jobs`) : none,
    list(`merge_requests/${n}/diffs`),
  ]);
  // The API's diffs are bare hunks with no ---/+++ file lines, so every + and - line counts
  // (an added "++i;" reads "+++i;"). A collapsed or too-large file comes with no diff: null.
  // GitLab before 18.4 doesn't flag those, so there a changed file with no diff is one too.
  const files = diffs.items.map((f) => {
    const path = f.new_path ?? f.old_path;
    const withheld = f.collapsed ?? f.too_large;
    const changed = !f.new_file && !f.deleted_file && !f.renamed_file && f.a_mode === f.b_mode;
    if (!f.diff && (withheld === undefined ? changed : f.collapsed || f.too_large)) return { path, additions: null, deletions: null };
    const lines = String(f.diff ?? "").split("\n");
    return { path, additions: lines.filter((l) => l.startsWith("+")).length, deletions: lines.filter((l) => l.startsWith("-")).length };
  });
  const state = x.state === "opened" ? "open" : String(x.state ?? "");
  const approvedBy = (approvals?.approved_by ?? []).map((a) => a.user?.username).filter(Boolean);
  const reviewers = new Map();
  for (const r of x.reviewers ?? []) reviewers.set(r.username, "requested");
  for (const u of approvedBy) reviewers.set(u, "approved");
  // A status not listed (GitLab adds them) isn't "mergeable", so it blocks, by its name.
  const status = x.detailed_merge_status;
  const [mergeOk, mergeText] = x.has_conflicts ? [false, "Conflicts with the target branch"]
    : GL_MERGE[status] ?? (status ? [false, `Blocked: ${status.replaceAll("_", " ")}`] : [null, ""]);
  return {
    kind: "gitlab", n: x.iid, ref: refOf(repo, x.iid), title: x.title, url: x.web_url, state, draft: x.draft === true, sha: x.sha ?? null,
    // GitLab says whether you have approved and may approve; GitHub's is worked out in the brief.
    approval: approvals ? { mine: approvals.user_has_approved === true, can: approvals.user_can_approve === true } : null,
    removeBranch: x.force_remove_source_branch === true,
    squash: x.squash === true || x.squash_on_merge === true,
    author: x.author?.username ?? "", head: x.source_branch, base: x.target_branch,
    created: x.created_at, updated: x.updated_at, mergedAt: x.merged_at, closedAt: x.closed_at,
    size: { additions: files.reduce((s, f) => s + (f.additions ?? 0), 0), deletions: files.reduce((s, f) => s + (f.deletions ?? 0), 0), files: parseInt(x.changes_count, 10) || files.length,
      more: String(x.changes_count ?? "").endsWith("+") },   // GitLab stops counting: "1000+"
    files,
    review: approvedBy.length ? "approved" : (approvals?.approvals_required ?? 0) > 0 ? "required" : null,
    reviewers: [...reviewers].map(([name, s]) => ({ name, state: s })),
    checks: jobs.items.map((j) => ({ name: j.name, group: j.stage, url: j.web_url, state: GL_JOB[j.status] ?? "pending" })).reverse(),
    pipeline: x.head_pipeline ? { state: GL_JOB[x.head_pipeline.status] ?? "pending", url: x.head_pipeline.web_url } : null,
    merge: state === "open" ? { ok: mergeOk, text: mergeText } : null,
    labels: x.labels ?? [], assignees: (x.assignees ?? []).map((a) => a.username),
    body: x.description ?? "",
    comments: notes.items.filter((c) => !c.system).reverse().map((c) => ({ author: c.author?.username ?? "", at: c.created_at, body: c.body ?? "" })),
    cut: { comments: notes.cut, checks: jobs.cut, files: diffs.cut || files.some((f) => f.additions === null) },
  };
}

// The bead a PR/MR is for: an id in its branch (a bead branch, or a branch like
// feature/<id>-slug) or in its title ("… (<id>)"), with the repo's bead prefix.
export function beadCandidates(review, prefix) {
  if (!prefix) return [];
  const id = `${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-[a-z0-9]+(?:\\.[0-9]+)*`;
  const found = [];
  const branch = new RegExp(`(?:^|/)(${id})(?=$|-)`).exec(review.head ?? "");
  if (branch) found.push(branch[1]);
  for (const m of String(review.title ?? "").matchAll(new RegExp(`\\((${id})\\)`, "g"))) found.push(m[1]);
  // A child named in the title (<id>.4) is more precise than its parent in the branch.
  const ids = [...new Set(found)];
  return ids.sort((a, b) => (b.startsWith(`${a}.`) ? 1 : a.startsWith(`${b}.`) ? -1 : 0));
}
