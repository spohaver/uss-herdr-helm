# helm-bridge

The helm's own mod. It draws every instrument of the USS Herdr · Helm layout
that isn't one of Herdr's built-in parts. It connects the layout to the
beads work queue and to the trackers your repos use (GitHub, GitLab and Jira),
and it starts Claude Code agents on the work.

It is one mod with several views. The layout places a copy of it in each
block and picks the view with `props.view`.

## What it shows in the layout

| View | Where | What it does |
|---|---|---|
| `topbar` | Across the top | Wordmark, space and branch, the READY / IN FLIGHT / BLOCKED bead counts, WORKING agents, NEEDS YOU, date and clock, window buttons, and the comet that runs while agents work |
| `tabs` | Above the terminals | The tab strip. A tab named after a bead shows the bead's title |
| `sources` | Top of the right column | The strip that switches the work column: Beads, Jira, Issues, PRs or MRs, Sessions, Changes |
| `queue` | Beads, top | The ready queue: needs-a-person, in-flight, P0–P4, epics, blocked and recently closed beads. ▶ Engage, new bead, filter, bead review and worktree sweep |
| `brief` | Beads, bottom | The selected bead, with everything to change it: fields, priority, assignee, claim, close, comments, delete, and Respond / Dismiss for beads labeled `human` |
| `jira` | Jira | The focused repo's Jira project, or your open issues anywhere else. ▶ makes an issue a bead and starts an agent on it |
| `issues`, `reviews` | Issues, PRs/MRs | The repo's issues and pull or merge requests, from `gh` or `glab` |
| `create` | Dialog | New bead |
| `needs` | Popup under NEEDS YOU | What's waiting on you: agents, `human` beads, and what happened since you last looked |
| `sweep` | Dialog | Worktree sweep: which of the repo's worktrees are finished, and removing them safely |

## Files

| File | What it is |
|---|---|
| `main.js` | Picks the view from `props.view` |
| `top.js`, `tabs.js`, `sources.js` | The top bar, the tab strip and the source strip |
| `queue.js` | The ready queue, Engage (worktree, tab, the agent's task) and epics |
| `filter.js` | The queue filter's logic (search, epics, label groups, type, priority) |
| `brief.js` | The bead brief |
| `create.js` | The new-bead dialog |
| `watcher.js`, `alerts.js` | NEEDS YOU's watcher. It polls the focused repo, and `alerts.js` decides what counts |
| `needs.js` | The NEEDS YOU list |
| `jira.js`, `jiraview.js` | The Jira reader and its settings, and the Jira panel |
| `hosted.js` | The Issues and PRs/MRs panels |
| `sweepview.js`, `sweep.js` | The worktree sweep dialog and its rules (ported from Coordinator's fleet-sweep, see `NOTICE.md`) |
| `worktree.js` | Makes a bead's worktree where Herdr's own New worktree would |
| `common.js` | Fonts, glyphs, the `bd` runner, the focused folder, origin parsing, opening links |
| `fonts/` | Chakra Petch and ShureTechMono Nerd Font, with their licenses |

## What it needs

- `bd` for everything bead-related. It runs in the focused folder, and `bd`
  decides the database (local or a shared Dolt server).
- `git`. Claude Code (`claude`) for Engage, bead review and the research and
  planning agents.
- `gh` or `glab`, signed in, for Issues, PRs/MRs, NEEDS YOU's merged and
  failed-check alerts, and the sweep. Without one, those parts are left out or
  explain what to sign in to.
- Jira Cloud: a site, plus your Jira email and Jira key in environment
  variables Herdr can see. Export them in `~/.profile`, then log out and back in.
  The mod reads them for each request and never stores or shows them.
  Requests use Herdr's built-in `fetch`; there's no helper program.
- `lsof` for the sweep.

## Settings and state

- Layout options (Settings › Look while the helm is shown): which sources the
  work column shows, Engage in a worktree or the current checkout, stale-bead
  age, bead review, worktree sweep, display font. See the repo's `README.md`.
- Jira: `<app home>/integrations/jira.json` (connections, per-repo project
  bindings). The first time it's missing, it is copied once from Mission
  Control's `mission-control/config.json`. There's no setup form yet. By hand,
  one connection plus one repo shown as project `ABC` look like this. The
  `usernameEnv` and `tokenEnv` fields hold the names of your variables, never
  their values:

  ```json
  {
    "v": 1,
    "revision": 0,
    "connections": {
      "work": {
        "id": "work", "kind": "api", "site": "https://example.atlassian.net",
        "auth": { "kind": "basic", "usernameEnv": "JIRA_EMAIL", "tokenEnv": "JIRA_TOKEN" }
      }
    },
    "bindings": {
      "[null,\"/home/me/code/abc\"]": {
        "machine": null, "repoRoot": "/home/me/code/abc",
        "jira": { "connectionId": "work", "project": "ABC" }
      }
    },
    "preferences": {},
    "usageSources": {}
  }
  ```

  A folder with no binding shows your open issues from the only connection.
- Shared state other mods can see: `helm.queue` (the counts), `helm.bead` (the
  selected bead), `helm.refresh`, `helm.engage`, `helm.closedHere` and
  `helm.watch.since` (NEEDS YOU's last look, per repo).

`RECIPE.md` at the repo root is the full spec: every panel's look, how each
behaves, the traps already hit and the acceptance checks.
