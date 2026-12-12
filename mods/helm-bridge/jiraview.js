import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { theme, checking, shared, setShared, notify, openOverlay } from "herdr";
import { LABEL_FONT, MONO, GLYPH, label, location, importBead, engageBead, noDatabase, ago, workShown } from "./common.js";
import { scopeFor, search, unassignedJql, description, beadType, beadPriority, isTwg, MAX_ISSUES } from "./jira.js";

// The Jira panel: issues for the focused folder's project (its repo binding), else the
// install's "my work" query. A row shows the issue in the brief below (shared
// helm.jira.issue = { key, cwd, on, at }; jirabrief.js); its ▶ makes the issue a bead
// (external ref jira-<KEY>, reused if it already exists) and engages it like the queue's ▶.

const POLL_MS = 120000;
const JIRA_GLYPH = "\u{f0303}";
const GEAR = "\u{f0493}";
const GROUPS = [["all", "All"], ["todo", "To do"], ["progress", "In progress"], ["done", "Done"]];
// Where an unfinished issue sits, on sites with sprints.
const PLACES = [["any", "Any"], ["sprint", "Sprint"], ["backlog", "Backlog"]];
const NOBODY = "\u0000unassigned";   // the Who row's chip for issues with no assignee
// An issue the default list shows: unfinished, or finished but in a current sprint.
const listed = (x) => x.group !== "done" || Boolean(x.sprint);
const placeOf = (x) => (x.group === "done" ? null : x.sprint ? "sprint" : "backlog");

// What a scope that names no connection says, or null when it has one.
export function noScope(scope) {
  if (scope.none === "noconnection") return { error: "No Jira connection", hint: "There's no Jira site set up in this Herdr yet.", setup: "Set up Jira" };
  if (scope.none) return { error: "Which Jira?", hint: "More than one Jira connection is set up and none is the default.", setup: "Choose for this repo" };
  return null;
}

// A failed Jira read as what a panel shows: { error, hint?, detail?, setup? }, the plain
// reason first.
export function explain(e, scope) {
  switch (e?.code) {
    case "novars": return { error: e.message, setup: "Open setup", hint: "Export it in ~/.profile, then log out and back in: Herdr started from the desktop menu doesn't read shell rc files (see Watch out in RECIPE.md)." };
    case "notwg": return { error: e.message, setup: "Open setup", hint: "twg is Atlassian's command line tool (developer.atlassian.com/cloud/twg-cli). Setup can use an API token instead." };
    case "auth": return isTwg(scope?.connection)
      ? { error: e.message, setup: "Open setup", hint: `Run twg login in a terminal, then refresh. ${e.detail ?? ""}`.trim() }
      : { error: e.message, setup: "Open setup", hint: `Check the email and API token in $${scope?.connection?.auth?.usernameEnv ?? "?"} and $${scope?.connection?.auth?.tokenEnv ?? "?"} for ${scope?.connection?.site ?? "the site"}.` };
    case "query": return { error: e.message, detail: e.detail || scope?.jql };
    case undefined: return { error: "Jira failed", detail: String(e?.message ?? e) };
    default: return { error: e.message, detail: e.detail };
  }
}

// ▶: the issue as a bead in the folder's database (made once, reused after), then the
// queue engages it. `text` is the description when the caller has it; else it is read.
export async function jiraBead(loc, connection, issue, text) {
  const body = text ?? issue.description ?? await description(connection, issue.key).catch(() => "");
  return importBead(loc, {
    ref: `jira-${issue.key}`, title: `${issue.key}: ${issue.title}`, type: beadType(issue.type),
    priority: beadPriority(issue.priority), description: `From Jira: ${issue.url}${body ? `\n\n${body.slice(0, 8000)}` : ""}`,
  });
}

