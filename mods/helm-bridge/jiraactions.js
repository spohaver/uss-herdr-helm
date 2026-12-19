import { div } from "gpui-kit";
import { openOverlay } from "herdr";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { GLYPH, MONO, LABEL_FONT, label } from "./common.js";
import { startIssue } from "./jiraview.js";
import { assign, transitions, resolutions, transition, sprintChoices, addToSprint, removeFromSprint, watch, unwatch, findUsers, setStoryPoints, parsePoints } from "./jira.js";

// The actions row of the Jira brief (jirabrief.js). The brief draws whatever is listed
// here, so a new action is one more entry in ACTIONS and no edit to the brief's layout.
//
// An action is:
//   id        unique, used for element ids and for its `ctx.state` bag
//   order     where its button sits (low first); the built-ins use 10, 20, …
//   when(ctx) optional: false hides the button and the panel (default: shown)
//   button(ctx)  { text, glyph?, tone?, tip?, run(cx), active? } or null for no button.
//                `tone`: "plain" (default) | "primary" | "primary-solid" | "danger" |
//                "danger-solid"; `active` marks a button whose panel is open.
//   panel(ctx)   optional: an element drawn under the row (a form, a confirm box), or null
//
// `ctx` is { t, issue, connection, state, brief }:
//   issue       the brief's issue, as jira.js issue() reads it
//   connection  the Jira connection to hand to jira.js's change functions
//   state       a bag only this action uses, kept while this issue stays picked
//   brief       { run(cx, what, fn), where() (the folder it was picked in), reload(cx), busy,
//                 button(t, id, text, onClick, { tone, glyph }), chip(t, text, color, id) }
//               (the last two draw a panel's buttons and chips like the brief's own)
//               run() shows `what` in the header while fn() runs, then shows fn's
//               failure (its plain message) under the row or, on success, reads the
//               issue again; fn may return "keep" to skip that reload. jira.js's changes
//               already bump helm.jira.changed, which the list, the top bar and the
//               overview follow.
//
// Example (an entry like ASSIGN below):
//   { id: "assign", order: 30, button: (ctx) => ({ text: "Assign to me", run: (cx) =>
//       ctx.brief.run(cx, "Assign", () => assign(ctx.connection, ctx.issue.key)) }) }

const isEpic = (issue) => /epic/i.test(issue.type ?? "");

