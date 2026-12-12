import { GLYPH } from "./common.js";
import { startIssue } from "./jiraview.js";
import { assign } from "./jira.js";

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
];

// The actions that apply to this issue, in order, each with its ctx (`ctxOf(action)`).
export const actionsFor = (ctxOf) => ACTIONS.map((a) => ({ a, ctx: ctxOf(a) }))
  .filter(({ a, ctx }) => !a.when || a.when(ctx)).sort((x, y) => x.a.order - y.a.order);
