import { readSettings, resolve, rootsOf, boards, columns, activeSprint, sprintIssues, boardIssues } from "./jira.js";

// The top bar's Jira lanes: for a folder, the project it shows (its repo's binding, else
// the default, as in the Jira panel), that project's board, the board's active sprint
// (scrum) or the board itself (kanban: no sprints), and the person's issues counted per
// board column. Results are cached per connection and project, so the top bar's timer and
// the overview share them; board layouts change rarely and are kept longer.

export const LANES_MS = 300000;        // the person's issues: every 5 min
const BOARD_MS = 1800000;              // board and its columns: every 30 min
const MINE = "assignee = currentUser()";
// Kanban boards keep their done issues forever: count only the recently resolved.
const MINE_ON_BOARD = `${MINE} AND (statusCategory != Done OR resolved >= -14d)`;

const cache = new Map();   // key -> { at, value } or { pending }

async function cached(key, ms, fn) {
  const hit = cache.get(key);
  if (hit?.pending) return hit.pending;
  if (hit && Date.now() - hit.at < ms) return hit.value;
  const pending = fn();
  cache.set(key, { pending });
  try {
    const value = await pending;
    cache.set(key, { at: Date.now(), value });
    return value;
  } catch (e) {
    cache.delete(key);
    throw e;
  }
}

// Drops what's cached, so the next read asks Jira again (refresh, or settings changed).
export const forget = () => cache.clear();

// What the top bar shows for a folder ({ cwd, on }):
//   { state: "off" }                         no Jira connection: show nothing
//   { state: "ambiguous" }                   two connections and no default
//   { state: "noproject", label }            the folder shows My work or a query, not one project
//   { state: "noboard", project }
//   { state: "nosprint", project, board }    a scrum board with no active sprint
//   { state: "error", code, message, project }
//   { state: "ok", project, board, kind, sprint, lanes: [{ name, count }], total }
export async function lanesFor(loc) {
  if (!loc?.cwd) return { state: "off" };
  let scope;
  try {
    const { value } = await readSettings();
    scope = resolve(value, loc, await rootsOf(loc));
  } catch (e) {
    return { state: "error", code: e.code ?? "settings", message: String(e?.message ?? e), project: null };
  }
  if (scope.none === "noconnection") return { state: "off" };
  if (scope.none) return { state: "ambiguous" };
  const project = scope.project, c = scope.connection;
  if (!project) return { state: "noproject", label: scope.label };
  const key = `${c.id}|${project}`;
  try {
    return await cached(key, LANES_MS - 5000, async () => {
      const board = await cached(`board|${key}`, BOARD_MS, async () => {
        const b = (await boards(c, project))[0];
        return b ? { id: b.id, name: b.name, type: b.type, columns: await columns(c, b.id) } : null;
      });
      if (!board) return { state: "noboard", project };
      let sprint = null, issues;
      if (board.type === "scrum") {
        sprint = await activeSprint(c, board.id);
        if (!sprint) return { state: "nosprint", project, board: board.name };
        issues = await sprintIssues(c, sprint.id, MINE);
      } else {
        issues = await boardIssues(c, board.id, MINE_ON_BOARD);
      }
      const lanes = board.columns.map((col) => ({ name: col.name, count: issues.filter((x) => col.statuses.includes(x.statusId)).length }));
      return { state: "ok", project, board: board.name, kind: board.type, sprint: sprint?.name ?? null, lanes, total: issues.length };
    });
  } catch (e) {
    return { state: "error", code: e.code ?? "http", message: String(e?.message ?? e), project };
  }
}

// A short line for anything but "ok", and whether it's a problem (amber) or just a fact.
export function lanesNote(l) {
  switch (l?.state) {
    case "ambiguous": return { text: "Choose a connection", warn: true, tip: "Two Jira connections and no default: set one up in the Jira panel's setup." };
    case "noproject": return { text: l.label === "JQL" ? "A query" : "My work", warn: false, tip: "This folder shows a query or your work in any project, not one project's board." };
    case "noboard": return { text: "No board", warn: false, tip: `${l.project} has no board.` };
    case "nosprint": return { text: "No sprint", warn: false, tip: `${l.board} has no active sprint.` };
    case "error": return { text: l.code === "novars" ? "Variables missing" : l.code === "notwg" ? "twg missing" : l.code === "auth" ? "Sign-in failed" : "Jira unreachable", warn: true, tip: l.message };
    default: return null;
  }
}