export const ACTIONS = [
  // ▶, as the list's: the issue as a bead here (reused while it exists), then the queue
  // engages it. Not on finished issues or epics, as in the list.
  {
    id: "start", order: 10,
    when: ({ issue }) => issue.group !== "done" && !isEpic(issue),
    button: ({ issue, connection, brief }) => ({
      text: brief.busy === "Start" ? "Starting…" : "Start", glyph: GLYPH.engage, tone: "primary", tip: "Make it a bead and start an agent",
      run: (cx) => brief.run(cx, "Start", async () => {
        const loc = brief.where();
        if (loc.cwd) await startIssue(loc, connection, issue, issue.description);
        return "keep";
      }),
    }),
  },
  // Assign to me / Unassign: one button, by who holds the issue now. `issue.mine` is read
  // against the connection's own account (jira.js), so no id is typed or fixed here. A
  // refusal shows Jira's plain reason under the row and the brief reads the issue again,
  // so the assignee shown is Jira's, never a guess.
  {
    id: "assign", order: 20,
    button: ({ issue, connection, brief }) => issue.mine
      ? {
        text: brief.busy === "Unassign" ? "Unassigning…" : "Unassign", tip: "Take yourself off this issue",
        run: (cx) => brief.run(cx, "Unassign", () => assign(connection, issue.key, "none")),
      }
      : {
        text: brief.busy === "Assign" ? "Assigning…" : "Assign to me", tip: issue.assignee ? `Take this over from ${issue.assignee}` : "Make this issue yours",
        run: (cx) => brief.run(cx, "Assign", () => assign(connection, issue.key, "me")),
      },
  },
  // Status: the moves Jira offers from here, a resolution when the move's screen wants one
  // (never preselected), the screen's other required fields, and an optional comment.
  {
    id: "status", order: 30,
    button: (ctx) => ({
      text: "Status", tip: "Move the issue to another status", active: Boolean(ctx.state.open),
      run: (cx) => { if (ctx.state.open) closeStatus(ctx.state); else openStatus(cx, ctx); cx.notify(); },
    }),
    panel: (ctx) => (ctx.state.open ? statusPanel(ctx) : null),
  },
  // Sprint: move the issue into the active or a planned sprint of its project's board,
  // or back to the backlog. The sprints are read when the panel opens; a project with no
  // board or no sprint says so in one line instead of offering moves.
  {
    id: "sprint", order: 40,
    button: (ctx) => ({
      text: "Sprint", tip: "Move the issue into a sprint, or back to the backlog", active: Boolean(ctx.state.open),
      run: (cx) => { if (ctx.state.open) closeSprint(ctx.state); else openSprint(cx, ctx); cx.notify(); },
    }),
    panel: (ctx) => (ctx.state.open ? sprintPanel(ctx) : null),
  },
  // Watch / Unwatch: yourself, one click, by whether Jira says the connection's own account
  // watches (the brief's `issue.watchers.mine`). Not shown when the watchers couldn't be read.
  {
    id: "watch", order: 50,
    when: ({ issue }) => Boolean(issue.watchers),
    button: ({ issue, connection, brief }) => issue.watchers.mine
      ? {
        text: brief.busy === "Unwatch" ? "Unwatching…" : "Unwatch", tip: "Stop getting this issue's notifications",
        run: (cx) => brief.run(cx, "Unwatch", () => unwatch(connection, issue.key, "me")),
      }
      : {
        text: brief.busy === "Watch" ? "Watching…" : "Watch", tip: "Get this issue's notifications",
        run: (cx) => brief.run(cx, "Watch", () => watch(connection, issue.key, "me")),
      },
  },
  // Watchers: who watches, take one off, and add someone by typing a name (every match is
  // listed to choose from; nobody is picked for the person).
  {
    id: "watchers", order: 60,
    when: ({ issue }) => Boolean(issue.watchers),
    button: (ctx) => ({
      text: `Watchers ${ctx.issue.watchers.count}`, tip: "See who watches, add or remove someone", active: Boolean(ctx.state.open),
      run: (cx) => { if (ctx.state.open) closeWatchers(ctx.state); else openWatchers(cx, ctx); cx.notify(); },
    }),
    panel: (ctx) => (ctx.state.open ? watchersPanel(ctx) : null),
  },
  // Points: the site's story points field (found by name, jira.js), shown and edited here.
  // Hidden when the site has none. The panel opens with the current value; SET checks the
  // text first (a number, 0 or more) and CLEAR removes the points. Jira's refusal (a field
  // not on the issue's screen) shows its own words under the row, as every action's does.
  {
    id: "points", order: 70,
    when: ({ issue }) => Boolean(issue.pointsField),
    button: (ctx) => ({
      text: "Points", tip: "Set or clear the story points", active: Boolean(ctx.state.open),
      run: (cx) => { if (ctx.state.open) closePoints(ctx.state); else openPoints(ctx); cx.notify(); },
    }),
    panel: (ctx) => (ctx.state.open ? pointsPanel(ctx) : null),
  },
  // Delete: opens the confirm dialog (jiradelete.js) naming the key and summary. Nothing is
  // sent until the dialog's DELETE is pressed; the dialog sends it, shows a refusal in
  // Jira's plain words and, on success, clears the brief's pick so the brief closes.
  {
    id: "delete", order: 90,
    button: ({ issue, brief }) => ({
      text: "Delete", glyph: GLYPH.trash, tone: "danger", tip: "Delete this issue (asks first)",
      run: () => {
        const loc = brief.where();
        openOverlay({ mod: "helm-bridge", kind: "dialog", width: 460, height: 300,
          props: { view: "jiradelete", cwd: loc.cwd, on: loc.on, key: issue.key, title: issue.title, subtasks: issue.subtasks ?? 0 } });
      },
    }),
  },
];

// --- Sprint ----------------------------------------------------------------------
//
// state: { open, choices (null while reading), error, note (the one-line reason there is
// nothing to move to) }.

function closeSprint(state) { Object.assign(state, { open: false, choices: null, error: null, note: null }); }

