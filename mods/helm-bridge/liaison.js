import { exec, readTextFile, writeTextFile, layoutOptions } from "herdr";
import { originRepo, requestRefresh } from "./common.js";
import * as jira from "./jira.js";
import { noScope, jiraBead } from "./jiraview.js";
import { command, normalize, filtersOf } from "./hosted.js";
import { cli, write, create, whoami, mergeOptions, hostChanged } from "./hostcli.js";
import { loadReview } from "./review.js";
import { loadIssue } from "./issue.js";
import { closeoutOps } from "./closeout.js";

// The Captain's way to what only the mod can reach: the Jira and Issues / PRs/MRs readers
// and changes the panels use. ask.sh writes a request file and runs
// `herdr-app do helm-bridge.ask:<file>`; top.js hands the file here; the answer goes to
// <file>.out, then <file>.done marks it complete. Nothing here writes to Jira or a host by
// its own means: each op is one of the panels' functions. The close-out ops are the same
// way in for the worktree sweep and Herdr's space commands (closeout.js).
//
// A request is { op, cwd, on?, ... }: cwd is the repo (it decides the Jira project, as the
// Jira panel does, and the host, from origin), on its machine. A change also needs
// "confirmed": true, which the Captain sends after the owner said yes (captain.md).

const REQUEST = /\/helm-ask\.[A-Za-z0-9]+\/request\.json$/;
const DETAILED = 15; // open PRs/MRs read one by one for their review state and checks

async function connection(loc) {
  const { scope } = await jira.scopeFor(loc);
  const none = noScope(scope);
  if (none) throw new Error([none.error, none.hint].filter(Boolean).join(": "));
  return scope;
}
const on = (fn) => async (r, loc) => fn((await connection(loc)).connection, r, loc);

async function repoOf({ cwd, on }) {
  const git = await exec("git", ["remote", "get-url", "origin"], { cwd, on, timeout: 5000 }).catch(() => null);
  const repo = git?.code === 0 ? await originRepo(git.stdout, on) : null;
  if (!repo?.kind) throw new Error(`No GitHub or GitLab origin remote in ${cwd}.`);
  return repo;
}

function listKind(kind) {
  if (kind !== "issues" && kind !== "reviews") throw new Error(`"kind" is "issues" or "reviews".`);
  return kind;
}
const number = (n) => {
  if (!/^\d+$/.test(String(n ?? ""))) throw new Error(`"n" is the issue's or PR/MR's number.`);
  return Number(n);
};

// The changes the Captain may make. Approving is left to the owner.
const HOST_CHANGES = ["comment", "title", "body", "addLabel", "removeLabel", "addPerson", "removePerson", "ready", "draft", "close", "closeNotPlanned", "reopen", "merge"];
const LISTS = ["addLabel", "addPerson"];
// Only a PR/MR has these. GitLab numbers issues and MRs apart, so an issue's number here
// would change some other MR.
const REVIEW_CHANGES = ["ready", "draft", "merge"];

async function hostList(r, loc) {
  const repo = await repoOf(loc), kind = listKind(r.kind);
  const state = r.state ?? "open";   // glab takes it as --<state>, so only the list's own filters
  if (!filtersOf(kind).includes(state)) throw new Error(`"state" for ${kind} is one of: ${filtersOf(kind).join(", ")}.`);
  const [cmd, args] = command(kind, repo, state);
  const items = ((await cli(cmd, args, loc)) ?? []).map((x) => normalize(repo, x));
  if (kind === "reviews" && r.detail) await Promise.all(items.filter((x) => x.state === "open").slice(0, DETAILED).map(async (x) => {
    try {
      const d = await loadReview(repo, x.n, loc);
      Object.assign(x, {
        review: d.review, reviewers: d.reviewers, merge: d.merge?.text ?? null, sha: d.sha, pipeline: d.pipeline?.state ?? null,
        failing: d.checks.filter((c) => c.state === "fail").map((c) => c.name),
        running: d.checks.filter((c) => c.state === "running" || c.state === "pending").length,
      });
    } catch (e) { x.detailError = String(e?.message ?? e); }
  }));
  return { repo: `${repo.host}/${repo.path}`, me: await whoami(repo, loc), items };
}

async function hostShow(r, loc) {
  const repo = await repoOf(loc), kind = listKind(r.kind), n = number(r.n);
  if (kind === "issues") return loadIssue(repo, n, loc);
  const [review, options] = await Promise.all([loadReview(repo, n, loc), mergeOptions(repo, loc).catch(() => null)]);
  return { ...review, mergeOptions: options };
}

