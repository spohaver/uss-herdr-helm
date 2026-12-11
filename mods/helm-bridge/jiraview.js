import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { theme, window, checking, layout, run, shared, setShared, notify, openOverlay } from "herdr";
import { LABEL_FONT, MONO, GLYPH, label, location, openLink, bd, requestRefresh } from "./common.js";
import { find } from "./hosted.js";
import { readSettings, rootsOf, resolve, search, description, beadType, beadPriority, MAX_ISSUES } from "./jira.js";

// The Jira panel: issues for the focused folder's project (its repo binding), else the
// install's "my work" query. A row opens the issue in the browser; its ▶ makes the issue a
// bead (external ref jira-<KEY>, reused if it already exists) and engages it like the
// queue's ▶.

const POLL_MS = 120000;
const JIRA_GLYPH = "\u{f0303}";
const GEAR = "\u{f0493}";
const GROUPS = [["all", "All"], ["todo", "To do"], ["progress", "In progress"], ["done", "Done"]];

const ago = (ms) => {
  if (!ms) return "";
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h`;
  const d = Math.round(h / 24);
  return d < 60 ? `${d}d` : `${Math.round(d / 30)}mo`;
};

export class JiraView {
  constructor(view) {
    this.view = view;
    this.key = null;
    this.token = 0;
    this.loading = false;
    this.data = null;      // { scope, issues, more } | { scope?, error, hint, detail }
    this.group = "all";
    this.starting = null;  // issue key while its bead is being made
  }

  init(cx) {
    this.search = InputState.new({ placeholder: "Search keys and titles" });
    this.search.on("change", (_e, cx) => cx.notify());
    if (checking()) return;
    cx.timer.every(POLL_MS, (cx) => {
      // Only while this panel is the one shown: each refresh is an API call.
      if (window()?.visible === false || find(layout(), "helm-work")?.active !== "jira") return;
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
      const { value } = await readSettings();
      scope = resolve(value, loc, loc.cwd ? await rootsOf(loc) : []);
      if (scope.none === "noconnection") return { error: "No Jira connection", hint: "There's no Jira site set up in this Herdr yet.", setup: "Set up Jira" };
      if (scope.none) return { error: "Which Jira?", hint: "More than one Jira connection is set up and none is the default.", setup: "Choose for this repo" };
      const { issues, more } = await search(scope.connection, scope.jql);
      return { scope, issues, more };
    } catch (e) {
      return { scope, ...this.explain(e, scope) };
    }
  }

  explain(e, scope) {
    const site = scope?.connection?.site;
    switch (e?.code) {
      case "novars": return { error: e.message, setup: "Open setup", hint: "Export it in ~/.profile, then log out and back in: Herdr started from the desktop menu doesn't read shell rc files (see Watch out in RECIPE.md)." };
      case "auth": return { error: e.message, setup: "Open setup", hint: `Check the email and API token in $${scope.connection.auth?.usernameEnv ?? "?"} and $${scope.connection.auth?.tokenEnv ?? "?"} for ${site}.` };
      case "query": return { error: e.message, detail: e.detail || scope?.jql };
      case "network": return { error: e.message, detail: e.detail };
      case undefined: return { error: "Jira failed", detail: String(e?.message ?? e) };
      default: return { error: e.message, detail: e.detail };
    }
  }

  // ▶: the issue as a bead in this folder's database, then the queue engages it.
  start(issue, cx) {
    if (this.starting) return;
    const loc = location(), scope = this.data?.scope;
    if (!loc.cwd || !scope?.connection) return;
    this.starting = issue.key; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const ref = `jira-${issue.key}`;
        const found = await bd(["list", "--external-ref", ref, "--all", "--limit", "1"], loc);
        let bead = found?.[0];
        if (!bead) {
          const text = await description(scope.connection, issue.key).catch(() => "");
          const body = `From Jira: ${issue.url}${text ? `\n\n${text.slice(0, 8000)}` : ""}`;
          bead = await bd(["create", "--title", `${issue.key}: ${issue.title}`, "-t", beadType(issue.type),
            "-p", String(beadPriority(issue.priority)), "--external-ref", ref, "--description", body], loc);
          notify({ title: `${bead.id} made from ${issue.key}`, level: "success", timeout: 4000 });
        }
        requestRefresh();
        setShared("helm.engage", { id: bead.id, title: bead.title, labels: bead.labels ?? [], at: Date.now() });
        run("layout.select", { stack: "helm-work", child: "beads" });
      } catch (e) {
        const msg = String(e?.message ?? e);
        notify({ title: `Couldn't start ${issue.key}`, level: "error",
          body: /no beads database|not initialized|bd init/i.test(msg) ? `No beads database in ${loc.cwd}. Start one with bd init --shared-server.` : msg });
      } finally {
        this.starting = null;
        cx.notify();
      }
    });
  }

  // --- drawing ----------------------------------------------------------------

  chip(t, id, text, n, on, onClick) {
    return h_flex().id(id).px(7).h(20).gap(5).rounded(3).items_center().flex_none()
      .border_1().border_color(on ? t.accent : t.border).bg(on ? t.raised : "#00000000")
      .hover((s) => s.bg(t.hover)).on_click(onClick)
      .child(div().font_family(LABEL_FONT()).font_weight(600).text_size(9.5).text_color(on ? t.foreground : t.dim).child(text.toUpperCase()))
      .child(div().font_family(MONO).text_size(10).text_color(t.dim).child(String(n)));
  }

  row(t, x) {
    const color = x.group === "done" ? t.done : x.group === "progress" ? t.working : t.accent;
    const busy = this.starting === x.key;
    return v_flex().id(`j-${x.key}`).px(12).py(6).gap(3).flex_none().hover((s) => s.bg(t.hover)).cursor_pointer()
      .on_click(() => openLink(x.url))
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
          .child([x.type, x.priority, x.assignee, ago(x.updated)].filter(Boolean).join(" · "))));
  }

  setup() {
    const { cwd, on } = location();
    openOverlay({ mod: "helm-bridge", kind: "dialog", width: 560, height: 680, props: { view: "jirasetup", cwd, on } });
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
    if (key !== this.key) { this.key = key; this.changed = changed; this.data = null; this.refresh(cx); }
    else if (changed !== this.changed) { this.changed = changed; this.refresh(cx); }
    const d = this.data, scope = d?.scope;
    const text = (this.search?.value() ?? "").trim().toLowerCase();
    const all = d?.issues ?? [];
    const matching = text ? all.filter((x) => x.key.toLowerCase().includes(text) || x.title.toLowerCase().includes(text)) : all;
    const shown = this.group === "all" ? matching : matching.filter((x) => x.group === this.group);
    // Which applies here: this repo's own choice, or the default every other space uses.
    const where = scope?.source === "repo" ? `${scope.label} · this repo` : scope?.source === "default" ? `${scope.label} · default` : "";

    const header = v_flex().flex_none()
      .child(h_flex().h(38).px(12).gap(8).items_center()
        .child(div().font_family(MONO).text_size(13).text_color(t.muted).child(JIRA_GLYPH))
        .child(label("Jira", t.muted, 11))
        .child(div().flex_1().min_w(0).truncate().font_family(MONO).text_size(10.5).text_color(t.dim).child(where))
        .child(div().font_family(MONO).text_size(20).text_color(t.accent).child(`${String(all.length).padStart(2, "0")}${d?.more ? "+" : ""}`))
        .child(div().id("j-gear").size(22).rounded(4).flex().items_center().justify_center()
          .font_family(MONO).text_size(13).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Jira setup for this repo").on_click(() => this.setup()).child(GEAR))
        .child(div().id("j-refresh").size(22).rounded(4).flex().items_center().justify_center()
          .font_family(MONO).text_size(13).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.refresh(cx)).child(GLYPH.refresh)))
      .when(Boolean(d?.issues), (el) => el
        .child(h_flex().px(12).pb(6).child(Input.new(this.search).h(26).px(8).rounded(4).border_1().border_color(t.border)
          .bg(t.background).text_size(12).text_color(t.foreground)))
        .child(h_flex().px(12).pb(8).gap(5).children(GROUPS.map(([g, name]) =>
          this.chip(t, `jg-${g}`, name, g === "all" ? matching.length : matching.filter((x) => x.group === g).length, this.group === g,
            (_e, cx) => { this.group = g; cx.notify(); })))))
      .child(div().relative().h(3).w_full().flex_none().overflow_hidden()
        .child(div().absolute().bottom(0).left(0).right(0).h(1).bg(t.border))
        .when(this.loading, (el) => el.child(div().absolute().top(0).h(3).w(48).rounded(2).bg(t.accent)
          .loop("left", { from: -48, to: 320, period: 1400 }))));

    let body;
    if (!d) body = v_flex();
    else if (d.error) body = this.message(t, d);
    else if (!shown.length) body = v_flex().p(16).gap(6)
      .child(label(all.length ? "Nothing matches" : "No issues", t.dim, 11))
      .child(div().text_size(12).text_color(t.muted).child(all.length ? "No issue here matches the search and status." : `Nothing in Jira for ${scope.jql}`));
    else body = v_flex().pb(10).children(shown.map((x) => this.row(t, x)))
      .when(Boolean(d.more), (el) => el.child(div().px(12).py(8).text_size(11.5).text_color(t.dim)
        .child(`Showing the ${MAX_ISSUES} most recently updated.`)));

    return v_flex().size_full().min_h(0).bg(t.chrome).font_family(LABEL_FONT())
      .child(header)
      .child(v_flex().id("j-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(body));
  }
}
