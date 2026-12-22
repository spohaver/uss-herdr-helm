// Worktree sweep: which of a repo's worktrees are finished and can go without losing
// anything, and removing those.
//
// Ported from fleet-sweep in Coordinator by Pete Petrash (MIT):
//   https://github.com/petekp/coordinator/tree/1ac4935eafc41c2933f14c30dce87575297d2b4f/skills/fleet-sweep
//   (scripts/sweep.py, scripts/prs.py, scripts/parking.py). See NOTICE.md.
// The verdicts, the checks behind them and the parking of ignored files follow
// sweep.py. Differences: merge requests come from GitLab (glab) as well as GitHub
// (gh); open terminals come from Herdr's panes (the swept machine's) instead of
// Coordinator's session records; a folder of ignored files that holds build output is parked whole
// instead of split; there is no fast-forwarding, branch pruning or ended-record
// bookkeeping; git is told to list untracked files whatever
// status.showUntrackedFiles says, when checking and when removing; edits to files
// flagged assume-unchanged or skip-worktree count as uncommitted; ignored files are
// listed NUL-separated, so a name git would quote is still parked; which host origin
// is on is decided as everywhere else in the helm (common.js), not by name; requests
// are read per branch, of any author, from origin and a fork's upstream, through the
// helm's own gh/glab runner (hostcli.js); the main checkout is found by worktree.js,
// and git's first worktree entry is never a candidate; a branch named for a bead that
// isn't closed is never finished.

import { exec, panes, spaces } from "herdr";
import { bd, oldBd, originRepo } from "./common.js";
import { cli, ghRepo, glPages } from "./hostcli.js";
import { mainCheckout, originDefault, staleNote, topLevel, TRACKED } from "./worktree.js";

export const VERDICTS = ["SAFE", "CLOSE", "ASK", "KEEP"];

// Worktrees other apps make and clean up themselves (sweep.py's APP_WORKTREE_ROOTS).
const APP_WORKTREE_ROOTS = ["/.codex/worktrees/", "/.claude/worktrees/"];
const PROTECTED_BRANCHES = new Set(["main", "master", "next", "develop"]);
const SELF_EXITING = new Set(["caffeinate"]);

// parking.py: files a build makes again, which removal drops instead of parking.
const BUILD_OUTPUT = new Set([
  "node_modules", ".derived-data", "dist", "build", ".next", "target", ".turbo", ".build",
  "coverage", ".venv", "venv", "__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache",
  ".swiftpm", "Pods", ".expo", "out", ".cache", ".vercel", "test-results", "playwright-report",
  ".svelte-kit", ".parcel-cache", "storybook-static", ".source", "generated", ".DS_Store",
  ".eslintcache", "DerivedData",
]);
const BUILD_FILE = /(\.log|\.tsbuildinfo|next-env\.d\.ts|\.pyc)$/;
const isBuildOutput = (rel) => rel.replace(/\/$/, "").split("/").some((p) => BUILD_OUTPUT.has(p)) || BUILD_FILE.test(rel);

const inside = (path, folder) => `${path}/`.startsWith(`${folder.replace(/\/+$/, "")}/`);
const dirname = (p) => p.replace(/\/+$/, "").replace(/\/[^/]*$/, "") || "/";
const basename = (p) => p.replace(/\/+$/, "").split("/").pop();

// Runs programs in one place: this computer, or the machine a space lives on.
function runner(on) {
  const run = async (cmd, args, { timeout = 30000, cwd } = {}) => {
    try {
      const r = await exec(cmd, args, { on, timeout, ...(cwd ? { cwd } : {}) });
      return r.code === 0 ? r.stdout : null;
    } catch { return null; }
  };
  // The exit code, or null when there was no answer (timed out, machine unreachable):
  // the command may then still be running.
  const exit = async (cmd, args) => {
    try { return (await exec(cmd, args, { on, timeout: 30000 })).code; } catch { return null; }
  };
  const ok = async (cmd, args) => (await exit(cmd, args)) === 0;
  return { on, run, exit, ok, git: (dir, ...args) => run("git", ["-C", dir, ...args]) };
}

