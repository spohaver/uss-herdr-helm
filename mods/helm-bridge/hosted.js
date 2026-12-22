import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, theme, checking, notify, shared, setShared, openOverlay } from "herdr";
import { defaultBranch, errorLine, timedOut } from "./hostcli.js";
import { LABEL_FONT, MONO, GLYPH, label, location, originRepo, openLink, importBead, engageBead, noDatabase, ago, workShown } from "./common.js";

// Issues and PRs/MRs for the focused repo, from the gh and glab CLIs. The repo comes
// from origin and the login from gh or glab, so there's nothing to set up, and the helm
// never reads or stores a token. Runs on the space's machine (exec { on }).

const POLL_MS = 90000;
const LIMIT = 50;
const HOST_GLYPH = { github: "\u{f09b}", gitlab: "\u{f296}" };
const CLI = { github: "gh", gitlab: "glab" };

// What each list asks for. Filters are the states someone filters by.
const KINDS = {
  issues: { title: "Issues", filters: ["open", "closed"] },
  reviews: { title: { github: "Pull requests", gitlab: "Merge requests" }, filters: ["open", "merged", "closed"] },
};
export const filtersOf = (kind) => KINDS[kind].filters;

// A CLI's words for a request that got no answer, which says nothing about the sign-in.
// Causes, not Go's `Get "https://…":` around them, which wraps a failed token refresh too.
const NO_ANSWER = /error connecting to |dial (?:tcp|udp)|no such host|server misbehaving|connection (?:refused|reset|timed out)|network is unreachable|no route to host|i\/o timeout|TLS handshake timeout|context deadline exceeded|Client\.Timeout|x509:|": (?:unexpected )?EOF/i;


// The command for a list, with the repo named explicitly so neither CLI guesses from
// the folder or from GITLAB_HOST.
export function command(kind, repo, filter) {
  if (repo.kind === "github") {
    const ref = `${repo.host}/${repo.path}`;
    if (kind === "issues") return ["gh", ["issue", "list", "-R", ref, "--state", filter, "--limit", String(LIMIT),
      "--json", "number,title,state,labels,author,updatedAt,url,assignees"]];
    return ["gh", ["pr", "list", "-R", ref, "--state", filter, "--limit", String(LIMIT),
      "--json", "number,title,state,isDraft,labels,author,updatedAt,url,headRefName,reviewDecision"]];
  }
  const ref = `https://${repo.host}/${repo.path}`;
  const state = filter === "open" ? [] : [`--${filter}`];
  if (kind === "issues") return ["glab", ["issue", "list", "-R", ref, ...state, "-O", "json", "-P", String(LIMIT)]];
  return ["glab", ["mr", "list", "-R", ref, ...state, "-F", "json", "-P", String(LIMIT)]];
}

// One shape for both hosts.
export function normalize(repo, x) {
  if (repo.kind === "github") return {
    n: x.number, title: x.title, url: x.url, updated: x.updatedAt,
    author: x.author?.login ?? "", labels: (x.labels ?? []).map((l) => l.name),
    draft: x.isDraft === true, branch: x.headRefName ?? null,
    state: String(x.state ?? "").toLowerCase(),
    review: x.reviewDecision === "APPROVED" ? "approved" : x.reviewDecision === "CHANGES_REQUESTED" ? "changes" : null,
  };
  return {
    n: x.iid, title: x.title, url: x.web_url, updated: x.updated_at,
    author: x.author?.username ?? "", labels: x.labels ?? [],
    draft: x.draft === true, branch: x.source_branch ?? null,
    state: x.state === "opened" ? "open" : String(x.state ?? ""),
    review: x.detailed_merge_status === "mergeable" ? "ready" : x.has_conflicts ? "conflicts" : null,
  };
}

// The bead's external ref for an issue: gh-<n> on github.com, gl-<n> on gitlab.com, the
// issue's URL on any other host (self-hosted, Enterprise), where numbers alone could clash.
export function issueRef(repo, n, url) {
  if (repo.host === "github.com") return `gh-${n}`;
  if (repo.host === "gitlab.com") return `gl-${n}`;
  // GitLab now links issues as /-/work_items/<n>; keep the /-/issues/<n> form beads were
  // made with (GitLab redirects it), so an issue's bead is found again.
  return repo.kind === "gitlab" ? String(url).replace("/-/work_items/", "/-/issues/") : url;
}

