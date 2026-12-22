import { exec, spaces, panes, run } from "herdr";
import { report, remove, uncommitted, hasWork } from "./sweep.js";
import { mainCheckout, originDefault, staleNote } from "./worktree.js";
import { bdErrorLine } from "./common.js";

// The Captain's close-out of one crew member: its bead's worktree, the space ▶ Engage opened
// for it, and the branch. Two requests (liaison.js, sent by ask.sh):
//
//   closeout.check  changes nothing: what stands in the way, and whether to merge or close next
//   closeout        after the merge: closes that space, then removes the worktree and branch,
//                   only on a SAFE verdict from the worktree sweep (sweep.js)
//
// The merge itself is the Captain's, by the repo's own policy (captain.md). Nothing here
// touches the main checkout's branch or files (the sweep parks ignored files under its
// .scratch/), and the main checkout is never a candidate for removal.

export const closeoutOps = {
  "closeout.check": { run: (r, loc) => look(r.bead, loc) },
  "closeout": { write: true, run: (r, loc) => closeOut(r.bead, loc) },
};

const BEAD = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const TRIES = 8; // looks, a second apart, for the closed space's processes to end

async function out(cmd, args, { on, cwd }) {
  const r = await exec(cmd, args, { on, cwd, timeout: 30000 });
  if (r.code !== 0) throw new Error(`${cmd} ${args.slice(0, 2).join(" ")} failed: ${(r.stderr || r.stdout).trim().slice(0, 200)}`);
  return r.stdout.trim();
}
const pause = () => exec("sleep", ["1"]);
const lines = (text) => text.split("\n").filter(Boolean);
const inside = (path, folder) => `${path}/`.startsWith(`${folder}/`);

// Real paths, since git reports them and a space or a pane may not.
async function realPaths(paths, on) {
  if (!paths.length) return [];
  const real = (await out("realpath", ["-m", ...paths], { on })).split("\n");
  return paths.map((p, i) => real[i] || p);
}

// The space ▶ Engage (or the Captain, through it) opened for the bead, and every reason
// the terminals around its worktree aren't just that crew member, finished. That space is
// recognized by what Engage makes: its folder is the worktree and its tabs are named for
// the bead. Anything else open in the worktree is the owner's.
async function terminalsAround(bead, tree, on) {
  const here = spaces().filter((s) => (s.machine ?? null) === (on ?? null));
  const terms = panes().filter((p) => p.terminal);
  const real = await realPaths([...here.map((s) => s.folder || "/"), ...terms.map((p) => p.cwd || "/")], on);
  const folderOf = new Map(here.map((s, i) => [s.id, real[i]]));
  const cwdOf = new Map(terms.map((p, i) => [p.pane, real[here.length + i]]));
  const spaceOf = new Map(spaces().flatMap((s) => s.tabs.map((t) => [t.id, s])));
  const crews = (t) => t.named && t.name === bead;

  const space = here.find((s) => folderOf.get(s.id) === tree && s.tabs.length && s.tabs.every(crews)) ?? null;
  const stops = [];
  for (const s of here) {
    if (folderOf.get(s.id) !== tree || s === space) continue;
    const others = s.tabs.filter((t) => !crews(t)).map((t) => t.name);
    stops.push(`space "${s.name}" on the worktree has tabs that aren't the crew's (${others.join(", ") || "none"}), so it isn't closed for you`);
  }

  const mine = new Set(space?.tabs.map((t) => t.id) ?? []);
  const crew = terms.filter((p) => mine.has(p.tab));
  if (crew.length > 1) stops.push(`the crew's space has ${crew.length} terminals: close the extra ones first`);
  for (const p of crew) {
    if (!p.program?.agent) stops.push(`the crew's space runs ${p.program?.name ?? "a program"}, not an agent`);
    else if (p.status === "working") stops.push("the crew member is still working");
    else if (p.status === "blocked") stops.push("the crew member is waiting on an answer");
    else if (!p.status) stops.push("the crew member has no status yet (starting, or at a dialog)");
  }
  // A terminal of another machine carries "machine/" on its tab, so only this repo's compare.
  for (const p of terms) {
    if (mine.has(p.tab) || !spaceOf.has(p.tab) || (spaceOf.get(p.tab).machine ?? null) !== (on ?? null)) continue;
    if (inside(cwdOf.get(p.pane) ?? "", tree)) stops.push(`a terminal is open in the worktree from space "${spaceOf.get(p.tab).name}"`);
  }
  return { space: space && { id: space.id, name: space.name, active: space.active }, stops };
}

