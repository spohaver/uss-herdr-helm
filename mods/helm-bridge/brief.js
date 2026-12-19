import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { spaces, exec, theme, shared, setShared, window, checking, notify } from "herdr";
import { renderMarkdown, toggleLine } from "./markdown.js";
import { LABEL_FONT, MONO, PRIORITY, GLYPH, label, location, beadForTab, bd, bdErrorLine, requestRefresh, noteClosed } from "./common.js";

// Text fields the brief shows and edits, in order, with their bd update flag.
const FIELDS = [
  { key: "acceptance_criteria", name: "Acceptance", flag: "--acceptance" },
  { key: "description", name: "Description", flag: "--description" },
  { key: "design", name: "Design", flag: "--design" },
  { key: "notes", name: "Notes", flag: "--notes" },
];

const first = (j) => (Array.isArray(j) ? j[0] : j) ?? null;

// Writes one field as the person left it. bd 1.4.0 won't replace or empty notes unasked:
// new text needs --force and none at all --clear-notes. 1.3.x takes --force too, but has
// no --clear-notes.
async function writeField(id, flag, value, tgt) {
  const update = (...args) => bd(["update", id, ...args], tgt, { json: false });
  if (flag !== "--notes") return update(flag, value);
  if (value) return update(flag, value, "--force");
  try { await update("--clear-notes"); }
  catch (e) {
    if (!/unknown flag/i.test(String(e?.message))) throw e;
    await update(flag, value);
  }
}
// Which bead an edit belongs to. Not the folder: a tab and the queue can name the same
// bead from different ones, and a shell's `cd` changes a tab's.
const beadKey = (tgt) => (tgt ? `${tgt.on ?? ""}|${tgt.id}` : null);
const changed = (edit) => edit.state.value() !== edit.original;
// The boxes that hold typed text beside the fields. Made outside render only.
const closeState = (value = "") => InputState.new({ placeholder: "Reason (optional): done, won't do, duplicate…", value });
function answerState(kind, value = "") {
  const state = kind === "respond"
    ? TextareaState.new({ placeholder: "Your answer. It's added as a comment and the bead closes.", rows: 3, value })
    : InputState.new({ placeholder: "Reason (optional): no longer needed, decided elsewhere…", value });
  if (kind === "respond") state.set_auto_grow(3, 10);
  return state;
}
const day = (iso) => {
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
const assignState = (value = "") => InputState.new({ value, placeholder: "Name" });
const when = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && !isNaN(d) ? d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
};

export class Brief {
  constructor(view) {
    this.view = view;
    this.key = null;
    this.token = 0;
    this.drafts = new Map();  // beadKey -> Map(field key -> an edit with changes), set aside: the brief moved, or another field's pencil was picked
    this.notes = new Map();   // beadKey -> { comment, closing, answer, assign } typed text, set aside the same way
    this.applied = null;      // the beadKey the comment, close and answer boxes belong to right now
    this.reset();
  }

  // Clears what the panel shows for a bead. Text states can't be made or freed while
  // drawing, so this returns them for the caller to free outside render.
  reset() {
    const loose = [this.edit?.state, this.closing?.state, this.assigning?.state, this.answering?.state];
    this.bead = null;
    this.comments = [];
    this.error = null;
    this.busy = null;       // what's running, for the status line
    this.edit = null;       // { key, flag, name, state, multiline, base, original, saving, conflict }
    this.closing = null;    // { state } while asking for a close reason
    this.del = null;        // { preview } | { blocked }
    this.picking = false;   // the priority picker
    this.assigning = null;  // { state } while choosing an assignee
    this.answering = null;  // { kind: "respond" | "dismiss", state } for a bead labeled "human"
    return loose;
  }

  endEdit() {
    this.edit?.state.release();
    this.edit = null;
  }

  // Ends one particular edit, wherever it is now: a save finishes after the brief has moved.
  drop(edit, key) {
    if (this.edit === edit) this.endEdit();
    else {
      const m = this.drafts.get(key);
      for (const [k, e] of m ?? []) if (e === edit) { this.takeDraft(key, k); edit.state.release(); }
    }
  }

  parkDraft(key, edit) {
    const m = this.drafts.get(key) ?? new Map();
    const old = m.get(edit.key);
    if (old && old !== edit) old.state.release();
    m.delete(edit.key);   // newest last
    m.set(edit.key, edit);
    this.drafts.set(key, m);
  }

  // Takes a bead's set-aside edit out of the pile: the one for `field`, else the newest.
  takeDraft(key, field) {
    const m = this.drafts.get(key);
    if (!m?.size) return null;
    const k = field ?? [...m.keys()].pop();
    const e = m.get(k) ?? null;
    m.delete(k);
    if (!m.size) this.drafts.delete(key);
    return e;
  }

