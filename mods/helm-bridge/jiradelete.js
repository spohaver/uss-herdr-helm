import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, props, closeOverlay, setShared, shared, notify } from "herdr";
import { LABEL_FONT, MONO, GLYPH, label } from "./common.js";
import { scopeFor, deleteIssue } from "./jira.js";
import { noScope } from "./jiraview.js";

// The dialog behind DELETE in the Jira brief (jiradelete is a view of helm-bridge, opened
// as an overlay by jiraactions.js). props: { view: "jiradelete", cwd, on, key, title,
// subtasks (how many the issue has), overlay }.
//
// It asks "Are you sure you want to delete KEY?" naming the issue, and sends nothing until
// DELETE is pressed: CANCEL, Esc and a click on the close box leave Jira untouched. A
// refusal (no permission, issue gone, network) is shown in the dialog in Jira's plain
// words, the dialog stays open and the issue stays in the list. After a delete the brief's
// pick is cleared, so the brief closes, and jira.js has already bumped helm.jira.changed,
// which the list, the top bar and the overview follow.
export class JiraDelete {
  constructor(view) { this.view = view; }

  init(cx) {
    this.busy = false;
    this.error = null;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  close() { closeOverlay(props().overlay); }

  // Esc and Enter only act while nothing is in flight. Enter does not confirm: a delete
  // takes a deliberate click.
  submit(cx) {
    if (this.busy) return;
    const p = props();
    this.busy = true; this.error = null; cx.notify();
    cx.spawn(async (cx) => {
      let scope;
      try {
        scope = (await scopeFor({ cwd: p.cwd ?? null, on: p.on ?? null })).scope;
        const none = noScope(scope);
        if (none) throw Object.assign(new Error(none.error), { detail: none.hint });
        await deleteIssue(scope.connection, p.key, { subtasks: (p.subtasks ?? 0) > 0 });
      } catch (e) {
        this.busy = false;
        this.error = [e?.message ?? String(e), e?.detail && !String(e.message).includes(e.detail) ? e.detail : null].filter(Boolean).join(" ");
        cx.notify();
        return;
      }
      // The brief shows this issue no longer: drop its pick (only if it is still the one).
      if (shared("helm.jira.issue")?.key === p.key) setShared("helm.jira.issue", null);
      notify({ title: `Deleted ${p.key}`, body: p.title ?? "", level: "success", timeout: 4000 });
      this.close();
    });
  }

  render(cx) {
    const t = theme();
    const p = props() ?? {};
    const n = p.subtasks ?? 0;
    const button = (id, text, tone, action) => h_flex().id(id).h(32).px(14).items_center().rounded(4)
      .border_1().border_color(tone === "danger" ? t.blocked : t.input).bg(tone === "danger" ? t.blocked : t.raised)
      .font_family(LABEL_FONT()).font_weight(600).text_size(11.5)
      .text_color(tone === "danger" ? t.accent_foreground : t.foreground)
      .hover((s) => s.opacity(0.88)).on_click(action).child(text.toUpperCase());
    return v_flex().id("helm-jira-delete").track_focus(this.handle)
      .on_key_down((e, cx) => { if (e.key === "escape" && !this.busy) { cx.stop_propagation(); this.close(); } })
      .size_full().min_h(0).p(18).gap(12).bg(t.popover).text_color(t.foreground).font_family("Geist")
      .child(h_flex().items_center().gap(8)
        .child(div().font_family(MONO).text_size(12).text_color(t.blocked).child(GLYPH.alert))
        .child(div().flex_1().font_family(LABEL_FONT()).font_weight(600).text_size(15).child("DELETE ISSUE"))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(div().text_size(13.5).line_height("20px").text_color(t.foreground).child(`Are you sure you want to delete ${p.key}?`))
      .child(v_flex().gap(3).p(10).rounded(4).border_1().border_color(t.border).bg(t.raised)
        .child(div().font_family(MONO).text_size(11.5).text_color(t.accent).child(p.key ?? ""))
        .child(div().text_size(12.5).line_height("18px").text_color(t.muted).child(p.title || "(no summary)")))
      .child(div().text_size(12).line_height("17px").text_color(t.muted)
        .child(n > 0
          ? `${p.key} has ${n} ${n === 1 ? "subtask" : "subtasks"}; ${n === 1 ? "it is" : "they are"} deleted too. This can't be undone.`
          : "It is deleted for good and can't be undone."))
      .when(Boolean(this.error), (el) => el.child(h_flex().gap(6).items_start().p(8).rounded(4).border_1().border_color(t.blocked)
        .child(div().font_family(MONO).text_size(12).text_color(t.blocked).child(GLYPH.alert))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(label("Not deleted", t.blocked, 10))
          .child(div().font_family(MONO).text_size(11).text_color(t.muted).child(this.error)))))
      .child(div().flex_1())
      .child(h_flex().gap(8).justify_end()
        .child(button("jd-cancel", "Cancel", "plain", () => { if (!this.busy) this.close(); }))
        .child(button("jd-go", this.busy ? "Deleting…" : "Delete", "danger", (_e, cx) => this.submit(cx))));
  }
}
