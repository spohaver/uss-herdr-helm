import { exec, readTextFile, appHome, home } from "herdr";

// Git worktrees for beads, in the same place Herdr's own New worktree puts them:
// <worktrees.directory>/<repo>/<branch>, default ~/.herdr/worktrees (settings.json).

async function git(args, cwd, on, timeout = 60000) {
  const r = await exec("git", args, { cwd, on, timeout });
  return { ok: r.code === 0, code: r.code, out: r.stdout.trim(), err: r.stderr.trim().split("\n").filter(Boolean).pop() ?? "" };
}

async function worktreeRoot(on) {
  let dir = "~/.herdr/worktrees";
  try {
    const raw = await readTextFile(`${appHome()}/settings.json`);
    const set = raw ? JSON.parse(raw)?.worktrees?.directory : null;
    if (typeof set === "string" && set.trim()) dir = set.trim();
  } catch {}
  if (dir === "~" || dir.startsWith("~/")) {
    const h = on ? (await exec("sh", ["-c", 'printf %s "$HOME"'], { on })).stdout.trim() : home();
    dir = h + dir.slice(1);
  }
  return dir.replace(/\/+$/, "");
}

// Whether `cwd` is inside a Git work tree (a plain folder space is not).
export async function inGitRepo(cwd, on) {
  return (await git(["rev-parse", "--is-inside-work-tree"], cwd, on)).ok;
}

// The top of the Git working tree `dir` is in, so that two folders of one checkout compare
// equal and a linked worktree, submodule or other repository nested in it doesn't. `dir`
// itself when git can't say (a plain folder, or one that is gone). Engage waits on it, so a folder that hangs gets 10 s.
export async function topLevel(dir, on) {
  const r = await git(["rev-parse", "--path-format=absolute", "--show-toplevel"], dir, on, 10000).catch(() => null);
  return r?.ok ? r.out : dir;
}

function parseList(text) {
  const out = [];
  let cur = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("worktree ")) out.push(cur = { path: line.slice(9), branch: null, detached: false, prunable: false, locked: false });
    else if (line.startsWith("branch ") && cur) cur.branch = line.slice(7).replace(/^refs\/heads\//, "");
    else if (line === "detached" && cur) cur.detached = true;
    else if (/^prunable\b/.test(line) && cur) cur.prunable = true;
    else if (/^locked\b/.test(line) && cur) cur.locked = true;
  }
  return out;
}

// The repo's main checkout, from any of its worktrees; null when `cwd` is not in a Git
// repository. git's list starts with it in an ordinary clone, but names the git folder
// instead for a submodule or a separate git dir, so those are asked first. A bare repository
// has no checkout: it is the repository itself. From a linked worktree of a separate git dir
// nothing records where the checkout is, so the git folder is the answer there too.
export async function mainCheckout(cwd, on) {
  const at = await git(["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir", "--is-inside-work-tree"], cwd, on);
  if (!at.ok) return null;
  const [dir, common, inside] = at.out.split("\n");
  // Asked from the main checkout itself: the folder at its top. Not from the git folder, where
  // git names core.worktree's folder even once `submodule deinit` has emptied it.
  if (dir === common && inside === "true") {
    const top = await git(["rev-parse", "--path-format=absolute", "--show-toplevel"], cwd, on);
    if (top.ok) return top.out;
  }
  // A submodule's git folder says where its checkout is: in its config, or in config.worktree
  // once sparse-checkout has turned that on. Only these are read, as git ignores a global one.
  // `submodule deinit` can't unset the latter, so its path may since be emptied, where git is the
  // superproject's, or hold another repository: git there has to be using this git folder.
  const own = await git(["config", "--file", `${common}/config`, "--bool", "--get", "extensions.worktreeConfig"], cwd, on);
  let set, fromWorktree;
  for (const file of own.out === "true" ? ["config.worktree", "config"] : ["config"]) {
    set = await git(["config", "--file", `${common}/${file}`, "--get", "core.worktree"], cwd, on);
    fromWorktree = file === "config.worktree";
    if (set.out) break;
  }
  if (set.ok && set.out) {
    const real = await exec("realpath", [set.out.startsWith("/") ? set.out : `${common}/${set.out}`], { on, timeout: 10000 });
    const path = real.stdout.trim();
    // exec rejects in a folder that isn't there.
    if (real.code === 0 && (!fromWorktree || (await git(["rev-parse", "--path-format=absolute", "--git-dir"], path, on).catch(() => null))?.out === common)) return path;
  }
  return parseList((await git(["worktree", "list", "--porcelain"], cwd, on)).out)[0]?.path ?? common;
}

