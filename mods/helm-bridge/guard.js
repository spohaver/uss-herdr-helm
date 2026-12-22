// What to look at before ▶ Engage starts an agent, so two sessions don't end up on the same
// bead or in the same working tree. Pure: the queue gathers the facts, this decides.
//
//   bead     the bead as bd shows it now: { id, status, assignee }
//   others   the repo's other beads in progress: [{ id, title, assignee }] (epics left out)
//   shared   the other bead tabs open in the checkout the agent would work in (the current
//            checkout), or null when it gets a worktree of its own
//
// Returns { stop: [...], heads: [...] }. `stop` asks the person to confirm; `heads` is told
// without asking (other work in progress; each bead has its own branch).
const MAX_NAMED = 3;
const list = (xs) => xs.length > MAX_NAMED ? `${xs.slice(0, MAX_NAMED).join(", ")} and ${xs.length - MAX_NAMED} more` : xs.join(", ");

export function engageNotes({ bead, others = [], shared = null }) {
  const stop = [], heads = [];
  if (bead?.status === "in_progress") {
    stop.push(`${bead.id} is already in progress${bead.assignee ? `, claimed by ${bead.assignee}` : ""}, and no tab here is working it. Another session or machine may be.`);
  } else if (bead?.status === "closed") {
    stop.push(`${bead.id} is closed.`);
  } else if (bead?.status === "deferred") {
    stop.push(`${bead.id} is deferred: it was set aside for later, and the agent would undefer it.`);
  }
  if (shared?.length) {
    stop.push(`This engages in the current checkout, where ${list(shared)} already ${shared.length === 1 ? "has an agent" : "have agents"}. They share one working tree, so edits and commits can collide.`);
  }
  const rest = others.filter((o) => o.id !== bead?.id);
  if (rest.length) heads.push(`Also in progress here: ${list(rest.map((o) => o.id))}. Each works on its own branch; merge them one at a time.`);
  return { stop, heads };
}