function openSprint(cx, ctx) {
  const { state, issue, connection } = ctx;
  Object.assign(state, { open: true, choices: null, error: null, note: null });
  if (issue.sprints === false) { state.note = "No sprints here: this Jira site has none, or its fields couldn't be read."; state.choices = []; return; }
  cx.spawn(async (cx) => {
    try {
      const r = await sprintChoices(connection, issue.project);
      if (!r.boards) state.note = `${issue.project} has no board, so there are no sprints.`;
      else if (!r.scrum) state.note = `${issue.project}'s board isn't a scrum board, so it has no sprints.`;
      else if (!r.sprints.length) state.note = `${issue.project} has no active or planned sprint.`;
      state.choices = r.sprints;
    } catch (e) { state.error = e?.message ?? String(e); }
    cx.notify();
  });
}

// Where the issue is now: a sprint's id, "backlog" (also for one only in closed sprints, as
// the list tags it), or null when unknown.
const placeNow = (issue) => (issue.sprint && issue.sprint.state !== "closed" ? issue.sprint.id : "backlog");

function sprintPanel(ctx) {
  const { t, state, issue, connection, brief } = ctx;
  const note = (text, color) => div().font_family(MONO).text_size(11).text_color(color ?? t.dim).child(text);
  const body = v_flex().p(10).gap(8).rounded(4).border_1().border_color(t.border).bg(t.raised);
  if (state.error) return body.child(note(state.error, t.blocked));
  if (!state.choices) return body.child(note("Reading the sprints…"));
  if (state.note) return body.child(note(state.note));

  const now = placeNow(issue);
  const choice = (id, text, sub, here, action) => div().id(id).px(9).h(26).flex().items_center().gap(6).rounded(4).flex_none()
    .border_1().border_color(here ? t.accent : t.border).bg(here ? t.selected : t.background)
    .font_family(MONO).text_size(11).text_color(here ? t.accent : t.muted).hover((s) => s.bg(t.hover)).on_click(action)
    .child(text).when(Boolean(sub), (el) => el.child(div().text_size(9.5).text_color(t.dim).child(sub)));
  // Moving to where the issue already is does nothing, and is no error.
  const go = (what, target, fn) => (_e, cx) => {
    if (brief.busy) return;
    if (target === now) { closeSprint(state); cx.notify(); return; }
    brief.run(cx, what, async () => { await fn(); closeSprint(state); });
  };
  return body.child(label("Move to", t.dim, 9.5))
    .child(h_flex().gap(5).flex_wrap()
      .children(state.choices.map((s) => choice(`jb-sp-${s.id}`, s.name, s.state === "active" ? "ACTIVE" : "PLANNED", now === s.id,
        go("Move to sprint", s.id, () => addToSprint(connection, issue.key, s.id))))))
    .child(h_flex().gap(5)
      .child(choice("jb-sp-backlog", "Backlog", null, now === "backlog", go("Move to backlog", "backlog", () => removeFromSprint(connection, issue.key)))));
}

// --- Points ----------------------------------------------------------------------
//
// state: { open, input (InputState), hint }.

function closePoints(state) {
  state.input?.release();
  Object.assign(state, { open: false, input: null, hint: null });
}

function openPoints({ state, issue }) {
  Object.assign(state, { open: true, hint: null });
  state.input = InputState.new({ placeholder: "Story points, such as 3 or 0.5", value: issue.points === null ? "" : String(issue.points) });
}

