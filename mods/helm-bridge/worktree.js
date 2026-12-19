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

function parseList(text) {
  const out = [];
  let cur = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("worktree ")) out.push(cur = { path: line.slice(9), branch: null, prunable: false, locked: false });
    else if (line.startsWith("branch ") && cur) cur.branch = line.slice(7).replace(/^refs\/heads\//, "");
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
  const at = await git(["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"], cwd, on);
  if (!at.ok) return null;
  const [dir, common] = at.out.split("\n");
  // Asked from the main checkout itself: the folder at its top.
  if (dir === common) {
    const top = await git(["rev-parse", "--path-format=absolute", "--show-toplevel"], cwd, on);
    if (top.ok) return top.out;
  }
  // A submodule's git folder says where its checkout is.
  const set = await git(["config", "--file", `${common}/config`, "--get", "core.worktree"], cwd, on);
  if (set.ok && set.out) {
    const real = await exec("realpath", [set.out.startsWith("/") ? set.out : `${common}/${set.out}`], { on, timeout: 10000 });
    if (real.code === 0) return real.stdout.trim();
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

// Where a new branch starts: the default branch (origin/HEAD, else main or master), never
// whatever happens to be checked out. Origin's copy of it when that holds everything the
// local one does, else the local one, so commits not pushed yet are kept.
async function startPoint(main, on) {
  const head = await git(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"], main, on);
  for (const name of head.ok ? [head.out.replace(/^origin\//, "")] : ["main", "master"]) {
    const local = `refs/heads/${name}`, remote = `refs/remotes/origin/${name}`;
    const [here, there] = await Promise.all([hasRef(local, main, on), hasRef(remote, main, on)]);
    if (there && (!here || (await git(["merge-base", "--is-ancestor", local, remote], main, on)).ok)) return remote;
    if (here) return local;
  }
  return "HEAD";
}

// What only the record of the worktree git has registered for `branch` holds, which
// unregistering it would delete though its folder is gone: staged changes, or submodules'
// repositories with commits perhaps pushed nowhere. Null when neither, and throws unless the
// record was found and read. git is asked each record's branch: how a record stores it, and
// its path, differ (reftable, relative paths).
const HELD = `
for r in "$1"/worktrees/*; do
  [ "$(git --git-dir="$r" symbolic-ref -q HEAD)" = "refs/heads/$2" ] || continue
  echo found
  git --git-dir="$r" diff --cached --quiet
  case $? in 0) ;; 1) echo "staged changes" ;; *) exit 3 ;; esac
  [ -n "$(ls -A "$r/modules" 2>/dev/null)" ] && echo "submodule repositories"
done
true
`;
async function held(branch, main, on) {
  const common = await git(["rev-parse", "--path-format=absolute", "--git-common-dir"], main, on);
  const asked = await exec("sh", ["-c", HELD, "sh", common.out, branch], { cwd: main, on, timeout: 30000 }).catch(() => null);
  const [found, ...only] = asked?.code === 0 ? asked.stdout.trim().split("\n") : [];
  if (found !== "found") throw new Error(`Couldn't check what git still holds for the missing worktree of ${branch}, so it is left as it is. If nothing there is wanted, run: git worktree remove --force <its folder> (git worktree list shows it), then engage again.`);
  return only.filter((x) => x !== "found").join(" and ") || null;
}

// The reflog entry of a branch Engage tracked from origin for the work already on it. git's
// own "Created from" entry doesn't say so: a worktree made by hand has it too.
export const TRACKED = "helm: tracked from origin, with work of its own";

// The checkout for `branch`: an existing worktree on it, else a new one. A branch that
// exists is checked out; one that is only on origin (worked on from another machine) is
// tracked; a new one starts from the default branch. `behind` names the default branch
// when a tracked one lacks commits of it (it may be merged already, by a squash).
export async function ensureWorktree({ cwd, on, branch }) {
  const top = await git(["rev-parse", "--path-format=absolute", "--show-toplevel"], cwd, on);
  if (!top.ok) throw new Error(`${cwd} is not in a git repository.`);
  const list = parseList((await git(["worktree", "list", "--porcelain"], top.out, on)).out);
  const main = list[0]?.path ?? top.out;
  const existing = list.find((w) => w.branch === branch);
  let replaced = null;
  if (existing) {
    // git goes on listing a worktree whose folder was deleted. `test` answering 1 is a
    // missing folder; no answer at all is not.
    const gone = existing.prunable
      || (await exec("test", ["-d", existing.path], { on, timeout: 10000 }).catch(() => null))?.code === 1;
    if (!gone) return { path: existing.path, created: false };
    if (existing.locked) throw new Error(`The worktree for ${branch} at ${existing.path} is locked and its folder is missing. Put the folder back, or run: git worktree unlock`);
    // A folder moved by hand, say: its record may hold the only copy of some work.
    const only = await held(branch, main, on);
    if (only) throw new Error(`The worktree for ${branch} at ${existing.path} is missing or emptied, and git still holds ${only} for it. Put the folder back (if you moved it, run git worktree repair on where it is now). To discard them, remove that folder if it is there and run: git worktree remove --force ${existing.path}`);
    // `remove` unregisters just this one, when its folder is missing and not when it is only
    // emptied, so take an empty folder away first. Never `prune`: it would drop every
    // worktree that is away just now.
    await exec("rmdir", [existing.path], { on, timeout: 10000 }).catch(() => {});
    const removed = await git(["worktree", "remove", existing.path], main, on);
    if (!removed.ok) throw new Error(`The folder ${existing.path} is no longer a worktree but still holds files. Move them away, then engage again. (${removed.err})`);
    replaced = existing.path;
  }

  const root = await worktreeRoot(on);
  const path = `${root}/${main.split("/").pop()}/${branch.replace(/[^A-Za-z0-9._-]+/g, "-")}`;
  let add = ["worktree", "add", path, branch], behind = null;
  if (!await hasRef(`refs/heads/${branch}`, main, on)) {
    // So that work from another machine is seen. No origin, or no answer: what is here.
    await git(["fetch", "--quiet", "origin"], main, on, 30000).catch(() => {});
    const [tracked, start] = [await onOrigin(branch, main, on), await startPoint(main, on)];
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
      await git(["branch", `--set-upstream-to=origin/${branch}`, branch], main, on);
      if (!await holds(start, remote)) behind = start.replace(/^refs\/(remotes|heads)\//, "");
    } else add = ["worktree", "add", "--no-track", "-b", branch, path, merged ?? start];
  }
  // A bare repo keeps no reflog unless told to, and the sweep reads a new branch's to tell
  // one never committed to.
  const r = await git(["-c", "core.logAllRefUpdates=true", ...add], main, on);
  if (!r.ok) throw new Error(r.err || "git worktree add failed.");
  return { path, created: true, behind, replaced };
}
