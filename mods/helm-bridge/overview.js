import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, props, spaces, run, closeOverlay, checking } from "herdr";
import { LABEL_FONT, MONO, GLYPH, label, bd, spaceLocation } from "./common.js";
import { lanesFor, lanesNote } from "./sprint.js";

// The top bar's overview, a popup from its Jira lanes: one row per space with its beads
// (ready, in flight, blocked, counted as the queue counts them) and its Jira lanes.
// Clicking a row goes to that space. props: { view: "overview", overlay }.

const isHuman = (b) => (b.labels ?? []).includes("human");
const isEpic = (b) => b.issue_type === "epic";
const pad = (n) => String(n).padStart(2, "0");

async function beadCounts(loc) {
  const [ready, active, blocked, deferred] = await Promise.all([
    bd(["ready", "--brief", "--limit", "0"], loc),
    bd(["list", "--status", "in_progress", "--brief", "--limit", "0"], loc),
    bd(["blocked"], loc),
    bd(["list", "--status", "deferred", "--brief", "--limit", "0"], loc).catch(() => []),
  ]);
  const activeIds = new Set((active ?? []).map((b) => b.id));
  const asideIds = new Set((deferred ?? []).map((b) => b.id));
  return {
    ready: (ready ?? []).filter((b) => !activeIds.has(b.id) && !isEpic(b) && !isHuman(b)).length,
    active: (active ?? []).filter((b) => !isEpic(b)).length,
    blocked: (blocked ?? []).filter((b) => !activeIds.has(b.id) && !asideIds.has(b.id)).length,
  };
}

export class Overview {
  constructor(view) { this.view = view; this.rows = new Map(); }

  init(cx) {
    if (checking()) return;
    for (const s of spaces()) {
      const loc = spaceLocation(s);
      this.rows.set(s.id, { beads: null, lanes: null });
      cx.spawn(async (cx) => {
        const beads = await beadCounts(loc).catch(() => ({ none: true }));
        this.rows.set(s.id, { ...this.rows.get(s.id), beads });
        cx.notify();
      });
      cx.spawn(async (cx) => {
        const lanes = await lanesFor(loc);
        this.rows.set(s.id, { ...this.rows.get(s.id), lanes });
        cx.notify();
      });
    }
  }

  close() { closeOverlay(props().overlay); }

  count(t, n, color) {
    return div().w(52).flex_none().font_family(MONO).text_size(15).text_color(n ? color : t.dim).child(pad(n));
  }

  lanes(t, l) {
    if (!l) return div().font_family(MONO).text_size(11).text_color(t.dim).child("…");
    if (l.state === "off") return div();
    const note = lanesNote(l);
    if (note) return div().truncate().text_size(11.5).text_color(note.warn ? t.blocked : t.dim).child(note.text);
    const last = l.lanes.length - 1;
    return h_flex().gap(10).min_w(0).overflow_hidden()
      .children(l.lanes.map((x, i) => h_flex().gap(4).flex_none().items_baseline()
        .child(div().max_w(80).truncate().text_size(9.5).text_color(t.dim).child(x.name.toUpperCase()))
        .child(div().font_family(MONO).text_size(13).text_color(x.count ? (i === last ? t.done : t.foreground) : t.dim).child(String(x.count)))));
  }

  render() {
    const t = theme();
    const head = h_flex().px(12).py(6).gap(0).items_center().border_b_1().border_color(t.border)
      .child(div().w(150).flex_none().child(label("Space", t.dim, 9)))
      .child(div().w(52).flex_none().child(label("Ready", t.dim, 9)))
      .child(div().w(52).flex_none().child(label("Flight", t.dim, 9)))
      .child(div().w(52).flex_none().child(label("Blocked", t.dim, 9)))
      .child(div().flex_1().child(label("Jira · mine", t.dim, 9)));
    const list = v_flex().pb(6);
    for (const s of spaces()) {
      const r = this.rows.get(s.id) ?? {};
      const b = r.beads;
      list.child(h_flex().id(`ov-${s.id}`).px(12).py(7).gap(0).items_center().min_w(0).cursor_pointer()
        .when(Boolean(s.active), (el) => el.bg(t.raised))
        .hover((st) => st.bg(t.hover))
        .on_click(() => { run("space.select", { id: s.id }); this.close(); })
        .child(v_flex().w(150).flex_none().min_w(0).pr(8)
          .child(div().truncate().text_size(12.5).text_color(t.foreground).child(s.name))
          .when(Boolean(s.branch), (el) => el.child(div().truncate().font_family(MONO).text_size(10.5).text_color(t.dim).child(`${GLYPH.branch} ${s.branch}`))))
        .child(b?.none
          ? div().w(156).flex_none().text_size(11).text_color(t.dim).child("No beads")
          : h_flex().flex_none()
            .child(this.count(t, b?.ready ?? 0, t.accent))
            .child(this.count(t, b?.active ?? 0, t.foreground))
            .child(this.count(t, b?.blocked ?? 0, t.blocked)))
        .child(div().flex_1().min_w(0).child(this.lanes(t, r.lanes))));
    }
    return v_flex().size_full().min_h(0).bg(t.chrome).font_family(LABEL_FONT())
      .child(h_flex().h(34).px(12).gap(8).items_center().flex_none().border_b_1().border_color(t.border)
        .child(label("Overview", t.muted, 11))
        .child(div().flex_1())
        .child(div().id("ov-close").size(22).rounded(4).flex().items_center().justify_center()
          .font_family(MONO).text_size(13).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => this.close()).child(GLYPH.close)))
      .child(head)
      .child(v_flex().id("ov-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(list));
  }
}