// What a bead made from an issue says: where it came from, its text when imported, how to
// read it now, and to name it in the PR/MR so the host closes it on merge.
export function issueDescription(repo, x, body) {
  const view = repo.kind === "github" ? `gh issue view ${x.n} -R ${repo.host}/${repo.path}` : `glab issue view ${x.n} -R https://${repo.host}/${repo.path}`;
  return [`From ${repo.host} issue #${x.n}: ${x.url}`, body?.trim() ? body.trim().slice(0, 8000) : null,
    `It may have changed since this bead was made; \`${view}\` shows it now.`,
    `When you open the ${repo.kind === "github" ? "pull" : "merge"} request, say "Closes #${x.n}" in it so ${repo.host} closes the issue on merge.`]
    .filter(Boolean).join("\n\n");
}

export const beadTypeOf = (labels) => (labels.some((l) => /bug/i.test(l)) ? "bug" : labels.some((l) => /feature|enhancement/i.test(l)) ? "feature" : "task");

export class Hosted {
  constructor(view, kind) {
    this.view = view;
    this.kind = kind;            // "issues" | "reviews"
    this.filter = "open";
    this.key = null;
    this.token = 0;
    this.loading = false;
    this.data = null;            // { repo, items } | { error, hint, detail }
    this.starting = null;        // issue number while its bead is being made
  }

