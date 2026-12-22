import { shared } from "herdr";
import { scopeFor, boards, columns, activeSprint, sprintIssues, boardIssues, search, MY_WORK_JQL } from "./jira.js";

// The top bar's Jira lanes: for a folder, the project it shows (its repo's binding, else
// the default, as in the Jira panel), that project's board, the board's active sprint
// (scrum) or the board itself (kanban: no sprints), and the person's issues counted per
// board column. Results are cached per connection and project, so the top bar's timer and
// the overview share them; board layouts change rarely and are kept longer. A change to
// Jira or its settings (shared helm.jira.changed) drops them all.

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
  // A read that a change overtook (the cache was dropped) isn't kept.
  const current = () => cache.get(key)?.pending === pending;
  try {
    const value = await pending;
    if (current()) cache.set(key, { at: Date.now(), value });
    return value;
  } catch (e) {
    if (current()) cache.delete(key);
    throw e;
  }
}

// The helm.jira.changed the cache was filled under. It is also part of every key, so a call
// still reading the old settings when a change lands can't fill in for a later one.
let cachedFor = 0;

// What the top bar shows for a folder ({ cwd, on }):
//   { state: "off" }                         no Jira connection: show nothing
//   { state: "ambiguous" }                   two connections and no default
//   { state: "noboard", project }
//   { state: "nosprint", project, board }    a scrum board with no active sprint
//   { state: "error", code, message, project }
//   { state: "ok", project, board, kind, sprint, lanes: [{ name, count }], total, more }
//     `more`: there are more issues than were read, so the counts are a floor
//   a folder showing My work or a query is "ok" too, with kind "query": { what: "My work" |
//   "Query", name, more, lanes: To do / In progress / Done } counting the query's issues
export async function lanesFor(loc) {
  if (!loc?.cwd) return { state: "off" };
  // Read before the settings are.
  const changed = shared("helm.jira.changed") ?? 0;
  if (changed !== cachedFor) { cachedFor = changed; cache.clear(); }
  let scope;
  try {
    scope = (await scopeFor(loc)).scope;
  } catch (e) {
    return { state: "error", code: e.code ?? "settings", message: String(e?.message ?? e), project: null };
  }
  if (scope.none === "noconnection") return { state: "off" };
  if (scope.none) return { state: "ambiguous" };
  const project = scope.project, c = scope.connection;
  if (!project) return queryLanes(c, scope, changed);
  const key = `${changed}|${c.id}|${project}`;
  try {
    return await cached(key, LANES_MS - 5000, async () => {
      const board = await cached(`board|${key}`, BOARD_MS, async () => {
        const b = (await boards(c, project))[0];
        return b ? { id: b.id, name: b.name, type: b.type, columns: await columns(c, b.id) } : null;
      });
      if (!board) return { state: "noboard", project };
      let sprint = null, read;
      if (board.type === "scrum") {
        sprint = await activeSprint(c, board.id);
        if (!sprint) return { state: "nosprint", project, board: board.name };
        read = await sprintIssues(c, sprint.id, MINE);
      } else {
        read = await boardIssues(c, board.id, MINE_ON_BOARD);
      }
      const { issues, more } = read;
      const lanes = board.columns.map((col) => ({ name: col.name, count: issues.filter((x) => col.statuses.includes(x.statusId)).length }));
      return { state: "ok", project, board: board.name, kind: board.type, sprint: sprint?.name ?? null, lanes, more, total: issues.length };
    });
  } catch (e) {
    return { state: "error", code: e.code ?? "http", message: String(e?.message ?? e), project };
  }
}

// The lanes for My work or a JQL query: the query's issues counted by status category
// (as the Jira panel groups them), as there's no board to take columns from. A query
// returns at most MAX_ISSUES, so `more` says the counts are a floor.
async function queryLanes(c, scope, changed) {
  const jql = scope.jql, mine = jql === MY_WORK_JQL;
  try {
    return await cached(`${changed}|${c.id}|query|${jql}`, LANES_MS - 5000, async () => {
      const { issues, more } = await search(c, jql);
      const count = (g) => issues.filter((x) => x.group === g).length;
      return {
        state: "ok", project: null, board: null, kind: "query", sprint: null, more, total: issues.length,
        what: mine ? "My work" : "Query", name: mine ? "Mine" : jql.replace(/\s+order\s+by\b.*$/is, "").replace(/\s+/g, " ").trim(),
        lanes: [{ name: "To do", count: count("todo") }, { name: "In progress", count: count("progress") }, { name: "Done", count: count("done") }],
      };
    });
  } catch (e) {
    return { state: "error", code: e.code ?? "http", message: String(e?.message ?? e), project: null };
  }
}

// A short line for anything but "ok", and whether it's a problem (amber) or just a fact.
export function lanesNote(l) {
  switch (l?.state) {
    case "ambiguous": return { text: "Choose a connection", warn: true, tip: "Two Jira connections and no default: set one up in the Jira panel's setup." };
    case "noboard": return { text: "No board", warn: false, tip: `${l.project} has no board.` };
    case "nosprint": return { text: "No sprint", warn: false, tip: `${l.board} has no active sprint.` };
    case "error": return { text: l.code === "novars" ? "Variables missing" : l.code === "notwg" ? "twg missing" : l.code === "auth" ? "Sign-in failed" : "Jira unreachable", warn: true, tip: l.message };
    default: return null;
  }
}