function pointsPanel(ctx) {
  const { t, state, issue, connection, brief } = ctx;
  const text = () => state.input.value();
  // The number typed, or null with the reason (a plain sentence) in `hint`.
  const typed = () => {
    if (!text().trim()) return { hint: "Type a number, or press Clear to remove the points." };
    try { return { n: parsePoints(text()) }; } catch (e) { return { hint: e.message }; }
  };
  const set = (_e, cx) => {
    if (brief.busy) return;
    const r = typed();
    if (r.hint) { state.hint = r.hint; cx.notify(); return; }
    state.hint = null;
    brief.run(cx, "Points", async () => { await setStoryPoints(connection, issue.key, r.n); closePoints(state); });
  };
  const clear = (_e, cx) => {
    if (brief.busy) return;
    brief.run(cx, "Points", async () => { await setStoryPoints(connection, issue.key, null); closePoints(state); });
  };
  return v_flex().p(10).gap(8).rounded(4).border_1().border_color(t.border).bg(t.raised)
    .child(label(`Story points · now ${issue.points === null ? "none" : issue.points}`, t.dim, 9.5))
    .child(Input.new(state.input).h(28).px(8).rounded(4).border_1().border_color(state.hint ? t.blocked : t.border).bg(t.background)
      .text_size(12).text_color(t.foreground).font_family("Geist"))
    .when(Boolean(state.hint), (el) => el.child(div().font_family(MONO).text_size(11).text_color(t.blocked).child(state.hint)))
    .child(h_flex().gap(6).justify_end()
      .child(brief.button(t, "jb-pt-cancel", "Cancel", (_e, cx) => { closePoints(state); cx.notify(); }))
      .when(issue.points !== null, (el) => el.child(brief.button(t, "jb-pt-clear", "Clear", clear, { tone: "danger" })))
      .child(brief.button(t, "jb-pt-go", "Set", set, { tone: typed().hint ? "plain" : "primary-solid" })));
}

// --- Status ----------------------------------------------------------------------
//
// state: { open, moves (null while reading), error, pick (a move), resolution (a name or
// null), resolutions (the names offered), values ({ field id: text or a choice's name }),
// inputs ({ field id: InputState }), comment (TextareaState), hint }.

const release = (state) => {
  for (const i of Object.values(state.inputs ?? {})) i.release();
  state.comment?.release();
  state.inputs = {}; state.comment = null;
};
function closeStatus(state) {
  release(state);
  Object.assign(state, { open: false, moves: null, error: null, pick: null, resolution: null, resolutions: null, values: {}, hint: null });
}

function openStatus(cx, ctx) {
  const { state, issue, connection } = ctx;
  Object.assign(state, { open: true, moves: null, error: null, pick: null, resolution: null, resolutions: null, values: {}, inputs: {}, hint: null });
  state.comment = TextareaState.new({ placeholder: "Add a comment (optional)", rows: 3 });
  cx.spawn(async (cx) => {
    try { state.moves = await transitions(connection, issue.key); }
    catch (e) { state.error = e?.message ?? String(e); }
    cx.notify();
  });
}

function pickMove(cx, ctx, move) {
  const { state, connection } = ctx;
  for (const i of Object.values(state.inputs)) i.release();
  Object.assign(state, { pick: move, resolution: null, resolutions: null, values: {}, inputs: {}, hint: null });
  for (const f of move.fields) if (f.kind === "text" || f.kind === "number") state.inputs[f.id] = InputState.new({ placeholder: f.name });
  if (move.resolution) {
    if (move.resolution.values?.length) state.resolutions = move.resolution.values;
    else cx.spawn(async (cx) => {
      try { const list = await resolutions(connection, move); if (state.pick === move) state.resolutions = list; }
      catch (e) { if (state.pick === move) state.error = e?.message ?? String(e); }
      cx.notify();
    });
  }
  cx.notify();
}

// What's still missing before the move can run (a plain sentence), or null when it can.
function missing(state) {
  const m = state.pick;
  if (!m) return "Pick a status first.";
  if (m.resolution?.required && !state.resolution) return "Choose a resolution first.";
  for (const f of m.fields) {
    if (f.kind === "other") return `Moving to ${m.to} needs "${f.name}", which the helm can't fill in. Make this move in Jira.`;
    const v = f.kind === "choice" ? state.values[f.id] : state.inputs[f.id]?.value();
    if (!String(v ?? "").trim()) return `Fill in "${f.name}" first.`;
    if (f.kind === "number" && !Number.isFinite(Number(v))) return `"${f.name}" is a number.`;
  }
  return null;
}

