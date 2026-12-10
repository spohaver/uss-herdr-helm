import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { theme, props, closeOverlay, setShared, notify } from "herdr";
import { LABEL_FONT, MONO, PRIORITY, label, bd, requestRefresh } from "./common.js";

const TYPES = ["task", "bug", "feature", "chore", "epic"];

// A dialog: new bead in the repo the queue shows. props: { view: "create", cwd, on, overlay }.
export class Create {
  constructor(view) { this.view = view; }

  init(cx) {
    this.type = "task";
    this.priority = 2;
    this.busy = false;
    this.error = null;
    this.title = InputState.new({ placeholder: "What needs doing" });
    this.description = TextareaState.new({ placeholder: "Why, and the context an agent needs", rows: 5 });
    this.acceptance = TextareaState.new({ placeholder: "How you'll know it's done", rows: 3 });
    this.title.on("submit", (_e, cx) => this.submit(cx));
    this.title.focus();
    cx.timer.after(300, () => this.title.focus());
    this.handle = cx.focus_handle();
  }

  close() {
    for (const s of [this.title, this.description, this.acceptance]) s.release();
    closeOverlay(props().overlay);
  }

  submit(cx) {
    const title = this.title.value().trim();
    if (!title) { this.error = "A bead needs a title."; cx.notify(); return; }
    if (this.busy) return;
    const p = props(), where = { cwd: p.cwd, on: p.on ?? null };
    const args = ["create", "--title", title, "-t", this.type, "-p", String(this.priority)];
    const desc = this.description.value().trim(), acc = this.acceptance.value().trim();
    if (desc) args.push("--description", desc);
    if (acc) args.push("--acceptance", acc);
    this.busy = true; this.error = null; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const made = await bd(args, where);
        const id = (Array.isArray(made) ? made[0] : made)?.id;
        if (id) setShared("helm.bead", { id, cwd: where.cwd, on: where.on });
        requestRefresh();
        notify({ title: `Created ${id ?? "bead"}`, body: title, level: "success", timeout: 4000 });
        this.close();
      } catch (e) {
        this.busy = false; this.error = String(e?.message ?? e); cx.notify();
      }
    });
  }

  render(cx) {
    const t = theme();
    const field = (name, el) => v_flex().gap(6).child(label(name, t.dim, 9.5)).child(el);
    const chip = (id, text, on, action) => div().id(id).px(9).h(26).flex().items_center().rounded(4)
      .border_1().border_color(on ? t.accent : t.border).bg(on ? t.selected : t.background)
      .font_family(MONO).text_size(11).text_color(on ? t.accent : t.muted)
      .hover((s) => s.border_color(t.input)).on_click(action).child(text);
    const button = (id, text, primary, action) => h_flex().id(id).h(32).px(14).items_center().rounded(4)
      .border_1().border_color(primary ? t.accent : t.input).bg(primary ? t.accent : t.raised)
      .font_family(LABEL_FONT()).font_weight(600).text_size(11.5)
      .text_color(primary ? t.accent_foreground : t.foreground)
      .hover((s) => s.opacity(0.88)).on_click(action).child(text.toUpperCase());
    const box = (el) => el.px(9).py(6).rounded(4).border_1().border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground);

    return v_flex().id("helm-create").track_focus(this.handle)
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); this.close(); } })
      .size_full().min_h(0).p(18).gap(14).bg(t.popover).text_color(t.foreground).font_family("Geist")
      .child(h_flex().items_center()
        .child(div().flex_1().font_family(LABEL_FONT()).font_weight(600).text_size(15).child("NEW BEAD"))
        .child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child(props()?.cwd ?? "")))
      .child(field("Title", box(Input.new(this.title).h(34))))
      .child(h_flex().gap(18)
        .child(field("Type", h_flex().gap(5).children(TYPES.map((ty) =>
          chip(`ty-${ty}`, ty.toUpperCase(), this.type === ty, (_e, cx) => { this.type = ty; cx.notify(); })))))
        .child(field("Priority", h_flex().gap(5).children(PRIORITY.map((name, p) =>
          chip(`pr-${p}`, `P${p}`, this.priority === p, (_e, cx) => { this.priority = p; cx.notify(); }))))))
      .child(field("Description", box(Textarea.new(this.description))))
      .child(field("Acceptance", box(Textarea.new(this.acceptance))))
      .child(div().flex_1())
      .when(Boolean(this.error), (el) => el.child(div().text_size(12).text_color(t.blocked).child(this.error)))
      .child(h_flex().gap(8).justify_end()
        .child(button("cr-cancel", "Cancel", false, () => this.close()))
        .child(button("cr-create", this.busy ? "Creating…" : "Create", true, (_e, cx) => this.submit(cx))));
  }
}
