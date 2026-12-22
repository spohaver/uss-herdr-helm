import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, props, closeOverlay, checking, notify } from "herdr";
import { LABEL_FONT, MONO, GLYPH, label } from "./common.js";
import { report, remove, VERDICTS } from "./sweep.js";
import { mainCheckout } from "./worktree.js";

// A dialog: the worktree sweep for the repo the queue shows.
// props: { view: "sweep", cwd, on, overlay }. Rules ported from Coordinator's fleet-sweep (see sweep.js).
const MEANING = {
  SAFE: "Finished, and removing it loses nothing",
  CLOSE: "Finished, but a terminal is still open in it",
  ASK: "Removing it would lose work, or something still runs in it",
  KEEP: "In use or not finished",
};
// Not a verdict of a scan: a Remove whose `git worktree remove` didn't finish (sweep.js).
const CHECK_MEANING = "Removing didn't finish, see the row";

export class Sweep {
  constructor(view) { this.view = view; }

  init(cx) {
    this.handle = cx.focus_handle();
    this.data = null;
    this.error = null;
    this.scanning = false;
    this.removing = null; // path being removed, or "all"
    this.scan(cx);
  }

  scan(cx) {
    if (checking() || this.scanning) return;
    const { cwd, on = null } = props();
    this.scanning = true; this.error = null; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const repo = await mainCheckout(cwd, on);
        if (!repo) throw new Error(`${cwd} isn't in a git repo`);
        this.data = await report(repo, on, undefined, false, undefined, cwd);
      } catch (e) { this.error = String(e?.message ?? e); }
      finally { this.scanning = false; cx.notify(); }
    });
  }

  async removeRow(row) {
    try {
      const r = await remove(row.path, props().on ?? null, this.data.repo);
      row.verdict = "DONE";
      row.result = [
        "Removed",
        r.parked ? `parked ${r.parkedCount} ignored item(s) in ${r.parked}` : null,
        r.dropped ? `dropped ${r.dropped} build output item(s)` : null,
        r.branch ? `deleted branch ${r.branch}` : r.kept ? `kept branch ${r.kept} (not merged into a base)` : null,
      ].filter(Boolean).join(" · ");
    } catch (e) {
      row.error = String(e?.message ?? e);
      // ASK would say the worktree is there and kept.
      row.verdict = e?.unfinished ? "CHECK" : "ASK";
    }
  }

  removeSafe(cx, rows) {
    if (this.removing) return;
    this.removing = rows.length === 1 ? rows[0].path : "all";
    cx.notify();
    cx.spawn(async (cx) => {
      try { for (const row of rows) { await this.removeRow(row); cx.notify(); } }
      finally {
        this.removing = null;
        const done = rows.filter((r) => r.verdict === "DONE").length;
        if (done) notify({ title: `Removed ${done} worktree${done === 1 ? "" : "s"}`, level: "success", timeout: 4000 });
        cx.notify();
      }
    });
  }

  close() { closeOverlay(props().overlay); }

  render(cx) {
    const t = theme();
    const color = { SAFE: t.done, CLOSE: t.accent, ASK: t.blocked, KEEP: t.dim, DONE: t.done, CHECK: t.blocked };
    const button = (id, text, tone, action, disabled = false) => h_flex().id(id).h(26).px(10).gap(5).items_center().rounded(4).flex_none()
      .border_1().border_color(tone === "solid" ? t.accent : t.input).bg(tone === "solid" ? t.accent : "#00000000")
      .font_family(LABEL_FONT()).font_weight(600).text_size(10.5)
      .text_color(tone === "solid" ? t.accent_foreground : t.foreground)
      .opacity(disabled ? 0.45 : 1)
      .when(!disabled, (el) => el.hover((s) => s.opacity(0.85)).on_click(action))
      .child(text.toUpperCase());

    const rows = this.data?.rows ?? [];
    const safe = rows.filter((r) => r.verdict === "SAFE");
    const order = ["CHECK", ...VERDICTS, "DONE"];
    const legend = rows.some((r) => r.verdict === "CHECK") ? [...VERDICTS, "CHECK"] : VERDICTS;
    const sorted = [...rows].sort((a, b) => order.indexOf(a.verdict) - order.indexOf(b.verdict));

    const rowEl = (r) => v_flex().id(`wt-${r.path}`).py(7).px(10).gap(3).rounded(4).flex_none().bg(t.background)
      .child(h_flex().gap(8).items_center()
        .child(div().w(46).flex_none().font_family(MONO).text_size(10.5).text_color(color[r.verdict]).child(r.verdict))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(r.verdict === "DONE" ? t.dim : t.foreground).child(r.name))
        .child(div().flex_none().font_family(MONO).text_size(10.5).text_color(t.dim).child(r.branch || "detached"))
        .when(r.verdict === "SAFE", (el) => el.child(
          this.removing === r.path
            ? div().font_family(MONO).text_size(10.5).text_color(t.accent).loop("opacity", { from: 0.4, to: 1, period: 900 }).child("REMOVING…")
            : button(`rm-${r.path}`, "Remove", "plain", (_e, cx) => this.removeSafe(cx, [r]), Boolean(this.removing)))))
      .child(div().pl(54).text_size(11.5).text_color(r.error ? t.blocked : t.muted)
        .child(r.result ?? r.error ?? r.notes.join(" · ")));

    let body;
    if (this.error) body = div().text_size(12.5).text_color(t.blocked).child(this.error);
    else if (!this.data) body = div().text_size(12.5).text_color(t.muted).child("Checking worktrees…");
    else if (!rows.length) body = div().text_size(12.5).text_color(t.muted).child("No worktrees to sweep in this repo.");
    else body = v_flex().gap(4).children(sorted.map(rowEl));

    const d = this.data;
    const foot = [
      d?.skipped ? `${d.skipped} worktree(s) made by Claude Code or Codex are left to those apps.` : null,
      d?.lookupCut ? `A branch has more ${d.host === "gitlab" ? "merge requests" : "pull requests"} than were read, so a squash-merged one may show as unfinished.` : null,
      d?.lookupFailed ? `Couldn't read ${d.host === "gitlab" ? "merge requests (glab)" : "pull requests (gh)"}, so squash-merged work shows as unfinished.` : null,
      "Removing parks ignored files (like .env) in the main checkout's .scratch/parked/. Rules from Coordinator's fleet-sweep.",
    ].filter(Boolean);

    return v_flex().id("helm-sweep").track_focus(this.handle)
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); this.close(); } })
      .size_full().min_h(0).p(18).gap(12).bg(t.popover).text_color(t.foreground).font_family("Geist")
      .child(h_flex().gap(8).items_center()
        .child(div().font_family(LABEL_FONT()).font_weight(600).text_size(15).child("WORKTREE SWEEP"))
        .when(this.scanning, (el) => el.child(div().font_family(MONO).text_size(10.5).text_color(t.accent)
          .loop("opacity", { from: 0.4, to: 1, period: 900 }).child("CHECKING…")))
        .child(div().flex_1())
        .child(div().id("sw-refresh").size(24).rounded(4).flex().items_center().justify_center()
          .font_family(MONO).text_size(13).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.scan(cx)).child(GLYPH.refresh))
        .child(div().id("sw-close").size(24).rounded(4).flex().items_center().justify_center()
          .font_family(MONO).text_size(13).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => this.close()).child(GLYPH.close)))
      .child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child(d?.repo ?? props()?.cwd ?? ""))
      .when(Boolean(d?.stale), (el) => el.child(div().id("sw-stale").text_size(12).text_color(t.blocked).child(d.stale)))
      .child(h_flex().gap(10).flex_wrap().children(legend.map((v) => h_flex().gap(5).items_center()
        .child(div().font_family(MONO).text_size(10.5).text_color(color[v]).child(v))
        .child(div().text_size(11).text_color(t.dim).child(MEANING[v] ?? CHECK_MEANING)))))
      .child(v_flex().id("sw-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(body))
      .child(v_flex().gap(3).children(foot.map((line) => div().text_size(11).text_color(t.dim).child(line))))
      .child(h_flex().gap(8).items_center()
        .child(label(`${safe.length} safe to remove`, safe.length ? t.done : t.dim, 10.5))
        .child(div().flex_1())
        .child(button("sw-done", "Close", "plain", () => this.close()))
        .child(button("sw-all", this.removing === "all" ? "Removing…" : `Remove ${safe.length} safe`, "solid",
          (_e, cx) => this.removeSafe(cx, safe), !safe.length || Boolean(this.removing))));
  }
}
