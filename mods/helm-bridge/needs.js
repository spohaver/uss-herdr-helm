import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, props, agents, run, setShared, closeOverlay } from "herdr";
import { LABEL_FONT, MONO, GLYPH, label, queue, openLink } from "./common.js";

// The Needs you list, a popup under the top bar's readout: agents waiting on the person,
// beads labeled human, then what happened since they last looked (props.alerts, which
// opening this list cleared from the count), and why PR/MR alerts are missing (props.note).
// props: { view: "needs", alerts, note, overlay }.

const ago = (ms) => {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
};

const KIND = {
  merged: { glyph: GLYPH.merge, what: "Merged", tone: "done" },
  failed: { glyph: GLYPH.alert, what: "Checks failed", tone: "blocked" },
  closed: { glyph: GLYPH.check, what: "Closed by an agent", tone: "muted" },
};

export class Needs {
  constructor(view) { this.view = view; }
  init() {}

  close() { closeOverlay(props().overlay); }

  section(t, name, n) {
    return h_flex().px(12).pt(10).pb(4).gap(6).items_center()
      .child(label(name, t.dim, 9.5))
      .child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child(String(n)));
  }

  row(t, id, glyph, color, head, title, meta, onClick) {
    return h_flex().id(id).px(12).py(5).gap(8).items_center().min_w(0).cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { onClick(cx); this.close(); })
      .child(div().w(14).flex_none().font_family(MONO).text_size(12).text_color(color).child(glyph))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().gap(6).min_w(0)
          .child(div().flex_none().font_family(MONO).text_size(11).text_color(t.dim).child(head))
          .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(title)))
        .child(div().truncate().font_family(MONO).text_size(10.5).text_color(t.dim).child(meta)));
  }

  render() {
    const t = theme(), p = props(), q = queue();
    const waiting = agents().filter((a) => a.status === "blocked" || a.status === "done");
    const humans = q?.human ?? [];
    const alerts = p.alerts ?? [];
    const pick = (id) => {
      setShared("helm.bead", { id, cwd: q?.cwd, on: q?.on ?? null, at: Date.now() });
      run("layout.select", { stack: "helm-work", child: "beads" });
    };

    const list = v_flex().pb(8);
    if (waiting.length) {
      list.child(this.section(t, "Agents", waiting.length));
      for (const a of waiting) list.child(this.row(t, `n-a-${a.address}`, a.status === "blocked" ? GLYPH.blocked : GLYPH.check,
        a.status === "blocked" ? t.blocked : t.done, a.space_name, a.tab_name || a.title || a.app || "Agent",
        a.status === "blocked" ? "Waiting for you" : "Finished", () => run("agent.focus", { terminal: a.address })));
    }
    if (humans.length) {
      list.child(this.section(t, "Needs a person", humans.length));
      for (const id of humans) list.child(this.row(t, `n-h-${id}`, GLYPH.person, t.blocked, id, q?.titles?.[id] ?? id,
        "Labeled human: respond or dismiss in the brief", () => pick(id)));
    }
    if (alerts.length) {
      list.child(this.section(t, "Since you last looked", alerts.length));
      for (const a of alerts) {
        const k = KIND[a.kind];
        list.child(this.row(t, `n-x-${a.key}`, k.glyph, t[k.tone], a.n ?? a.id, a.title,
          `${k.what}${a.n ? ` · ${a.id}` : ""} · ${ago(a.at)}`, () => (a.url ? openLink(a.url) : pick(a.id))));
      }
    }
    if (p.note) list.child(h_flex().id("n-note").px(12).pt(10).gap(8).items_center().min_w(0)
      .child(div().w(14).flex_none().font_family(MONO).text_size(12).text_color(t.blocked).child(GLYPH.alert))
      .child(div().flex_1().min_w(0).text_size(11.5).text_color(t.muted).child(p.note)));
    if (!waiting.length && !humans.length && !alerts.length) list.child(v_flex().p(14).gap(4)
      .child(label("All clear", t.dim, 10.5))
      .child(div().text_size(12).text_color(t.muted).child("Nothing is waiting on you.")));

    return v_flex().size_full().min_h(0).bg(t.chrome).font_family(LABEL_FONT())
      .child(h_flex().h(34).px(12).gap(8).items_center().flex_none().border_b_1().border_color(t.border)
        .child(label("Needs you", t.muted, 11))
        .child(div().flex_1())
        .child(div().id("n-close").size(22).rounded(4).flex().items_center().justify_center()
          .font_family(MONO).text_size(13).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => this.close()).child(GLYPH.close)))
      .child(v_flex().id("n-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(list));
  }
}