// The remotes whose requests count: origin, and in a fork also upstream.
async function hosts(r, repo) {
  const found = [];
  for (const name of ["origin", "upstream"]) {
    const url = (await r.git(repo, "remote", "get-url", name))?.trim();
    found.push(url ? await originRepo(url, r.on) : null);
  }
  const [origin, upstream] = found;
  const fork = upstream && upstream.kind === origin?.kind && `${upstream.host}/${upstream.path}` !== `${origin.host}/${origin.path}`;
  return { host: origin?.kind ?? null, repos: fork ? [origin, upstream] : [origin] };
}

// One branch's requests on one host, any author's: { list, cut }, `cut` when there are more.
// `theirs` marks one from a fork that is surely not ours: not `origin`'s owner's (GitHub), or
// from another project into origin (GitLab; into upstream ours is from another project too).
async function branchList(where, repo, branch, origin) {
  if (repo.kind === "github") {
    const got = (await cli("gh", ["pr", "list", "-R", ghRepo(repo), "--head", branch, "--state", "all", "--limit", "100",
      "--json", "headRefName,headRefOid,state,number,headRepositoryOwner,mergedAt,closedAt"], where)) ?? [];
    const owner = origin.path.split("/")[0].toLowerCase();
    return { cut: got.length >= 100, list: got.map((p) => ({ branch: p.headRefName, head: p.headRefOid, state: p.state, label: `#${p.number}`, ended: Date.parse(p.mergedAt ?? p.closedAt),
      theirs: Boolean(p.headRepositoryOwner?.login) && p.headRepositoryOwner.login.toLowerCase() !== owner })) };
  }
  const { items, cut } = await glPages(repo, `merge_requests?state=all&source_branch=${encodeURIComponent(branch)}`, where);
  const STATE = { opened: "OPEN", locked: "OPEN", merged: "MERGED", closed: "CLOSED" };
  return { cut, list: items.map((m) => ({ branch: m.source_branch, head: m.sha, state: STATE[m.state] ?? "OPEN", label: `!${m.iid}`, ended: Date.parse(m.merged_at ?? m.closed_at),
    theirs: repo === origin && m.source_project_id !== m.target_project_id })) };
}

// prs.py pull_requests: by branch, as [{ state: OPEN|MERGED|CLOSED, head, label }], asked
// for each of `branches` so that no amount of other requests hides one. byBranch is null
// when a lookup failed, so a failure isn't mistaken for "no requests".
async function requests(r, repo, branches) {
  const { host, repos } = await hosts(r, repo);
  const byBranch = {};
  let cut = false;
  if (host !== "github" && host !== "gitlab") return { host, byBranch, cut };
  const asked = [...new Set(branches)].filter((b) => b && !PROTECTED_BRANCHES.has(b))
    .flatMap((b) => repos.map((on) => [b, on]));
  try {
    for (let i = 0; i < asked.length; i += 6) {
      await Promise.all(asked.slice(i, i + 6).map(async ([branch, at]) => {
        // An upstream that can't be read adds nothing; origin's answers still count.
        const got = await branchList({ cwd: repo, on: r.on }, at, branch, repos[0]).catch((e) => {
          if (at === repos[0]) throw e;
          return { list: [], cut: false };
        });
        cut ||= got.cut;
        (byBranch[branch] ??= []).push(...got.list);
      }));
    }
  } catch { return { host, byBranch: null, cut }; }
  return { host, byBranch, cut };
}

// prs.py branch_prs: a closed or merged request speaks for the branch only when the
// branch holds nothing past its head, so a reused branch name doesn't inherit it. `rev` is
// the branch's full ref name, or a commit; `reqs` the branch's requests.
async function branchRequests(r, repo, rev, reqs = []) {
  const out = [], open = [];
  const under = (a, b) => r.ok("git", ["-C", repo, "merge-base", "--is-ancestor", a, b]);
  for (const p of reqs) {
    if (p.state === "OPEN") open.push(p);
    else if (p.head && await under(rev, p.head)) out.push(p);
  }
  // An open one counts too (its head may not be fetched yet), except beside a finished one
  // when it is from someone else's fork, which may use the same branch name, and isn't of
  // these commits.
  const alone = !out.length;
  for (const p of open) if (alone || !p.theirs || (p.head && (await under(rev, p.head) || await under(p.head, rev)))) out.push(p);
  return out;
}