export async function startIssue(loc, connection, issue, text) {
  try {
    const { bead, made } = await jiraBead(loc, connection, issue, text);
    if (made) notify({ title: `${bead.id} made from ${issue.key}`, level: "success", timeout: 4000 });
    engageBead(bead);
  } catch (e) {
    notify({ title: `Couldn't start ${issue.key}`, level: "error", body: noDatabase(e?.message ?? e, loc.cwd) });
  }
}

export class JiraView {
  constructor(view) {
    this.view = view;
    this.key = null;
    this.token = 0;
    this.loading = false;
    this.data = null;      // { scope, issues, more } | { scope?, error, hint, detail }
    this.group = "all";
    this.place = "any";    // any | sprint | backlog
    this.who = null;       // null (everyone) | an assignee's name | NOBODY
    this.starting = null;  // issue key while its bead is being made
    this.widened = new Set(); // queries (limited by assignee) whose project's unassigned issues are loaded too
  }

  init(cx) {
    this.search = InputState.new({ placeholder: "Search keys and titles" });
    this.search.on("change", (_e, cx) => cx.notify());
    if (checking()) return;
    cx.timer.every(POLL_MS, (cx) => {
      // Only while this panel is the one shown: each refresh is an API call.
      if (!workShown("jira")) return;
      this.refresh(cx);
    });
  }

  refresh(cx) {
    if (checking()) return;
    const loc = location(), token = ++this.token;
    this.loading = true;
    cx.spawn(async (cx) => {
      const data = await this.load(loc);
      if (token !== this.token) return;
      this.loading = false;
      this.data = data;
      cx.notify();
    });
  }

  async load(loc) {
    let scope;
    try {
      scope = (await scopeFor(loc)).scope;
      const none = noScope(scope);
      if (none) return none;
      const first = await search(scope.connection, scope.jql);
      // A query limited by assignee never loads unassigned work: offer it, and load it when asked.
      const widen = unassignedJql(scope.jql);
      if (!widen || !this.widened.has(scope.jql)) return { scope, ...first, widen: widen ? "off" : null };
      const nobody = await search(scope.connection, widen);
      const seen = new Set(first.issues.map((x) => x.key));
      const merged = [...first.issues, ...nobody.issues.filter((x) => !seen.has(x.key))].sort((a, b) => b.updated - a.updated);
      return { scope, issues: merged.slice(0, MAX_ISSUES), more: first.more || nobody.more || merged.length > MAX_ISSUES, sprints: first.sprints, widen: "on" };
    } catch (e) {
      return { scope, ...explain(e, scope) };
    }
  }

  // ▶ on a row.
  start(issue, cx) {
    if (this.starting) return;
    const loc = location(), scope = this.data?.scope;
    if (!loc.cwd || !scope?.connection) return;
    this.starting = issue.key; cx.notify();
    cx.spawn(async (cx) => {
      await startIssue(loc, scope.connection, issue);
      this.starting = null;
      cx.notify();
    });
  }

  // A row shows its brief below.
  select(issue) {
    const { cwd, on } = location();
    setShared("helm.jira.issue", { key: issue.key, cwd, on: on ?? null, at: Date.now() });
  }

  // --- drawing ----------------------------------------------------------------

  chip(t, id, text, n, on, onClick) {
    return h_flex().id(id).px(7).h(20).gap(5).rounded(3).items_center().flex_none()
      .border_1().border_color(on ? t.accent : t.border).bg(on ? t.raised : "#00000000")
      .hover((s) => s.bg(t.hover)).on_click(onClick)
      .child(div().font_family(LABEL_FONT()).font_weight(600).text_size(9.5).text_color(on ? t.foreground : t.dim).child(text.toUpperCase()))
      .when(n != null, (el) => el.child(div().font_family(MONO).text_size(10).text_color(t.dim).child(String(n))));
  }

  // A filter row: a one-word label, then its chips.
  chips(t, name, chips, pb) {
    return h_flex().px(12).pb(pb).gap(5).items_center()
      .child(div().w(46).flex_none().font_family(LABEL_FONT()).font_weight(600).text_size(9.5).text_color(t.dim).child(name.toUpperCase()))
      .children(chips);
  }

