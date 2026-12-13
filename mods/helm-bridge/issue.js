import { cli, glApi, glPages, ghRepo, glRepo } from "./hostcli.js";

// One issue, read through gh or glab (see hostcli.js) and put in one shape for both
// hosts, with the pull/merge requests linked to it.

export async function loadIssue(repo, n, where) {
  return repo.kind === "github" ? github(repo, n, where) : gitlab(repo, n, where);
}

const ISSUE_FIELDS = "number,title,body,state,author,labels,assignees,milestone,comments,url,createdAt,updatedAt,closedAt";

// The PRs that close it or mention it, and why it was closed, which gh 2.45's issue view
// doesn't give.
const GH_LINKS = `query($owner: String!, $name: String!, $n: Int!) {
  repository(owner: $owner, name: $name) { issue(number: $n) {
    stateReason
    closedByPullRequestsReferences(first: 20) { nodes { number title state url } }
    timelineItems(first: 100, itemTypes: [CROSS_REFERENCED_EVENT]) { nodes { ... on CrossReferencedEvent {
      source { ... on PullRequest { number title state url repository { nameWithOwner } } } } } }
  } } }`;

async function github(repo, n, where) {
  const [owner, name] = repo.path.split("/");
  const [x, g] = await Promise.all([
    cli("gh", ["issue", "view", String(n), "-R", ghRepo(repo), "--json", ISSUE_FIELDS], where),
    cli("gh", ["api", "graphql", "--hostname", repo.host, "-f", `query=${GH_LINKS}`, "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `n=${n}`], where)
      .then((r) => r?.data?.repository?.issue ?? null).catch(() => null),
  ]);
  const links = new Map();
  for (const p of g?.closedByPullRequestsReferences?.nodes ?? []) links.set(p.number, { ...p, closes: true });
  for (const e of g?.timelineItems?.nodes ?? []) {
    const p = e?.source;
    if (p?.number && p.repository?.nameWithOwner?.toLowerCase() === repo.path.toLowerCase() && !links.has(p.number)) links.set(p.number, { ...p, closes: false });
  }
  const reason = String(g?.stateReason ?? "").toLowerCase();
  return {
    kind: "github", n: x.number, ref: `#${x.number}`, title: x.title, url: x.url,
    state: String(x.state ?? "").toLowerCase() === "open" ? "open" : "closed",
    reason: reason === "not_planned" ? "not planned" : reason === "completed" ? "completed" : null,
    author: x.author?.login ?? "", created: x.createdAt, updated: x.updatedAt, closedAt: x.closedAt,
    labels: (x.labels ?? []).map((l) => l.name), assignees: (x.assignees ?? []).map((a) => a.login),
    milestone: x.milestone?.title ?? null, body: x.body ?? "",
    comments: (x.comments ?? []).map((c) => ({ author: c.author?.login ?? "", at: c.createdAt, body: c.body ?? "" })),
    links: [...links.values()].map((p) => ({ n: p.number, ref: `#${p.number}`, title: p.title, url: p.url,
      state: String(p.state ?? "").toLowerCase(), closes: p.closes })),
  };
}

async function gitlab(repo, n, where) {
  const x = await cli("glab", ["issue", "view", String(n), "-R", glRepo(repo), "-F", "json"], where);
  // The rest is optional: a part that fails leaves its section empty, not the brief.
  const [notes, related, closers] = await Promise.all([
    // Newest first, so a thread too long to read whole loses its oldest.
    glPages(repo, `issues/${n}/notes?sort=desc`, where).catch(() => ({ items: [], cut: false })),
    glApi(repo, `issues/${n}/related_merge_requests?per_page=50`, where).catch(() => []),
    glApi(repo, `issues/${n}/closed_by`, where).catch(() => []),
  ]);
  const closes = new Set((closers ?? []).map((m) => m.iid));
  const links = new Map();
  for (const m of [...(closers ?? []), ...(related ?? [])]) if (!links.has(m.iid)) links.set(m.iid, m);
  return {
    kind: "gitlab", n: x.iid, ref: `#${x.iid}`, title: x.title, url: x.web_url,
    state: x.state === "opened" ? "open" : "closed", reason: null,
    author: x.author?.username ?? "", created: x.created_at, updated: x.updated_at, closedAt: x.closed_at,
    labels: x.labels ?? [], assignees: (x.assignees ?? []).map((a) => a.username),
    milestone: x.milestone?.title ?? null, body: x.description ?? "",
    comments: notes.items.filter((c) => !c.system).reverse().map((c) => ({ author: c.author?.username ?? "", at: c.created_at, body: c.body ?? "" })),
    cut: { comments: notes.cut },
    links: [...links.values()].map((m) => ({ n: m.iid, ref: `!${m.iid}`, title: m.title, url: m.web_url,
      state: m.state === "opened" ? "open" : m.state, closes: closes.has(m.iid) })),
  };
}