function statusPanel(ctx) {
  const { t, state, issue, connection, brief } = ctx;
  const tone = (g) => (g === "done" ? t.done : g === "progress" ? t.working : t.accent);
  const choice = (id, text, on, color, action) => div().id(id).px(9).h(26).flex().items_center().rounded(4).flex_none()
    .border_1().border_color(on ? color : t.border).bg(on ? t.selected : t.background)
    .font_family(MONO).text_size(11).text_color(on ? color : t.muted).hover((s) => s.bg(t.hover)).on_click(action).child(text);
  const row = (name, ...kids) => v_flex().gap(5).child(label(name, t.dim, 9.5)).child(h_flex().gap(5).flex_wrap().children(kids));
  const note = (text, color) => div().font_family(MONO).text_size(11).text_color(color ?? t.dim).child(text);
  const m = state.pick;
  const body = v_flex().p(10).gap(10).rounded(4).border_1().border_color(t.border).bg(t.raised);

  if (state.error) return body.child(note(state.error, t.blocked));
  if (!state.moves) return body.child(note("Reading the moves Jira offers…"));
  if (!state.moves.length) return body.child(note(`Jira offers no move from ${issue.status}.`));

  body.child(row("Move to", ...state.moves.map((mv) => choice(`jb-st-${mv.id}`, mv.to, m === mv, tone(mv.group),
    (_e, cx) => { if (!brief.busy) pickMove(cx, ctx, mv); }))));
  if (!m) return body;

  if (m.resolution) body.child(row(`Resolution${m.resolution.required ? " *" : m.resolution.values ? " (optional)" : " (leave empty unless Jira asks for one)"}`,
    ...(state.resolutions ?? []).map((r, i) => choice(`jb-rs-${i}`, r, state.resolution === r, t.done,
      (_e, cx) => { state.resolution = state.resolution === r && !m.resolution.required ? null : r; state.hint = null; cx.notify(); })),
    ...(state.resolutions ? [] : [note("Reading the resolutions…")])));
  for (const f of m.fields) {
    if (f.kind === "other") body.child(note(`Moving to ${m.to} needs "${f.name}", which the helm can't fill in. Make this move in Jira.`, t.blocked));
    else if (f.kind === "choice") body.child(row(`${f.name} *`, ...f.values.map((v, i) => choice(`jb-f-${f.id}-${i}`, v.name, state.values[f.id] === v.name, t.accent,
      (_e, cx) => { state.values[f.id] = v.name; state.hint = null; cx.notify(); }))));
    else body.child(v_flex().gap(5).child(label(`${f.name} *`, t.dim, 9.5))
      .child(Input.new(state.inputs[f.id]).h(28).px(8).rounded(4).border_1().border_color(t.border).bg(t.background)
        .text_size(12).text_color(t.foreground).font_family("Geist")));
  }
  body.child(v_flex().gap(5).child(label("Comment", t.dim, 9.5))
    .child(Textarea.new(state.comment).px(9).py(6).rounded(4).border_1().border_color(t.border).bg(t.background)
      .text_size(12.5).text_color(t.foreground).font_family("Geist")));

  const why = missing(state);
  const go = (_e, cx) => {
    if (brief.busy) return;
    const w = missing(state);
    if (w) { state.hint = w; cx.notify(); return; }
    const fields = Object.fromEntries(m.fields.map((f) => [f.id, f.kind === "choice" ? state.values[f.id] : state.inputs[f.id].value()]));
    const comment = state.comment.value();
    brief.run(cx, "Move", async () => {
      await transition(connection, issue.key, { to: m.id, resolution: state.resolution ?? undefined, comment, fields });
      closeStatus(state);
    });
  };
  return body
    .when(Boolean(state.hint), (el) => el.child(note(state.hint, t.blocked)))
    .child(h_flex().gap(6).justify_end()
      .child(brief.button(t, "jb-st-cancel", "Cancel", (_e, cx) => { closeStatus(state); cx.notify(); }))
      .child(brief.button(t, "jb-st-go", `Move to ${m.to}`, go, { tone: why ? "plain" : "primary-solid" })));
}

// --- Watchers --------------------------------------------------------------------
//
// state: { open, input (InputState), results (null before a search, else the people
// found), searching, error (why the lookup failed), token }.

function closeWatchers(state) {
  state.input?.release();
  Object.assign(state, { open: false, input: null, results: null, searching: false, error: null, token: (state.token ?? 0) + 1 });
}