  // Whether the shown bead has unsaved text set aside for this field.
  hasDraft(field) {
    return Boolean(this.key && this.drafts.get(beadKey(JSON.parse(this.key)))?.has(field));
  }

  // Sets aside what was typed in the comment, close-reason and Respond/Dismiss boxes for
  // the bead they belong to. Returns whether a comment was set aside, so its box can be
  // blurred. Skipped while the boxes still wait to be filled for `from` (a quick double
  // move), so that bead's saved text isn't overwritten.
  noteAside(from) {
    if (!from || this.applied !== from) return false;
    const n = {};
    const comment = this.comment?.value() ?? "", closing = this.closing?.state.value() ?? "";
    if (comment.trim()) n.comment = comment;
    if (closing.trim()) n.closing = closing;
    // Only a name that differs from the bead's own is worth keeping.
    const name = this.assigning?.state.value() ?? "";
    if (this.assigning && name !== (this.bead?.assignee ?? "")) n.assign = name;
    const answer = this.answering?.state.value() ?? "";
    if (answer.trim()) n.answer = { kind: this.answering.kind, value: answer };
    if (Object.keys(n).length) this.notes.set(from, n); else this.notes.delete(from);
    return Boolean(n.comment);
  }

  // Fills the boxes for the bead now shown with what was set aside for it (or empties them).
  // Makes text states, so never from render.
  applyNotes(to) {
    const n = this.notes.get(to);
    this.notes.delete(to);   // the live boxes hold it now
    if (this.comment && (n?.comment || this.comment.value())) this.comment.set_value(n?.comment ?? "");
    if (n?.assign != null && !this.assigning) this.assigning = { state: assignState(n.assign) };
    if (n?.closing != null && !this.closing) this.closing = { state: closeState(n.closing) };
    if (n?.answer && !this.answering) this.answering = { kind: n.answer.kind, state: answerState(n.answer.kind, n.answer.value) };
    this.applied = to;
  }

  // Moves the panel from one bead to another. An edit with changes is set aside and comes
  // back with its bead; anything else open is closed. Called from render, so it only
  // returns what to free, blur and announce afterwards.
  moveTo(from, to) {
    let kept = null, parked = null;
    if (this.edit && from === to) { kept = this.edit; this.edit = null; }
    else if (this.edit && changed(this.edit)) { parked = this.edit; this.edit = null; this.parkDraft(from, parked); }
    const typed = this.noteAside(from);
    const loose = this.reset();
    this.edit = kept ?? this.takeDraft(to) ?? null;
    return { loose, parked, typed };
  }

  init(cx) {
    // The add-comment box lives as long as the panel; its text moves in and out of `notes`.
    this.comment = TextareaState.new({ placeholder: "Add a comment", rows: 2 });
    if (checking()) return;
    cx.timer.every(30000, (cx) => {
      // Don't reload under someone typing.
      if (window()?.visible === false || !this.key || this.edit || this.closing || this.answering) return;
      this.load(JSON.parse(this.key), cx);
    });
  }

  // Reads the bead and its comments; never throws.
  async fetch(tgt) {
    try {
      const [b, c] = await Promise.all([
        bd(["show", tgt.id], tgt),
        bd(["comments", tgt.id], tgt).catch(() => []),
      ]);
      return { bead: first(b), comments: Array.isArray(c) ? c : [], error: null };
    } catch (e) { return { bead: null, comments: [], error: String(e?.message ?? e) }; }
  }

  // The name `bd update --claim` assigns there: bd's actor, which is BEADS_ACTOR, else
  // BD_ACTOR, else `actor` in bd's config, else git's user.name, else USER.
  async whoAmI(tgt) {
    const at = `${tgt.on ?? ""}|${tgt.cwd}`;
    if (this.meFor === at) return this.me;
    const ask = async (cmd, args) => {
      try {
        const r = await exec(cmd, args, { cwd: tgt.cwd, on: tgt.on, timeout: 5000 });
        return r.code === 0 ? r.stdout.trim() || null : null;
      } catch { return null; }
    };
    const config = async () => (await bd(["config", "get", "actor"], tgt).catch(() => null))?.value || null;
    this.me = await ask("printenv", ["BEADS_ACTOR"]) ?? await ask("printenv", ["BD_ACTOR"]) ?? await config()
      ?? await ask("git", ["config", "user.name"]) ?? await ask("printenv", ["USER"]);
    this.meFor = at;
    return this.me;
  }