function summary(reqs) {
  if (!reqs.length) return [null, ""];
  const states = new Set(reqs.map((p) => p.state));
  const label = reqs.map((p) => `${p.label} ${p.state.toLowerCase()}`).join(", ");
  return [states.has("OPEN") ? "OPEN" : states.has("MERGED") ? "MERGED" : "CLOSED", label];
}

// The refs work is merged into, by full name (a tag named like one would win), and originDefault's `stale`. With a stale origin/HEAD the old
// branch is no base; until the new one is known and fetched there is none.
async function bases(r, repo, asks) {
  const has = (ref) => r.git(repo, "rev-parse", "--verify", "-q", ref);
  const def = await originDefault(repo, r.on, asks);
  if (def) {
    const ref = `refs/remotes/origin/${def.name}`;
    return { list: !def.stale || (def.name && await has(ref)) ? [ref] : [], stale: def.stale };
  }
  for (const b of ["main", "master"]) if (await has(`refs/heads/${b}`)) {
    // Origin's copy is a base too: work can get there while the local one is behind.
    const local = `refs/heads/${b}`, remote = `refs/remotes/origin/${b}`;
    return { list: await has(remote) ? [local, remote] : [local], stale: null };
  }
  return { list: [], stale: null };
}

// Whether a base holds the commit, or the branch given by its full ref name.
async function inBase(r, repo, rev, baseList) {
  for (const base of baseList) {
    if (await r.ok("git", ["-C", repo, "merge-base", "--is-ancestor", rev, base])) return true;
  }
  return false;
}

// [HEAD] when it's the head of a merged request (squash merges leave no ancestry).
async function mergedHeads(r, path, branch, byBranch) {
  if (!branch || !byBranch?.[branch]) return [];
  const head = (await r.git(path, "rev-parse", "HEAD"))?.trim();
  return head && byBranch[branch].some((p) => p.state === "MERGED" && p.head === head) ? [head] : [];
}

async function unsavedCommits(r, path, baseList, landed) {
  const out = await r.git(path, "log", "--oneline", "HEAD", "--not", "--remotes", ...baseList, ...landed);
  return out === null ? null : out.split("\n").filter(Boolean).length;
}

// git status, and `git worktree remove`'s own check, skip edits to files flagged
// assume-unchanged (a lowercase ls-files -v tag) or skip-worktree (S), and removing
// deletes them. So with such files, status runs on a copy of the index with the flags
// cleared. A skip-worktree file that isn't there stays flagged: a sparse checkout.
// status.showUntrackedFiles=no would likewise hide never-added files.
// Checking runs no post-index-change hook: none for the copy's writes, and status
// takes no optional lock, so it doesn't write an index it has refreshed. Removing
// turns hooks off too.
const AFTER_TAG = "${e#??}"; // the shell's: an ls-files -v line without its tag
const STATUS = String.raw`
cd "$1" || exit 1
d=$(mktemp -d) || exit 1
trap 'rm -rf "$d"' EXIT
git ls-files -v -z > "$d/tags" || exit 1
xargs -0 sh -c 'for e; do case $e in [[:lower:]]" "*) printf "%s\0" "${AFTER_TAG}";; esac; done' sh < "$d/tags" > "$d/assumed" || exit 1
xargs -0 sh -c 'for e; do case $e in [Ss]" "*) f=${AFTER_TAG}; if [ -e "$f" ] || [ -L "$f" ]; then printf "%s\0" "$f"; fi;; esac; done' sh < "$d/tags" > "$d/skipped" || exit 1
if [ -s "$d/assumed" ] || [ -s "$d/skipped" ]; then
  index=$(git rev-parse --git-path index) && cp -p "$index" "$d/index" || exit 1
  export GIT_INDEX_FILE="$d/index"
  git -c core.hooksPath=/dev/null update-index -z --no-assume-unchanged --stdin < "$d/assumed" || exit 1
  git -c core.hooksPath=/dev/null update-index -z --no-skip-worktree --stdin < "$d/skipped" || exit 1
fi
git --no-optional-locks status --porcelain --untracked-files=normal
`;

async function dirtyFiles(r, path) {
  const out = await r.run("sh", ["-c", STATUS, "sh", path]);
  return out === null ? null : out.split("\n").filter(Boolean);
}

