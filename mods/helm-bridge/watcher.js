import { exec, shared, setShared, window, checking } from "herdr";
import { bd, location, originRepo, queue } from "./common.js";
import { beadPrefix, githubAlerts, gitlabAlerts, closedAlerts, offReason, pending } from "./alerts.js";
import { cli, ghRepo, glApi, glRepo } from "./hostcli.js";

// Watches the focused repo for what the top bar's Needs you counts beside agents and
// human beads: PRs/MRs merged and checks failed on bead branches (gh/glab), and beads
// closed by agents. Each counts until the person opens the Needs you list, which moves
// the repo's "last looked" time (shared, so it survives a restart) to now.
//
// gh and glab use their own sign-in; when a call fails (missing, signed out, rate limit,
// no network), Needs you says so in one line (note()). Closed beads are a local bd call,
// so they poll more often.

const LOCAL_MS = 30000;      // bd
const REMOTE_MS = 120000;    // gh / glab: two or three API calls a round
const LIMIT = 20;            // closed beads
// How many GitHub requests are read (fewer open ones, as it reads every check of each);
// GitLab gives its 100 most recently updated.
const MERGED = 100, OPEN = 50;
export const SINCE_KEY = "helm.watch.since";   // { [repo]: ms the person last looked }

// Waits for every call: what answered, and one line for what didn't.
async function readAll(noun, calls) {
  const answers = await Promise.allSettled(calls);
  const failed = answers.find((a) => a.status === "rejected");
  // "off" when nothing at all was read: an empty list beside a failure is no alerts either.
  const what = answers.some((a) => a.status === "fulfilled" && a.value?.length) ? "incomplete" : "off";
  return {
    got: answers.map((a) => (a.status === "fulfilled" ? a.value ?? [] : [])),
    off: failed ? `${noun} alerts ${what}: ${offReason(failed.reason?.message)}` : null,
  };
}

export class Watcher {
  constructor() {
    this.key = null;      // the location being watched
    this.repo = null;     // what "last looked" is kept under: the repo's shared git dir, so worktrees share it
    this.closed = [];     // closed beads, newest first
    this.remote = [];     // alerts from gh/glab for this repo
    this.off = null;      // the line saying why some are missing, or null
    this.fetched = new Map();   // repo -> { alerts, off, at }: switching panes doesn't refetch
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
    this.key = key; this.repo = null; this.closed = []; this.remote = []; this.off = null;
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
        got = { ...await this.fetchRemote(loc, prefix), at: Date.now() };
        this.fetched.set(repo, got);
      }
      const remote = got?.alerts ?? [];
      if (token !== this.token) return;
      this.repo = repo; this.closed = closed; this.remote = remote; this.off = got?.off ?? null;
      // The first time the helm sees a repo it starts counting from now, not from its history.
      const since = shared(SINCE_KEY) ?? {};
      if (since[repo] === undefined) setShared(SINCE_KEY, { ...since, [repo]: Date.now() });
      cx.notify();
    });
  }

  // { alerts, off }: what could be read, and why the rest couldn't.
  async fetchRemote(loc, prefix) {
    const origin = await exec("git", ["remote", "get-url", "origin"], { cwd: loc.cwd, on: loc.on, timeout: 5000 }).catch(() => null);
    const repo = origin?.code === 0 ? await originRepo(origin.stdout, loc.on) : null;
    try {
      if (repo?.kind === "github") {
        // Merged ones by last update, so an old one merged now is among them. Open ones without
        // --search: that answers an empty list, not an error, for a repository the sign-in
        // can't see, and a plain list is what then says so.
        const list = (state, limit, fields, ...more) => cli("gh", ["pr", "list", "-R", ghRepo(repo), "--state", state,
          ...more, "--limit", String(limit), "--json", fields], loc);
        const { got: [merged, open], off } = await readAll("PR", [
          list("merged", MERGED, "number,title,url,headRefName,mergedAt", "--search", "sort:updated-desc"),
          list("open", OPEN, "number,title,url,headRefName,updatedAt,statusCheckRollup"),
        ]);
        return { alerts: githubAlerts({ merged, open }, prefix), off };
      }
      if (repo?.kind === "gitlab") {
        // The API, not `mr list`: it orders by last update the same way in every glab.
        const list = (state) => glApi(repo, `merge_requests?state=${state}&order_by=updated_at&per_page=100`, loc);
        const { got: [merged, open, pipelines], off } = await readAll("MR", [
          list("merged"),
          list("opened"),
          cli("glab", ["ci", "list", "-R", glRepo(repo), "-F", "json", "-P", "50"], loc),
        ]);
        return { alerts: gitlabAlerts({ merged, open, pipelines }, prefix), off };
      }
    } catch (e) { return { alerts: [], off: `Alerts off: ${offReason(e?.message)}` }; } // an answer of another shape
    return { alerts: [], off: null };
  }

  // The line for Needs you when gh or glab failed, else null.
  note() { return this.off; }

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