  startAssign(cx) {
    if (this.assigning) { this.endAssign(); cx.notify(); return; }
    this.assigning = { state: assignState(this.bead?.assignee ?? "") };
    this.assigning.state.focus();
    cx.notify();
    const key = this.key;
    if (key) cx.spawn(async (cx) => { await this.whoAmI(JSON.parse(key)); cx.notify(); });
  }

  endAssign() {
    this.assigning?.state.release();
    this.assigning = null;
  }

  // An empty name clears the assignee.
  assign(cx, name) {
    const id = this.bead?.id;
    this.endAssign();
    if (!id || (name || null) === (this.bead?.assignee || null)) { cx.notify(); return; }
    this.act(cx, name ? "Assign" : "Unassign", (tgt) => bd(["update", id, "--assignee", name], tgt, { json: false }));
  }

  assignRow(t, b) {
    const typed = () => this.assigning.state.value().trim();
    return v_flex().gap(6)
      .child(Input.new(this.assigning.state).h(30).px(9).rounded(4).border_1().border_color(t.accent).bg(t.background)
        .text_size(12.5).text_color(t.foreground).font_family("Geist"))
      .child(h_flex().gap(6).flex_wrap()
        .when(Boolean(this.me && this.me !== b.assignee), (el) => el.child(this.button(t, "as-me", `Me (${this.me})`, (_e, cx) => this.assign(cx, this.me))))
        .when(Boolean(b.assignee), (el) => el.child(this.button(t, "as-clear", "Unassign", (_e, cx) => this.assign(cx, ""))))
        .child(div().flex_1())
        .child(this.button(t, "as-cancel", "Cancel", (_e, cx) => { this.endAssign(); cx.notify(); }))
        .child(this.button(t, "as-go", "Assign", (_e, cx) => this.assign(cx, typed()), { tone: "primary-solid" })));
  }

  show(r) { this.bead = r.bead; this.comments = r.comments; this.error = r.error; }

  load(tgt, cx) {
    if (checking() || !tgt) return;
    const token = ++this.token;
    cx.spawn(async (cx) => {
      const r = await this.fetch(tgt);
      if (token !== this.token) return;
      // A picked bead whose folder is gone (its worktree swept or removed): forget the pick,
      // so the brief says nothing is selected instead of showing the exec error.
      if (!tgt.fromTab && /No such file or directory/.test(String(r.error ?? "")) && shared("helm.bead")?.id === tgt.id) {
        setShared("helm.bead", null);
        return;
      }
      this.show(r);
      cx.notify();
    });
  }

