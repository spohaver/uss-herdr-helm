import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { theme, props, closeOverlay, setShared, notify, checking } from "herdr";
import { LABEL_FONT, MONO, GLYPH, label, openLink } from "./common.js";
import { scopeFor, projects, issueTypes, createFields, openSprints, access, fieldValue, createIssue } from "./jira.js";

// A dialog: a new Jira ticket, through the folder's Jira connection (REST or twg).
// props: { view: "jiracreate", cwd, on, overlay }.
// The project starts as the one the Jira panel shows for this folder (a "my work" or JQL
// panel has none: pick one). The types come from the project, and the fields it requires
// for the chosen type are asked for by Jira's own ids; Create waits until they're filled.
// An account that may not create issues in the project is told so up front (REST only:
// twg can't be asked). After Create the new key and its link are shown.

const SHOWN_OPTIONS = 40;

const errorText = (e) => String(e?.message ?? e);

export class JiraCreate {
  constructor(view) { this.view = view; }

  init(cx) {
    const p = props();
    this.loc = { cwd: p.cwd ?? null, on: p.on ?? null };
    this.conn = null;
    this.known = null;        // the site's projects [{ key, name }], for suggestions
    this.project = null;      // the chosen project's key
    this.types = null;        // its issue types [{ id, name }]
    this.type = null;
    this.fields = null;       // required fields for the type; null while they load
    this.inputs = {};         // field id -> InputState (text kinds)
    this.picks = {};          // field id -> picked option names (option kinds)
    this.sprints = [];
    this.sprint = null;       // sprint id | null
    this.assignee = "none";   // none | me
    this.canCreate = true;
    this.loading = false;     // reading the project's types and fields
    this.busy = false;
    this.error = null;        // a problem with the form or Jira's answer to Create
    this.setupError = null;   // why the dialog can't be used at all (no connection, sign-in)
    this.created = null;      // { key, url, sprintError } after Create
    this.token = 0;

    this.summary = InputState.new({ placeholder: "What needs doing" });
    this.body = TextareaState.new({ placeholder: "Details, steps, what you expected", rows: 6 });
    this.body.set_auto_grow(5, 12);
    this.projectBox = InputState.new({ placeholder: "Project key or name" });
    this.projectBox.on("change", (_e, cx) => this.projectTyped(cx));
    this.projectBox.on("submit", (_e, cx) => this.projectTyped(cx, true));
    this.summary.on("submit", (_e, cx) => this.submit(cx));
    this.summary.focus();
    cx.timer.after(300, () => this.summary.focus());
    this.handle = cx.focus_handle();
    if (checking()) return;
    cx.spawn(async (cx) => {
      try {
        const { scope } = await scopeFor(this.loc);
        if (scope.none === "noconnection") throw Object.assign(new Error("There's no Jira site set up in this Herdr yet. Use the gear in the Jira panel."), { setup: true });
        if (scope.none) throw Object.assign(new Error("More than one Jira connection is set up and none is the default. Choose one with the gear in the Jira panel."), { setup: true });
        this.conn = scope.connection;
        cx.notify();
        // The projects for suggestions; the panel's own project is chosen without waiting.
        const first = scope.project;
        if (first) { this.projectBox.set_value(first); this.selectProject(first, cx); }
        const { list } = await projects(this.conn).catch(() => ({ list: [] }));
        this.known = list;
        if (!first && list.length === 1) { this.projectBox.set_value(list[0].key); this.selectProject(list[0].key, cx); }
      } catch (e) {
        this.setupError = errorText(e);
      }
      cx.notify();
    });
  }

  close() {
    for (const s of [this.summary, this.body, this.projectBox, ...Object.values(this.inputs)]) s.release();
    // A ticket was made: have every Jira view read again (search can lag a moment behind a create).
    if (this.created) setShared("helm.jira.changed", Date.now());
    closeOverlay(props().overlay);
  }

  // --- project, type, fields ---------------------------------------------------

  projectTyped(cx, enter = false) {
    const text = this.projectBox.value().trim().toUpperCase();
    const hit = (this.known ?? []).find((p) => p.key.toUpperCase() === text);
    // A key on the site's list is taken as typed; Enter takes any key-shaped text (a long list may not hold it).
    if (hit && hit.key !== this.project) this.selectProject(hit.key, cx);
    else if (enter && !hit && /^[A-Z][A-Z0-9_]*$/.test(text) && text !== this.project) this.selectProject(text, cx);
    cx.notify();
  }

