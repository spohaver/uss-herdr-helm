import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, panes, theme, run, openOverlay } from "herdr";
import { MONO, GLYPH, PLAN_SUFFIX, queue, beadForTab } from "./common.js";

// A tab's name: a bead's id and title, the name someone gave it, else its program.
function name(tab) {
  const bead = beadForTab(tab);
  // An epic's planning tab ("<id>-plan") says so, so it isn't taken for a worker.
  if (bead) return { id: bead, text: `${tab.name.endsWith(PLAN_SUFFIX) ? "Plan · " : ""}${queue()?.titles?.[bead] ?? ""}` };
  if (tab.named) return { id: null, text: tab.name };
  const lead = panes().find((p) => p.tab === tab.id && p.program?.agent) ?? panes().find((p) => p.tab === tab.id);
  return { id: null, text: lead?.program?.name ?? "Terminal" };
}

export class Tabs {
  constructor(view) { this.view = view; }
  init() {}

  render() {
    const t = theme();
    const space = spaces().find((s) => s.active);
    const stop = (_e, cx) => cx.stop_propagation();
    const item = (tab) => {
      const n = name(tab), on = tab.active;
      const status = tab.status;
      return h_flex().id(`tab-${tab.id}`).h_full().px(12).gap(7).items_center().flex_none().max_w(300)
        .border_b(2).border_color(on ? t.accent : "#00000000")
        .bg(on ? t.raised : "#00000000").hover((s) => s.bg(t.hover))
        .on_mouse_down("left", (e) => { if (e.click_count === 2) run("tab.rename", { id: tab.id }); })
        .on_click(() => run("tab.select", { id: tab.id }))
        .on_mouse_down("middle", () => run("tab.close", { id: tab.id }))
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: tab.id, space: space.id } } }); })
        .when(Boolean(status), (el) => el.child(div().size(6).rounded(3).flex_none().bg(t[status] ?? t.idle)
          .when(status === "working", (d) => d.loop("opacity", { from: 0.3, to: 1, period: 1100 }))))
        .when(Boolean(n.id), (el) => el.child(div().flex_none().font_family(MONO).text_size(11.5).text_color(on ? t.accent : t.dim).child(n.id)))
        .child(div().min_w(0).truncate().text_size(12.5).text_color(on ? t.foreground : t.muted).child(n.text))
        .when(on, (el) => el.child(div().id(`close-${tab.id}`).flex_none().font_family(MONO).text_size(12).text_color(t.dim)
          .hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: tab.id }); }).child(GLYPH.close)));
    };
    return h_flex().size_full().min_w(0).bg(t.chrome).border_b(1).border_color(t.border).items_center()
      .child(h_flex().id("tab-scroll").flex_1().min_w(0).h_full().overflow_x_scrollbar().children((space?.tabs ?? []).map(item)))
      .child(div().id("tab-new").size(26).mx(6).rounded(4).flex().items_center().justify_center().flex_none()
        .font_family(MONO).text_size(14).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_mouse_down("left", stop)
        .on_click(() => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 })).child(GLYPH.plus));
  }
}