export const uncommitted = (path, on) => dirtyFiles(runner(on), path);

// Whether a branch's reflog shows work on it: a commit made here, or Engage's entry for one
// it tracked from origin (commits made elsewhere).
const madeHere = (log) => log.split("\n").some((e) => /^(commit|cherry-pick|revert)/.test(e));
export const hasWork = (log) => madeHere(log) || log.split("\n").includes(TRACKED);

// A branch made but never committed to sits on its base like a merged one. `since` (ms) keeps
// to the entries from then on.
async function neverCommitted(r, repo, branch, worked = hasWork, since = 0) {
  const log = await r.git(repo, "reflog", "show", "--date=unix", "--format=%gd%x09%gs", `refs/heads/${branch}`);
  const subjects = (log ?? "").split("\n").filter((e) => /@\{(\d+)\}\t/.exec(e)?.[1] * 1000 >= since).map((e) => e.slice(e.indexOf("\t") + 1));
  return Boolean(log) && !worked(subjects.join("\n"));
}

// The reflog subjects git, or Engage, writes on making a branch.
const MADE = /^(branch: Created from |helm: tracked from origin|fetch .*: storing head$)/;

// When the branch was made here (ms) and at which commit, from its reflog's oldest entry: null
// when that isn't its making (expired, or no reflog), undefined when it couldn't be read. For a
// branch with no reflog (`path` given), its worktree's making dates it: the oldest entry of the
// worktree's HEAD, which `git worktree add` writes with no subject even in a bare repo.
async function madeAt(r, repo, branch, path = null) {
  const log = await r.git(path ?? repo, "reflog", "show", "--date=unix", "--format=%H%x09%gd%x09%gs", path ? "HEAD" : `refs/heads/${branch}`);
  if (log === null) return undefined;
  // Trimmed by line only: the worktree's entry ends in the tab before its empty subject.
  const [, sha, at, subject] = /([0-9a-f]+)\t[^\t\n]*@\{(\d+)\}\t([^\n]*)$/.exec(log.replace(/\n+$/, "")) ?? [];
  return (path ? subject === "" : MADE.test(subject ?? "")) ? { at: at * 1000, sha } : null;
}

// (pid, command, path) for every process's working folder and program file.
async function processes(r) {
  const out = await r.run("lsof", ["-d", "cwd,txt", "-Fpcfn"], { timeout: 60000 });
  if (out === null) return null;
  const rows = [];
  let pid = null, cmd = null;
  for (const line of out.split("\n")) {
    const tag = line[0], value = line.slice(1);
    if (tag === "p") pid = value;
    else if (tag === "c") cmd = value;
    else if (tag === "n") rows.push({ pid, cmd, path: value });
  }
  return rows;
}
const processesInside = (procs, folder) =>
  [...new Set(procs.filter((p) => inside(p.path, folder) && !SELF_EXITING.has(p.cmd)).map((p) => `${p.pid} ${p.cmd}`))].sort();

// Herdr terminals and the real folders they're in (git and lsof report real paths). panes()
// lists every machine's, and two machines may have the same paths, so a pane whose tab is in
// another machine's space is left out.
async function terminals(r) {
  const elsewhere = new Set(spaces().filter((s) => (s.machine ?? null) !== (r.on ?? null)).flatMap((s) => s.tabs.map((t) => t.id)));
  const open = panes().filter((p) => p.terminal && p.cwd && !elsewhere.has(p.tab));
  if (!open.length) return [];
  const out = await r.run("realpath", ["-m", ...open.map((p) => p.cwd)]);
  const real = out?.split("\n") ?? [];
  return open.map((p, i) => ({ cwd: real[i] || p.cwd, title: p.name || p.title || p.terminal }));
}

