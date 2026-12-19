import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { theme, shared, setShared, run, checking, exec, notify } from "herdr";
import { renderMarkdown, toggleLine } from "./markdown.js";
import { LABEL_FONT, MONO, GLYPH, label, bd, queue, openLink, location, originRepo, importBead, engageBead, workShown } from "./common.js";
import { beadPrefix } from "./alerts.js";
import { loadReview, beadCandidates } from "./review.js";
import { write, current, whoami, repoLabels, mergeOptions, hostChanged } from "./hostcli.js";
import { issueRef, issueDescription, beadTypeOf } from "./hosted.js";
import { loadIssue } from "./issue.js";

// The brief under the PRs/MRs list, and the one under Issues: the pull/merge request or
// issue picked there (shared helm.review or helm.issue = { kind, host, path, n, cwd, on, at }),
// read and changed through gh or glab (hostcli.js). For a PR/MR: state, review, checks,
// merge readiness, labels, reviewers, description, comments, files and the bead it's for;
// for an issue: state, labels, milestone, assignees, linked PRs/MRs, description and
// comments. The actions sit beside them. Reloads on a new
// pick, after each change, on refresh, and every POLL_MS while shown and nothing is being typed.

const POLL_MS = 60000;
const BODY_MAX = 6000;
const FILES_SHOWN = 40;

const ago = (iso) => {
  const t = Date.parse(iso ?? "");
  if (!Number.isFinite(t)) return "";
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
};

const CHECK = {
  pass: { glyph: GLYPH.check, tone: "done" }, fail: { glyph: GLYPH.alert, tone: "blocked" },
  running: { glyph: GLYPH.refresh, tone: "working" }, pending: { glyph: "\u{f0766}", tone: "dim" },
  manual: { glyph: "\u{f040a}", tone: "dim" }, skipped: { glyph: "\u{f0374}", tone: "dim" }, canceled: { glyph: "\u{f0156}", tone: "dim" },
};
const REVIEWER = { approved: ["Approved", "done"], changes: ["Changes requested", "blocked"], requested: ["Requested", "dim"],
  commented: ["Commented", "muted"], dismissed: ["Dismissed", "dim"] };

// What differs between the lists this brief serves.
const KINDS = {
  reviews: { key: "helm.review", stack: "reviews", load: loadReview, word: (host) => (host === "gitlab" ? "MR" : "PR"), people: "Reviewers" },
  issues: { key: "helm.issue", stack: "issues", load: loadIssue, word: () => "Issue", people: "Assignees" },
};

export class HostBrief {
  constructor(view, kind) {
    this.view = view; this.kind = kind; this.spec = KINDS[kind];
    this.key = null; this.token = 0; this.data = null; this.error = null; this.loading = false;
    this.bead = null; this.me = null; this.open = {};
    this.busy = null;       // the change running, for the header
    this.failed = null;     // { what, line }: the CLI's own words when a change fails
    this.edit = null;       // { field: "title" | "body", state, base }
    this.conflict = null;   // { value }: the field as someone else saved it meanwhile
    this.adding = null;     // { what: "label" | "person", state, labels }
    this.confirm = null;    // "close" while asking
    this.merging = null;    // { opts, method, deleteBranch, override } while the merge box is open
  }

  init(cx) {
    this.comment = TextareaState.new({ placeholder: "Add a comment", rows: 2 });
    this.comment.set_auto_grow(2, 10);
    if (checking()) return;
    cx.timer.every(POLL_MS, (cx) => {
      if (!workShown(this.spec.stack)) return;
      if (this.edit || this.adding || this.busy || this.merging) return;   // not under someone typing or choosing
      this.load(cx);
    });
  }

  sel() { return shared(this.spec.key); }
  where(sel) { return { cwd: sel.cwd, on: sel.on ?? null }; }
  repo(sel) { return { kind: sel.kind, host: sel.host, path: sel.path }; }