const hasRef = async (ref, main, on) => (await git(["show-ref", "--verify", "--quiet", ref], main, on)).ok;

// Whether origin has the branch, after a fetch. A tracking ref may outlive a branch deleted
// there, so origin is asked; only its "no such branch" (exit 2) overrules the ref, so an
// origin that can't be reached leaves what was fetched before.
async function onOrigin(branch, main, on) {
  if (!await hasRef(`refs/remotes/origin/${branch}`, main, on)) return false;
  const asked = await git(["ls-remote", "--exit-code", "--heads", "origin", `refs/heads/${branch}`], main, on, 30000).catch(() => null);
  return asked?.code !== 2;
}

// The default branch as origin/HEAD names it here, checked with origin: no fetch moves
// origin/HEAD when the default is renamed there, and the old tracking ref stays. Only a name
// origin no longer has is overruled (one chosen with `git remote set-head` is kept), by what
// origin's HEAD names now; `stale` then says so, and `name` is null when origin doesn't say.
// An origin that can't be reached leaves it. null with no origin/HEAD. `asks` is one
// request's answers, for a close-out: it sweeps several times, and an origin that hangs
// would hold each past what ask.sh waits. Never kept longer, as it may change any time.
export async function originDefault(main, on, asks = new Map()) {
  // Not --short: beside a tag or branch named origin/<name> that answers "remotes/origin/<name>".
  const head = await git(["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"], main, on);
  if (!head.ok) return null;
  const was = head.out.replace(/^refs\/remotes\/origin\//, "");
  const key = `${main}\n${was}`;
  if (!asks.has(key)) asks.set(key, git(["ls-remote", "--symref", "origin", "HEAD", `refs/heads/${was}`], main, on, 30000).catch(() => null));
  const asked = await asks.get(key);
  if (!asked?.ok || asked.out.split("\n").some((l) => l.endsWith(`\trefs/heads/${was}`))) return { name: was, stale: null };
  const now = /^ref: refs\/heads\/(\S+)\tHEAD$/m.exec(asked.out)?.[1] ?? null;
  // A clone that fetches branches by name (--single-branch) can't fetch a missing one, so
  // its list has to change first.
  const specs = (await git(["config", "--get-all", "remote.origin.fetch"], main, on)).out.split("\n");
  const named = specs.map((s) => /^\+?refs\/heads\/([^*:]+):/.exec(s)?.[1]);
  const branches = now && named.every(Boolean) && named.includes(was) ? named.map((n) => (n === was ? now : n)) : null;
  return { name: now, stale: { was, now, branches } };
}

// What to tell the person about a stale origin/HEAD.
export function staleNote({ was, now, branches }) {
  const gone = `origin no longer has ${was}, which origin/HEAD here still names`;
  return now
    ? `${gone}: its default branch is now ${now}. To update this clone: ${branches ? `git remote set-branches origin ${branches.map(quoted).join(" ")} && ` : ""}git fetch origin && git remote set-head origin -a`
    : `${gone}, and doesn't say what its default branch is now. Set it with: git fetch origin && git remote set-head origin <branch>`;
}

// Where a new branch starts: the default branch (originDefault, else main or master), never
// whatever happens to be checked out. Origin's copy of it when that holds everything the
// local one does, else the local one, so commits not pushed yet are kept.
async function startPoint(main, def, on) {
  for (const name of def ? [def.name].filter(Boolean) : ["main", "master"]) {
    const local = `refs/heads/${name}`, remote = `refs/remotes/origin/${name}`;
    const [here, there] = await Promise.all([hasRef(local, main, on), hasRef(remote, main, on)]);
    if (there && (!here || (await git(["merge-base", "--is-ancestor", local, remote], main, on)).ok)) return remote;
    if (here) return local;
  }
  // Never the checked-out branch in place of a new default that isn't fetched or known.
  if (def?.stale) throw lasting(`${staleNote(def.stale)}. Nothing was started.`);
  return "HEAD";
}

// The main checkout's state (the git folder itself, `main` here, with no `path`) and each
// worktree record git keeps (.git/worktrees/*): the folder it is for. Of each, its branch, the
// branch a rebase or bisect stopped in it started from, and the other branches that rebase
// will move (--update-refs). git is asked the branch, as reftable stores it differently; the
// folder may be written relative to the record. null when they couldn't be read.
const RECORDS = `
for r in "$1" "$1"/worktrees/*; do
  [ "$r" = "$1" ] || [ -f "$r/gitdir" ] || continue
  b=$(cat "$r/BISECT_START" 2>/dev/null)
  u=$(grep '^refs/heads/' "$r/rebase-merge/update-refs" 2>/dev/null | tr '\\n' ' ')
  printf '%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n' "$r" "$(cat "$r/gitdir" 2>/dev/null)" "$(git --git-dir="$r" symbolic-ref -q HEAD)" "$(cat "$r/rebase-merge/head-name" "$r/rebase-apply/head-name" 2>/dev/null)" "$b" "$u"
done
true
`;
function resolved(path, from) {
  const parts = [];
  for (const x of (path.startsWith("/") ? path : `${from}/${path}`).split("/")) {
    if (x === "..") parts.pop();
    else if (x && x !== ".") parts.push(x);
  }
  return `/${parts.join("/")}`;
}
const short = (ref) => ref.replace(/^refs\/heads\//, "");
async function records(main, on) {
  const common = await git(["rev-parse", "--path-format=absolute", "--git-common-dir"], main, on);
  const asked = await exec("sh", ["-c", RECORDS, "sh", common.out], { cwd: main, on, timeout: 30000 }).catch(() => null);
  if (asked?.code !== 0) return null;
  return asked.stdout.split("\n").filter(Boolean).map((line) => {
    const [dir, gitdir, branch, rebasing, bisecting, queued = ""] = line.split("\t");
    const isMain = dir === common.out;
    return { dir, main: isMain, path: isMain ? null : resolved(gitdir, dir).replace(/\/\.git$/, ""), branch: short(branch), rebasing: short(rebasing), bisecting: short(bisecting), queued: queued.split(" ").filter(Boolean).map(short) };
  });
}

// What only a worktree's record holds, which removing the record would delete: an unfinished
// rebase, staged changes, commits no branch, tag or remote has, submodules' repositories with
// commits perhaps pushed nowhere. Exits non-zero when it couldn't look.
const HELD = `
[ -d "$1/rebase-merge" ] || [ -f "$1/rebase-apply/rebasing" ] && echo "an unfinished rebase"
[ -f "$1/rebase-apply/applying" ] && echo "an unfinished git am"
# With no index (worktree add --no-checkout) nothing is staged, though diff reads every file as deleted.
if [ -f "$1/index" ]; then
  git --git-dir="$1" diff --cached --quiet
  case $? in 0) ;; 1) echo "staged changes" ;; *) exit 3 ;; esac
fi
if git --git-dir="$1" rev-parse -q --verify HEAD >/dev/null; then
  n=$(git --git-dir="$1" rev-list -n1 HEAD --not --branches --tags --remotes --) || exit 3
  [ -n "$n" ] && echo "commits on no branch"
fi
[ -n "$(ls -A "$1/modules" 2>/dev/null)" ] && echo "submodule repositories"
true
`;
// "" when the records hold none of those; null unless there is one and all of them were read.
async function held(recs, main, on) {
  const all = new Set();
  for (const r of recs) {
    const asked = await exec("sh", ["-c", HELD, "sh", r.dir], { cwd: main, on, timeout: 30000 }).catch(() => null);
    if (asked?.code !== 0) return null;
    for (const x of asked.stdout.split("\n").filter(Boolean)) all.add(x);
  }
  const only = [...all], last = only.pop() ?? "";
  return recs.length ? (only.length ? `${only.join(", ")} and ${last}` : last) : null;
}

// Whether a worktree git lists has lost its folder or what was in it. git goes on listing one
// whose folder was deleted, and never marks a locked one prunable, so its .git file is looked
// for; the main checkout's entry is only asked for the folder (for a submodule or a separate
// git dir it names the git folder, which holds no .git). `test` answering 1 says it is not
// there; no answer at all doesn't.
async function isGone(w, on, linked = true) {
  if (w.prunable) return true;
  const look = linked ? ["-e", `${w.path}/.git`] : ["-d", w.path];
  return (await exec("test", look, { on, timeout: 10000 }).catch(() => null))?.code === 1;
}

// The folder as git records it, with symlinks followed, though it may not be there: its
// nearest folder that is, resolved, and the rest of the path. A symlink to a folder that is
// away (the worktrees root on an unplugged drive) is followed to what it names.
const REAL = `
p=$1 rest= hops=0
while [ ! -d "$p" ]; do
  if [ -L "$p" ] && [ "$hops" -lt 40 ]; then
    t=$(readlink "$p") hops=$((hops + 1))
    case $t in /*) p=$t ;; *) p=$(dirname "$p")/$t ;; esac
  else
    rest=/$(basename "$p")$rest; p=$(dirname "$p")
  fi
done
cd -P "$p" && printf %s "$(pwd -P)$rest"
`;
async function realFolder(path, on) {
  const r = await exec("sh", ["-c", REAL, "sh", path], { on, timeout: 10000 }).catch(() => null);
  return r?.code === 0 ? resolved(r.stdout, "/") : path;
}

// A worktree that keeps Engage from making this bead's without being listed on its branch.
// `gone` (missing or emptied) when git has it at the folder Engage would make, when it has a
// detached HEAD and sits where a worktree for the branch goes (`place`, under any worktrees
// folder), or when a rebase or bisect stopped in it holds the branch: `git worktree add`
// would refuse with no repair, register the folder a second time, or let the branch be taken
// from under it. Otherwise one that is there, at that folder, with something else checked out.
async function inTheWay(linked, { branch, path, place, main, on }) {
  if (!linked.length) return null;
  const real = await realFolder(path, on);
  const recs = await records(main, on) ?? [];
  let there = null;
  for (const w of linked) {
    const here = w.path === path || w.path === real;
    const holds = recs.some((r) => r.path === w.path && holdsBranch(r, branch));
    if (!(here || w.detached || holds)) continue;
    if (!await isGone(w, on)) { if (here) there = { w, gone: false }; }
    else if (here || holds || w.path.endsWith(place)) return { w, gone: true };
  }
  return there;
}

// Whether a stopped rebase or bisect in this record holds `branch`: it is on it, or will move it.
const holdsBranch = (r, branch) => r.rebasing === branch || r.bisecting === branch || r.queued.includes(branch);

// For a command the person is asked to copy.
const quoted = (p) => (/^[\w./~-]+$/.test(p) ? p : `'${p.replaceAll("'", "'\\''")}'`);

// An error with commands to run: its notice has to outlast the few seconds others do.
const lasting = (message) => Object.assign(new Error(message), { timeout: 300000 });

// Why Engage stops at a worktree that is there, at the folder it would make, on something
// other than the bead's branch, and what to run.
async function occupied(w, branch, main, cwd, on) {
  const recs = await records(main, on) ?? [];
  const rec = recs.find((r) => r.path === w.path);
  // A rebase or bisect stopped elsewhere that holds the branch has to end before a switch to it.
  const holder = recs.find((r) => r.path !== w.path && holdsBranch(r, branch));
  const busy = rec?.rebasing ? "rebase" : rec?.bisecting ? "bisect" : null;
  const of = busy === "rebase" ? rec.rebasing : rec?.bisecting;
  const state = busy ? `is mid-${busy}${!of || of === "detached HEAD" || /^[0-9a-f]{40,64}$/.test(of) ? "" : ` of ${of}`}`
    : w.branch ? `is on ${w.branch}` : "is on a detached HEAD";
  // Only a branch that is here is switched to. Making one there would start it from whatever
  // is checked out, or an old copy of origin's: Engage does that properly once it is moved.
  const exists = await hasRef(`refs/heads/${branch}`, main, on);
  const at = `git -C ${quoted(w.path)}`;
  const loose = !busy && w.detached && (await git(["rev-list", "-n1", "HEAD", "--not", "--branches", "--tags", "--remotes", "--"], w.path, on)).out;
  const keep = loose && exists ? ` It has commits on no branch, which switching would leave behind: name them first with ${at} branch <name>.` : "";
  // Its own rebase may be the one that will move the branch (--update-refs).
  const own = rec?.queued.includes(branch);
  const first = busy ? `${own ? ` That rebase moves ${branch} too (--update-refs).` : ""} Finish or abort the ${busy} in it first.${own ? quit(branch, `${at} rebase --quit`) : ""}` : "";
  const unlock = w.locked ? `git -C ${quoted(main)} worktree unlock ${quoted(w.path)}, then ` : "";
  const where = holder?.main ? await inMain(cwd, on) : `at ${holder?.path}`;
  const held = holder ? ` ${branch} is also in an unfinished ${holder.bisecting === branch ? "bisect" : "rebase"} ${where}: finish or abort that before switching to it.` : "";
  const mover = holder?.queued.includes(branch) ? (holder.main ? await mainFolder(cwd, on) : holder.path) : null;
  const stuck = mover ? quit(branch, `git -C ${quoted(mover)} rebase --quit`) : "";
  const use = exists ? `${held}${stuck} To use it for this bead: ${at} switch ${branch}. To keep it as it is, move it:` : " Move it:";
  return lasting(`The folder for ${branch}'s worktree, ${w.path}, holds a worktree that ${state}, so nothing was started.${first}${keep}${use} ${unlock}git -C ${quoted(main)} worktree move ${quoted(w.path)} <new folder>. Then engage again.`);
}

// What to do about a rebase that will move `branch` while the checkout `at` is on it: finishing
// it would leave that checkout with the old files staged against the new commit.
function freeFirst(at, branch) {
  const git = `git -C ${quoted(at)} switch`;
  return `or to finish it run ${git} --detach first and ${git} ${quoted(branch)} after`;
}

// When `branch` has moved since the rebase stopped, finishing does everything else, fails on
// this one and stays open, where --abort would undo what was finished.
const quit = (branch, how) => ` If finishing it says it couldn't update ${branch}, end it with ${how}, not --abort, which would undo the rest.`;

// Why Engage stops at a worktree git still lists whose folder is missing or emptied, and what
// to run. It is never replaced: the folder may only be moved or away (an unmounted drive), and
// a new worktree would take over its record, so that the two shared one index and branch.
async function stopped(w, branch, main, on, at = null) {
  const all = (await records(main, on) ?? []).filter((r) => !r.main);
  // By branch where git lists one, as a record's folder may be written another way.
  const recs = all.filter((r) => (w.branch ? r.branch === w.branch : r.path === w.path));
  const [rebasing, bisecting] = [recs.find((r) => r.rebasing)?.rebasing, recs.find((r) => r.bisecting)?.bisecting];
  const queued = recs.some((r) => r.queued.includes(branch));
  const state = w.branch === branch ? ""
    : queued ? ` It was left mid-rebase${rebasing && rebasing !== "detached HEAD" ? ` of ${rebasing}` : ""}, which moves ${branch} too (--update-refs).`
    : w.branch ? ` It is on ${w.branch}${bisecting === branch ? `, mid-bisect of ${branch}` : ""}.`
    : rebasing && rebasing !== "detached HEAD" ? ` It was left mid-rebase of ${rebasing}.`
    : bisecting ? ` It was left mid-bisect${/^[0-9a-f]{40,64}$/.test(bisecting) ? "" : ` of ${bisecting}`}.`
    : " It is on a detached HEAD.";
  // git counts the branch as in use by it, so keeping the worktree alone doesn't let ▶ start.
  const busy = w.branch === branch ? null : rebasing === branch || queued ? "rebase" : bisecting === branch ? "bisect" : null;
  // `at` is the bead's own checkout, when there is one.
  const end = at && queued ? `abort the ${busy} in it, ${freeFirst(at, branch)}, before engaging again` : `finish or abort the ${busy} in it before engaging again`;
  const finish = busy ? ` If you keep it, ${end}.${queued ? quit(branch, "git rebase --quit in it") : ""}` : "";
  const run = `git -C ${quoted(main)} worktree`;
  const what = at && queued ? `The worktree at ${w.path}, whose rebase will move ${branch},` : `The worktree for ${branch} at ${w.path}`;
  if (w.locked) return lasting(`${what} is locked and its folder is missing or emptied, so nothing was started.${state} Put the folder back, or if you moved it run: ${run} repair <where it is now>.${finish} To give it up: ${run} unlock ${quoted(w.path)}, then engage again to be told how.`);
  const only = await held(recs, main, on);
  const holds = only === null ? " What git still holds for it couldn't be checked, so look before discarding it."
    : only ? ` Git still holds ${only} for it, which discarding would delete.` : "";
  return lasting(`${what} is missing or emptied, so nothing was started.${state}${holds} If you moved it: ${run} repair <where it is now>. If its drive is away, bring it back.${finish} To discard it: move anything you want out of ${quoted(w.path)} and remove that folder, if it is there, then ${run} remove ${quoted(w.path)}. Then engage again.`);
}

// The main checkout's folder. Where git lists the git folder in its place (a submodule, a
// separate git dir) mainCheckout finds the checkout; null when nothing records it.
async function mainFolder(cwd, on) {
  const common = (await git(["rev-parse", "--path-format=absolute", "--git-common-dir"], cwd, on)).out;
  const found = await mainCheckout(cwd, on);
  // exec rejects in a folder that isn't there. A git folder answered is outside any work tree.
  const at = await git(["rev-parse", "--path-format=absolute", "--git-dir", "--is-inside-work-tree", "--show-toplevel"], found, on).catch(() => null);
  const [dir, inside, top] = at?.ok ? at.out.split("\n") : [];
  return dir === common && inside === "true" ? top : null;
}

// Where a notice says a rebase or bisect in the main checkout is.
async function inMain(cwd, on) {
  const folder = await mainFolder(cwd, on);
  return folder ? `in the main checkout at ${folder}` : "in this repository's main checkout";
}

// Why Engage stops when a rebase or bisect stopped in another checkout holds the branch. git
// lists that checkout on no branch, or another, and refuses to make the worktree, except for a
// branch the rebase only moves later (--update-refs): finishing it would move the branch under
// the agent. `at` is the bead's checkout when there is one already: finishing then would leave
// that with the old files staged against the new commit, so it has to let go of the branch.
async function heldElsewhere(rec, branch, cwd, on, at = null) {
  const busy = rec.bisecting === branch ? "bisect" : "rebase";
  const other = rec.rebasing === branch || rec.bisecting === branch ? ""
    : ` The rebase${rec.rebasing && rec.rebasing !== "detached HEAD" ? ` of ${rec.rebasing}` : ""} moves ${branch} too (--update-refs).`;
  const where = rec.main ? await inMain(cwd, on) : `in the worktree at ${rec.path}`;
  const folder = rec.main ? await mainFolder(cwd, on) : rec.path;
  const todo = at
    ? `Abort the ${busy} there, ${freeFirst(at, branch)}.`
    : `Finish or abort the ${busy} there.`;
  const stuck = other && rec.queued.includes(branch) ? quit(branch, folder ? `git -C ${quoted(folder)} rebase --quit` : "git rebase --quit there") : "";
  return lasting(`${branch} is in an unfinished ${busy} ${where}, so nothing was started.${other} ${todo}${stuck} Then engage again.`);
}

// The main checkout's folder, for a branch checked out there. When nothing records it, only
// the git folder is left, where no agent can work, so Engage stops.
async function checkoutOf(listed, branch, cwd, on) {
  const folder = await mainFolder(cwd, on);
  if (folder) return folder;
  throw lasting(`${branch} is checked out in this repository's main checkout, but git names only ${listed} for it here, not a folder an agent can work in, so nothing was started. Engage from a space on the main checkout, or switch the main checkout to another branch and engage again.`);
}

// The reflog entry of a branch Engage tracked from origin for the work already on it. git's
// own "Created from" entry doesn't say so: a worktree made by hand has it too.
export const TRACKED = "helm: tracked from origin, with work of its own";

// The checkout for `branch`: an existing worktree on it, else a new one. A branch that
// exists is checked out; one that is only on origin (worked on from another machine) is
// tracked; a new one starts from the default branch. `behind` names the default branch
// when a tracked one lacks commits of it (it may be merged already, by a squash), and `stale`
// is the note for an origin/HEAD that names a branch origin no longer has.
export async function ensureWorktree({ cwd, on, branch }) {
  const top = await git(["rev-parse", "--path-format=absolute", "--show-toplevel"], cwd, on);
  if (!top.ok) throw new Error(`${cwd} is not in a git repository.`);
  // git is asked from `cwd`, never from that top: in a git folder it is core.worktree's folder,
  // which `submodule deinit` may have emptied, where git acts on the superproject.
  const list = parseList((await git(["worktree", "list", "--porcelain"], cwd, on)).out);
  const main = list[0]?.path ?? cwd;
  const existing = list.find((w) => w.branch === branch);
  if (existing) {
    if (await isGone(existing, on, existing !== list[0])) throw await stopped(existing, branch, main, on);
    const path = existing === list[0] ? await checkoutOf(existing.path, branch, cwd, on) : existing.path;
    // A rebase stopped before this checkout was made may still list its branch.
    const mover = (await records(main, on))?.find((r) => r.queued.includes(branch));
    if (mover) {
      const w = list.slice(1).find((x) => x.path === mover.path);
      // Stopped in this very checkout, git won't switch it until the rebase ends.
      const own = mover.main ? existing === list[0] : mover.path === existing.path;
      throw await (w && await isGone(w, on) ? stopped(w, branch, main, on, path) : heldElsewhere(mover, branch, cwd, on, own ? null : path));
    }
    return { path, created: false };
  }

  const root = await worktreeRoot(on);
  const place = `/${main.split("/").pop()}/${branch.replace(/[^A-Za-z0-9._-]+/g, "-")}`;
  const path = `${root}${place}`;
  const found = await inTheWay(list.slice(1), { branch, path, place, main, on });
  if (found) throw await (found.gone ? stopped(found.w, branch, main, on) : occupied(found.w, branch, main, cwd, on));
  const inUse = (await records(main, on))?.find((r) => holdsBranch(r, branch));
  if (inUse) throw await heldElsewhere(inUse, branch, cwd, on);
  let add = ["worktree", "add", path, branch], behind = null, stale = null;
  if (!await hasRef(`refs/heads/${branch}`, main, on)) {
    // So that work from another machine is seen. No origin, or no answer: what is here.
    await git(["fetch", "--quiet", "origin"], main, on, 30000).catch(() => {});
    const def = await originDefault(main, on);
    stale = def?.stale ? staleNote(def.stale) : null;
    const [tracked, start] = [await onOrigin(branch, main, on), await startPoint(main, def, on)];
    const remote = `refs/remotes/origin/${branch}`;
    const holds = async (a, b) => (await git(["merge-base", "--is-ancestor", a, b], main, on)).ok;
    // Origin's branch with nothing the default branch lacks (empty, or merged and engaged
    // again) would start the agent behind. A new branch from the default one that has it
    // still descends from it, so it pushes there. Where the local default branch and origin's
    // have diverged, only origin's may have it.
    let merged = null;
    if (tracked) for (const b of [start, start.replace(/^refs\/heads\//, "refs/remotes/origin/")]) if (await holds(remote, b)) { merged = b; break; }
    if (tracked && !merged) {
      // Made by hand rather than `worktree add --track -b`, to give its reflog that entry.
      await git(["-c", "core.logAllRefUpdates=true", "update-ref", "-m", TRACKED, `refs/heads/${branch}`, remote, ""], main, on);
      await git(["branch", `--set-upstream-to=refs/remotes/origin/${branch}`, branch], main, on);
      if (!await holds(start, remote)) behind = start.replace(/^refs\/(remotes|heads)\//, "");
    } else add = ["worktree", "add", "--no-track", "-b", branch, path, merged ?? start];
  }
  // A bare repo keeps no reflog unless told to, and the sweep reads a new branch's to tell
  // one never committed to.
  const r = await git(["-c", "core.logAllRefUpdates=true", ...add], main, on);
  if (!r.ok) throw new Error(r.err || "git worktree add failed.");
  return { path, created: true, behind, stale };
}