  selectProject(key, cx) {
    if (key === this.project) return;
    const token = ++this.token;
    this.project = key; this.types = null; this.type = null; this.fields = null; this.sprints = []; this.sprint = null;
    this.error = null; this.canCreate = true; this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const [types, sprints, perm] = await Promise.all([
          issueTypes(this.conn, key),
          openSprints(this.conn, key).catch(() => []),
          access(this.conn, { project: key }).catch(() => null),
        ]);
        if (token !== this.token) return;
        this.types = types; this.sprints = sprints;
        this.canCreate = perm ? perm.create : true;
        if (!types.length) throw new Error(`${key} has no issue types to create here.`);
        if (!this.canCreate) throw new Error(`This account isn't allowed to create issues in ${key}.`);
        this.type = types.find((t) => t.name === "Task") ?? types[0];
        await this.loadFields(token, cx);
      } catch (e) {
        if (token !== this.token) return;
        this.loading = false; this.error = this.reason(e, key);
      }
      cx.notify();
    });
  }

  reason(e, key) {
    // Reads report a missing project as "couldn't find that"; say which.
    return e?.code === "notfound" || e?.code === "forbidden" ? `Jira has no project ${key} this account can see.` : errorText(e);
  }

  selectType(t, cx) {
    if (t.id === this.type?.id) return;
    const token = ++this.token;
    this.type = t; this.fields = null; this.error = null; this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try { await this.loadFields(token, cx); }
      catch (e) { if (token === this.token) { this.loading = false; this.error = errorText(e); } }
      cx.notify();
    });
  }

  async loadFields(token, cx) {
    const fields = await createFields(this.conn, this.project, this.type);
    if (token !== this.token) return;
    for (const f of fields) {
      if (this.inputs[f.id] || ["options"].includes(f.kind) || (f.kind === "option" && f.options.length) || f.kind === "unsupported") continue;
      const input = InputState.new({ placeholder: f.kind === "date" ? "2026-03-31" : f.kind === "list" ? "one, two" : "" });
      input.on("change", (_e, cx2) => cx2.notify());
      this.inputs[f.id] = input;
    }
    this.fields = fields; this.loading = false;
    cx.notify();
  }

  // --- what Create needs ---------------------------------------------------------

  // Whether each required field has something in it (its format is checked on Create).
  filled(f) {
    if (f.kind === "unsupported") return false;
    if (f.kind === "options" || (f.kind === "option" && f.options.length)) return (this.picks[f.id] ?? []).length > 0;
    return Boolean(this.inputs[f.id]?.value().trim());
  }

  ready() {
    return !this.busy && !this.loading && this.canCreate && Boolean(this.conn && this.project && this.type && this.fields)
      && Boolean(this.summary.value().trim()) && this.fields.every((f) => this.filled(f));
  }

  submit(cx) {
    if (this.busy) return;
    if (!this.summary.value().trim()) { this.error = "It needs a summary."; cx.notify(); return; }
    if (!this.ready()) return;
    let priority = null;
    const extra = {};
    try {
      for (const f of this.fields) {
        const picked = (this.picks[f.id] ?? []).map((id) => f.options.find((o) => (o.id ?? o.name) === id)).filter(Boolean);
        const value = fieldValue(this.conn, f, { text: this.inputs[f.id]?.value(), picked });
        // Priority goes by name (the one field both kinds take as an argument).
        if (f.id === "priority") priority = picked[0]?.name ?? this.inputs[f.id]?.value().trim();
        else extra[f.id] = value;
      }
    } catch (e) { this.error = errorText(e); cx.notify(); return; }
    this.busy = true; this.error = null; cx.notify();
    const want = { project: this.project, type: this.type.name, summary: this.summary.value().trim(), description: this.body.value(),
      assignee: this.assignee === "me" ? "me" : null, priority, fields: extra, sprint: this.sprint };
    cx.spawn(async (cx) => {
      try {
        this.created = await createIssue(this.conn, want);
        notify({ title: `${this.created.key} created`, body: want.summary, level: "success", timeout: 4000 });
      } catch (e) {
        this.error = errorText(e);
      }
      this.busy = false;
      cx.notify();
    });
  }

  // Another ticket in the same project and type.
  again(cx) {
    this.created = null; this.error = null;
    this.summary.set_value(""); this.body.set_value("");
    for (const s of Object.values(this.inputs)) s.set_value("");
    this.picks = {};
    this.summary.focus();
    cx.notify();
  }

  // --- drawing ---------------------------------------------------------------------

  chip(t, id, text, on, onClick, dim) {
    return h_flex().id(id).px(8).h(24).items_center().flex_none().rounded(3).border_1()
      .border_color(on ? t.accent : t.border).bg(on ? t.raised : "#00000000").hover((s) => s.bg(t.hover)).on_click(onClick)
      .child(div().font_family(MONO).text_size(11).text_color(on ? t.foreground : dim ? t.dim : t.muted).child(text));
  }

  render(cx) {
    const t = theme();
    const field = (name, el, extra, warn) => v_flex().gap(6).child(h_flex().gap(8).items_center().child(label(name, t.dim, 9.5))
      .when(Boolean(extra), (e) => e.child(div().font_family(MONO).text_size(10).text_color(warn ? t.blocked : t.dim).child(extra)))).child(el);
    const box = (el) => el.px(9).py(6).rounded(4).border_1().border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground);
    const button = (id, text, primary, action, enabled = true) => h_flex().id(id).h(32).px(14).items_center().rounded(4)
      .border_1().border_color(primary ? t.accent : t.input).bg(primary ? t.accent : t.raised)
      .font_family(LABEL_FONT()).font_weight(600).text_size(11.5).text_color(primary ? t.accent_foreground : t.foreground)
      .opacity(enabled ? 1 : 0.4).when(enabled, (e) => e.hover((s) => s.opacity(0.88)).on_click(action)).child(text.toUpperCase());
    const shell = (...children) => v_flex().id("helm-jiracreate").track_focus(this.handle)
      .on_key_down((e, cx2) => { if (e.key === "escape") { cx2.stop_propagation(); this.close(); } })
      .size_full().min_h(0).p(18).gap(14).bg(t.popover).text_color(t.foreground).font_family("Geist").children(children);
    const heading = h_flex().items_center().gap(10)
      .child(div().flex_1().font_family(LABEL_FONT()).font_weight(600).text_size(15).child("NEW JIRA TICKET"))
      .child(div().min_w(0).truncate().font_family(MONO).text_size(10.5).text_color(t.dim).child(this.conn?.site?.replace(/^https?:\/\//, "") ?? ""));

    if (this.setupError) return shell(heading,
      div().font_family(MONO).text_size(11.5).text_color(t.blocked).child(this.setupError), div().flex_1(),
      h_flex().justify_end().child(button("jc-close", "Close", false, () => this.close())));

    if (this.created) {
      const c = this.created;
      return shell(heading,
        v_flex().gap(8)
          .child(h_flex().gap(8).items_center().child(div().font_family(MONO).text_size(13).text_color(t.done).child(GLYPH.check))
            .child(div().font_family(LABEL_FONT()).font_weight(600).text_size(12).text_color(t.done).child("CREATED")))
          .child(div().font_family(MONO).text_size(26).text_color(t.accent).child(c.key))
          .child(div().text_size(13).text_color(t.foreground).child(this.summary.value().trim()))
          .child(div().id("jc-link").font_family(MONO).text_size(11.5).text_color(t.accent).cursor_pointer().hover((s) => s.opacity(0.8))
            .on_click(() => openLink(c.url)).child(c.url))
          .when(Boolean(c.sprintError), (el) => el.child(div().font_family(MONO).text_size(11.5).text_color(t.blocked)
            .child(`It's made, but not in the sprint: ${c.sprintError}`)))
          .child(div().text_size(12).text_color(t.muted).child("The Jira panel lists it when its project and filters include it.")),
        div().flex_1(),
        h_flex().gap(8).justify_end()
          .child(button("jc-again", "Another", false, (_e, cx2) => this.again(cx2)))
          .child(button("jc-open", "Open in Jira", false, () => openLink(c.url)))
          .child(button("jc-done", "Done", true, () => this.close())));
    }

    const typed = this.projectBox.value().trim();
    const needle = typed.toLowerCase();
    const suggest = typed && typed.toUpperCase() !== this.project
      ? (this.known ?? []).filter((p) => p.key.toLowerCase().includes(needle) || p.name.toLowerCase().includes(needle)).slice(0, 8) : [];
    const name = (this.known ?? []).find((p) => p.key === this.project)?.name;
    const people = [["none", "Unassigned"], ["me", "Me"]];

    const fieldRow = (f) => {
      const hint = f.kind === "date" ? "date, 2026-03-31" : f.kind === "number" ? "a number" : f.kind === "list" ? "comma-separated" : f.kind === "options" ? "one or more" : null;
      if (f.kind === "unsupported") return field(f.name, div().text_size(12).line_height("17px").text_color(t.blocked)
        .child("Jira requires this, and the helm can't fill in a field of this kind. Make the ticket in Jira."), "required", true);
      if (f.kind === "options" || (f.kind === "option" && f.options.length)) {
        const multi = f.kind === "options", picked = this.picks[f.id] ?? [];
        return field(f.name, h_flex().gap(4).flex_wrap().children(f.options.slice(0, SHOWN_OPTIONS).map((o, k) => {
          const id = o.id ?? o.name, on = picked.includes(id);
          return this.chip(t, `jc-f-${f.id}-${k}`, o.name, on, (_e, cx2) => {
            this.picks[f.id] = multi ? (on ? picked.filter((x) => x !== id) : [...picked, id]) : on ? [] : [id];
            cx2.notify();
          });
        })), hint ? `required · ${hint}` : "required", !this.filled(f));
      }
      return field(f.name, box(Input.new(this.inputs[f.id]).h(30)), hint ? `required · ${hint}` : "required", !this.filled(f));
    };

    return shell(heading,
      v_flex().id("jc-scroll").flex_1().min_h(0).overflow_y_scrollbar().gap(14)
        .child(field("Project", v_flex().gap(6)
          .child(box(Input.new(this.projectBox).h(30)))
          .when(suggest.length > 0, (e) => e.child(h_flex().gap(4).flex_wrap().children(suggest.map((p, k) =>
            this.chip(t, `jc-p-${k}`, `${p.key}  ${p.name}`, false, (_e, cx2) => { this.projectBox.set_value(p.key); this.selectProject(p.key, cx2); }, true)))))
          .when(!this.known && Boolean(this.conn), (e) => e.child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child("Reading the site's projects…"))),
          this.project && name ? name : null))
        .when(Boolean(this.types), (el) => el.child(field("Type", h_flex().gap(4).flex_wrap().children(this.types.map((ty) =>
          this.chip(t, `jc-t-${ty.id}`, ty.name, ty.id === this.type?.id, (_e, cx2) => this.selectType(ty, cx2)))))))
        .when(this.loading, (el) => el.child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child("Reading what Jira needs…")))
        .child(field("Summary", box(Input.new(this.summary).h(34))))
        .child(field("Description", box(Textarea.new(this.body))))
        .children((this.fields ?? []).map(fieldRow))
        .child(field("Assignee", h_flex().gap(4).children(people.map(([id, text]) =>
          this.chip(t, `jc-a-${id}`, text, this.assignee === id, (_e, cx2) => { this.assignee = id; cx2.notify(); })))))
        .when(this.sprints.length > 0, (el) => el.child(field("Sprint", h_flex().gap(4).flex_wrap()
          .child(this.chip(t, "jc-s-none", "None", this.sprint === null, (_e, cx2) => { this.sprint = null; cx2.notify(); }))
          .children(this.sprints.map((s) => this.chip(t, `jc-s-${s.id}`, s.state === "active" ? `${s.name} · active` : s.name, this.sprint === s.id,
            (_e, cx2) => { this.sprint = s.id; cx2.notify(); })))))),
      this.error ? div().font_family(MONO).text_size(11.5).line_height("16px").text_color(t.blocked).child(this.error) : div(),
      h_flex().gap(8).justify_end()
        .child(button("jc-cancel", "Cancel", false, () => this.close()))
        .child(button("jc-go", this.busy ? "Creating…" : "Create", true, (_e, cx2) => this.submit(cx2), this.ready())));
  }
}