  load(cx) {
    const sel = this.sel();
    if (checking() || !sel?.n) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      // Called from render too: redraw only once that draw is over.
      await Promise.resolve();
      cx.notify();
      await this.fill(cx, sel);
    });
  }

  // Reads it, then the bead it's for and who you are, all in the calling task (a task
  // started from a task can't redraw).
  async fill(cx, sel) {
    const token = ++this.token, repo = this.repo(sel), where = this.where(sel);
    let data = null, error = null;
    try { data = await this.spec.load(repo, sel.n, where); } catch (e) { error = String(e?.message ?? e); }
    if (token !== this.token) return;
    this.loading = false;
    this.data = data; this.error = error;
    cx.notify();
    const [bead, me] = data ? await Promise.all([this.kind === "reviews" ? this.findBead(data, where) : null, whoami(repo, where)]) : [null, null];
    if (token !== this.token) return;
    this.bead = bead; this.me = me;
    cx.notify();
  }

  // The bead it's for, if an id in its branch or title is one bd knows here.
  async findBead(data, where) {
    const prefix = beadPrefix(Object.keys(queue()?.titles ?? {}));
    for (const id of beadCandidates(data, prefix)) {
      const b = await bd(["show", id], where).catch(() => null);
      const bead = Array.isArray(b) ? b[0] : b;
      if (bead?.id) return { id: bead.id, title: bead.title, status: bead.status };
    }
    return null;
  }

  showBead() {
    const sel = this.sel();
    setShared("helm.bead", { id: this.bead.id, cwd: sel?.cwd, on: sel?.on ?? null, at: Date.now() });
    run("layout.select", { stack: "helm-work", child: "beads" });
  }

  // Runs one change, then reads it again in the same task and tells the list. `fn` gets
  // (repo, n, where) and may return "keep" to skip the reload.
  act(cx, what, fn) {
    const sel = this.sel();
    if (this.busy || !sel?.n) return;
    const key = this.key;
    this.busy = what; this.failed = null; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const keep = (await fn(this.repo(sel), sel.n, this.where(sel))) === "keep";
        hostChanged(this.kind);
        this.busy = null;
        if (!keep && this.key === key) { this.loading = true; cx.notify(); await this.fill(cx, sel); }
      } catch (e) {
        if (this.key === key) this.failed = { what, line: String(e?.message ?? e) };
      } finally {
        this.busy = null;
        cx.notify();
      }
    });
  }

  change(cx, what, op, value) { this.act(cx, what, (repo, n, where) => write(this.kind, repo, n, op, value, where)); }

  postComment(cx) {
    const body = this.comment.value().trim();
    if (!body) return;
    this.act(cx, "Comment", async (repo, n, where) => { await write(this.kind, repo, n, "comment", body, where); this.comment.set_value(""); });
  }

  // --- editing the title or description ---------------------------------------

  startEdit(field, cx) {
    this.endEdit();
    const value = field === "title" ? this.data.title : this.data.body;
    const state = field === "title" ? InputState.new({ value }) : TextareaState.new({ value, rows: 6 });
    if (field === "body") state.set_auto_grow(4, 18);
    else state.on("submit", (_e, cx) => this.save(cx));
    this.edit = { field, state, base: value };
    state.focus();
    cx.notify();
  }

  endEdit() { this.edit?.state.release(); this.edit = null; this.conflict = null; }

  // A click on a checkbox or radio in the description: saves the description with that line
  // changed, unless someone changed it since it was read (then it shows theirs).
  toggle(cx, line) {
    const shown = this.data?.body ?? "";
    this.act(cx, "Save", async (repo, n, where) => {
      const now = (await current(this.kind, repo, n, where)).body ?? "";
      if (now !== shown) { this.failed = { what: "Save", line: "The description changed meanwhile, so nothing was saved. It's shown again as it is now." }; return; }
      await write(this.kind, repo, n, "body", toggleLine(now, line), where);
    });
  }

  // Saves unless someone changed the same field since the edit began; then it asks.
  save(cx, overwrite = false) {
    const e = this.edit;
    if (!e) return;
    const value = e.field === "title" ? e.state.value().trim() : e.state.value();
    if (e.field === "title" && !value) return;
    if (value === e.base) { this.endEdit(); cx.notify(); return; }
    this.act(cx, "Save", async (repo, n, where) => {
      if (!overwrite) {
        const now = (await current(this.kind, repo, n, where))[e.field];
        if (now.trim() !== e.base.trim()) { this.conflict = { value: now }; return "keep"; }
      }
      await write(this.kind, repo, n, e.field, value, where);
      this.endEdit();
    });
  }

  // --- adding labels or people ------------------------------------------------

  startAdd(what, cx) {
    this.endAdd();
    const state = InputState.new({ placeholder: what === "label" ? "Label name" : "Username" });
    state.on("submit", (_e, cx) => this.addTyped(cx));
    state.on("change", (_e, cx) => cx.notify());
    this.adding = { what, state, labels: null };
    state.focus();
    cx.notify();
    const sel = this.sel();
    if (what === "label" && sel) cx.spawn(async (cx) => {
      const labels = await repoLabels(this.repo(sel), this.where(sel));
      if (this.adding?.state === state) { this.adding.labels = labels; cx.notify(); }
    });
  }

  endAdd() { this.adding?.state.release(); this.adding = null; }

  add(cx, names) {
    const what = this.adding?.what;
    this.endAdd();
    const list = names.map((x) => x.trim().replace(/^@/, "")).filter(Boolean);
    if (!list.length) { cx.notify(); return; }
    this.change(cx, what === "label" ? "Label" : this.spec.people.slice(0, -1), what === "label" ? "addLabel" : "addPerson", list);
  }

  addTyped(cx) { this.add(cx, (this.adding?.state.value() ?? "").split(",")); }

  // --- merging ---------------------------------------------------------------

  startMerge(cx) {
    if (this.merging) { this.merging = null; cx.notify(); return; }
    const sel = this.sel(), r = this.data;
    const m = this.merging = { opts: null, method: null, deleteBranch: false, override: false };
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        m.opts = await mergeOptions(this.repo(sel), this.where(sel));
        // A GitLab MR has its own Squash tick, which the merge sets: start where it stands.
        const own = r && "squash" in r ? (r.squash ? "squash" : "merge") : null;
        m.method = (m.opts.methods.find((x) => x.id === own) ?? m.opts.methods[0])?.id ?? null;
        m.deleteBranch = m.opts.deleteBranch || r?.removeBranch === true;
      } catch (e) { m.opts = { error: String(e?.message ?? e) }; }
      cx.notify();
    });
  }

  // Why it can't merge at all, and what to know before merging anyway.
  mergeCheck(r) {
    const conflict = /onflict/i.test(r.merge?.text ?? "");
    const refused = r.state !== "open" ? "It isn't open." : r.draft ? "It's a draft: mark it ready for review first."
      : conflict ? `${r.merge.text}: resolve the conflicts, then merge.` : null;
    const failing = r.checks.filter((c) => c.state === "fail").length;
    const running = r.checks.filter((c) => c.state === "running" || c.state === "pending").length;
    const warnings = [...new Set([
      failing ? `${failing} check${failing === 1 ? "" : "s"} failed` : null,
      running ? `${running} check${running === 1 ? "" : "s"} still running` : null,
      r.merge?.ok === false ? r.merge.text : null,
      r.merge?.ok === null && r.merge.text ? `${r.merge.text}: not known yet` : null,
    ].filter(Boolean))];
    return { refused, warnings };
  }

  doMerge(cx) {
    const m = this.merging, r = this.data;
    if (!m?.method || !r) return;
    const { refused, warnings } = this.mergeCheck(r);
    if (refused || (warnings.length && !m.override)) return;
    this.merging = null;
    this.act(cx, "Merge", (repo, n, where) => write(this.kind, repo, n, "merge", { method: m.method, deleteBranch: m.deleteBranch, sha: r.sha }, where));
  }

  checkbox(t, id, on, text, action) {
    return h_flex().id(id).gap(7).items_center().cursor_pointer().on_click(action)
      .child(div().size(14).rounded(3).border_1().border_color(on ? t.accent : t.input).bg(on ? t.accent : "#00000000").flex().items_center().justify_center()
        .font_family(MONO).text_size(10).text_color(t.accent_foreground).child(on ? GLYPH.check : ""))
      .child(div().text_size(12).text_color(t.muted).font_family("Geist").child(text));
  }

  mergeBox(t, r) {
    const m = this.merging, o = m.opts;
    const { refused, warnings } = this.mergeCheck(r);
    const go = !refused && o && !o.error && m.method && (!warnings.length || m.override);
    const close = (_e, cx) => { this.merging = null; cx.notify(); };
    let box = v_flex().p(10).gap(9).rounded(4).border_1().border_color(refused ? t.blocked : t.accent)
      .child(h_flex().gap(6).items_center()
        .child(div().font_family(MONO).text_size(13).text_color(refused ? t.blocked : t.accent).child(refused ? GLYPH.blocked : GLYPH.merge))
        .child(label(`Merge ${r.ref} into ${r.base}`, refused ? t.blocked : t.foreground, 10.5)));
    if (refused) return box
      .child(div().text_size(12).text_color(t.muted).font_family("Geist").child(`Can't merge. ${refused}`))
      .child(h_flex().justify_end().child(this.button(t, "rb-m-ok", "OK", close)));
    if (!o) return box.child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child("Reading how this repo merges…"));
    if (o.error) return box.child(div().font_family(MONO).text_size(11).text_color(t.blocked).child(o.error))
      .child(h_flex().justify_end().child(this.button(t, "rb-m-ok", "OK", close)));
    return box
      .child(h_flex().gap(5).flex_wrap().children(o.methods.map((x) =>
        this.button(t, `rb-m-${x.id}`, x.name, (_e, cx) => { m.method = x.id; cx.notify(); }, { tone: m.method === x.id ? "primary" : "plain" }))))
      .child(this.checkbox(t, "rb-m-del", m.deleteBranch, `Delete ${r.head} afterwards`, (_e, cx) => { m.deleteBranch = !m.deleteBranch; cx.notify(); }))
      .when(warnings.length > 0, (el) => el.child(v_flex().gap(4).p(8).rounded(4).border_1().border_color(t.blocked)
        .children(warnings.map((w, i) => h_flex().id(`rb-m-w-${i}`).gap(6).items_center()
          .child(div().font_family(MONO).text_size(11).text_color(t.blocked).child(GLYPH.alert))
          .child(div().text_size(12).text_color(t.muted).font_family("Geist").child(w))))
        .child(this.checkbox(t, "rb-m-over", m.override, "Merge anyway; the host may still refuse", (_e, cx) => { m.override = !m.override; cx.notify(); }))))
      .child(h_flex().gap(6).justify_end()
        .child(this.button(t, "rb-m-cancel", "Cancel", close))
        .child(go ? this.button(t, "rb-m-go", `Merge ${r.ref}`, (_e, cx) => this.doMerge(cx), { tone: "primary-solid", glyph: GLYPH.merge })
          : h_flex().h(24).px(8).items_center().rounded(4).border_1().border_color(t.border)
            .child(div().font_family(LABEL_FONT()).font_weight(600).text_size(10).text_color(t.dim).child(`MERGE ${r.ref}`))));
  }

  // --- drawing ----------------------------------------------------------------

  button(t, id, text, action, { tone = "plain", glyph = null } = {}) {
    const color = tone === "danger" ? t.blocked : tone === "primary" ? t.accent : t.muted;
    const fill = tone === "danger-solid" ? t.blocked : tone === "primary-solid" ? t.accent : null;
    return h_flex().id(id).h(24).px(8).gap(5).items_center().rounded(4).flex_none()
      .border_1().border_color(fill ?? (tone === "plain" ? t.border : color)).bg(fill ?? "#00000000")
      .hover((s) => s.bg(fill ?? t.hover)).on_click(action)
      .when(Boolean(glyph), (el) => el.child(div().font_family(MONO).text_size(12).text_color(fill ? t.accent_foreground : color).child(glyph)))
      .when(Boolean(text), (el) => el.child(div().font_family(LABEL_FONT()).font_weight(600).text_size(10)
        .text_color(fill ? t.accent_foreground : color).child(text.toUpperCase())));
  }

  pencil(t, id, tip, action) {
    return div().id(id).size(18).rounded(3).flex().items_center().justify_center().flex_none()
      .font_family(MONO).text_size(11.5).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.accent))
      .tooltip(tip).on_click(action).child(GLYPH.pencil);
  }

  chip(t, text, color, id) {
    return div().id(id).px(6).py(1).rounded(3).border(1).border_color(color).flex_none()
      .font_family(MONO).text_size(10.5).text_color(color).child(text);
  }

  // A label or person with an × to take it off.
  tag(t, id, text, onRemove, tip) {
    return h_flex().id(id).gap(3).pl(5).pr(onRemove ? 2 : 5).rounded(3).border(1).border_color(t.border).items_center().flex_none()
      .child(div().font_family(MONO).text_size(10).text_color(t.muted).child(text))
      .when(Boolean(onRemove), (el) => el.child(div().id(`${id}-x`).size(14).rounded(2).flex().items_center().justify_center()
        .font_family(MONO).text_size(10).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.blocked))
        .tooltip(tip).on_click(onRemove).child(GLYPH.close)));
  }

  plus(t, id, text, action) {
    return h_flex().id(id).gap(3).px(5).rounded(3).border(1).border_color(t.border).items_center().flex_none()
      .font_family(MONO).text_size(10).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.accent))
      .on_click(action).child(`${GLYPH.plus} ${text}`);
  }

  // A section is open unless folded; `fold` is its default (the checks fold when all is well).
  isOpen(id, fold = false) { return this.open[id] ?? !fold; }

  heading(t, name, extra, id, fold = false, tail = null) {
    const folded = id && !this.isOpen(id, fold);
    return h_flex().id(id ?? `hd-${name}`).gap(8).items_center()
      .when(Boolean(id), (el) => el.cursor_pointer().on_click((_e, cx) => { this.open[id] = folded; cx.notify(); }))
      .child(label(name, t.dim, 9.5))
      .when(Boolean(extra), (el) => el.child(div().font_family(MONO).text_size(10).text_color(t.dim).child(extra)))
      .child(div().flex_1().h(1).bg(t.border))
      .when(Boolean(tail), (el) => el.child(tail))
      .when(Boolean(id), (el) => el.child(div().font_family(MONO).text_size(11).text_color(t.dim).child(folded ? GLYPH.chevronRight : GLYPH.chevronDown)));
  }

  editor(t) {
    const e = this.edit;
    const box = (e.field === "body" ? Textarea.new(e.state) : Input.new(e.state).h(32))
      .px(9).py(6).rounded(4).border_1().border_color(t.accent).bg(t.background)
      .text_size(12.5).text_color(t.foreground).font_family("Geist");
    return v_flex().gap(6)
      .child(box)
      .when(Boolean(this.conflict), (el) => el.child(v_flex().p(8).gap(6).rounded(4).border_1().border_color(t.blocked)
        .child(div().text_size(12).text_color(t.blocked).font_family("Geist")
          .child(`Someone changed the ${e.field === "title" ? "title" : "description"} since you began. Saving now replaces their version.`))
        .child(h_flex().gap(6)
          .child(this.button(t, "rb-cf-over", "Save mine anyway", (_e, cx) => this.save(cx, true), { tone: "danger" }))
          .child(this.button(t, "rb-cf-drop", "Drop my edit", (_e, cx) => { this.endEdit(); this.load(cx); })))))
      .when(!this.conflict, (el) => el.child(h_flex().gap(6).justify_end()
        .child(this.button(t, "rb-ed-cancel", "Cancel", (_e, cx) => { this.endEdit(); cx.notify(); }))
        .child(this.button(t, "rb-ed-save", this.busy === "Save" ? "Saving…" : "Save", (_e, cx) => this.save(cx), { tone: "primary-solid" }))));
  }

  addBox(t, r) {
    const a = this.adding, typed = a.state.value().trim().toLowerCase();
    const have = new Set(r.labels.map((l) => l.toLowerCase()));
    const offer = a.what === "label" ? (a.labels ?? []).filter((l) => !have.has(l.toLowerCase()) && (!typed || l.toLowerCase().includes(typed))).slice(0, 16) : [];
    const teams = this.kind === "reviews" && this.sel()?.kind === "github";
    return v_flex().gap(6)
      .child(Input.new(a.state).h(28).px(8).rounded(4).border_1().border_color(t.accent).bg(t.background)
        .text_size(12).text_color(t.foreground).font_family("Geist"))
      .when(a.what === "label" && a.labels === null, (el) => el.child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child("Reading the repo's labels…")))
      .when(offer.length > 0, (el) => el.child(h_flex().gap(4).flex_wrap().children(offer.map((l, i) =>
        h_flex().id(`rb-lo-${i}`).px(5).rounded(3).border(1).border_color(t.border).font_family(MONO).text_size(10).text_color(t.muted)
          .hover((s) => s.bg(t.hover).text_color(t.accent)).on_click((_e, cx) => this.add(cx, [l])).child(l)))))
      .child(h_flex().gap(6).items_center()
        .child(div().flex_1().font_family(MONO).text_size(10).text_color(t.dim).child(a.what === "label" ? "Several: separate with commas" : teams ? "A login or org/team; several with commas" : "A login; several with commas"))
        .child(this.button(t, "rb-add-cancel", "Cancel", (_e, cx) => { this.endAdd(); cx.notify(); }))
        .child(this.button(t, "rb-add-go", "Add", (_e, cx) => this.addTyped(cx), { tone: "primary-solid" })));
  }

  // The red box with the CLI's own line, under the actions.
  failedBox(t) {
    return h_flex().p(8).gap(8).items_start().rounded(4).border_1().border_color(t.blocked)
      .child(div().font_family(MONO).text_size(12).text_color(t.blocked).child(GLYPH.alert))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(label(`${this.failed.what} failed`, t.blocked, 10))
        .child(div().font_family(MONO).text_size(11).text_color(t.muted).child(this.failed.line)))
      .child(div().id("rb-failed-x").size(16).rounded(3).flex().items_center().justify_center().font_family(MONO).text_size(11).text_color(t.dim)
        .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { this.failed = null; cx.notify(); }).child(GLYPH.close));
  }

  closeBox(t, r, text, choices) {
    return h_flex().p(8).gap(6).items_center().flex_wrap().rounded(4).border_1().border_color(t.blocked)
      .child(div().flex_1().min_w(120).text_size(12).text_color(t.muted).font_family("Geist").child(text))
      .child(this.button(t, "rb-close-no", "Cancel", (_e, cx) => { this.confirm = null; cx.notify(); }))
      .children(choices.map(([id, name, op], i) => this.button(t, id, name, (_e, cx) => { this.confirm = null; this.change(cx, "Close", op); }, { tone: i === 0 ? "danger-solid" : "danger" })));
  }

  // The changes that fit where it stands: draft or ready, approve, merge, close or reopen.
  actions(t, r) {
    const host = this.sel()?.kind, open = r.state === "open", mine = Boolean(this.me) && this.me === r.author;
    const approvedByMe = host === "gitlab" ? r.approval?.mine : r.reviewers.some((x) => x.name === this.me && x.state === "approved");
    const canApprove = host === "gitlab" ? r.approval?.can !== false : !mine;
    const row = h_flex().gap(6).flex_wrap()
      .when(open && r.draft, (el) => el.child(this.button(t, "rb-ready", "Ready for review", (_e, cx) => this.change(cx, "Ready", "ready"), { tone: "primary", glyph: GLYPH.check })))
      .when(open && !r.draft, (el) => el.child(this.button(t, "rb-draft", "Make draft", (_e, cx) => this.change(cx, "Draft", "draft"))))
      .when(open && !approvedByMe && canApprove, (el) => el.child(this.button(t, "rb-approve", "Approve", (_e, cx) => this.change(cx, "Approve", "approve"), { glyph: GLYPH.check })))
      .when(open && approvedByMe && host === "gitlab", (el) => el.child(this.button(t, "rb-revoke", "Revoke approval", (_e, cx) => this.change(cx, "Revoke", "unapprove"))))
      .when(open && !r.draft, (el) => el.child(this.button(t, "rb-merge-go", "Merge", (_e, cx) => this.startMerge(cx), { tone: this.merging ? "primary-solid" : "primary", glyph: GLYPH.merge })))
      .child(div().flex_1())
      .when(open, (el) => el.child(this.button(t, "rb-close", "Close", (_e, cx) => { this.confirm = this.confirm === "close" ? null : "close"; cx.notify(); }, { tone: "danger" })))
      .when(r.state === "closed", (el) => el.child(this.button(t, "rb-reopen", "Reopen", (_e, cx) => this.change(cx, "Reopen", "reopen"), { tone: "primary", glyph: GLYPH.refresh })));
    let out = v_flex().gap(8).child(row);
    if (this.merging) out = out.child(this.mergeBox(t, r));
    if (this.confirm === "close" && open) out = out.child(this.closeBox(t, r, `Close ${r.ref} without merging? It can be reopened.`, [["rb-close-go", `Close ${r.ref}`, "close"]]));
    if (this.failed) out = out.child(this.failedBox(t));
    return out;
  }

  // An issue's: start an agent on it, close (GitHub asks completed or not planned) or reopen.
  issueActions(t, r) {
    const open = r.state === "open", gh = this.sel()?.kind === "github";
    const row = h_flex().gap(6).flex_wrap()
      .when(open, (el) => el.child(this.button(t, "rb-start", this.busy === "Start" ? "Starting…" : "Start", (_e, cx) => this.start(cx), { tone: "primary", glyph: GLYPH.engage })))
      .child(div().flex_1())
      .when(open, (el) => el.child(this.button(t, "rb-close", "Close", (_e, cx) => { this.confirm = this.confirm === "close" ? null : "close"; cx.notify(); }, { tone: "danger" })))
      .when(!open, (el) => el.child(this.button(t, "rb-reopen", "Reopen", (_e, cx) => this.change(cx, "Reopen", "reopen"), { tone: "primary", glyph: GLYPH.refresh })));
    let out = v_flex().gap(8).child(row);
    if (this.confirm === "close" && open) out = out.child(this.closeBox(t, r, `Close ${r.ref}? It can be reopened.`,
      gh ? [["rb-close-go", "Completed", "close"], ["rb-close-np", "Not planned", "closeNotPlanned"]] : [["rb-close-go", `Close ${r.ref}`, "close"]]));
    if (this.failed) out = out.child(this.failedBox(t));
    return out;
  }

  // ▶ on an issue, as the list's: it as a bead here (reused while open), then the queue engages it.
  start(cx) {
    const sel = this.sel(), r = this.data;
    if (!sel || !r) return;
    const repo = this.repo(sel), loc = this.where(sel);
    this.act(cx, "Start", async () => {
      const { bead, made } = await importBead(loc, {
        ref: issueRef(repo, r.n, r.url), title: r.title, type: beadTypeOf(r.labels),
        description: issueDescription(repo, { n: r.n, url: r.url }, r.body),
      });
      if (made) notify({ title: `${bead.id} made from #${r.n}`, level: "success", timeout: 4000 });
      engageBead(bead);
      return "keep";
    });
  }

  titleBlock(t, r) {
    return this.edit?.field === "title" ? this.editor(t)
      : h_flex().gap(6).items_start()
        .child(div().flex_1().min_w(0).text_size(15).line_height("21px").font_weight(500).text_color(t.foreground).child(r.title))
        .child(this.pencil(t, "rb-ed-title", "Edit the title", (_e, cx) => this.startEdit("title", cx)));
  }

  labelsRow(t, r) {
    return v_flex().gap(6)
      .child(h_flex().gap(4).items_center().flex_wrap()
        .children(r.labels.map((l, i) => this.tag(t, `rb-l-${i}`, l, (_e, cx) => this.change(cx, "Label", "removeLabel", l), `Take off ${l}`)))
        .when(this.adding?.what !== "label", (el) => el.child(this.plus(t, "rb-l-add", "LABEL", (_e, cx) => this.startAdd("label", cx)))))
      .when(this.adding?.what === "label", (el) => el.child(this.addBox(t, r)));
  }

  // Reviewers or assignees: [{ name, state? }], each with an × when `removable`.
  peopleBlock(t, r, people, removable, empty) {
    const open = r.state === "open", word = this.spec.people;
    const mine = this.me && this.kind === "issues" && !people.some((x) => x.name === this.me);
    return v_flex().gap(4)
      .child(this.heading(t, word, null, null, false, this.adding?.what === "person" ? null : h_flex().gap(4)
        .when(Boolean(mine), (el) => el.child(this.plus(t, "rb-p-me", "ME", (_e, cx) => this.change(cx, "Assign", "addPerson", [this.me]))))
        .when(open || this.kind === "issues", (el) => el.child(this.plus(t, "rb-p-add", "ADD", (_e, cx) => this.startAdd("person", cx))))))
      .when(this.adding?.what === "person", (el) => el.child(this.addBox(t, r)))
      .when(!people.length && this.adding?.what !== "person", (el) => el.child(div().text_size(12).text_color(t.dim).child(empty)))
      .children(people.map((x, i) => h_flex().id(`rb-r-${i}`).gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().font_family(MONO).text_size(11.5).text_color(t.muted).child(`@${x.name}`))
        .when(Boolean(x.state), (el) => el.child(div().font_family(MONO).text_size(10.5).text_color(t[REVIEWER[x.state]?.[1] ?? "dim"]).child((REVIEWER[x.state]?.[0] ?? x.state).toUpperCase())))
        .when(removable(x), (el) => el.child(div().id(`rb-r-${i}-x`).size(16).rounded(3).flex().items_center().justify_center()
          .font_family(MONO).text_size(10.5).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.blocked))
          .tooltip(`Remove @${x.name}`).on_click((_e, cx) => this.change(cx, word.slice(0, -1), "removePerson", x.name)).child(GLYPH.close)))));
  }

  descBlock(t, r) {
    const text = r.body.trim() ? (r.body.length > BODY_MAX ? `${r.body.slice(0, BODY_MAX)}…` : r.body) : "";
    const editing = this.edit?.field === "body";
    return v_flex().gap(5)
      .child(this.heading(t, "Description", null, "rb-h-desc", false,
        editing ? null : this.pencil(t, "rb-ed-body", "Edit the description", (_e, cx) => { this.open["rb-h-desc"] = true; this.startEdit("body", cx); })))
      .when(editing, (e2) => e2.child(this.editor(t)))
      .when(!editing && this.isOpen("rb-h-desc"), (e2) => e2.child(text
        ? renderMarkdown("rb-md-desc", text, t, { onToggle: this.busy ? null : (line, cx) => this.toggle(cx, line) })
        : div().text_size(12).text_color(t.dim).child("No description")));
  }

  // Says a list wasn't all read; a click opens the whole of it on the web.
  cutNote(t, id, text, url) {
    return div().id(id).text_size(11.5).font_family("Geist").text_color(t.accent)
      .cursor_pointer().tooltip("Open in the browser").on_click(() => openLink(url)).child(`${text} on the web`);
  }

  commentsBlock(t, r) {
    const cut = r.cut?.comments === true;
    return v_flex().gap(8)
      .child(this.heading(t, "Comments", `${r.comments.length}${cut ? "+" : ""}`, "rb-h-comments"))
      .when(this.isOpen("rb-h-comments"), (el) => el
        .when(cut, (e2) => e2.child(this.cutNote(t, "rb-cm-cut", "Older comments aren't shown: read them", r.url)))
        .when(!r.comments.length && !cut, (e2) => e2.child(div().text_size(12).text_color(t.dim).child("No comments")))
        .children(r.comments.map((c, i) => v_flex().id(`rb-cm-${i}`).gap(3)
          .child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child(`@${c.author} · ${ago(c.at)}`))
          .child(renderMarkdown(`rb-md-c${i}`, c.body.length > 2000 ? `${c.body.slice(0, 2000)}…` : c.body, t)))))
      .child(Textarea.new(this.comment).px(9).py(6).rounded(4).border_1().border_color(t.input).bg(t.background)
        .text_size(12.5).text_color(t.foreground).font_family("Geist"))
      .child(h_flex().justify_end().child(this.button(t, "rb-cm-add", this.busy === "Comment" ? "Posting…" : "Comment", (_e, cx) => this.postComment(cx), { tone: "primary", glyph: GLYPH.comment })));
  }

  // A linked PR/MR shows in the PRs/MRs brief.
  showReview(x) {
    const sel = this.sel();
    setShared("helm.review", { kind: sel.kind, host: sel.host, path: sel.path, n: x.n, cwd: sel.cwd, on: sel.on ?? null, at: Date.now() });
    run("layout.select", { stack: "helm-work", child: "reviews" });
  }

  issueBody(t, r) {
    const stateColor = r.state === "open" ? t.accent : r.reason === "not planned" ? t.dim : t.done;
    const when = r.state === "closed" ? `closed ${ago(r.closedAt)}` : `opened ${ago(r.created)}`;
    const word = this.sel()?.kind === "gitlab" ? "Merge requests" : "Pull requests";
    return v_flex().p(14).gap(14)
      .child(h_flex().gap(6).items_center().flex_wrap().flex_none()
        .child(this.chip(t, r.state.toUpperCase(), stateColor, "rb-state"))
        .when(Boolean(r.reason), (el) => el.child(this.chip(t, r.reason.toUpperCase(), t.dim, "rb-reason")))
        .child(div().min_w(0).truncate().font_family(MONO).text_size(10.5).text_color(t.dim).child(`@${r.author} · ${when}`)))
      .child(this.titleBlock(t, r))
      .child(v_flex().gap(6)
        .when(Boolean(r.milestone), (el) => el.child(div().min_w(0).truncate().font_family(MONO).text_size(11).text_color(t.muted).child(`\u{f023b} ${r.milestone}`)))
        .child(this.labelsRow(t, r)))
      .child(this.issueActions(t, r))
      .child(this.peopleBlock(t, r, r.assignees.map((name) => ({ name })), () => true, "Nobody assigned"))
      .when(r.links.length > 0, (el) => el.child(v_flex().gap(3)
        .child(this.heading(t, word, String(r.links.length)))
        .children(r.links.map((x, i) => h_flex().id(`rb-lk-${i}`).gap(8).items_center().px(4).rounded(3)
          .cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(`Show ${x.ref} in its brief`).on_click(() => this.showReview(x))
          .child(div().size(6).rounded(3).flex_none().border(1).border_color(x.state === "merged" ? t.done : x.state === "open" ? t.accent : t.dim)
            .bg(x.state === "open" ? "#00000000" : x.state === "merged" ? t.done : t.dim))
          .child(div().flex_none().font_family(MONO).text_size(11).text_color(t.dim).child(x.ref))
          .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(x.state === "open" ? t.foreground : t.muted).child(x.title))
          .child(div().flex_none().font_family(MONO).text_size(10).text_color(x.closes ? t.done : t.dim).child(x.closes ? "CLOSES" : x.state.toUpperCase()))))))
      .child(this.descBlock(t, r))
      .child(this.commentsBlock(t, r));
  }

  body(t, r) {
    if (this.kind === "issues") return this.issueBody(t, r);
    const host = this.sel()?.kind;
    const stateColor = r.state === "merged" ? t.done : r.state === "closed" ? t.dim : r.draft ? t.dim : t.accent;
    const reviewChip = r.review === "approved" ? ["APPROVED", t.done] : r.review === "changes" ? ["CHANGES REQUESTED", t.blocked]
      : r.review === "required" ? ["REVIEW REQUIRED", t.dim] : null;
    const failing = r.checks.filter((c) => c.state === "fail").length, passing = r.checks.filter((c) => c.state === "pass").length;
    const when = r.state === "merged" ? `merged ${ago(r.mergedAt)}` : r.state === "closed" ? `closed ${ago(r.closedAt)}` : `opened ${ago(r.created)}`;
    const groups = [];
    for (const c of r.checks) { const g = groups.find((x) => x.name === c.group); if (g) g.items.push(c); else groups.push({ name: c.group, items: [c] }); }
    const open = r.state === "open";

    const jobsCut = r.cut?.checks === true, files = `${r.size.files}${r.size.more ? "+" : ""}`;
    // All checks done and none failed: the list starts folded, unless some weren't read.
    const quiet = !jobsCut && r.checks.length > 0 && !r.checks.some((c) => c.state === "fail" || c.state === "running" || c.state === "pending");
    const merge = r.merge && r.draft ? { ok: false, text: "Draft: mark it ready before merging" } : r.merge;
    // GitHub only withdraws a request (someone who reviewed stays); GitLab removes any reviewer.
    const removable = (x) => open && (host === "gitlab" || x.state === "requested");
    return v_flex().p(14).gap(14)
      // State, review, draft, then who and when
      .child(h_flex().gap(6).items_center().flex_wrap().flex_none()
        .child(this.chip(t, (r.state === "open" && r.draft ? "DRAFT" : r.state).toUpperCase(), stateColor, "rb-state"))
        .when(Boolean(reviewChip), (el) => el.child(this.chip(t, reviewChip[0], reviewChip[1], "rb-review")))
        .when(Boolean(merge && merge.ok === false && !r.draft), (el) => el.child(this.chip(t, /onflict/.test(merge.text) ? "CONFLICTS" : "BLOCKED", t.blocked, "rb-merge")))
        .child(div().min_w(0).truncate().font_family(MONO).text_size(10.5).text_color(t.dim).child(`@${r.author} · ${when}`)))
      .child(this.titleBlock(t, r))
      // Branches, size, labels
      .child(v_flex().gap(6)
        .child(div().min_w(0).truncate().font_family(MONO).text_size(11).text_color(t.muted).child(`${GLYPH.branch} ${r.head} → ${r.base}`))
        .child(h_flex().gap(10).items_center()
          .child(div().font_family(MONO).text_size(11).text_color(r.size.additions ? t.done : t.dim).child(`+${r.size.additions}`))
          .child(div().font_family(MONO).text_size(11).text_color(r.size.deletions ? t.blocked : t.dim).child(`−${r.size.deletions}`))
          .child(div().font_family(MONO).text_size(11).text_color(t.dim).child(`${files} file${r.size.files === 1 ? "" : "s"}`)))
        .when(r.cut?.files === true, (el2) => el2.child(this.cutNote(t, "rb-size-cut", "Line counts are partial: see the diff", `${r.url}/diffs`)))
        .child(this.labelsRow(t, r)))
      // The bead it's for
      .when(Boolean(this.bead), (el) => el.child(h_flex().id("rb-bead").gap(8).items_center().px(8).py(5).rounded(4).border(1).border_color(t.border)
        .cursor_pointer().hover((s) => s.bg(t.hover)).tooltip("Show the bead in Beads").on_click(() => this.showBead())
        .child(label("Bead", t.dim, 9))
        .child(div().flex_none().font_family(MONO).text_size(11).text_color(t.accent).child(this.bead.id))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(this.bead.status === "closed" ? t.muted : t.foreground).child(this.bead.title ?? ""))
        .when(this.bead.status === "closed", (el) => el.child(div().font_family(MONO).text_size(10).text_color(t.done).child("CLOSED")))))
      // What can be done to it
      .child(this.actions(t, r))
      // Merge readiness (open only)
      .when(Boolean(merge?.text), (el) => el.child(h_flex().gap(8).items_center()
        .child(div().font_family(MONO).text_size(12).text_color(merge.ok === true ? t.done : merge.ok === false && !r.draft ? t.blocked : t.dim)
          .child(merge.ok === true ? GLYPH.merge : merge.ok === false ? GLYPH.blocked : CHECK.pending.glyph))
        .child(div().text_size(12).text_color(t.muted).child(merge.text))))
      // Checks: GitHub's check runs, or the GitLab pipeline's jobs by stage
      .child(v_flex().gap(5)
        .child(this.heading(t, "Checks", r.checks.length ? `${passing}/${r.checks.length}${jobsCut ? "+" : ""} passed${failing ? ` · ${failing} failed` : ""}` : null, "rb-h-checks", quiet))
        .when(this.isOpen("rb-h-checks", quiet), (el) => el
          .when(jobsCut, (e2) => e2.child(this.cutNote(t, "rb-c-cut", "Not every job is listed: see the pipeline", r.pipeline?.url ?? r.url)))
          .when(!r.checks.length, (e2) => e2.child(div().text_size(12).text_color(t.dim).child(r.pipeline ? "No jobs" : "No checks ran")))
          .children(groups.map((g, gi) => v_flex().gap(2)
            .when(Boolean(g.name), (e2) => e2.child(div().font_family(MONO).text_size(9.5).text_color(t.dim).child(g.name)))
            .children(g.items.map((c, i) => h_flex().id(`rb-c-${gi}-${i}`).gap(8).items_center().px(4).rounded(3)
              .when(Boolean(c.url), (e3) => e3.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => openLink(c.url)))
              .child(div().w(14).flex_none().font_family(MONO).text_size(11.5).text_color(t[CHECK[c.state]?.tone ?? "dim"]).child(CHECK[c.state]?.glyph ?? ""))
              .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(c.state === "fail" ? t.foreground : t.muted).child(c.name))))))))
      .child(this.peopleBlock(t, r, r.reviewers, removable, "None requested"))
      .child(this.descBlock(t, r))
      .child(this.commentsBlock(t, r))
      // Files
      .child(v_flex().gap(3)
        .child(this.heading(t, "Files", files, "rb-h-files"))
        .when(this.isOpen("rb-h-files"), (el) => el
          .children(r.files.slice(0, FILES_SHOWN).map((f, i) => h_flex().id(`rb-f-${i}`).gap(8).items_center()
            .child(div().flex_1().min_w(0).truncate().font_family(MONO).text_size(11).text_color(t.muted).child(f.path))
            .child(div().flex_none().font_family(MONO).text_size(10.5).text_color(f.additions ? t.done : t.dim).child(`+${f.additions ?? "?"}`))
            .child(div().flex_none().font_family(MONO).text_size(10.5).text_color(f.deletions ? t.blocked : t.dim).child(`−${f.deletions ?? "?"}`))))
          .when(r.files.length > FILES_SHOWN, (e2) => e2.child(div().font_family(MONO).text_size(10.5).text_color(t.dim)
            .child(`+${r.size.files - FILES_SHOWN}${r.size.more ? "+" : ""} more: open it in the browser`)))));
  }

  // The folder's host, so the header says PR or MR before anything is picked.
  followHost(cx) {
    const loc = location(), key = JSON.stringify(loc);
    if (key === this.hostKey || checking()) return;
    this.hostKey = key;
    cx.spawn(async (cx) => {
      const r = loc.cwd ? await exec("git", ["remote", "get-url", "origin"], { cwd: loc.cwd, on: loc.on, timeout: 5000 }).catch(() => null) : null;
      const kind = r?.code === 0 ? (await originRepo(r.stdout, loc.on)).kind : null;
      if (key !== this.hostKey || kind === this.hostKind) return;
      this.hostKind = kind;
      cx.notify();
    });
  }

  render(cx) {
    const t = theme();
    this.followHost(cx);
    const sel = this.sel();
    const key = sel?.n ? JSON.stringify([sel.host, sel.path, sel.n]) : null;
    if (key !== this.key) {
      // Text states can't be freed while drawing: let go of them after.
      const loose = [this.edit?.state, this.adding?.state];
      this.edit = null; this.conflict = null; this.adding = null; this.confirm = null; this.failed = null; this.merging = null;
      cx.spawn(async () => { for (const st of loose) st?.release(); });
      if (this.key !== null) this.clearComment = true;
      this.key = key; this.data = null; this.error = null; this.bead = null; this.open = {};
      if (key) this.load(cx);
    }
    if (this.clearComment) { this.clearComment = false; cx.spawn(async () => this.comment?.set_value("")); }
    const word = this.spec.word(sel?.kind ?? this.hostKind);
    const r = this.data;

    const head = v_flex().flex_none()
      .child(h_flex().h(38).px(12).gap(8).items_center().border_b(1).border_color(t.border)
        .child(label(`${word} brief`, t.muted, 11))
        .when(Boolean(this.busy), (el) => el.child(div().font_family(MONO).text_size(10.5).text_color(t.accent)
          .loop("opacity", { from: 0.4, to: 1, period: 900 }).child(`${this.busy.toUpperCase()}…`)))
        .child(div().flex_1())
        .when(Boolean(sel?.n), (el) => el
          .child(div().font_family(MONO).text_size(12).text_color(t.accent).child(sel.kind === "gitlab" && this.kind === "reviews" ? `!${sel.n}` : `#${sel.n}`))
          .child(div().id("rb-refresh").size(22).rounded(4).flex().items_center().justify_center()
            .font_family(MONO).text_size(13).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
            .tooltip("Reload").on_click((_e, cx) => this.load(cx)).child(GLYPH.refresh))
          .when(Boolean(r?.url), (e2) => e2.child(div().id("rb-open").h(22).px(7).rounded(4).flex().items_center().border(1).border_color(t.border)
            .font_family(LABEL_FONT()).font_weight(600).text_size(9.5).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
            .tooltip("Open in the browser").on_click(() => openLink(r.url)).child("OPEN")))))
      .child(div().relative().h(2).w_full().flex_none().overflow_hidden()
        .when(this.loading, (el) => el.child(div().absolute().top(0).h(2).w(48).rounded(1).bg(t.accent)
          .loop("left", { from: -48, to: 320, period: 1400 }))));

    const what = word === "MR" ? "merge request" : word === "PR" ? "pull request" : "issue";
    let body;
    if (!sel?.n) body = v_flex().p(16).gap(6)
      .child(label("Nothing selected", t.dim, 11))
      .child(div().text_size(12).text_color(t.muted).font_family("Geist").child(`Pick ${what === "issue" ? "an" : "a"} ${what} in the list above.`));
    else if (this.error) body = v_flex().p(16).gap(6)
      .child(label(`Couldn't read ${word === "MR" ? "!" : "#"}${sel.n}`, t.blocked, 11))
      .child(div().font_family(MONO).text_size(11).text_color(t.dim).child(this.error));
    else if (!r) body = v_flex();
    else body = this.body(t, r);

    return v_flex().size_full().min_h(0).bg(t.chrome).font_family(LABEL_FONT())
      .child(head)
      .child(v_flex().id("rb-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(body));
  }
}