function openWatchers(cx, ctx) {
  const { state } = ctx;
  Object.assign(state, { open: true, results: null, searching: false, error: null, token: (state.token ?? 0) + 1 });
  state.input = InputState.new({ placeholder: "Find someone by name or email" });
  state.input.on("submit", (_e, cx2) => findWatcher(cx2, ctx));
  state.input.focus();
}

function findWatcher(cx, ctx) {
  const { state, connection } = ctx;
  const text = state.input?.value().trim();
  if (!text || state.searching || ctx.brief.busy) return;
  const token = ++state.token;
  Object.assign(state, { searching: true, error: null, results: null });
  cx.notify();
  cx.spawn(async (cx) => {
    let results = null, error = null;
    try { results = await findUsers(connection, text); }
    catch (e) { error = e?.message ?? String(e); }
    if (state.token === token) Object.assign(state, { searching: false, results, error });
    cx.notify();
  });
}

function watchersPanel(ctx) {
  const { t, state, issue, connection, brief } = ctx;
  const w = issue.watchers;
  const note = (text, color) => div().font_family(MONO).text_size(11).text_color(color ?? t.dim).child(text);
  const person = (id, name, sub, ...kids) => h_flex().id(id).gap(8).items_center().min_h(26)
    .child(v_flex().flex_1().min_w(0)
      .child(div().truncate().font_family(MONO).text_size(11.5).text_color(t.foreground).child(name))
      .when(Boolean(sub), (el) => el.child(div().truncate().font_family(MONO).text_size(10).text_color(t.dim).child(sub))))
    .children(kids);
  const watching = new Set((w.list ?? []).map((x) => x.accountId));
  const body = v_flex().p(10).gap(10).rounded(4).border_1().border_color(t.border).bg(t.raised);

  body.child(v_flex().gap(4).child(label(`Watching (${w.count})`, t.dim, 9.5))
    .when(w.list === null, (el) => el.child(note("Jira doesn't show this account who they are.")))
    .when(w.list !== null && !w.list.length, (el) => el.child(note("Nobody is watching this issue.")))
    .children((w.list ?? []).map((x, i) => person(`jb-w-${i}`, x.name, null,
      brief.button(t, `jb-w-rm-${i}`, "Remove", (_e, cx) => {
        if (!brief.busy) brief.run(cx, "Remove watcher", () => unwatch(connection, issue.key, x.accountId));
      })))));

  const typed = Boolean(state.input?.value().trim());
  body.child(v_flex().gap(5).child(label("Add someone", t.dim, 9.5))
    .child(h_flex().gap(6).items_center()
      .child(Input.new(state.input).flex_1().h(28).px(8).rounded(4).border_1().border_color(t.border).bg(t.background)
        .text_size(12).text_color(t.foreground).font_family("Geist"))
      .child(brief.button(t, "jb-w-find", state.searching ? "Looking…" : "Find", (_e, cx) => findWatcher(cx, ctx), { tone: typed ? "primary" : "plain" })))
    .when(Boolean(state.error), (el) => el.child(note(state.error, t.blocked)))
    .when(Boolean(state.results) && !state.results.length, (el) => el.child(note("Nobody by that name. Try part of the name or the email.")))
    .when(Boolean(state.results?.length), (el) => el
      .child(note(state.results.length === 1 ? "One match:" : `${state.results.length} matches; choose one:`))
      .children(state.results.map((u, i) => person(`jb-wf-${i}`, u.name, u.email,
        watching.has(u.accountId)
          ? div().font_family(MONO).text_size(10.5).text_color(t.dim).child("Already watching")
          : brief.button(t, `jb-wf-add-${i}`, "Add", (_e, cx) => {
            if (brief.busy) return;
            brief.run(cx, "Add watcher", async () => {
              await watch(connection, issue.key, u.accountId);
              state.results = null;
              state.input?.set_value("");
            });
          }, { tone: "primary" }))))));
  return body;
}

// The actions that apply to this issue, in order, each with its ctx (`ctxOf(action)`).
export const actionsFor = (ctxOf) => ACTIONS.map((a) => ({ a, ctx: ctxOf(a) }))
  .filter(({ a, ctx }) => !a.when || a.when(ctx)).sort((x, y) => x.a.order - y.a.order);
