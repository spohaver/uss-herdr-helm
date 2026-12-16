import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, props, agents, panes, spaces, run } from "herdr";
import { LABEL_FONT, MONO, GLYPH, label } from "./common.js";
import { Needs } from "./needs.js";

export const captainNeeds = (a) => a.status === "blocked" || a.status === "done";
export const captainState = (a) => (captainNeeds(a) ? "needs you" : a.status === "working" ? "working" : "idle");
const rank = (a) => (a.status === "blocked" ? 3 : a.status === "done" ? 2 : a.status === "working" ? 1 : 0);

// Every running Captain (an agent in a tab named "captain"), the one most in need first, split
// into the repo's whose main checkout is `main` on machine `on`, and the others. Its repo is
// where its own terminal is (as for the Captain button); its space's folder when that says none.
export function captains(main, on) {
  const all = agents().filter((a) => a.tab_name === "captain").map((a) => {
    const space = spaces().find((s) => s.id === a.space);
    const dir = panes().find((p) => p.pane === a.pane)?.cwd || space?.folder || null;
    return { agent: a, dir, on: space?.machine ?? null, mine: Boolean(main) && dir === main && (space?.machine ?? null) === (on ?? null) };
  }).sort((x, y) => rank(y.agent) - rank(x.agent));
  return { mine: all.filter((c) => c.mine), others: all.filter((c) => !c.mine) };
}

const repoName = (dir) => String(dir ?? "").split("/").filter(Boolean).pop() ?? "?";

// The popup under the top bar's CAPTAIN readout: this repo's Captain, then the other repos';
// a click goes to one. props: { view: "captains", main, on, overlay }.
export class Captains extends Needs {
  captainRow(t, c) {
    const a = c.agent;
    const [glyph, color, meta] = a.status === "blocked" ? [GLYPH.blocked, t.blocked, "Waiting for you"]
      : a.status === "done" ? [GLYPH.check, t.done, "Finished"]
      : a.status === "working" ? [GLYPH.captain, t.working, "Working"] : [GLYPH.captain, t.dim, "Idle"];
    return this.row(t, `c-${a.address}`, glyph, color, repoName(c.dir), `in ${a.space_name}`, meta,
      () => run("agent.focus", { terminal: a.address }));
  }

  render() {
    const t = theme(), p = props();
    const { mine, others } = captains(p.main, p.on);
    const list = v_flex().pb(8).child(this.section(t, "This repo", mine.length));
    for (const c of mine) list.child(this.captainRow(t, c));
    if (!mine.length) list.child(div().px(12).py(5).text_size(12).text_color(t.muted)
      .child(p.main ? `No Captain for ${repoName(p.main)}. The Captain button in Beads starts one.` : "No repository here."));
    if (others.length) {
      list.child(this.section(t, "Other repos", others.length));
      for (const c of others) list.child(this.captainRow(t, c));
    }

    return v_flex().size_full().min_h(0).bg(t.chrome).font_family(LABEL_FONT())
      .child(h_flex().h(34).px(12).gap(8).items_center().flex_none().border_b_1().border_color(t.border)
        .child(label("Captains", t.muted, 11))
        .child(div().flex_1())
        .child(div().id("c-close").size(22).rounded(4).flex().items_center().justify_center()
          .font_family(MONO).text_size(13).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => this.close()).child(GLYPH.close)))
      .child(v_flex().id("c-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(list));
  }
}