  // ▶ on an issue: it as a bead in this folder's database (reused while open), then the
  // queue engages it like its own ▶.
  start(x, repo, cx) {
    if (this.starting) return;
    const loc = location();
    if (!loc.cwd) return;
    this.starting = x.n; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const [cmd, args] = repo.kind === "github"
          ? ["gh", ["issue", "view", String(x.n), "-R", `${repo.host}/${repo.path}`, "--json", "body"]]
          : ["glab", ["issue", "view", String(x.n), "-R", `https://${repo.host}/${repo.path}`, "-F", "json"]];
        const r = await exec(cmd, args, { cwd: loc.cwd, on: loc.on, timeout: 30000 }).catch(() => null);
        let body = "";
        try { const j = JSON.parse(r?.stdout ?? ""); body = j.body ?? j.description ?? ""; } catch {}
        const { bead, made } = await importBead(loc, {
          ref: issueRef(repo, x.n, x.url), title: x.title, type: beadTypeOf(x.labels), description: issueDescription(repo, x, body),
        });
        if (x.state !== "open") notify({ title: `Issue #${x.n} is ${x.state} on ${repo.host}`, body: "Starting on it anyway.", level: "warning", timeout: 6000 });
        else if (made) notify({ title: `${bead.id} made from #${x.n}`, level: "success", timeout: 4000 });
        engageBead(bead);
      } catch (e) {
        notify({ title: `Couldn't start #${x.n}`, level: "error", body: noDatabase(e?.message ?? e, loc.cwd) });
      } finally {
        this.starting = null;
        cx.notify();
      }
    });
  }

  init(cx) {
    if (checking()) return;
    cx.timer.every(POLL_MS, (cx) => {
      // Only while this panel is the one shown: each refresh is an API call.
      if (!workShown(this.kind)) return;
      this.refresh(cx);
    });
  }

  refresh(cx) {
    const loc = location(), token = ++this.token, filter = this.filter;
    this.loading = true;
    cx.spawn(async (cx) => {
      // The repo first (one quick git call), so the header names the right host at once.
      const where = await this.resolve(loc);
      if (token !== this.token) return;
      if (where.repo && !this.data?.items) { this.data = { repo: where.repo }; cx.notify(); }
      const data = where.repo ? await this.list(loc, where.repo, filter) : where;
      // The checked-out branch, when it's not the default and has no open PR/MR: offer one.
      if (this.kind === "reviews" && data.items && where.branch && where.branch !== "HEAD" && filter === "open"
        && !data.items.some((x) => x.branch === where.branch) && where.branch !== await defaultBranch(where.repo, loc)) data.lonely = where.branch;
      if (token !== this.token) return;
      this.loading = false;
      this.data = data;
      this.keepSelection(loc, where, data);
      cx.notify();
    });
  }

  // The brief below shows shared helm.review (helm.issue for Issues). A pick from another
  // repo is dropped; with no PR/MR picked, the one for the checked-out branch is, so a
  // bead's worktree shows its own.
  keepSelection(loc, where, data) {
    const key = this.kind === "reviews" ? "helm.review" : "helm.issue", sel = shared(key), repo = where.repo;
    if (sel && (!repo || sel.host !== repo.host || sel.path !== repo.path)) setShared(key, null);
    if (this.kind !== "reviews" || !repo || !data?.items || (sel && sel.host === repo.host && sel.path === repo.path)) return;
    const mine = where.branch && data.items.find((x) => x.branch === where.branch);
    if (mine) this.select(mine, repo, loc);
  }

  // The new PR/MR (or issue) dialog, for the repo in the focused folder.
  create(repo) {
    const { cwd, on } = location();
    if (cwd) openOverlay({ mod: "helm-bridge", kind: "dialog", width: 600, height: this.kind === "reviews" ? 620 : 560,
      props: { view: "hostcreate", kind: this.kind, repo: { kind: repo.kind, host: repo.host, path: repo.path }, cwd, on } });
  }

  select(x, repo, loc = location()) {
    setShared(this.kind === "reviews" ? "helm.review" : "helm.issue", { kind: repo.kind, host: repo.host, path: repo.path, n: x.n, cwd: loc.cwd, on: loc.on ?? null, at: Date.now() });
  }

  async resolve({ cwd, on }) {
    if (!cwd) return { error: "No folder", hint: "Open a terminal in a repo to see its issues." };
    const git = await exec("git", ["remote", "get-url", "origin"], { cwd, on, timeout: 5000 }).catch(() => null);
    if (!git || git.code !== 0) {
      const inRepo = await exec("git", ["rev-parse", "--git-dir"], { cwd, on, timeout: 5000 }).catch(() => null);
      return inRepo?.code === 0
        ? { error: "No origin remote", hint: "This repo has no remote named origin, so there's no host to ask." }
        : { error: "Not a Git repository", hint: `${cwd} isn't in a Git repository.` };
    }
    const repo = await originRepo(git.stdout, on);
    if (!repo.kind) return repo.host
      ? { error: "Unknown host", hint: `origin is on ${repo.host}, which isn't github.com, gitlab.com or a host gh or glab is signed in to. If it's a GitHub or GitLab you trust, sign in once in a terminal${repo.host.includes(":") ? " (to glab's, add --api-host <host:port> if a GitLab's API isn't where its git is)" : ""}:`,
        // gh takes no port, so its sign-in is by the name alone.
        command: [`gh auth login --hostname ${repo.host.replace(/:\d+$/, "")}`, `glab auth login --hostname ${repo.host}`] }
      : { error: "Unknown host", hint: "origin isn't a URL on a host, so there's nothing to ask." };
    const head = this.kind === "reviews" ? await exec("git", ["rev-parse", "--symbolic-full-name", "HEAD"], { cwd, on, timeout: 5000 }).catch(() => null) : null;
    return { repo, branch: head?.code === 0 ? head.stdout.trim().replace(/^refs\/heads\//, "") : null };
  }

  async list({ cwd, on }, repo, filter) {
    const cli = CLI[repo.kind];
    const [cmd, args] = command(this.kind, repo, filter);
    let r, thrown = null;
    try { r = await exec(cmd, args, { cwd, on, timeout: 30000 }); }
    catch (e) { thrown = e; }
    if (thrown && timedOut(thrown)) return { repo, error: `${cli} timed out`, hint: `No list from ${repo.host} in 30 s. It's asked again on its own.` };
    if (!r || r.code === 127) return { repo, error: `${cli} not found`, hint: `Install ${cli} and sign in. If it is installed, it isn't on Herdr's PATH (see Watch out in RECIPE.md).` };
    if (r.code !== 0) return { repo, ...(await this.explain(r, repo, { cwd, on })) };
    try {
      const out = r.stdout.trim();
      const items = (out ? JSON.parse(out) : []).map((x) => normalize(repo, x));
      return { repo, items };
    } catch {
      return { repo, error: `${cli} gave no list`, detail: r.stdout.trim().split("\n")[0] };
    }
  }

  // Why a list failed, in terms of what to do next.
  async explain(r, repo, { cwd, on }) {
    const text = `${r.stderr}\n${r.stdout}`;
    const cli = CLI[repo.kind];
    if (/rate limit/i.test(text)) return { error: "Rate limited", hint: `${repo.host} is limiting requests. The list refreshes again on its own.` };
    // glab wraps its message over lines, so the joined line is searched too.
    const why = errorLine(r, cli);
    if (NO_ANSWER.test(`${why}\n${text}`)) return { error: `Can't reach ${repo.host}`, hint: "Check the network or VPN. The list is asked again on its own.", detail: why };
    const auth = await exec(cli, ["auth", "status", "--hostname", repo.host], { cwd, on, timeout: 15000 }).catch(() => null);
    if (auth && auth.code !== 0) return { error: `Not signed in to ${repo.host}`, hint: "Sign in once in a terminal:", command: `${cli} auth login --hostname ${repo.host}` };
    const line = text.split("\n").map((l) => l.trim()).filter((l) => l && !/^error$/i.test(l))[0] ?? `${cli} failed`;
    return { error: `${cli} failed`, detail: line };
  }

  // --- drawing ----------------------------------------------------------------

  chip(t, id, text, on, onClick) {
    return div().id(id).px(7).h(20).rounded(3).flex().items_center().flex_none()
      .border_1().border_color(on ? t.accent : t.border).bg(on ? t.raised : "#00000000")
      .font_family(LABEL_FONT()).font_weight(600).text_size(9.5).text_color(on ? t.foreground : t.dim)
      .hover((s) => s.bg(t.hover)).on_click(onClick).child(text.toUpperCase());
  }

  row(t, x, repo) {
    const n = repo.kind === "gitlab" && this.kind === "reviews" ? `!${x.n}` : `#${x.n}`;
    const stateColor = x.state === "open" ? (x.draft ? t.dim : t.accent) : x.state === "merged" ? t.done : t.dim;
    const tag = x.draft ? "DRAFT"
      : x.review === "approved" || x.review === "ready" ? (x.review === "ready" ? "READY" : "APPROVED")
      : x.review === "changes" ? "CHANGES" : x.review === "conflicts" ? "CONFLICTS" : null;
    const tagColor = tag === "APPROVED" || tag === "READY" ? t.done : tag === "CHANGES" || tag === "CONFLICTS" ? t.blocked : t.dim;
    const sel = shared(this.kind === "reviews" ? "helm.review" : "helm.issue");
    const picked = sel?.n === x.n && sel.host === repo.host && sel.path === repo.path;
    return v_flex().id(`h-${x.n}`).px(12).py(6).gap(3).flex_none().hover((s) => s.bg(t.hover)).cursor_pointer()
      .border_l(2).border_color(picked ? t.accent : "#00000000").when(picked, (el) => el.bg(t.selected))
      // It shows in the brief below (which has Open).
      .on_click(() => this.select(x, repo))
      .child(h_flex().gap(8).items_center().min_w(0)
        .child(div().size(6).rounded(3).flex_none().border(1).border_color(stateColor).bg(x.state === "open" ? "#00000000" : stateColor))
        .child(div().flex_none().font_family(MONO).text_size(11.5).text_color(t.dim).child(n))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(x.state === "open" ? t.foreground : t.muted).child(x.title))
        .when(Boolean(tag), (el) => el.child(div().flex_none().font_family(MONO).text_size(10).text_color(tagColor).child(tag)))
        .when(this.kind === "issues", (el) => el.child(div().id(`hs-${x.n}`).size(22).rounded(4).flex().items_center().justify_center().flex_none()
          .font_family(MONO).text_size(13).text_color(this.starting === x.n ? t.accent : t.dim).hover((s) => s.bg(t.raised).text_color(t.accent))
          .tooltip("Make it a bead and start an agent")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); this.start(x, repo, cx); })
          .child(this.starting === x.n ? GLYPH.refresh : GLYPH.engage))))
      .child(h_flex().pl(14).gap(6).items_center().min_w(0)
        .child(div().flex_none().font_family(MONO).text_size(10.5).text_color(t.dim)
          .child([x.author && `@${x.author}`, ago(x.updated)].filter(Boolean).join(" · ")))
        .when(Boolean(x.branch) && this.kind === "reviews", (el) => el.child(div().min_w(0).truncate().font_family(MONO).text_size(10.5).text_color(t.dim)
          .child(`${GLYPH.branch} ${x.branch}`)))
        .children(x.labels.slice(0, 3).map((l, i) => div().id(`l-${x.n}-${i}`).flex_none().px(5).rounded(3).border(1).border_color(t.border)
          .font_family(MONO).text_size(9.5).text_color(t.muted).child(l)))
        .when(x.labels.length > 3, (el) => el.child(div().flex_none().font_family(MONO).text_size(9.5).text_color(t.dim).child(`+${x.labels.length - 3}`))));
  }

  message(t, d) {
    return v_flex().p(16).gap(8)
      .child(label(d.error, t.blocked, 11))
      .when(Boolean(d.hint), (el) => el.child(div().text_size(12).text_color(t.muted).child(d.hint)))
      .children([d.command ?? []].flat().map((c) => div().font_family(MONO).text_size(11.5).text_color(t.foreground).child(c)))
      .when(Boolean(d.detail), (el) => el.child(div().font_family(MONO).text_size(11).text_color(t.dim).child(d.detail)));
  }

  render(cx) {
    const t = theme();
    const loc = location(), key = JSON.stringify(loc);
    // Another folder: drop the old repo's list at once rather than show it under the new one.
    if (key !== this.key) { this.key = key; this.data = null; this.refresh(cx); }
    // A brief or a dialog changed something on the host: read the list again.
    const changed = shared("helm.hosted.changed");
    if (changed?.at !== this.changedAt) {
      const first = this.changedAt === undefined;
      this.changedAt = changed?.at;
      if (!first && changed?.kind === this.kind) this.refresh(cx);
    }
    const d = this.data, repo = d?.repo;
    const spec = KINDS[this.kind];
    const title = typeof spec.title === "string" ? spec.title : spec.title[repo?.kind ?? "github"];
    const count = d?.items?.length ?? 0;

    const header = v_flex().flex_none()
      .child(h_flex().h(38).px(12).gap(8).items_center()
        .when(Boolean(repo?.kind), (el) => el.child(div().font_family(MONO).text_size(13).text_color(t.muted).child(HOST_GLYPH[repo.kind])))
        .child(label(title, t.muted, 11))
        .child(div().flex_1().min_w(0).truncate().font_family(MONO).text_size(10.5).text_color(t.dim).child(repo?.path ?? ""))
        .child(div().font_family(MONO).text_size(20).text_color(t.accent).child(`${String(count).padStart(2, "0")}${count >= LIMIT ? "+" : ""}`))
        .when(Boolean(repo?.kind), (el) => el.child(div().id("h-new").size(22).rounded(4).flex().items_center().justify_center()
          .font_family(MONO).text_size(13).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.accent))
          .tooltip(this.kind === "issues" ? "New issue" : repo.kind === "gitlab" ? "New merge request" : "New pull request").on_click(() => this.create(repo)).child(GLYPH.plus)))
        .child(div().id("h-refresh").size(22).rounded(4).flex().items_center().justify_center()
          .font_family(MONO).text_size(13).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.refresh(cx)).child(GLYPH.refresh)))
      .child(h_flex().px(12).pb(8).gap(5).children(spec.filters.map((f) =>
        this.chip(t, `f-${f}`, f, this.filter === f, (_e, cx) => { if (this.filter !== f) { this.filter = f; this.data = d?.repo ? { repo: d.repo, items: [] } : d; this.refresh(cx); } }))))
      .child(div().relative().h(3).w_full().flex_none().overflow_hidden()
        .child(div().absolute().bottom(0).left(0).right(0).h(1).bg(t.border))
        .when(this.loading, (el) => el.child(div().absolute().top(0).h(3).w(48).rounded(2).bg(t.accent)
          .loop("left", { from: -48, to: 320, period: 1400 }))));

    let body;
    if (!d) body = v_flex();
    else if (d.error) body = this.message(t, d);
    else if (!d.items) body = v_flex();
    else if (!d.items.length) body = v_flex().p(16).gap(6)
      .child(label(`No ${this.filter} ${this.kind === "issues" ? "issues" : repo.kind === "gitlab" ? "merge requests" : "pull requests"}`, t.dim, 11))
      .child(div().text_size(12).text_color(t.muted).child(`Nothing ${this.filter} in ${repo.path}.`));
    else body = v_flex().pb(10).children(d.items.map((x) => this.row(t, x, repo)));
    if (d?.lonely && d.items) body = v_flex()
      .child(h_flex().id("h-lonely").mx(12).my(8).px(10).py(7).gap(8).items_center().rounded(4).border_1().border_color(t.border)
        .child(div().min_w(0).flex_1().truncate().font_family(MONO).text_size(11).text_color(t.muted).child(`${GLYPH.branch} ${d.lonely} has no ${repo.kind === "gitlab" ? "MR" : "PR"}`))
        .child(div().id("h-lonely-go").h(22).px(8).flex().items_center().rounded(4).border_1().border_color(t.accent)
          .font_family(LABEL_FONT()).font_weight(600).text_size(9.5).text_color(t.accent).hover((s) => s.bg(t.hover))
          .on_click(() => this.create(repo)).child(repo.kind === "gitlab" ? "NEW MR" : "NEW PR")))
      .child(body);

    return v_flex().size_full().min_h(0).bg(t.chrome).font_family(LABEL_FONT())
      .child(header)
      .child(v_flex().id("h-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(body));
  }
}