async function hostWrite(r, loc) {
  const repo = await repoOf(loc), kind = listKind(r.kind), n = number(r.n);
  if (!HOST_CHANGES.includes(r.change)) throw new Error(`"change" is one of: ${HOST_CHANGES.join(", ")}. Approving is the owner's.`);
  if (kind === "issues" && REVIEW_CHANGES.includes(r.change)) throw new Error(`"${r.change}" is a change to a PR/MR, not to an issue.`);
  if (r.change === "closeNotPlanned" && (kind !== "issues" || repo.kind !== "github")) throw new Error(`"closeNotPlanned" is for a GitHub issue only; "close" closes anything.`);
  let value = r.value;
  if (LISTS.includes(r.change) && !Array.isArray(value)) throw new Error(`${r.change} takes a list in "value".`);
  if (["comment", "title", "body", "removeLabel", "removePerson"].includes(r.change) && !String(value ?? "").trim()) throw new Error(`${r.change} takes text in "value".`);
  if (r.change === "merge") {
    const options = await mergeOptions(repo, loc);
    if (!options.methods.some((m) => m.id === value?.method)) throw new Error(`"value.method" is one of: ${options.methods.map((m) => m.id).join(", ")}.`);
    if (!value.sha) throw new Error(`"value.sha" is the head commit host.show gave, so only what was looked at merges.`);
    value = { method: value.method, sha: value.sha, deleteBranch: value.deleteBranch === true };
    // The host's own reason ("Waiting for the pipeline") beats what its CLI says after refusing.
    const now = await loadReview(repo, n, loc);
    if (now.state !== "open") throw new Error(`Can't merge: it is ${now.state}.`);
    if (now.merge?.ok === false) throw new Error(`Can't merge: ${now.merge.text}.`);
  }
  await write(kind, repo, n, r.change, value, loc);
  hostChanged(kind);
  return { done: r.change, n };
}

async function hostCreate(r, loc) {
  const repo = await repoOf(loc), kind = listKind(r.kind);
  const title = String(r.title ?? "").trim();
  if (!title) throw new Error(`It needs a "title".`);
  if (kind === "reviews" && !r.branch) throw new Error(`A PR/MR needs a "branch".`);
  const made = await create(kind, repo, { title, body: String(r.body ?? ""), branch: r.branch, base: r.base, labels: r.labels ?? [], draft: r.draft === true }, loc);
  hostChanged(kind);
  return made;
}

// op -> { write?, run(request, loc) }
const OPS = {
  "jira.list": { run: async (r, loc) => {
    const scope = await connection(loc);
    return { project: scope.label, jql: scope.jql, ...(await jira.search(scope.connection, scope.jql)) };
  } },
  "jira.show": { run: on((c, r) => jira.issue(c, r.key)) },
  "jira.moves": { run: on((c, r) => jira.transitions(c, r.key)) },
  "jira.sprints": { run: on((c, r) => jira.sprintChoices(c, r.project)) },
  "jira.people": { run: on((c, r) => jira.findUsers(c, r.query)) },
  "jira.comment": { write: true, run: on((c, r) => jira.addComment(c, r.key, r.text)) },
  "jira.assign": { write: true, run: on((c, r) => {
    if (!r.who) throw new Error(`"who" is "me", "none" or an account id from jira.people.`);
    return jira.assign(c, r.key, r.who);
  }) },
  "jira.move": { write: true, run: on((c, r) => jira.transition(c, r.key, { to: r.to, resolution: r.resolution, comment: r.comment, fields: r.fields ?? {} })) },
  "jira.sprint": { write: true, run: on((c, r) => (r.sprint === "backlog" ? jira.removeFromSprint(c, r.key) : jira.addToSprint(c, r.key, r.sprint))) },
  "jira.points": { write: true, run: on((c, r) => jira.setStoryPoints(c, r.key, r.points)) },
  "jira.create": { write: true, run: on((c, r) => jira.createIssue(c, r)) },
  "jira.delete": { write: true, run: on((c, r) => {
    if (!r.key || r.confirmDelete !== r.key) throw new Error(`Deleting needs "confirmDelete" set to the same key as "key".`);
    return jira.deleteIssue(c, r.key, { subtasks: r.subtasks === true });
  }) },
  // The Jira panel's ▶ without the engaging: the issue as a bead (reused while open).
  "jira.bead": { write: true, run: on(async (c, r, loc) => {
    const { bead, made } = await jiraBead(loc, c, await jira.issue(c, r.key));
    requestRefresh();
    return { bead: bead.id, made };
  }) },
  "host.list": { run: hostList },
  "host.show": { run: hostShow },
  "host.write": { write: true, run: hostWrite },
  "host.create": { write: true, run: hostCreate },
  // Closing out a finished crew member (closeout.js).
  ...closeoutOps,
};

async function run(request) {
  if (layoutOptions().captain !== true) throw new Error("The Captain option is off (Settings › Look › Captain).");
  const op = OPS[request?.op];
  if (!op) throw new Error(`Unknown op "${request?.op}". Ops: ${Object.keys(OPS).join(", ")}.`);
  if (!request.cwd) throw new Error(`The request needs "cwd", the repo's folder.`);
  if (op.write && request.confirmed !== true) throw new Error(`${request.op} changes something: ask the owner first, then send "confirmed": true.`);
  return (await op.run(request, { cwd: request.cwd, on: request.on || null })) ?? null;
}

// One request file. Every failure that can be answered is answered.
export async function answer(file) {
  if (!REQUEST.test(file)) throw new Error(`Not an ask.sh request: ${file}`);
  let reply;
  try { reply = { ok: true, result: await run(JSON.parse(await readTextFile(file) ?? "null")) }; }
  catch (e) { reply = { ok: false, error: String(e?.message ?? e), ...(e?.detail ? { detail: e.detail } : {}) }; }
  await writeTextFile(`${file}.out`, `${JSON.stringify(reply, null, 1)}\n`, null);
  await writeTextFile(`${file}.done`, "", null);
}
