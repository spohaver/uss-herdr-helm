import { exec, shared, setShared, window, checking } from "herdr";
import { bd, location, originRepo, queue } from "./common.js";
import { beadPrefix, githubAlerts, gitlabAlerts, closedAlerts, pending } from "./alerts.js";

// Watches the focused repo for what the top bar's Needs you counts beside agents and
// human beads: PRs/MRs merged and checks failed on bead branches (gh/glab), and beads
// closed by agents. Each counts until the person opens the Needs you list, which moves
// the repo's "last looked" time (shared, so it survives a restart) to now.
//
// gh and glab use their own sign-in; when either is missing or signed out, its alerts are
// simply left out. Closed beads are a local bd call, so they poll more often.

const LOCAL_MS = 30000;      // bd
const REMOTE_MS = 120000;    // gh / glab: two or three API calls a round
const LIMIT = 20;
export const SINCE_KEY = "helm.watch.since";   // { [repo]: ms the person last looked }

async function json(cmd, args, { cwd, on }) {
  const r = await exec(cmd, args, { cwd, on, timeout: 30000 }).catch(() => null);
  if (!r || r.code !== 0) throw new Error(`${cmd} failed`);
  const out = r.stdout.trim();
  return out ? JSON.parse(out) : [];
}

export class Watcher {
  constructor() {
    this.key = null;      // the location being watched
    this.repo = null;     // what "last looked" is kept under: the repo's shared git dir, so worktrees share it
    this.closed = [];     // closed beads, newest first
    this.remote = [];     // alerts from gh/glab for this repo
    this.fetched = new Map();   // repo -> { alerts, at }: switching panes doesn't refetch
    this.token = 0;
  }

  init(cx) {
    if (checking()) return;
    cx.timer.every(LOCAL_MS, (cx) => {
      if (window()?.visible === false) return;
      this.poll(cx);
    });
  }

  // From render: a new folder starts over at once.
  follow(cx) {
    const key = JSON.stringify(location());
    if (key === this.key) return;
    this.key = key; this.repo = null; this.closed = []; this.remote = [];
    this.poll(cx);
  }

  poll(cx) {
    if (checking()) return;
    const loc = location(), token = ++this.token;
    if (!loc.cwd) return;
    cx.spawn(async (cx) => {
      const top = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: loc.cwd, on: loc.on, timeout: 5000 }).catch(() => null);
      const repo = `${loc.on ?? ""}:${top?.code === 0 ? top.stdout.trim() : loc.cwd}`;
      const closed = await bd(["list", "--status", "closed", "--sort", "closed", "--brief", "--limit", String(LIMIT)], loc).catch(() => null) ?? [];
      const prefix = beadPrefix([...closed.map((b) => b.id), ...Object.keys(queue()?.titles ?? {})]);
      let got = this.fetched.get(repo);
      if (top?.code === 0 && prefix && !(got && Date.now() - got.at < REMOTE_MS)) {
        got = { alerts: await this.fetchRemote(loc, prefix), at: Date.now() };
        this.fetched.set(repo, got);
      }
      const remote = got?.alerts ?? [];
      if (token !== this.token) return;
      this.repo = repo; this.closed = closed; this.remote = remote;
      // The first time the helm sees a repo it starts counting from now, not from its history.
      const since = shared(SINCE_KEY) ?? {};
      if (since[repo] === undefined) setShared(SINCE_KEY, { ...since, [repo]: Date.now() });
      cx.notify();
    });
  }

  async fetchRemote(loc, prefix) {
    const origin = await exec("git", ["remote", "get-url", "origin"], { cwd: loc.cwd, on: loc.on, timeout: 5000 }).catch(() => null);
    const repo = origin?.code === 0 ? await originRepo(origin.stdout, loc.on) : null;
    try {
      if (repo?.kind === "github") {
        const ref = `${repo.host}/${repo.path}`, list = (state, fields) =>
          json("gh", ["pr", "list", "-R", ref, "--state", state, "--limit", String(LIMIT), "--json", fields], loc);
        const [merged, open] = await Promise.all([
          list("merged", "number,title,url,headRefName,mergedAt"),
          list("open", "number,title,url,headRefName,updatedAt,statusCheckRollup"),
        ]);
        return githubAlerts({ merged, open }, prefix);
      }
      if (repo?.kind === "gitlab") {
        const ref = `https://${repo.host}/${repo.path}`;
        const [merged, open, pipelines] = await Promise.all([
          json("glab", ["mr", "list", "-R", ref, "--merged", "-F", "json", "-P", String(LIMIT)], loc),
          json("glab", ["mr", "list", "-R", ref, "-F", "json", "-P", String(LIMIT)], loc),
          json("glab", ["ci", "list", "-R", ref, "-F", "json", "-P", "50"], loc),
        ]);
        return gitlabAlerts({ merged, open, pipelines }, prefix);
      }
    } catch { /* missing or signed out: these alerts are left out */ }
    return [];
  }

  // What counts now, newest first.
  alerts() {
    if (!this.repo) return [];
    const since = (shared(SINCE_KEY) ?? {})[this.repo];
    if (since === undefined) return [];
    return pending([...closedAlerts(this.closed, shared("helm.closedHere") ?? []), ...this.remote], since);
  }

  // The person looked: nothing listed now counts any more.
  acknowledge(shown) {
    if (!this.repo) return;
    const at = Math.max(Date.now(), ...shown.map((a) => a.at));
    setShared(SINCE_KEY, { ...(shared(SINCE_KEY) ?? {}), [this.repo]: at });
  }
}
