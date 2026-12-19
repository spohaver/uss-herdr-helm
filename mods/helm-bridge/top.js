import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, agents, theme, run, window, checking, settings, openOverlay, shared, layoutOptions, nextCommand, notify } from "herdr";
import { LABEL_FONT, MONO, GLYPH, label, queueHere, location } from "./common.js";
import { Watcher } from "./watcher.js";
import { lanesFor, lanesNote, forget, LANES_MS } from "./sprint.js";
import { answer } from "./liaison.js";
import { captains, captainState, captainNeeds } from "./captains.js";
import { mainCheckout } from "./worktree.js";
import { Requests, sendEngage } from "./remote.js";

const pad = (n) => String(n).padStart(2, "0");
// The sweep: segments of the accent at rising then falling strength.
const TAIL = ["14", "26", "40", "5c", "80", "a8", "d0", "ff", "ff", "d0", "a8", "80", "5c", "40", "26", "14"];
const COMET = 256;
// Where the bar's content starts on macOS: the traffic lights end near x=68; leave a gap.
const LIGHTS_CLEAR = 84;
const comet = (accent) => h_flex().absolute().top(0).h(3).w(COMET)
  .children(TAIL.map((a) => div().h_full().flex_1().bg(`${accent.slice(0, 7)}${a}`)));

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export class Top {
  constructor(view) { this.view = view; this.now = new Date(); this.watcher = new Watcher(); this.requests = new Requests(); }

  init(cx) {
    if (checking()) return;
    this.watcher.init(cx);
    // A Captain on a machine with only Herdr core leaves its engage requests in a folder there.
    this.requests.init(cx);
    // The Captain engages beads with `herdr-app do helm-bridge.engage:<bead>:<machine>:<folder>`
    // (machine empty for this computer). A command carries no arguments, so they ride in its name.
    // Commands reach only the views on screen and this is the one that always is, so it passes
    // the request on to the queue (shared helm.captain), which does what its ▶ does.
    cx.spawn(async () => {
      for (;;) {
        const c = String(await nextCommand());
        // `helm-bridge.ask:<file>`: a Jira or host request (ask.sh, liaison.js). Each runs on
        // its own, so a slow one holds nothing up.
        if (c.startsWith("ask:")) {
          cx.spawn(async () => answer(c.slice(4)).catch((e) => notify({ title: "Captain request", body: String(e?.message ?? e), level: "error" })));
          continue;
        }
        if (!c.startsWith("engage:")) continue;
        const [id, on, ...rest] = c.slice(7).split(":"), cwd = rest.join(":");
        if (!id || !cwd) { notify({ title: "Captain engage", body: `Expected engage:<bead>:<machine>:<folder>, got "${c}".`, level: "error" }); continue; }
        sendEngage({ id, on, cwd });
      }
    });
    // Jira lanes: the focused folder's, every LANES_MS while the window is visible.
    cx.timer.every(LANES_MS, (cx) => {
      if (window()?.visible === false) return;
      this.loadLanes(cx);
    });
    // The clock shows minutes: tick on the minute, not faster.
    cx.timer.every(15000, (cx) => {
      const now = new Date();
      if (now.getMinutes() !== this.now.getMinutes()) { this.now = now; cx.notify(); }
    });
  }

  // From render: a new folder, or changed Jira settings, loads at once.
  followLanes(cx) {
    if (layoutOptions()?.source_jira === false) { this.lanes = null; this.lanesKey = null; return; }
    const changed = shared("helm.jira.changed") ?? 0;
    const key = JSON.stringify([location(), changed]);
    if (key === this.lanesKey) return;
    if (this.lanesKey && changed !== this.jiraChanged) forget();
    this.lanesKey = key; this.jiraChanged = changed;
    this.loadLanes(cx);
  }

  loadLanes(cx) {
    if (checking() || !this.lanesKey) return;
    const key = this.lanesKey, loc = location();
    cx.spawn(async (cx) => {
      const lanes = await lanesFor(loc);
      if (key !== this.lanesKey) return;
      if (JSON.stringify(lanes) === JSON.stringify(this.lanes)) return;
      this.lanes = lanes;
      cx.notify();
    });
  }

  // The Jira lanes: what they count (sprint or board) over its name, then one readout per
  // board column. Anything else is a short state. Clicking opens the overview.
  lanesGroup(t) {
    const l = this.lanes;
    if (!l || l.state === "off") return null;
    const open = () => openOverlay({ mod: "helm-bridge", kind: "popup", width: 620, height: 420, props: { view: "overview" } });
    const note = lanesNote(l);
    const what = l.state === "ok" ? (l.what ?? (l.sprint ? "Sprint" : `${l.project} board`)) : "Jira";
    const name = l.state === "ok" ? (l.name ?? l.sprint ?? "Mine") : note.text;
    const head = v_flex().justify_center().px(8).max_w(150).flex_none()
      .child(label(what, t.dim, 8.5))
      .child(div().truncate().font_family(LABEL_FONT()).text_size(12).line_height("19px")
        .text_color(note?.warn ? t.blocked : l.state === "ok" ? t.muted : t.dim).child(name));
    const last = (l.lanes?.length ?? 0) - 1;
    return h_flex().id("r-jira").h_full().gap(0).items_center().rounded(4).flex_none()
      .hover((s) => s.bg(t.hover)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(open)
      .tooltip(note?.tip ?? (l.kind === "query" ? `${l.name}: ${l.more ? "at least " : ""}${l.total} issues by status. Click for every space.` : `${l.sprint ? `${l.sprint} on ${l.board}` : l.board}: your issues per column${l.more ? `, counting only the first ${l.total}` : ""}. Click for every space.`))
      .child(head)
      .children((l.lanes ?? []).map((x, i) => v_flex().px(7).gap(0).justify_center().h_full().max_w(90)
        .child(div().truncate().child(label(x.name, t.dim, 8.5)))
        .child(div().font_family(MONO).text_size(17).line_height("19px")
          .text_color(x.count ? (i === last ? t.done : t.foreground) : t.dim).child(pad(x.count)))));
  }

  readout(t, id, name, value, color, onClick) {
    return v_flex().id(id).px(10).gap(0).justify_center().h_full().rounded(4)
      .when(Boolean(onClick), (el) => el.hover((s) => s.bg(t.hover))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(onClick))
      .child(label(name, t.dim, 8.5))
      .child(div().font_family(MONO).text_size(17).line_height("19px").text_color(color).child(pad(value)));
  }

  // From render: the shown folder's main checkout, which says whose repo a Captain is.
  followRepo(cx) {
    const loc = location(), key = JSON.stringify(loc);
    if (checking() || key === this.repoKey) return;
    this.repoKey = key;
    cx.spawn(async (cx) => {
      const main = loc.cwd ? await mainCheckout(loc.cwd, loc.on).catch(() => null) : null;
      if (key !== this.repoKey) return;
      this.repo = { main, on: loc.on };
      cx.notify();
    });
  }

  // CAPTAIN: this repo's (working, needs you: blocked or done unseen, or idle; else none),
  // flashing with +N while other repos' Captains need the person. A click lists them all.
  captainGroup(t, cx) {
    if (layoutOptions()?.captain !== true) return null;
    this.followRepo(cx);
    if (!this.repo) return null;
    const { main, on } = this.repo;
    const { mine, others } = captains(main, on);
    if (!mine.length && !others.length) return null;
    const state = mine.length ? captainState(mine[0].agent) : "none";
    const waiting = others.filter((c) => captainNeeds(c.agent)).length;
    const open = () => openOverlay({ mod: "helm-bridge", kind: "popup", width: 400, height: 300, props: { view: "captains", main, on } });
    return v_flex().id("r-captain").px(10).gap(0).justify_center().h_full().rounded(4).flex_none()
      .hover((s) => s.bg(t.hover)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(open)
      .tooltip(`${waiting ? "Another repo's Captain needs you" : "This repo's Captain"}. Click for every Captain.`)
      .child(label("Captain", t.dim, 8.5))
      .child(h_flex().gap(6).font_family(MONO).text_size(13).line_height("19px")
        .child(div().text_color(state === "needs you" ? t.blocked : state === "working" ? t.working : t.dim).child(state))
        .when(waiting > 0, (el) => el.child(div().text_color(t.blocked).child(`+${waiting}`))))
      .when(waiting > 0, (el) => el.loop("opacity", { from: 0.2, to: 1, period: 900 }));
  }

  render(cx) {
    const t = theme(), w = window();
    const space = spaces().find((s) => s.active);
    // The bead counts belong to the folder the queue last loaded; until it catches up with
    // a moved one (or when it has never run), they read "--" rather than the old folder's.
    const q = queueHere();
    const list = agents();
    const working = list.filter((a) => a.status === "working").length;
    const needs = list.filter((a) => a.status === "blocked" || a.status === "done");
    // Beads labeled "human" wait on the person too, and so does what the watcher saw
    // (merged, checks failed, closed by agents) until they open the list.
    this.watcher.follow(cx);
    this.followLanes(cx);
    const lanes = this.lanesGroup(t);
    const humans = q?.human ?? [];
    const alerts = this.watcher.alerts();
    const needCount = needs.length + humans.length + alerts.length;
    const goNeeds = () => {
      openOverlay({ mod: "helm-bridge", kind: "popup", width: 400, height: 420, props: { view: "needs", alerts, note: this.watcher.note() } });
      this.watcher.acknowledge(alerts);
    };
    const stop = (_e, cx) => cx.stop_propagation();
    const captain = this.captainGroup(t, cx);
    const winButton = (id, glyph, action, danger) => div().id(id).size(26).rounded(4).flex().items_center().justify_center()
      .font_family(MONO).text_size(14).text_color(t.dim)
      .hover((s) => s.bg(danger ? t.blocked : t.hover).text_color(danger ? t.accent_foreground : t.foreground))
      .on_mouse_down("left", stop).on_click(() => run(action)).child(glyph);
    const sep = () => div().w(1).h(22).bg(t.border).mx(6);

    // macOS draws its traffic lights over the bar's left end (layout "traffic_lights": [16, 22],
    // three 12 px buttons about 20 px apart): start the wordmark past them. Fullscreen hides them.
    const leftPad = w?.platform === "macos" && !w.fullscreen ? LIGHTS_CLEAR : 14;
    const travel = Math.max(600, this.width ?? 1800);
    return v_flex().id("helm-top-root").size_full().bg(t.chrome)
      .on_size_change((size, cx) => {
        const w = Math.round(size.width / (settings().zoom ?? 1));
        if (w !== this.width) { this.width = w; cx.notify(); }
      })
      .child(h_flex().flex_1().min_h(0).pl(leftPad).pr(14).gap(4).items_center()
        // Wordmark
        .child(h_flex().gap(7).items_baseline().flex_none()
          .child(div().font_family(LABEL_FONT()).font_weight(600).text_size(14).text_color(t.foreground).child("USS HERDR"))
          .child(div().font_family(LABEL_FONT()).font_weight(500).text_size(11).text_color(t.accent).child("HELM")))
        .child(sep())
        .child(v_flex().justify_center().min_w(0).max_w(260)
          .child(label("Space", t.dim, 8.5))
          .child(h_flex().gap(6).items_center().min_w(0)
            .child(div().truncate().font_family(LABEL_FONT()).text_size(13).text_color(t.foreground).child(space?.name ?? "—"))
            .when(Boolean(space?.branch), (el) => el.child(div().truncate().font_family(MONO).text_size(11.5).text_color(t.dim)
              .child(`${GLYPH.branch} ${space.branch}`)))))
        .child(div().flex_1())
        // Jira lanes for this space, then the overview of every space on click
        .when(Boolean(lanes), (el) => el.child(lanes).child(sep()))
        // Bead readouts (a funnel when the queue's filter narrows them)
        .when(Boolean(q?.filtered), (el) => el.child(div().id("r-filtered").flex_none().font_family(MONO).text_size(13).text_color(t.accent)
          .tooltip("Counts follow the queue's filter").child(GLYPH.filter)))
        .child(this.readout(t, "r-ready", "Ready", q ? q.ready : "--", q ? t.accent : t.dim))
        .child(this.readout(t, "r-flight", "In flight", q ? q.active : "--", q ? t.foreground : t.dim))
        .child(this.readout(t, "r-blocked", "Blocked", q ? q.blocked : "--", (q?.blocked ?? 0) > 0 ? t.blocked : t.dim))
        .child(sep())
        // Agent readouts
        .child(this.readout(t, "r-working", "Working", working, working ? t.working : t.dim))
        .child(this.readout(t, "r-needs", "Needs you", needCount, needCount ? t.blocked : t.dim, goNeeds)
          .when(needCount > 0, (el) => el.loop("opacity", { from: 0.55, to: 1, period: 1400 }))
          // Why the count may be short: gh or glab failed.
          .when(Boolean(this.watcher.note()), (el) => el.tooltip(this.watcher.note())))
        .when(Boolean(captain), (el) => el.child(captain))
        .child(sep())
        .child(v_flex().justify_center().px(6).flex_none()
          .child(label(`${DAYS[this.now.getDay()]} ${MONTHS[this.now.getMonth()]} ${pad(this.now.getDate())}`, t.dim, 8.5))
          .child(div().font_family(MONO).text_size(17).line_height("19px").text_color(t.muted)
            .child(`${pad(this.now.getHours())}:${pad(this.now.getMinutes())}`)))
        .when(Boolean(w?.buttons), (el) => el.child(sep())
          .child(winButton("w-min", GLYPH.winMin, "window.minimize"))
          .child(winButton("w-max", GLYPH.winMax, "window.maximize"))
          .child(winButton("w-close", GLYPH.winClose, "window.close", true))))
      // Hairline: a 3px sweep runs along it while any agent works.
      .child(div().relative().h(3).w_full().flex_none().overflow_hidden()
        .child(div().absolute().bottom(0).left(0).right(0).h(1).bg(t.border))
        // A comet: bright core, fading tails. About 300 px/s, so each frame moves a few px.
        .when(working > 0, (el) => el.child(comet(t.accent)
          .loop("left", { from: -COMET, to: travel, period: Math.round(travel * 7), easing: "ease-in-out" }))));
  }
}
