import { div } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea } from "gpui-base";
import { theme, shared, checking } from "herdr";
import { LABEL_FONT, MONO, GLYPH, label, openLink, ago, workShown } from "./common.js";
import { scopeFor, issue as readIssue, addComment } from "./jira.js";
import { explain, noScope } from "./jiraview.js";
import { actionsFor } from "./jiraactions.js";
import { renderMarkdown } from "./markdown.js";
import { clip } from "./adf.js";

// The brief under the Jira list: the issue picked there (shared helm.jira.issue = { key,
// cwd, on, at }), read through jira.js (REST or twg) and shown with its fields, description
// and comments (oldest first, so the newest is last), under an actions row drawn from
// jiraactions.js. Reads again on a new pick, after each action, when something else changes
// Jira (shared helm.jira.changed), on refresh, and every POLL_MS only while the Jira panel
// is the one shown. A failed read says why in plain words, as the list does.

const POLL_MS = 60000;
const BODY_MAX = 6000;
const COMMENT_MAX = 2000;

const since = (ms) => (ms ? `${ago(ms)} ago` : "");

export class JiraBrief {
  constructor(view) {
    this.view = view;
    this.key = null;        // the pick being shown
    this.token = 0;
    this.changed = null;    // the last helm.jira.changed seen
    this.data = null;       // the issue, as jira.js issue() reads it
    this.connection = null;
    this.error = null;      // { error, hint?, detail?, setup? } when the read failed
    this.loading = false;
    this.busy = null;       // the action running, for the header
    this.failed = null;     // { what, line }: Jira's own words when an action fails
    this.commentFail = null; // the plain reason the last comment didn't post, under the box
    this.clearComment = false;
    this.slots = {};        // per action: the state bag it keeps while this issue stays picked
    this.open = {};         // folded sections
  }

  init(cx) {
    // Made here, not in render (a text state can't be created or released during a draw).
    this.comment = TextareaState.new({ placeholder: "Add a comment", rows: 2 });
    this.comment.set_auto_grow(2, 10);
    this.comment.on("change", (_e, cx) => cx.notify());
    if (checking()) return;
    cx.timer.every(POLL_MS, (cx) => {
      // Each read is a few API calls: only while the Jira panel is the one shown.
      if (!workShown("jira") || this.busy || !this.sel()) return;
      this.load(cx);
    });
  }

  sel() { return shared("helm.jira.issue"); }
  where() { const s = this.sel(); return { cwd: s?.cwd ?? null, on: s?.on ?? null }; }