function worktreeList(out) {
  return out.trim().split("\n\n").map((block) => {
    const f = Object.fromEntries(block.split("\n").map((l) => { const i = l.indexOf(" "); return i < 0 ? [l, ""] : [l.slice(0, i), l.slice(i + 1)]; }));
    return { path: f.worktree ?? "", branch: (f.branch ?? "").replace(/^refs\/heads\//, "") };
  }).filter((w) => w.path);
}

// The beads that aren't closed among those named for `branches`, as { id: status }: git alone
// takes a reopened bead's untouched worktree for a finished one. {} where there is no bd or
// no database, or bd is one the helm won't run; null when bd didn't answer, so that nothing
// is called finished unasked. `folders` are tried in turn until one has a database.
async function openBeads(r, folders, branches) {
  const ids = branches.filter((b) => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(b) && !PROTECTED_BRANCHES.has(b));
  if (!ids.length || await oldBd(r.on)) return {};
  const found = await r.exit("sh", ["-c", "command -v bd"]);
  if (found !== 0) return found === null ? null : {};
  for (const cwd of new Set(folders)) {
    try {
      const list = (await bd(["list", "--all", "--limit", "0", "--id", ids.join(",")], { cwd, on: r.on })) ?? [];
      return Object.fromEntries(list.filter((b) => b.status !== "closed").map((b) => [b.id, b.status]));
    } catch (e) {
      // Not common.js's noDatabase, which also takes any mention of bd init.
      if (!/no beads database/i.test(String(e?.message ?? e))) return null;
    }
  }
  return {};
}

// sweep.py report, for one repo: a row per worktree with its verdict and why. `only` keeps
// to one branch's worktree (the close-out, which asks again and again). `over` says the work
// there is known to be done (the close-out's bead is closed), so requests count however old
// and bd isn't asked. bd is asked at the top of the checkout `from` is in: a bare repo holds no
// database, and a folder further down may narrow `bd list` to its own labels (directory.labels).
export async function report(repo, on, only, over = false, asks = undefined, from = repo) {
  const r = runner(on);
  const listOut = await r.git(repo, "worktree", "list", "--porcelain");
  if (listOut === null) throw new Error(`git worktree list failed in ${repo}`);
  // git lists the main worktree first, by its git folder for a submodule or a separate git dir.
  const all = worktreeList(listOut).slice(1).filter((w) => w.path !== repo);
  const skipped = all.filter((w) => APP_WORKTREE_ROOTS.some((root) => w.path.includes(root)));
  const candidates = all.filter((w) => !skipped.includes(w) && (!only || w.branch === only));
  const branches = candidates.map((w) => w.branch);
  const [{ list: baseList, stale }, reqs, procs, terms, beads] = await Promise.all([
    bases(r, repo, asks), requests(r, repo, branches), processes(r), terminals(r),
    over ? {} : topLevel(from, on).then((top) => openBeads(r, [top, from], branches)),
  ]);
  const rows = [];
  // A few at a time: each runs several git commands.
  for (let i = 0; i < candidates.length; i += 6) {
    rows.push(...await Promise.all(candidates.slice(i, i + 6).map((w) => row(r, repo, w, baseList, stale, reqs, procs, terms, over, beads))));
  }
  return { repo, stale: stale && staleNote(stale), host: reqs.host, lookupFailed: reqs.byBranch === null, lookupCut: reqs.cut, rows, skipped: skipped.length };
}

async function row(r, repo, { path, branch }, baseList, stale, reqs, procs, terms, over, beads) {
  const byBranch = reqs.byBranch;
  // A request that had ended before the branch or this worktree was made here says nothing of
  // it: a bead reopened and engaged again sits at its squash-merged request's head, not yet
  // worked on, on a new branch or on the old one kept from a worktree since removed.
  // 1: git never wrote this branch a reflog (an expired one is left empty and still exists), as in
  // a bare repo until something moves the branch in a worktree. Nothing then shows work on it here.
  const logged = branch ? await r.exit("git", ["-C", repo, "reflog", "exists", `refs/heads/${branch}`]) : 0;
  const unlogged = logged === 1;
  const made = branch && !over ? await madeAt(r, repo, branch, unlogged ? path : null) : null;
  // Without a reflog the branch is already dated by its worktree.
  const tree = branch && !over && !unlogged ? await madeAt(r, repo, branch, path) : null;
  const kept = Boolean(tree) && tree.at > (made?.at ?? 0);
  const since = kept ? tree : made;
  const theirs = byBranch?.[branch] ?? [];
  const counted = since ? theirs.filter((p) => p.state === "OPEN" || p.ended > since.at) : theirs;
  const earlier = theirs.filter((p) => !counted.includes(p));
  const ref = `refs/heads/${branch}`;
  const [state, label] = summary(branch ? await branchRequests(r, repo, ref, counted) : []);
  // Noted on the row: those that held all the branch was made with, rebased since or not.
  const [, before] = summary(earlier.length ? await branchRequests(r, repo, since.sha, earlier) : []);
  const dirty = await dirtyFiles(r, path);
  const unsaved = await unsavedCommits(r, path, baseList, await mergedHeads(r, path, branch, byBranch));
  const gitFailed = dirty === null || unsaved === null || made === undefined || tree === undefined || (logged !== 0 && !unlogged);
  const here = terms.filter((t) => inside(t.cwd, path));
  const pids = procs === null ? null : processesInside(procs, path);
  const onBase = PROTECTED_BRANCHES.has(branch) || (Boolean(branch) && (branch === stale?.was || branch === stale?.now)) || baseList.some((b) => b.split("/").pop() === branch);
  const merged = Boolean(branch) && await inBase(r, repo, ref, baseList);
  // A branch with nothing a base lacks is only spoken for by a request it is the head of:
  // any author's are read, and a stranger's of the same name may well contain the base commit.
  const tip = state && merged ? (await r.git(repo, "rev-parse", ref))?.trim() : null;
  const spoken = Boolean(state) && (!merged || counted.some((p) => p.head === tip));
  // Engage's reflog entry is work done only while the commit it tracked is in a base: a branch
  // since rebased or reset onto one (a squash-merged bead reopened) is in it with none of that.
  const stays = !made || await inBase(r, repo, made.sha, baseList);
  // Likewise a kept branch now in a base, though the commit this worktree started on is not:
  // only what was committed since counts.
  const redone = kept && merged && !await inBase(r, repo, tree.sha, baseList);
  const notStarted = Boolean(branch) && !spoken
    && (unlogged ? merged : await neverCommitted(r, repo, branch, stays && !redone ? hasWork : madeHere, redone ? tree.at : 0));
  const landed = Boolean(branch) && !notStarted && (state === "MERGED" || merged);
  // A request closed unmerged ends work done here, not a branch just tracked from origin
  // again (to carry it on), which sits at that request's head.
  const log = state === "CLOSED" ? await r.git(repo, "reflog", "show", "--format=%gs", ref) : null;
  const dropped = state === "CLOSED" && !unlogged && !(log && !madeHere(log));
  const done = !onBase && !notStarted && (landed || dropped);
  const status = beads && Object.hasOwn(beads, branch) ? beads[branch] : null;
  const finished = done && !status;
  const unasked = finished && beads === null;

  let verdict;
  if (onBase) verdict = "KEEP";
  else if (!branch || gitFailed) verdict = here.length ? "KEEP" : "ASK";
  else if (here.length && (dirty.length || unsaved)) verdict = "KEEP";
  else if (dirty.length || unsaved) verdict = "ASK";
  else if (unasked) verdict = here.length ? "KEEP" : "ASK";
  else if (here.length) verdict = finished ? "CLOSE" : "KEEP";
  else if (pids === null) verdict = finished ? "ASK" : "KEEP"; // can't see processes: never SAFE
  else if (pids.length) verdict = "ASK";
  else if (finished) verdict = "SAFE";
  else verdict = "KEEP";

  const skipped = before && `${before} ${earlier.every((p) => p.ended) ? `before this ${kept ? "worktree" : "branch"} was made here` : "(no date, so not counted)"}`;
  const notes = [label || (!branch ? "detached" : onBase ? "base branch" : skipped || `no ${reqs.host === "gitlab" ? "MR" : "PR"}`)];
  if (label && skipped) notes.push(skipped);
  if (landed && !state) notes.push("merged into base");
  if (unlogged && !landed && (notStarted || state === "CLOSED")) notes.push("no reflog, so nothing shows it was committed to");
  else if (notStarted) notes.push(redone ? "not committed to in this worktree" : "never committed to");
  if (done && status) notes.push(`its bead is ${status}, not closed`);
  if (unasked) notes.push("couldn't ask bd whether its bead is closed");
  if (gitFailed) notes.push("git status or git log failed here");
  if (dirty?.length) notes.push(`${dirty.length} uncommitted`);
  if (unsaved) notes.push(`${unsaved} commit${unsaved === 1 ? "" : "s"} on no remote or base`);
  for (const t of here) notes.push(`terminal open: ${t.title}`);
  if (pids === null) notes.push("couldn't list processes (lsof)");
  else if (pids.length && !here.length) notes.push(`processes: ${pids.slice(0, 3).join("; ")}`);
  return { path, name: basename(path), branch, verdict, notes, merged: state === "MERGED" };
}

// A new folder for one removal's parked files, so nothing is moved onto an earlier
// one's. Made, not tested for first: a failed call reads the same as "no such folder".
const NEW_FOLDER = 'mkdir -p "$1" || exit 1; for d in "$1/$2" "$1/$2-$3"; do mkdir "$d" 2>/dev/null && printf %s "$d" && exit; done; exit 1';

// Succeeds when the item is at $1, moving it there from $2 if it has to.
const PUT_BACK = 'if [ -e "$2" ] || [ -L "$2" ]; then [ ! -e "$1" ] && [ ! -L "$1" ] && mv "$2" "$1"; else [ -e "$1" ] || [ -L "$1" ]; fi';

// sweep.py remove: checks again, parks ignored files that aren't build output in
// <main checkout>/.scratch/parked/<name>/, removes the worktree and deletes its
// branch. Throws, changing nothing, when anything would be lost.
export async function remove(path, on, from = path, asks = undefined) {
  const r = runner(on);
  path = (await r.run("realpath", [path]))?.trim() || path;
  const repo = await mainCheckout(from, on);
  if (!repo) throw new Error(`${path} is not a git worktree`);
  if (repo === path) throw new Error(`${path} is the main checkout`);
  // Not --short: with a tag of the same name that answers "heads/<branch>".
  const branch = (await r.git(path, "symbolic-ref", "-q", "HEAD"))?.trim().replace(/^refs\/heads\//, "") ?? "";
  const [{ list: baseList }, reqs, procs, terms] = await Promise.all([bases(r, repo, asks), requests(r, repo, [branch]), processes(r), terminals(r)]);
  const dirty = await dirtyFiles(r, path);
  const unsaved = await unsavedCommits(r, path, baseList, await mergedHeads(r, path, branch, reqs.byBranch));
  if (dirty === null || unsaved === null) throw new Error("git status or git log failed in this worktree");
  if (dirty.length) throw new Error(`${dirty.length} uncommitted file(s): ${dirty.slice(0, 5).join(", ")}`);
  if (unsaved) throw new Error(`${unsaved} commit(s) are on no remote or base branch`);
  if (terms.some((t) => inside(t.cwd, path))) throw new Error("a terminal is still open in it; close that tab first");
  if (procs === null) throw new Error("couldn't list running processes (lsof), so removing isn't safe");
  const pids = processesInside(procs, path);
  if (pids.length) throw new Error(`processes still run in it: ${pids.join("; ")}`);

  // git's own record of this worktree, to tell afterwards a refusal from a partial removal.
  const record = (await r.git(path, "rev-parse", "--path-format=absolute", "--git-dir"))?.trim();
  if (!record) throw new Error("git rev-parse failed in this worktree");

  // Ignored files: build output is dropped with the worktree, the rest is parked.
  // -z: by line, git quotes and escapes names outside ASCII, which then match no file.
  const ignoredOut = await r.git(path, "ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory");
  if (ignoredOut === null) throw new Error("git ls-files failed, so the ignored files to keep are unknown");
  const ignored = ignoredOut.split("\0").filter(Boolean).map((p) => p.replace(/\/$/, ""));
  const park = ignored.filter((p) => p.split("/").includes(".scratch") || !isBuildOutput(p));
  const dropped = ignored.filter((p) => !park.includes(p));

  let parked = null;
  const moves = [];
  if (park.length) {
    const root = `${repo}/.scratch/parked`;
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
    parked = await r.run("sh", ["-c", NEW_FOLDER, "sh", root, basename(path), stamp]);
    if (!parked) throw new Error("couldn't make a folder for the parked files, so nothing was moved or removed");
    // Keep parked files out of the main checkout's git status.
    if (!await r.ok("git", ["-C", repo, "check-ignore", "-q", ".scratch/parked/x"])) {
      const exclude = (await r.git(repo, "rev-parse", "--git-path", "info/exclude"))?.trim();
      if (exclude) await r.ok("sh", ["-c", 'cd "$1" && mkdir -p "$(dirname "$2")" && printf "%s\\n" "/.scratch/" >> "$2"', "sh", repo, exclude]);
    }
    let silent = false; // the last mv got no answer
    try {
      for (const rel of park) {
        const from = `${path}/${rel}`, to = `${parked}/${rel}`;
        if (!await r.ok("mkdir", ["-p", dirname(to)])) throw new Error(`couldn't move ${rel}`);
        moves.push([from, to, rel]); // before mv: one that times out may still have moved it
        const moved = await r.exit("mv", [from, to]);
        silent = moved === null;
        if (moved !== 0) throw new Error(`couldn't move ${rel}`);
      }
      await r.ok("sh", ["-c", 'date -u +%Y-%m-%dT%H:%M:%SZ > "$1"', "sh", `${parked}/.parked-at`]);
    } catch (e) {
      const back = await unpark(r, moves, parked)
        ?? (silent ? "the moved files were back when checked" : "the moved files were put back, nothing else changed");
      const late = silent ? `; that move got no answer and may still finish, into ${parked}` : "";
      throw new Error(`${e.message}; ${back}${late}`);
    }
  }

  // git's own check before removing runs status, so it needs the same override, and
  // no hooks: that status can write the index too.
  const removed = await r.exit("git", ["-C", repo, "-c", "status.showUntrackedFiles=normal", "-c", "core.hooksPath=/dev/null", "worktree", "remove", path]);
  if (removed !== 0) {
    const stay = moves.length ? `; the parked files stay in ${parked}` : "";
    const unfinished = (why) => Object.assign(new Error(why), { unfinished: true });
    // With no answer git may still be deleting the folder, and would take what's put back.
    if (removed === null) throw unfinished(`git worktree remove got no answer and may still be running${stay}`);
    // Once past its checks git drops its record even when it couldn't delete the whole
    // folder, which is then no worktree: nothing goes back into it.
    const has = await r.exit("test", ["-e", record]);
    if (has === 1) {
      const also = branch ? ` Branch ${branch} wasn't deleted.` : "";
      throw unfinished(`git worktree remove failed part way: git no longer has ${path} as a worktree, but couldn't delete all of its folder, so delete what is left by hand${stay}.${also}`);
    }
    if (has !== 0) throw unfinished(`git worktree remove failed, and whether git still has ${path} as a worktree couldn't be checked${stay}`);
    const unsure = await unpark(r, moves, parked);
    throw new Error(`git worktree remove failed; ${unsure ?? "parked files were put back"}`);
  }
  const result = { removed: path, parked, parkedCount: park.length, dropped: dropped.length, branch: null, kept: null };
  if (branch && !PROTECTED_BRANCHES.has(branch)) {
    const ref = `refs/heads/${branch}`;
    const sha = (await r.git(repo, "rev-parse", "--short", ref))?.trim();
    const [state] = summary(await branchRequests(r, repo, ref, reqs.byBranch?.[branch]));
    // -d looks only at the main checkout's HEAD (or the upstream), so it refuses a squash
    // merge, and work that reached origin's base while the local one is behind.
    const gone = state === "MERGED" || await inBase(r, repo, ref, baseList);
    if (await r.ok("git", ["-C", repo, "branch", gone ? "-D" : "-d", branch])) result.branch = `${branch} ${sha}`;
    else result.kept = `${branch} ${sha}`;
  }
  return result;
}

// Null when every item is confirmed back, else what to tell the person.
async function unpark(r, moves, parked) {
  const unsure = [];
  for (const [from, to, rel] of [...moves].reverse()) {
    if (!await r.ok("sh", ["-c", PUT_BACK, "sh", from, to])) unsure.unshift(rel);
  }
  if (!unsure.length) return null;
  const more = unsure.length > 5 ? ` and ${unsure.length - 5} more` : "";
  return `couldn't confirm these were put back: ${unsure.slice(0, 5).join(", ")}${more}; compare ${parked} with the worktree`;
}
