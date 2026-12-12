import { exec, readTextFile, appHome, home } from "herdr";

// Git worktrees for beads, in the same place Herdr's own New worktree puts them:
// <worktrees.directory>/<repo>/<branch>, default ~/.herdr/worktrees (settings.json).

async function git(args, cwd, on) {
  const r = await exec("git", args, { cwd, on, timeout: 60000 });
  return { ok: r.code === 0, out: r.stdout.trim(), err: r.stderr.trim().split("\n").filter(Boolean).pop() ?? "" };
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
    if (line.startsWith("worktree ")) out.push(cur = { path: line.slice(9), branch: null });
    else if (line.startsWith("branch ") && cur) cur.branch = line.slice(7).replace(/^refs\/heads\//, "");
  }
  return out;
}

// The repo's main checkout (the first entry of `git worktree list`), from any of its worktrees.
// Null when `cwd` is not in a Git repository.
export async function mainCheckout(cwd, on) {
  const top = await git(["rev-parse", "--path-format=absolute", "--show-toplevel"], cwd, on);
  if (!top.ok) return null;
  const list = parseList((await git(["worktree", "list", "--porcelain"], top.out, on)).out);
  return list[0]?.path ?? top.out;
}

// The checkout for `branch`: an existing worktree on it, else a new one. A branch that
// exists is checked out; a new one starts from the main checkout's HEAD.
export async function ensureWorktree({ cwd, on, branch }) {
  const top = await git(["rev-parse", "--path-format=absolute", "--show-toplevel"], cwd, on);
  if (!top.ok) throw new Error(`${cwd} is not in a git repository.`);
  const list = parseList((await git(["worktree", "list", "--porcelain"], top.out, on)).out);
  const main = list[0]?.path ?? top.out;
  const existing = list.find((w) => w.branch === branch);
  if (existing) return { path: existing.path, created: false };

  const root = await worktreeRoot(on);
  const path = `${root}/${main.split("/").pop()}/${branch.replace(/[^A-Za-z0-9._-]+/g, "-")}`;
  const has = (await git(["show-ref", "--verify", "--quiet", `refs/heads/${branch}`], main, on)).ok;
  const add = has ? ["worktree", "add", path, branch] : ["worktree", "add", "-b", branch, path, "HEAD"];
  const r = await git(add, main, on);
  if (!r.ok) throw new Error(r.err || "git worktree add failed.");
  return { path, created: true };
}