  load(cx) {
    if (checking() || !this.sel()?.key) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      // Called from render too: redraw only once that draw is over.
      await Promise.resolve();
      cx.notify();
      await this.fill(cx);
    });
  }

  reload(cx) { this.load(cx); }

  async fill(cx) {
    const sel = this.sel();
    if (!sel?.key) return;
    const token = ++this.token;
    let data = null, error = null, connection = null, scope;
    try {
      scope = (await scopeFor(this.where())).scope;
      error = noScope(scope);
      if (!error) { connection = scope.connection; data = await readIssue(connection, sel.key, { markdown: true }); }
    } catch (e) {
      error = explain(e, scope);
    }
    if (token !== this.token) return;
    this.loading = false;
    this.data = data; this.error = error; this.connection = connection;
    cx.notify();
  }

  // Runs one action: `what` in the header, its failure (the plain message) under the row,
  // and the issue read again unless fn returns "keep".
  run(cx, what, fn) {
    if (this.busy || !this.data) return;
    const key = this.key;
    this.busy = what; this.failed = null; cx.notify();
    cx.spawn(async (cx) => {
      let keep = false;
      try {
        keep = (await fn()) === "keep";
      } catch (e) {
        if (this.key === key) this.failed = { what, line: [e?.message ?? String(e), e?.detail && !String(e.message).includes(e.detail) ? e.detail : null].filter(Boolean).join(" ") };
      }
      this.busy = null;
      // A change bumped helm.jira.changed; this read is the one that answers it.
      this.changed = shared("helm.jira.changed") ?? 0;
      if (this.key === key && !keep) { this.loading = true; cx.notify(); await this.fill(cx); }
      cx.notify();
    });
  }

  // Posts the box's text as one comment, then reads the issue again so it shows in COMMENTS.
  // The text stays in the box until Jira has taken it; a failure keeps it and says why
  // under the box. Held as the brief's busy action, so nothing else runs meanwhile.
  postComment(cx) {
    const text = this.comment.value();
    if (!text.trim() || this.busy || !this.data || !this.connection) return;
    const key = this.key, connection = this.connection;
    this.busy = "Comment"; this.commentFail = null; cx.notify();
    cx.spawn(async (cx) => {
      let ok = false;
      try {
        await addComment(connection, key, text);
        ok = true;
      } catch (e) {
        if (this.key === key) this.commentFail = [e?.message ?? String(e), e?.detail && !String(e.message).includes(e.detail) ? e.detail : null].filter(Boolean).join(" ");
      }
      this.busy = null;
      // addComment bumped helm.jira.changed; this read is the one that answers it.
      this.changed = shared("helm.jira.changed") ?? 0;
      if (ok && this.key === key) { this.comment.set_value(""); this.loading = true; cx.notify(); await this.fill(cx); }
      cx.notify();
    });
  }

  // --- drawing ----------------------------------------------------------------

  button(t, id, text, action, { tone = "plain", glyph = null } = {}) {
    const color = tone === "danger" || tone === "danger-solid" ? t.blocked : tone === "primary" || tone === "primary-solid" ? t.accent : t.muted;
    const fill = tone === "danger-solid" ? t.blocked : tone === "primary-solid" ? t.accent : null;
    return h_flex().id(id).h(24).px(8).gap(5).items_center().rounded(4).flex_none()
      .border_1().border_color(fill ?? (tone === "plain" ? t.border : color)).bg(fill ?? "#00000000")
      .hover((s) => s.bg(fill ?? t.hover)).on_click(action)
      .when(Boolean(glyph), (el) => el.child(div().font_family(MONO).text_size(12).text_color(fill ? t.accent_foreground : color).child(glyph)))
      .when(Boolean(text), (el) => el.child(div().font_family(LABEL_FONT()).font_weight(600).text_size(10)
        .text_color(fill ? t.accent_foreground : color).child(text.toUpperCase())));
  }

  chip(t, text, color, id) {
    return div().id(id).px(6).py(1).rounded(3).border(1).border_color(color).flex_none()
      .font_family(MONO).text_size(10.5).text_color(color).child(text);
  }

  isOpen(id) { return this.open[id] ?? true; }

  heading(t, name, extra, id) {
    const folded = !this.isOpen(id);
    return h_flex().id(id).gap(8).items_center().cursor_pointer()
      .on_click((_e, cx) => { this.open[id] = folded; cx.notify(); })
      .child(label(name, t.dim, 9.5))
      .when(Boolean(extra), (el) => el.child(div().font_family(MONO).text_size(10).text_color(t.dim).child(extra)))
      .child(div().flex_1().h(1).bg(t.border))
      .child(div().font_family(MONO).text_size(11).text_color(t.dim).child(folded ? GLYPH.chevronRight : GLYPH.chevronDown));
  }

  // One fact: a small label, then its value.
  fact(t, name, value, color) {
    return h_flex().gap(8).items_start().min_w(0)
      .child(div().w(70).flex_none().pt(1).font_family(LABEL_FONT()).font_weight(600).text_size(9.5).text_color(t.dim).child(name.toUpperCase()))
      .child(typeof value === "string"
        ? div().flex_1().min_w(0).font_family(MONO).text_size(11.5).text_color(color ?? t.muted).child(value)
        : value);
  }

  // The red box with Jira's own words, under the actions.
  failedBox(t) {
    return h_flex().p(8).gap(8).items_start().rounded(4).border_1().border_color(t.blocked)
      .child(div().font_family(MONO).text_size(12).text_color(t.blocked).child(GLYPH.alert))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(label(`${this.failed.what} failed`, t.blocked, 10))
        .child(div().font_family(MONO).text_size(11).text_color(t.muted).child(this.failed.line)))
      .child(div().id("jb-failed-x").size(16).rounded(3).flex().items_center().justify_center().font_family(MONO).text_size(11).text_color(t.dim)
        .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { this.failed = null; cx.notify(); }).child(GLYPH.close));
  }

  // The row of buttons under the header, then each action's panel. What's drawn comes from
  // jiraactions.js, so this layout never changes for a new action.
  actions(t, r) {
    const api = {
      run: (cx, what, fn) => this.run(cx, what, fn), where: () => this.where(), reload: (cx) => this.reload(cx), busy: this.busy,
      button: (...a) => this.button(...a), chip: (...a) => this.chip(...a),
    };
    const list = actionsFor((a) => ({ t, issue: r, connection: this.connection, brief: api, state: (this.slots[a.id] ??= {}) }));
    const buttons = list.map(({ a, ctx }) => [a, a.button?.(ctx)]).filter(([, b]) => b);
    const panels = list.map(({ a, ctx }) => [a, a.panel?.(ctx)]).filter(([, p]) => p);
    return v_flex().gap(8).id("jb-actions")
      .child(h_flex().gap(6).flex_wrap().id("jb-action-row")
        .children(buttons.map(([a, b]) => this.button(t, `jb-a-${a.id}`, b.text, (_e, cx) => { if (!this.busy) b.run(cx); },
          { tone: b.active ? "primary-solid" : b.tone, glyph: b.glyph })))
        .when(!buttons.length, (el) => el.child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child("Nothing to do here"))))
      .children(panels.map(([a, p]) => v_flex().id(`jb-p-${a.id}`).child(p)))
      .when(Boolean(this.failed), (el) => el.child(this.failedBox(t)));
  }

  // Jira's formatting, drawn as every panel draws Markdown. No onToggle: a Jira task list
  // shows its boxes, and they aren't clickable here.
  descBlock(t, r) {
    const text = clip(r.descriptionMd, BODY_MAX);
    return v_flex().gap(5)
      .child(this.heading(t, "Description", null, "jb-h-desc"))
      .when(this.isOpen("jb-h-desc"), (el) => el.child(text
        ? renderMarkdown(`jb-md-desc-${r.key}`, text, t)
        : div().text_size(12).text_color(t.dim).child("No description")));
  }

  commentsBlock(t, r) {
    const list = r.comments ?? [];
    return v_flex().gap(8)
      .child(this.heading(t, "Comments", r.comments ? `${list.length}${r.commentsCut ? "+" : ""}` : null, "jb-h-comments"))
      .when(this.isOpen("jb-h-comments"), (el) => el
        .when(!r.comments, (e2) => e2.child(div().text_size(12).text_color(t.blocked).child(`Couldn't read the comments: ${r.commentsError ?? "unknown"}`)))
        .when(Boolean(r.commentsCut), (e2) => e2.child(div().id("jb-cm-cut").text_size(11.5).text_color(t.accent)
          .cursor_pointer().tooltip("Open in the browser").on_click(() => openLink(r.url)).child("Older comments aren't shown: read them on the web")))
        .when(Boolean(r.comments) && !list.length, (e2) => e2.child(div().text_size(12).text_color(t.dim).child("No comments")))
        .children(list.map((c, i) => v_flex().id(`jb-cm-${i}`).gap(3).min_w(0)
          .child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child(`${c.author} · ${since(c.at)}`))
          .child(c.bodyMd
            ? renderMarkdown(`jb-md-${r.key}-c${c.id ?? i}`, clip(c.bodyMd, COMMENT_MAX), t)
            : div().text_size(12).text_color(t.dim).child("(empty)"))))
        .child(this.commentBox(t)));
  }

  // The box to write a comment in, and ADD under it: off while the box is empty or a post
  // is in flight. A failed post says why right here and leaves the text.
  commentBox(t) {
    const posting = this.busy === "Comment";
    const ready = Boolean(this.comment.value().trim()) && !this.busy;
    const tone = ready ? "primary" : "plain";
    return v_flex().gap(6).id("jb-comment-box")
      .child(Textarea.new(this.comment).px(9).py(6).rounded(4).border_1().border_color(this.commentFail ? t.blocked : t.input).bg(t.background)
        .text_size(12.5).text_color(t.foreground).font_family("Geist"))
      .when(Boolean(this.commentFail), (el) => el.child(h_flex().gap(6).items_start()
        .child(div().font_family(MONO).text_size(12).text_color(t.blocked).child(GLYPH.alert))
        .child(div().flex_1().min_w(0).font_family(MONO).text_size(11).text_color(t.blocked).child(`Comment not posted: ${this.commentFail}`))))
      .child(h_flex().justify_end()
        .child(div().id("jb-cm-add-wrap").when(!ready, (el) => el.opacity(0.45))
          .child(this.button(t, "jb-cm-add", posting ? "Posting…" : "Add", (_e, cx) => { if (ready) this.postComment(cx); }, { tone, glyph: GLYPH.comment }))));
  }

  // The watchers' display names and Jira's own count; the count alone when Jira doesn't
  // show this account who they are, or when they couldn't be read.
  watching(t, r) {
    const w = r.watchers;
    if (!w) return `Couldn't read: ${r.watchersError ?? "unknown"}`;
    if (!w.count) return "None";
    if (w.list === null) return `${w.count} (names not shown to this account)`;
    return `${w.list.map((x) => x.name).join(", ")} · ${w.count}`;
  }

  body(t, r) {
    const color = r.group === "done" ? t.done : r.group === "progress" ? t.working : t.accent;
    const sprint = !r.sprints ? null : r.sprint ? `${r.sprint.name}${r.sprint.state === "closed" ? " (closed)" : ""}` : "Backlog";
    return v_flex().p(14).gap(14)
      .child(h_flex().gap(6).items_center().flex_wrap().flex_none()
        .child(this.chip(t, r.status.toUpperCase(), color, "jb-status"))
        .child(div().min_w(0).truncate().font_family(MONO).text_size(10.5).text_color(t.dim).child([r.type, r.priority].filter(Boolean).join(" · ")))
        .when(r.points !== null, (el) => el.child(this.chip(t, `${r.points} ${r.points === 1 ? "PT" : "PTS"}`, t.muted, "jb-points"))))
      .child(v_flex().gap(3)
        .child(div().font_family(MONO).text_size(11.5).text_color(t.accent).child(r.key))
        .child(div().text_size(15).line_height("21px").font_weight(500).text_color(t.foreground).child(r.title)))
      .child(this.actions(t, r))
      .child(v_flex().gap(5)
        .child(this.fact(t, "Assignee", r.assignee ?? "Unassigned", r.assignee ? t.foreground : t.dim))
        .child(this.fact(t, "Reporter", r.reporter ?? "Unknown"))
        .when(Boolean(r.pointsField), (el) => el.child(this.fact(t, "Points", r.points === null ? "None" : String(r.points), r.points === null ? t.dim : t.foreground)))
        .when(sprint !== null, (el) => el.child(this.fact(t, "Sprint", sprint, r.sprint ? t.accent : t.dim)))
        .child(this.fact(t, "Labels", r.labels.length
          ? h_flex().flex_1().min_w(0).gap(4).flex_wrap().children(r.labels.map((l, i) => div().id(`jb-l-${i}`).px(5).rounded(3).border(1).border_color(t.border)
            .font_family(MONO).text_size(10).text_color(t.muted).child(l)))
          : "None", t.dim))
        .child(this.fact(t, "Watchers", this.watching(t, r), r.watchers?.count ? t.muted : t.dim))
        .child(this.fact(t, "Updated", since(r.updated), t.dim))
        .child(this.fact(t, "Created", since(r.created), t.dim)))
      .child(this.descBlock(t, r))
      .child(this.commentsBlock(t, r));
  }

  render(cx) {
    const t = theme();
    const sel = this.sel();
    const key = sel?.key ?? null;
    const changed = shared("helm.jira.changed") ?? 0;
    if (key !== this.key) {
      this.key = key; this.changed = changed; this.data = null; this.error = null; this.failed = null; this.slots = {}; this.open = {};
      // A draft belongs to the issue it was written for.
      this.commentFail = null; this.clearComment = true;
      if (key) this.load(cx);
    } else if (changed !== this.changed) {
      // Something changed Jira (this brief's own action, a sibling, the setup dialog).
      this.changed = changed;
      if (key && !this.busy) this.load(cx);
    }
    if (this.clearComment) { this.clearComment = false; cx.spawn(async () => this.comment?.set_value("")); }
    const r = this.data;

    const head = v_flex().flex_none()
      .child(h_flex().h(38).px(12).gap(8).items_center().border_b(1).border_color(t.border)
        .child(label("Jira brief", t.muted, 11))
        .when(Boolean(this.busy), (el) => el.child(div().font_family(MONO).text_size(10.5).text_color(t.accent)
          .loop("opacity", { from: 0.4, to: 1, period: 900 }).child(`${this.busy.toUpperCase()}…`)))
        .child(div().flex_1())
        .when(Boolean(key), (el) => el
          .child(div().font_family(MONO).text_size(12).text_color(t.accent).child(key))
          .child(div().id("jb-refresh").size(22).rounded(4).flex().items_center().justify_center()
            .font_family(MONO).text_size(13).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
            .tooltip("Reload").on_click((_e, cx) => this.load(cx)).child(GLYPH.refresh))
          .when(Boolean(r?.url), (e2) => e2.child(div().id("jb-open").h(22).px(7).rounded(4).flex().items_center().border(1).border_color(t.border)
            .font_family(LABEL_FONT()).font_weight(600).text_size(9.5).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
            .tooltip("Open in the browser").on_click(() => openLink(r.url)).child("OPEN")))))
      .child(div().relative().h(2).w_full().flex_none().overflow_hidden()
        .when(this.loading, (el) => el.child(div().absolute().top(0).h(2).w(48).rounded(1).bg(t.accent)
          .loop("left", { from: -48, to: 320, period: 1400 }))));

    let body;
    if (!key) body = v_flex().p(16).gap(6)
      .child(label("Nothing selected", t.dim, 11))
      .child(div().text_size(12).text_color(t.muted).font_family("Geist").child("Pick an issue in the list above."));
    else if (this.error) body = v_flex().p(16).gap(8)
      .child(label(`Couldn't read ${key}`, t.blocked, 11))
      .child(div().text_size(12).text_color(t.muted).child(this.error.error))
      .when(Boolean(this.error.hint), (el) => el.child(div().text_size(12).text_color(t.dim).child(this.error.hint)))
      .when(Boolean(this.error.detail), (el) => el.child(div().font_family(MONO).text_size(11).text_color(t.dim).child(this.error.detail)));
    else if (!r) body = v_flex();
    else body = this.body(t, r);

    return v_flex().size_full().min_h(0).bg(t.chrome).font_family(LABEL_FONT())
      .child(head)
      .child(v_flex().id("jb-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(body));
  }
}