  // Runs a write, then reloads this bead and the queue. `fn` may return "keep" to skip the reload.
  act(cx, what, fn) {
    if (this.busy || !this.key) return;
    const tgt = JSON.parse(this.key), key = this.key;
    this.busy = what; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const keep = (await fn(tgt)) === "keep";
        requestRefresh();
        // Reload here, in this task, so the panel shows the change straight away.
        if (!keep && this.key === key) {
          const token = ++this.token;
          const r = await this.fetch(tgt);
          if (token === this.token && this.key === key) this.show(r);
        }
      } catch (e) {
        notify({ title: `${what} failed`, body: String(e?.message ?? e), level: "error" });
      } finally {
        this.busy = null;
        cx.notify();
      }
    });
  }

  // --- editing a field --------------------------------------------------------

  startEdit(field, cx) {
    const bk = this.key ? beadKey(JSON.parse(this.key)) : null;
    if (this.edit?.key === field.key) return;
    // Another field's editor with changes is set aside, not thrown away.
    if (this.edit && bk && changed(this.edit)) {
      const old = this.edit;
      old.state.blur();
      this.parkDraft(bk, old);
      this.edit = null;
      if (!old.saving) notify({ title: `Unsaved ${old.name.toLowerCase()} edit kept`,
        body: "Click its pencil to reopen it.", level: "warning", timeout: 4000 });
    } else this.endEdit();
    const back = bk ? this.takeDraft(bk, field.key) : null;
    if (back) { this.edit = back; back.state.focus(); cx.notify(); return; }
    const value = this.bead?.[field.key] ?? "";
    const multiline = field.key !== "title";
    const state = multiline ? TextareaState.new({ value, rows: 6 }) : InputState.new({ value });
    if (multiline) state.set_auto_grow(4, 16);
    // `base` is the field's own text: claims, comments and status changes don't conflict.
    this.edit = { ...field, state, multiline, base: value, original: state.value(), saving: false, conflict: null };
    state.focus();
    cx.notify();
  }

  save(cx, overwrite = false) {
    const e = this.edit, id = this.bead?.id;
    if (!e || !id || this.busy) return;
    const value = e.state.value();
    e.saving = true;
    this.act(cx, "Save", async (tgt) => {
      try {
        if (!overwrite) {
          const fresh = first(await bd(["show", id], tgt));
          if (fresh && (fresh[e.key] ?? "") !== e.base) { e.conflict = fresh; return "keep"; }
        }
        await writeField(id, e.flag, value, tgt);
        this.drop(e, beadKey(tgt));
      } finally { e.saving = false; }
    });
  }

  // A click on a checkbox or radio in a field: saves the field with that line changed,
  // unless someone changed that field since it was shown (then it says so and shows theirs).
  toggle(cx, field, line) {
    const id = this.bead?.id, shown = this.bead?.[field.key] ?? "";
    if (!id) return;
    this.act(cx, "Save", async (tgt) => {
      const fresh = first(await bd(["show", id], tgt));
      if (!fresh || (fresh[field.key] ?? "") !== shown) {
        notify({ title: "Not saved", body: `${field.name} of ${id} changed since it was shown. Here is the new text: click again if you still want to.`, level: "warning", timeout: 6000 });
        return;
      }
      await writeField(id, field.flag, toggleLine(shown, line), tgt);
    });
  }

  // --- delete, guarded --------------------------------------------------------

  // A dry run first. bd's --force both confirms and orphans dependents, so it is only
  // ever sent after a dry run that succeeds with nothing orphaned.
  async preview(tgt, id) {
    const r = await exec("bd", ["delete", id, "--dry-run", "--json"], { cwd: tgt.cwd, on: tgt.on, timeout: 20000 });
    if (r.code !== 0) {
      const why = bdErrorLine(r);
      return { blocked: /dependents/i.test(why) ? "Other beads depend on this one, so it can't be deleted without orphaning or deleting them. Close it instead, or remove those dependencies first." : why };
    }
    const p = JSON.parse(r.stdout.trim() || "{}");
    if ((p.would_orphan ?? 0) > 0) return { blocked: `Deleting would orphan ${p.would_orphan} other bead(s). Close it instead.` };
    if ((p.would_delete ?? 0) !== 1) return { blocked: `The preview would delete ${p.would_delete} beads; the helm only deletes one at a time.` };
    return { preview: p };
  }

  askDelete(cx) {
    const id = this.bead?.id;
    this.act(cx, "Delete preview", async (tgt) => { this.del = await this.preview(tgt, id); return "keep"; });
  }

  doDelete(cx) {
    const id = this.bead?.id, key = this.key;
    this.act(cx, "Delete", async (tgt) => {
      const again = await this.preview(tgt, id);   // nothing changed since the preview?
      if (!again.preview) { this.del = again; return "keep"; }
      await bd(["delete", id, "--force"], tgt, { json: false });
      notify({ title: `Deleted ${id}`, level: "success", timeout: 4000 });
      if (shared("helm.bead")?.id === id) setShared("helm.bead", null);
      for (const e of this.drafts.get(beadKey(tgt))?.values() ?? []) e.state.release();
      this.drafts.delete(beadKey(tgt));
      this.notes.delete(beadKey(tgt));
      if (this.key === key) {   // not another bead's panel
        for (const st of this.reset()) st?.release();
        this.comment?.set_value("");
      }
      return "keep";
    });
  }

  // --- drawing ----------------------------------------------------------------

  button(t, id, text, action, { tone = "plain", glyph = null } = {}) {
    const color = tone === "danger" ? t.blocked : tone === "primary" ? t.accent : t.muted;
    const fill = tone === "danger-solid" ? t.blocked : tone === "primary-solid" ? t.accent : null;
    return h_flex().id(id).h(24).px(8).gap(5).items_center().rounded(4).flex_none()
      .border_1().border_color(fill ?? (tone === "plain" ? t.border : color))
      .bg(fill ?? "#00000000")
      .hover((s) => s.bg(fill ?? t.hover))
      .on_click(action)
      .when(Boolean(glyph), (el) => el.child(div().font_family(MONO).text_size(12).text_color(fill ? t.accent_foreground : color).child(glyph)))
      .when(Boolean(text), (el) => el.child(div().font_family(LABEL_FONT()).font_weight(600).text_size(10)
        .text_color(fill ? t.accent_foreground : color).child(text.toUpperCase())));
  }

  pencil(t, id, action, lit = false) {
    return div().id(id).size(18).rounded(3).flex().items_center().justify_center().flex_none()
      .font_family(MONO).text_size(11.5).text_color(lit ? t.accent : t.dim).hover((s) => s.bg(t.hover).text_color(t.accent))
      .on_click(action).child(GLYPH.pencil);
  }

  editor(t) {
    const e = this.edit;
    const box = (e.multiline ? Textarea.new(e.state) : Input.new(e.state).h(32))
      .px(9).py(6).rounded(4).border_1().border_color(t.accent).bg(t.background)
      .text_size(12.5).text_color(t.foreground).font_family("Geist");
    return v_flex().gap(6)
      .child(box)
      .when(Boolean(e.conflict), (el) => el.child(v_flex().p(8).gap(6).rounded(4).border_1().border_color(t.blocked)
        .child(div().text_size(12).text_color(t.blocked).font_family("Geist")
          .child(`Changed by someone else since you opened it (${when(e.conflict.updated_at)}). Saving now replaces their version of this field.`))
        .child(h_flex().gap(6)
          .child(this.button(t, "cf-over", "Save mine anyway", (_e, cx) => this.save(cx, true), { tone: "danger" }))
          .child(this.button(t, "cf-drop", "Drop my edit", (_e, cx) => { this.endEdit(); this.load(JSON.parse(this.key), cx); })))))
      .when(!e.conflict, (el) => el.child(h_flex().gap(6).justify_end()
        .child(this.button(t, "ed-cancel", "Cancel", (_e, cx) => { this.endEdit(); cx.notify(); }))
        .child(this.button(t, "ed-save", this.busy === "Save" ? "Saving…" : "Save", (_e, cx) => this.save(cx), { tone: "primary-solid" }))));
  }

  section(t, field) {
    const editing = this.edit?.key === field.key;
    const text = this.bead?.[field.key];
    if (!editing && !text?.trim()) return null;
    return v_flex().gap(5).flex_none()
      .child(h_flex().gap(8).items_center()
        .child(label(field.name, t.dim, 9.5))
        .child(div().flex_1().h(1).bg(t.border))
        .when(!editing, (el) => el.child(this.pencil(t, `ed-${field.key}`, (_e, cx) => this.startEdit(field, cx), this.hasDraft(field.key)))))
      .child(editing ? this.editor(t)
        : renderMarkdown(`md-${field.key}`, text, t, { onToggle: (line, cx) => this.toggle(cx, field, line) }));
  }

  actions(t, b) {
    const status = b.status ?? "open";
    const claimed = status === "in_progress";
    const closed = status === "closed";
    const deferred = status === "deferred";
    // beads' "human" label: a person answers it (bd human respond / dismiss); an agent may only research.
    const human = !closed && (b.labels ?? []).includes("human");
    const row = h_flex().gap(6).flex_wrap()
      .when(human, (el) => el
        .child(this.button(t, "a-respond", "Respond", (_e, cx) => this.startAnswer("respond", cx), { tone: "primary", glyph: GLYPH.comment }))
        .child(this.button(t, "a-dismiss", "Dismiss", (_e, cx) => this.startAnswer("dismiss", cx)))
        .child(this.button(t, "a-research", "Agent to research", () => {
          const { cwd, on } = JSON.parse(this.key);
          setShared("helm.engage", { id: b.id, title: b.title, cwd, on, research: true, at: Date.now() });
        }, { glyph: GLYPH.engage })))
      .when(deferred, (el) => el.child(this.button(t, "a-undefer", "Undefer", (_e, cx) =>
        this.act(cx, "Undefer", (tgt) => bd(["undefer", b.id], tgt, { json: false })), { tone: "primary", glyph: GLYPH.refresh })))
      .when(!human && !closed && !claimed && !deferred, (el) => el.child(this.button(t, "a-claim", "Claim", (_e, cx) =>
        this.act(cx, "Claim", (tgt) => bd(["update", b.id, "--claim"], tgt, { json: false })), { tone: "primary", glyph: GLYPH.engage })))
      .when(claimed, (el) => el.child(this.button(t, "a-release", "Release", (_e, cx) =>
        this.act(cx, "Release", (tgt) => bd(["update", b.id, "--status", "open", "--assignee", ""], tgt, { json: false })))))
      .when(!closed && !human, (el) => el.child(this.button(t, "a-close", "Close", (_e, cx) => {
        this.closing = { state: closeState() };
        this.closing.state.focus(); cx.notify();
      }, { glyph: GLYPH.check })))
      .when(closed, (el) => el.child(this.button(t, "a-reopen", "Reopen", (_e, cx) =>
        this.act(cx, "Reopen", (tgt) => bd(["reopen", b.id], tgt, { json: false })), { tone: "primary", glyph: GLYPH.refresh })))
      .child(div().flex_1())
      // Opens the guarded confirm box (a dry run first); clicking again closes it.
      .child(this.button(t, "a-delete", "Delete", (_e, cx) => {
        if (this.del) { this.del = null; cx.notify(); } else this.askDelete(cx);
      }, { tone: "danger", glyph: GLYPH.trash }));

    let out = v_flex().gap(8).child(row);
    if (this.closing) {
      out = out.child(v_flex().gap(6)
        .child(Input.new(this.closing.state).h(30).px(9).rounded(4).border_1().border_color(t.accent).bg(t.background)
          .text_size(12.5).text_color(t.foreground).font_family("Geist"))
        .child(h_flex().gap(6).justify_end()
          .child(this.button(t, "cl-cancel", "Cancel", (_e, cx) => { this.closing.state.release(); this.closing = null; cx.notify(); }))
          .child(this.button(t, "cl-go", `Close ${b.id}`, (_e, cx) => {
            const reason = this.closing.state.value().trim();
            this.closing.state.release(); this.closing = null;
            this.act(cx, "Close", async (tgt) => { await bd(["close", b.id, ...(reason ? ["--reason", reason] : [])], tgt, { json: false }); noteClosed(b.id); });
          }, { tone: "primary-solid" }))));
    }
    if (this.answering) out = out.child(this.answerBox(t, b));
    if (this.del) out = out.child(this.deleteBox(t, b));
    return out;
  }

  startAnswer(kind, cx) {
    this.answering?.state.release();
    const state = answerState(kind);
    this.answering = { kind, state };
    state.focus();
    cx.notify();
  }

  answerBox(t, b) {
    const { kind, state } = this.answering;
    const box = kind === "respond" ? Textarea.new(state).px(9).py(6) : Input.new(state).h(30).px(9);
    const done = (_e, cx) => { this.answering.state.release(); this.answering = null; cx.notify(); };
    return v_flex().gap(6)
      .child(box.rounded(4).border_1().border_color(t.accent).bg(t.background).text_size(12.5).text_color(t.foreground).font_family("Geist"))
      .child(h_flex().gap(6).justify_end()
        .child(this.button(t, "an-cancel", "Cancel", done))
        .child(this.button(t, "an-go", kind === "respond" ? "Respond and close" : `Dismiss ${b.id}`, (_e, cx) => {
          const text = state.value().trim();
          if (kind === "respond" && !text) return;
          state.release(); this.answering = null;
          this.act(cx, kind === "respond" ? "Respond" : "Dismiss", async (tgt) => {
            await bd(kind === "respond"
              ? ["human", "respond", b.id, "--response", text]
              : ["human", "dismiss", b.id, ...(text ? ["--reason", text] : [])], tgt, { json: false });
            noteClosed(b.id);
          });
        }, { tone: "primary-solid" })));
  }

  deleteBox(t, b) {
    const box = v_flex().p(10).gap(8).rounded(4).border_1().border_color(t.blocked).bg(`${t.blocked.slice(0, 7)}14`);
    if (this.del.blocked) {
      return box
        .child(h_flex().gap(6).items_center()
          .child(div().font_family(MONO).text_size(13).text_color(t.blocked).child(GLYPH.alert))
          .child(label("Can't delete", t.blocked, 10.5)))
        .child(div().text_size(12).text_color(t.muted).font_family("Geist").child(this.del.blocked))
        .child(h_flex().gap(6).justify_end()
          .child(this.button(t, "dl-ok", "OK", (_e, cx) => { this.del = null; cx.notify(); })));
    }
    const p = this.del.preview;
    const extras = [
      p.would_remove_dependencies ? `${p.would_remove_dependencies} dependency link(s)` : null,
      p.would_remove_labels ? `${p.would_remove_labels} label(s)` : null,
      p.would_remove_events ? `${p.would_remove_events} history event(s)` : null,
    ].filter(Boolean);
    return box
      .child(h_flex().gap(6).items_center()
        .child(div().font_family(MONO).text_size(13).text_color(t.blocked).child(GLYPH.trash))
        .child(label(`Permanently delete ${b.id}?`, t.blocked, 10.5)))
      .child(div().text_size(12).line_height("17px").text_color(t.muted).font_family("Geist")
        .child(`This removes the bead${extras.length ? ` along with ${extras.join(", ")}` : ""}. It can't be undone. Closing keeps the record and its history.`))
      .child(h_flex().gap(6).justify_end().flex_wrap()
        .child(this.button(t, "dl-cancel", "Cancel", (_e, cx) => { this.del = null; cx.notify(); }))
        .child(this.button(t, "dl-close", "Close instead", (_e, cx) => {
          this.del = null;
          this.closing = { state: closeState("won't do") }; this.closing.state.focus(); cx.notify();
        }))
        .child(this.button(t, "dl-go", this.busy === "Delete" ? "Deleting…" : "Delete permanently", (_e, cx) => this.doDelete(cx), { tone: "danger-solid" })));
  }

  commentsBlock(t, b) {
    const list = this.comments.map((c, i) => v_flex().gap(3).py(6).border_t(i ? 1 : 0).border_color(t.border)
      .child(h_flex().gap(8)
        .child(div().font_family(LABEL_FONT()).font_weight(600).text_size(10.5).text_color(t.muted).child(c.author ?? c.actor ?? c.created_by ?? "—"))
        .child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child(when(c.created_at ?? c.timestamp))))
      .child(renderMarkdown(`md-c${i}`, c.text ?? c.body ?? c.content ?? "", t)));
    return v_flex().gap(6).flex_none()
      .child(h_flex().gap(8).items_center()
        .child(label("Comments", t.dim, 9.5))
        .child(div().flex_1().h(1).bg(t.border))
        .child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child(String(this.comments.length))))
      .children(list)
      .child(Textarea.new(this.comment).px(9).py(6).rounded(4).border_1().border_color(t.input).bg(t.background)
        .text_size(12.5).text_color(t.foreground).font_family("Geist"))
      .child(h_flex().justify_end().child(this.button(t, "cm-add", this.busy === "Comment" ? "Posting…" : "Comment", (_e, cx) => {
        const text = this.comment.value().trim();
        if (!text) return;
        this.act(cx, "Comment", async (tgt) => {
          // "--": text that starts with a dash is the comment, not an option.
          await bd(["comments", "add", b.id, "--", text], tgt, { json: false });
          // Posted: empty the box, or the text set aside if the brief has moved on meanwhile.
          const at = beadKey(tgt);
          if (this.applied === at) this.comment.set_value("");
          else if (this.notes.get(at)) {
            const { comment, ...rest } = this.notes.get(at);
            if (Object.keys(rest).length) this.notes.set(at, rest); else this.notes.delete(at);
          }
        });
      }, { tone: "primary", glyph: GLYPH.comment })));
  }

  // The bead this panel shows: whichever changed last, the shown tab's bead (a tab named
  // after it) or the one picked in the queue. Both are read on every render so a change
  // to either redraws the panel.
  target() {
    const tab = spaces().find((s) => s.active)?.tabs.find((x) => x.active);
    const tabId = beadForTab(tab);
    const picked = shared("helm.bead");
    const tabSeen = tab ? `${tab.id}|${tabId ?? ""}` : null;
    const pickSeen = picked?.id ? JSON.stringify(picked) : null;
    if (this.follow === undefined) this.follow = tabId ? "tab" : "pick";   // first draw: the tab wins
    else if (pickSeen !== this.pickSeen && picked?.id) this.follow = "pick";
    else if (tabSeen !== this.tabSeen) this.follow = "tab";
    this.tabSeen = tabSeen;
    this.pickSeen = pickSeen;
    if (this.follow === "tab" && tabId) { const { cwd, on } = location(); return { id: tabId, cwd, on, fromTab: true }; }
    return picked?.id ? { ...picked, fromTab: false } : null;
  }

  render(cx) {
    const t = theme();
    const tgt = this.target();
    const key = tgt ? JSON.stringify({ id: tgt.id, cwd: tgt.cwd, on: tgt.on }) : null;
    if (key !== this.key) {
      const was = this.key ? JSON.parse(this.key) : null;
      this.key = key;
      const { loose, parked, typed } = this.moveTo(beadKey(was), beadKey(tgt));
      cx.spawn(async (cx) => {
        for (const st of loose) st?.release();
        if (typed) this.comment?.blur();   // so typing doesn't go into another bead's comment
        if (this.key === key) {
          this.applyNotes(beadKey(tgt));
          cx.notify();
          if (this.assigning) { await this.whoAmI(tgt); cx.notify(); }   // for the Me button
        }
        if (!parked) return;
        parked.state.blur();   // so typing doesn't go into a box that isn't shown
        if (!parked.saving) notify({ title: `Unsaved ${parked.name.toLowerCase()} edit kept`,
          body: `On ${was.id}. It reopens when the brief shows that bead again.`, level: "warning", timeout: 4000 });
      });
      if (tgt) this.load(tgt, cx);
    }

    const head = h_flex().h(38).px(12).gap(8).items_center().flex_none().border_b(1).border_color(t.border)
      .child(label(tgt?.fromTab ? "Bead · this tab" : "Bead brief", t.muted, 11))
      .when(Boolean(this.busy), (el) => el.child(div().font_family(MONO).text_size(10.5).text_color(t.accent)
        .loop("opacity", { from: 0.4, to: 1, period: 900 }).child(`${this.busy.toUpperCase()}…`)))
      .child(div().flex_1())
      .when(Boolean(tgt), (el) => el.child(div().font_family(MONO).text_size(12).text_color(t.accent).child(tgt.id)));

    let body;
    const b = this.bead;
    if (!tgt) body = v_flex().p(16).gap(6)
      .child(label("No bead selected", t.dim, 11))
      .child(div().text_size(12).text_color(t.muted).font_family("Geist").child("Pick one in the ready queue, or open a tab named after a bead id."));
    else if (this.error) body = v_flex().p(16).child(div().text_size(12).text_color(t.blocked).child(this.error));
    else if (!b) body = v_flex();
    else {
      const status = b.status ?? "open";
      const statusColor = status === "in_progress" ? t.working : status === "blocked" ? t.blocked : status === "closed" ? t.done : t.muted;
      const deps = (b.dependencies ?? []).filter((x) => (x.dependency_type ?? x.type ?? "blocks") === "blocks" || x.status);
      const missing = FIELDS.filter((f) => !b[f.key]?.trim() && this.edit?.key !== f.key);
      const titleEditing = this.edit?.key === "title";
      body = v_flex().p(14).gap(14)
        .child(h_flex().gap(8).items_center().flex_none()
          .child(div().px(6).py(1).rounded(3).border(1).border_color(statusColor).font_family(MONO).text_size(10.5).text_color(statusColor)
            .child(`${status.replace("_", " ")}${status === "deferred" && b.defer_until ? ` until ${day(b.defer_until)}` : ""}`.toUpperCase()))
          .child(div().id("prio").px(6).py(1).rounded(3).border(1).border_color(this.picking ? t.accent : t.border)
            .font_family(MONO).text_size(10.5).text_color(t.muted).hover((s) => s.border_color(t.input))
            .on_click((_e, cx) => { this.picking = !this.picking; cx.notify(); })
            .child(PRIORITY[b.priority] ?? `P${b.priority}`))
          .child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child((b.issue_type ?? "").toUpperCase()))
          .children((b.labels ?? []).filter((l) => l.startsWith("role:")).map((l, i) => div().id(`role-${i}`).px(6).py(1).rounded(3)
            .border(1).border_color(t.border).font_family(MONO).text_size(10.5).text_color(t.muted).child(l.slice(5).toUpperCase())))
          .child(div().id("assignee").min_w(0).truncate().px(6).py(1).rounded(3).border(1)
            .border_color(this.assigning ? t.accent : "#00000000").hover((s) => s.border_color(t.input))
            .font_family(MONO).text_size(10.5).text_color(b.assignee ? t.muted : t.dim)
            .on_click((_e, cx) => this.startAssign(cx))
            .child(b.assignee ? `@ ${b.assignee}` : "@ UNASSIGNED")))
        .when(Boolean(this.assigning), (el) => el.child(this.assignRow(t, b)))
        .when(this.picking, (el) => el.child(h_flex().gap(5).flex_wrap().children(PRIORITY.map((name, p) =>
          this.button(t, `p-${p}`, `P${p}`, (_e, cx) => {
            this.picking = false;
            if (p !== b.priority) this.act(cx, "Priority", (tgt) => bd(["update", b.id, "-p", String(p)], tgt, { json: false }));
            else cx.notify();
          }, { tone: p === b.priority ? "primary" : "plain" })))))
        .child(titleEditing ? this.editor(t)
          : h_flex().gap(6).items_start()
            .child(div().flex_1().min_w(0).text_size(15).line_height("21px").font_weight(500).text_color(t.foreground).child(b.title))
            .child(this.pencil(t, "ed-title", (_e, cx) => this.startEdit({ key: "title", name: "Title", flag: "--title" }, cx), this.hasDraft("title"))))
        .child(this.actions(t, b))
        .children(FIELDS.map((f) => this.section(t, f)).filter(Boolean))
        .when(missing.length > 0, (el) => el.child(h_flex().gap(6).flex_wrap().children(missing.map((f) =>
          this.button(t, `add-${f.key}`, `+ ${f.name}`, (_e, cx) => this.startEdit(f, cx), { tone: this.hasDraft(f.key) ? "primary" : "plain" })))))
        .when(deps.length > 0, (el) => el.child(v_flex().gap(5)
          .child(h_flex().gap(8).items_center().child(label("Depends on", t.dim, 9.5)).child(div().flex_1().h(1).bg(t.border)))
          .children(deps.map((x) => {
            const open = x.status !== "closed";
            return h_flex().gap(8).items_center()
              .child(div().size(6).rounded(3).flex_none().bg(open ? t.blocked : t.done))
              .child(div().flex_none().font_family(MONO).text_size(11).text_color(t.dim).child(x.id ?? x.depends_on_id ?? ""))
              .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(open ? t.muted : t.dim).child(x.title ?? ""));
          }))))
        .child(this.commentsBlock(t, b));
    }

    return v_flex().size_full().min_h(0).bg(t.chrome).font_family(LABEL_FONT())
      .child(head)
      .child(v_flex().id("brief-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(body));
  }
}