// Folders of other apps' worktrees, which the sweep leaves alone (sweep.js APP_WORKTREE_ROOTS).
const APP_ROOTS = ["/.codex/worktrees/", "/.claude/worktrees/"];

// Why the sweep has no row for the bead, in words for the owner: crew started by hand are in
// an app's worktree folder, and a folder named for the bead may hold another branch.
async function noRowMessage(repo, bead, on) {
  const plain = `No worktree of its own is on branch ${bead} (the main checkout is never closed out). Nothing to close.`;
  const listing = await exec("git", ["-C", repo, "worktree", "list", "--porcelain"], { on, timeout: 30000 });
  if (listing.code !== 0) return plain;
  const trees = listing.stdout.trim().split("\n\n").map((block) => {
    const f = Object.fromEntries(block.split("\n").map((l) => { const i = l.indexOf(" "); return i < 0 ? [l, ""] : [l.slice(0, i), l.slice(i + 1)]; }));
    return { path: f.worktree ?? "", branch: (f.branch ?? "").replace(/^refs\/heads\//, "") };
  }).filter((w) => w.path && w.path !== repo);
  const held = trees.find((w) => w.branch === bead);
  const named = trees.find((w) => w.path.split("/").pop() === bead);
  const found = held ?? named;
  if (found && APP_ROOTS.some((root) => found.path.includes(root))) {
    return `${bead} has no worktree of its own: ${found.path} is in an app's worktree folder (crew started by hand, not by ▶ Engage), which the helm never removes. It needs manual cleanup: tell the owner and leave it in place.`;
  }
  if (named && named.branch !== bead) {
    return `${named.path} is named for ${bead} but holds ${named.branch ? `branch ${named.branch}` : "no branch (detached)"}, so no worktree of its own is on branch ${bead}. Nothing to close${named.branch ? `; ask for ${named.branch} if that is the crew member's bead` : ""}.`;
  }
  return plain;
}

// The bead's status, or null when bd knows no bead by exactly that id (it matches parts of
// ids too). Asked from the Captain's folder: a bare repository holds no database of its own.
async function statusOf(bead, cwd, on) {
  const r = await exec("bd", ["show", bead, "--json"], { cwd, on, timeout: 30000 });
  if (r.code !== 0) {
    if (/no issues? found/i.test(`${r.stdout}\n${r.stderr}`)) return null;
    throw new Error(`bd show ${bead} failed: ${bdErrorLine(r)}`);
  }
  const shown = JSON.parse(r.stdout.trim() || "null");
  return (Array.isArray(shown) ? shown : [shown]).find((b) => b?.id === bead)?.status ?? null;
}

// `over` once the bead is closed: a request that ended before the crew's branch was made
// (a bead reopened, with nothing left to do) still says its commits are merged.
async function sweepRow(repo, bead, on, over, asks, from) {
  const row = (await report(repo, on, bead, over, asks, from)).rows.find((r) => r.branch === bead);
  if (!row) throw new Error(await noRowMessage(repo, bead, on));
  return row;
}

// The dry run. `stops` is what forbids going on; `next` is "stop", "merge" or "close".
async function look(bead, { cwd, on }, asks = new Map()) {
  if (!BEAD.test(bead ?? "")) throw new Error(`"bead" is the bead id.`);
  const repo = await mainCheckout(cwd, on);
  if (!repo) throw new Error(`${cwd} isn't in a Git repository.`);
  const git = (args) => out("git", ["-C", repo, ...args], { on });
  const has = async (ref) => (await exec("git", ["-C", repo, "rev-parse", "--verify", "-q", ref], { on })).code === 0;

  const status = await statusOf(bead, cwd, on);
  const row = await sweepRow(repo, bead, on, status === "closed", asks, cwd);

  const def = await originDefault(repo, on, asks);
  const stale = def?.stale ? staleNote(def.stale) : null;
  if (def && !def.name) throw new Error(`${stale}. Nothing was changed.`);
  const base = def?.name ?? (await has("refs/heads/main") ? "main" : await has("refs/heads/master") ? "master" : null);
  if (!base) throw new Error("Couldn't tell the base branch (no origin/HEAD, main or master).");

  // Commits the branch adds to the base, local or origin's: a new one may start from origin's,
  // ahead of a local base that's behind.
  const bases = [];
  for (const ref of [`refs/heads/${base}`, `refs/remotes/origin/${base}`]) if (await has(ref)) bases.push(ref);
  if (stale && !bases.length) throw new Error(`${stale}. Nothing was changed.`);
  const tip = `refs/heads/${bead}`; // a tag named for the bead would win over the short name
  const ahead = Number(await git(["rev-list", "--count", tip, "--not", ...bases]));
  // A branch nothing was committed to sits on its base like a merged one (sweep.js).
  const committed = hasWork(await git(["reflog", "show", "--format=%gs", tip]));
  const finished = row.verdict === "SAFE" || row.verdict === "CLOSE";
  const integrated = finished || (ahead === 0 && committed);
  const changed = await uncommitted(row.path, on);
  if (!changed) throw new Error(`git status failed in ${row.path}`);
  const dirty = changed.length;
  // Merged locally is not yet safe where there is a remote; a merged PR/MR's head already is.
  const unpushed = integrated && !row.merged && lines(await git(["remote"])).length
    ? Number(await git(["rev-list", "--count", tip, "--not", "--remotes"])) : 0;

  const around = await terminalsAround(bead, row.path, on);
  const stops = [];
  if (status !== "closed") stops.push(`bead ${bead} is ${status ?? "not found"}, not closed`);
  if (!ahead && !committed) stops.push(`branch ${bead} has no commits ahead of ${base}`);
  if (dirty) stops.push(`${dirty} uncommitted file(s) in the worktree`);
  if (unpushed) stops.push(`${unpushed} commit(s) of ${bead} are on no remote: push by the repo's policy first`);
  stops.push(...around.stops);
  // With no terminal left the sweep sees processes too, and says why it won't call it SAFE.
  if (integrated && !finished && !stops.length) stops.push(`the worktree sweep says ${row.verdict}: ${row.notes.join("; ")}`);

  return {
    bead, beadStatus: status, repo, base, stale, worktree: row.path, branch: bead, ahead, integrated, dirty, unpushed,
    space: around.space, verdict: row.verdict, notes: row.notes, stops,
    next: stops.length ? "stop" : integrated ? "close" : "merge",
  };
}

// Closes the crew's space, waits for the sweep to call the worktree SAFE, removes it.
async function closeOut(bead, loc) {
  const asks = new Map();
  const c = await look(bead, loc, asks);
  if (c.stops.length) throw new Error(`Nothing was changed. ${c.stops.join("; ")}.`);
  if (!c.integrated) throw new Error(`Nothing was changed. ${bead} isn't merged into ${c.base} yet.`);
  if (c.space?.active) throw new Error(`Nothing was changed. The owner is looking at space "${c.space.name}"; close it out when they've moved on.`);

  let closed = null;
  if (c.space) {
    const back = spaces().find((s) => s.active)?.id;
    run("space.close", { id: c.space.id, confirmed: true });
    for (let i = 0; i < TRIES && spaces().some((s) => s.id === c.space.id); i++) await pause();
    if (spaces().some((s) => s.id === c.space.id)) throw new Error(`Space "${c.space.name}" didn't close, so the worktree is kept.`);
    // Closing a space can move focus: put the owner back where they were.
    if (back && spaces().find((s) => s.active)?.id !== back) run("space.select", { id: back });
    closed = c.space.name;
  }

  let row = await sweepRow(c.repo, bead, loc.on, true, asks); // closed, or look() had a stop
  for (let i = 0; i < TRIES && row.verdict !== "SAFE"; i++) { await pause(); row = await sweepRow(c.repo, bead, loc.on, true, asks); }
  const kept = (why) => new Error(`${closed ? `Space "${closed}" is closed, but the` : "The"} worktree ${c.worktree} is kept: ${why}.`);
  if (row.verdict !== "SAFE") throw kept(`the worktree sweep says ${row.verdict} (${row.notes.join("; ")})`);
  const done = await remove(row.path, loc.on, c.repo, asks).catch((e) => {
    if (!e.unfinished) throw kept(e.message);
    // `worktree remove` got no answer or stopped part way: the folder may be going, or be
    // no worktree any more, so not "kept".
    throw new Error(`${closed ? `Space "${closed}" is closed. ` : ""}Removing the worktree ${c.worktree} didn't finish: ${e.message.replace(/\.$/, "")}.`);
  });
  return { bead, closedSpace: closed, ...done };
}