  // The same, for a row that can be long (one chip per engineer): the chips wrap under the label.
  wrapChips(t, name, chips, pb) {
    return h_flex().px(12).pb(pb).gap(5).items_start()
      .child(div().w(46).h(20).flex().items_center().flex_none().font_family(LABEL_FONT()).font_weight(600).text_size(9.5).text_color(t.dim).child(name.toUpperCase()))
      .child(h_flex().flex_1().min_w(0).gap(5).flex_wrap().children(chips));
  }

  row(t, x) {
    const place = this.data?.sprints ? placeOf(x) : null;
    const color = x.group === "done" ? t.done : x.group === "progress" ? t.working : t.accent;
    const busy = this.starting === x.key, picked = shared("helm.jira.issue")?.key === x.key;
    return v_flex().id(`j-${x.key}`).px(12).py(6).gap(3).flex_none().bg(picked ? t.raised : "#00000000").hover((s) => s.bg(t.hover)).cursor_pointer()
      .tooltip("Show it in the brief below")
      .on_click(() => this.select(x))
      .child(h_flex().gap(8).items_center().min_w(0)
        .child(div().size(6).rounded(3).flex_none().border(1).border_color(color).bg(x.group === "todo" ? "#00000000" : color))
        .child(div().flex_none().font_family(MONO).text_size(11.5).text_color(t.accent).child(x.key))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(x.group === "done" ? t.muted : t.foreground).child(x.title))
        // Like beads epics: something to plan, not to start an agent on.
        .when(x.group !== "done" && !/epic/i.test(x.type ?? ""), (el) => el.child(div().id(`js-${x.key}`).size(22).rounded(4).flex().items_center().justify_center().flex_none()
          .font_family(MONO).text_size(13).text_color(busy ? t.accent : t.dim).hover((s) => s.bg(t.raised).text_color(t.accent))
          .tooltip("Make it a bead and start an agent")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); this.start(x, cx); })
          .child(busy ? GLYPH.refresh : GLYPH.engage))))
      .child(h_flex().pl(14).gap(6).items_center().min_w(0)
        .child(div().flex_none().font_family(MONO).text_size(10.5).text_color(color).child(x.status.toUpperCase()))
        .child(div().min_w(0).truncate().font_family(MONO).text_size(10.5).text_color(t.dim)
          .child([x.type, x.priority, x.assignee, ago(x.updated)].filter(Boolean).join(" · ")))
        // Sprint (named) or backlog, on sites with sprints; finished issues carry neither.
        .when(Boolean(place), (el) => el.child(div().flex_none().ml_auto().font_family(MONO).text_size(10.5)
          .text_color(place === "sprint" ? t.accent : t.dim)
          .child(place === "sprint" ? x.sprint.name : "BACKLOG"))));
  }

  setup() {
    const { cwd, on } = location();
    openOverlay({ mod: "helm-bridge", kind: "dialog", width: 560, height: 680, props: { view: "jirasetup", cwd, on } });
  }

  // The new-ticket dialog (jiracreate.js), for the connection this folder uses.
  create() {
    const { cwd, on } = location();
    openOverlay({ mod: "helm-bridge", kind: "dialog", width: 600, height: 700, props: { view: "jiracreate", cwd, on } });
  }

  message(t, d) {
    return v_flex().p(16).gap(8)
      .child(label(d.error, t.blocked, 11))
      .when(Boolean(d.hint), (el) => el.child(div().text_size(12).text_color(t.muted).child(d.hint)))
      .when(Boolean(d.detail), (el) => el.child(div().font_family(MONO).text_size(11).text_color(t.dim).child(d.detail)))
      .when(Boolean(d.setup), (el) => el.child(h_flex().pt(4).child(div().id("j-setup-go").px(12).h(28).rounded(4).flex().items_center()
        .border_1().border_color(t.accent).bg(t.accent).hover((s) => s.opacity(0.85))
        .font_family(LABEL_FONT()).font_weight(600).text_size(10.5).text_color(t.accent_foreground)
        .on_click(() => this.setup()).child(d.setup.toUpperCase()))));
  }

  render(cx) {
    const t = theme();
    const loc = location(), key = JSON.stringify(loc);
    // A new folder, or setup saved: load again.
    const changed = shared("helm.jira.changed") ?? 0;
    if (key !== this.key) {
      // The brief's pick belongs to the folder it was made in.
      const sel = shared("helm.jira.issue");
      if (sel && this.key !== null && (sel.cwd !== loc.cwd || (sel.on ?? null) !== (loc.on ?? null))) cx.spawn(async () => setShared("helm.jira.issue", null));
      this.key = key; this.changed = changed; this.data = null; this.refresh(cx);
    }
    else if (changed !== this.changed) { this.changed = changed; this.refresh(cx); }
    const d = this.data, scope = d?.scope;
    const text = (this.search?.value() ?? "").trim().toLowerCase();
    // Finished issues are listed only while they are in a current sprint: outside one they are old
    // news (and often someone who left). The DONE chip still lists every finished issue.
    const everything = d?.issues ?? [];
    const all = everything.filter(listed);
    const pool = this.group === "done" ? everything : all;
    const textOk = (x) => !text || x.key.toLowerCase().includes(text) || x.title.toLowerCase().includes(text);
    const matching = pool.filter(textOk);
    const sprints = d?.sprints === true;
    // The engineers on this list (not everyone in Jira), busiest first; the row shows with two or more.
    const tally = new Map();
    for (const x of pool) tally.set(x.assignee ?? NOBODY, (tally.get(x.assignee ?? NOBODY) ?? 0) + 1);
    const people = [...tally.keys()].filter((n) => n !== NOBODY).sort((a, b) => tally.get(b) - tally.get(a) || a.localeCompare(b));
    const whoRow = people.length + (tally.has(NOBODY) ? 1 : 0) >= 2;
    // A choice that left the list (a refresh, a new search) shows everyone again.
    const who = whoRow && (this.who === null || tally.has(this.who)) ? this.who : null;
    const byWho = who === null ? matching : matching.filter((x) => (x.assignee ?? NOBODY) === who);
    const placed = sprints && this.place !== "any" ? byWho.filter((x) => placeOf(x) === this.place) : byWho;
    // Finished issues the default list leaves out, counted on the DONE chip all the same.
    const hiddenDone = this.group === "done" ? 0 : everything.filter((x) => !listed(x) && textOk(x)
      && (who === null || (x.assignee ?? NOBODY) === who) && (!sprints || this.place === "any")).length;
    const shown = this.group === "all" ? placed : placed.filter((x) => x.group === this.group);
    // Which applies here: this repo's own choice, or the default every other space uses.
    const where = scope?.source === "repo" ? `${scope.label} · this repo` : scope?.source === "default" ? `${scope.label} · default` : "";

    const header = v_flex().flex_none()
      .child(h_flex().h(38).px(12).gap(8).items_center()
        .child(div().font_family(MONO).text_size(13).text_color(t.muted).child(JIRA_GLYPH))
        .child(label("Jira", t.muted, 11))
        .child(div().flex_1().min_w(0).truncate().font_family(MONO).text_size(10.5).text_color(t.dim).child(where))
        .child(div().font_family(MONO).text_size(20).text_color(t.accent).child(`${String(all.length).padStart(2, "0")}${d?.more ? "+" : ""}`))
        .when(Boolean(scope?.connection), (el) => el.child(div().id("j-new").size(22).rounded(4).flex().items_center().justify_center()
          .font_family(MONO).text_size(15).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.accent))
          .tooltip("New Jira ticket").on_click(() => this.create()).child(GLYPH.plus)))
        .child(div().id("j-gear").size(22).rounded(4).flex().items_center().justify_center()
          .font_family(MONO).text_size(13).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Jira setup for this repo").on_click(() => this.setup()).child(GEAR))
        .child(div().id("j-refresh").size(22).rounded(4).flex().items_center().justify_center()
          .font_family(MONO).text_size(13).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.refresh(cx)).child(GLYPH.refresh)))
      .when(Boolean(d?.issues), (el) => el
        .child(h_flex().px(12).pb(6).child(Input.new(this.search).h(26).px(8).rounded(4).border_1().border_color(t.border)
          .bg(t.background).text_size(12).text_color(t.foreground)))
        .when(Boolean(d?.widen), (el2) => el2.child(h_flex().px(12).pb(6).gap(8).items_center().min_w(0)
          .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim)
            .child(d.widen === "on" ? "This repo's query limits by assignee; unassigned issues of its project are loaded too."
              : "This repo's query limits by assignee, so unassigned issues aren't loaded."))
          .child(this.chip(t, "jw-widen", d.widen === "on" ? "Unassigned loaded" : "Load unassigned", null, d.widen === "on", (_e, cx) => {
            if (d.widen === "on") this.widened.delete(scope.jql); else this.widened.add(scope.jql);
            this.who = null; this.refresh(cx);
          }))))
        .when(whoRow, (el2) => el2.child(this.wrapChips(t, "Who", [
          this.chip(t, "jw-all", "Everyone", matching.length, who === null, (_e, cx) => { this.who = null; cx.notify(); }),
          ...people.map((n) => this.chip(t, `jw-${n}`, n, matching.filter((x) => x.assignee === n).length, who === n,
            (_e, cx) => { this.who = n; cx.notify(); })),
          ...(tally.has(NOBODY) ? [this.chip(t, "jw-none", "Unassigned", matching.filter((x) => !x.assignee).length, who === NOBODY,
            (_e, cx) => { this.who = NOBODY; cx.notify(); })] : []),
        ], 6)))
        .when(sprints, (el2) => el2.child(this.chips(t, "Where", PLACES.map(([p, name]) =>
          this.chip(t, `jp-${p}`, name, p === "any" ? byWho.filter(listed).length : byWho.filter((x) => placeOf(x) === p).length, this.place === p,
            (_e, cx) => { this.place = p; cx.notify(); })), 6)))
        .child(this.chips(t, "Status", GROUPS.map(([g, name]) =>
          this.chip(t, `jg-${g}`, name, g === "all" ? placed.filter(listed).length : placed.filter((x) => x.group === g).length + (g === "done" ? hiddenDone : 0), this.group === g,
            (_e, cx) => { this.group = g; cx.notify(); })), 8)))
      .child(div().relative().h(3).w_full().flex_none().overflow_hidden()
        .child(div().absolute().bottom(0).left(0).right(0).h(1).bg(t.border))
        .when(this.loading, (el) => el.child(div().absolute().top(0).h(3).w(48).rounded(2).bg(t.accent)
          .loop("left", { from: -48, to: 320, period: 1400 }))));

    let body;
    if (!d) body = v_flex();
    else if (d.error) body = this.message(t, d);
    else if (!shown.length) body = v_flex().p(16).gap(6)
      .child(label(everything.length ? "Nothing matches" : "No issues", t.dim, 11))
      .child(div().text_size(12).text_color(t.muted).child(all.length ? "No issue here matches the search and status."
        : everything.length ? "Every issue here is finished and in no sprint. The DONE filter lists them." : `Nothing in Jira for ${scope.jql}`));
    else body = v_flex().pb(10).children(shown.map((x) => this.row(t, x)))
      .when(Boolean(d.more), (el) => el.child(div().px(12).py(8).text_size(11.5).text_color(t.dim)
        .child(`Showing the ${MAX_ISSUES} most recently updated.`)));

    return v_flex().size_full().min_h(0).bg(t.chrome).font_family(LABEL_FONT())
      .child(header)
      .child(v_flex().id("j-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(body));
  }
}
