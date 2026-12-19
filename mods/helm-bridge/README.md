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
| `topbar` | Across the top | Wordmark, space and branch, the Jira lanes (your issues per board column, the active sprint on a scrum board), the READY / IN FLIGHT / BLOCKED bead counts, WORKING agents, NEEDS YOU, this repo's Captain's state while any Captain runs (flashing when another repo's needs you; click lists them), date and clock, window buttons, and the comet that runs while agents work |
| `tabs` | Above the terminals | The tab strip. A tab named after a bead shows the bead's title |
| `sources` | Top of the right column | The strip that switches the work column: Beads, Jira, Issues, PRs or MRs, Sessions, Changes |
| `queue` | Beads, top | The ready queue: needs-a-person, in-flight, P0–P4, epics, blocked, deferred and recently closed beads. ▶ Engage, new bead, filter, bead review, the Captain and worktree sweep |
| `brief` | Beads, bottom | The selected bead, with everything to change it: fields, priority, assignee, claim, undefer, close, comments, delete, and Respond / Dismiss for beads labeled `human` |
| `jira` | Jira | The focused repo's Jira project, else the default every other space uses (your open issues until you choose one). ▶ makes an issue a bead and starts an agent on it. Search, chips for person (WHO), sprint or backlog (WHERE) and status, and on sites with sprints each issue says which it is in; a query limited by assignee offers to load the unassigned issues too |
| `issues`, `reviews` | Issues, PRs/MRs (top) | The repo's issues and pull or merge requests, from `gh` or `glab`. ▶ on an issue makes it a bead and starts an agent on it; clicking one shows it in the brief under the list |
| `reviewbrief` | PRs/MRs, bottom | The PR/MR brief: state, review, checks or pipeline jobs, merge readiness, description, comments, files, and the bead it's for, with comment, edit, ready/draft, labels, reviewers, approve, close, reopen and merge |
| `issuebrief` | Issues, bottom | The issue brief: state, labels, milestone, assignees, the PRs/MRs linked to it, description and comments, with Start, comment, edits, labels, assignees, close and reopen |
| `jirabrief` | Jira, bottom | The Jira issue brief: status, type, priority, assignee, reporter, sprint or Backlog, labels, description and comments in Jira's own formatting (headings, lists, links, code, emphasis, tables), newest comment last, with its watchers and a box to add a comment, under an actions row (Start, Assign to me / Unassign, Status, Sprint, Points, Watch / Unwatch and a Watchers panel to add or remove someone by name; the other actions plug in through `jiraactions.js`), with OPEN for the browser |
| `create` | Dialog | New bead |
| `jiradelete` | Dialog, from the Jira brief's DELETE | Are you sure? Names the key and summary, and shows Jira's refusal |
| `hostcreate` | Dialog, from the Issues or PRs/MRs + | New issue (title, description, labels), or a new PR/MR for the checked-out branch, filled from its bead, pushing it first if needed |
| `jiracreate` | Dialog, from the Jira panel's + | New Jira ticket: project (the panel's, or pick one), type, summary, description, assignee (me or nobody) and sprint; the fields Jira requires for that project and type are asked for and Create waits for them. Shows the new key and its link |
| `jirasetup` | Dialog, from the Jira panel's ⚙ | Jira setup: site, sign-in (twg, or an API token's variables), check, and what to show for this repo or every space |
| `needs` | Popup under NEEDS YOU | What's waiting on you: agents, `human` beads, and what happened since you last looked |
| `overview` | Popup from the Jira lanes | Every space: its ready, in-flight and blocked beads and its Jira lanes; a click goes to the space |
| `sweep` | Dialog | Worktree sweep: which of the repo's worktrees are finished, and removing them safely |

## Files

| File | What it is |
|---|---|
| `main.js` | Picks the view from `props.view` |
| `top.js`, `tabs.js`, `sources.js` | The top bar (which also takes the Captain's `helm-bridge.engage:<bead>:<machine>:<folder>` command and hands it to the queue, and its `helm-bridge.ask:<file>` requests), the tab strip and the source strip |
| `captain.md` | The Captain's role and rules, plain prose, with `{machine}` (`local` or `remote`, filled in by the button) so it knows where it runs; the Captain button gives them to Claude Code as its system prompt. Its last section is the voice, left out when **Captain's voice** is off |
| `remote.js`, `engage.sh` | A Captain on a machine with only Herdr core launches crew by `engage.sh`, which leaves a request in `~/.cache/herdr-helm/requests` there; `remote.js` (started by the top bar) reads that folder every 15 s while such a Captain runs, runs the queue's Engage for a request that is exactly `engage <bead id>` and answers in a file. It also copies the scripts to the machine |
| `liaison.js`, `ask.sh` | The Captain's Jira and Issues, PRs/MRs requests: `ask.sh` sends one and prints the reply, `liaison.js` runs it through `jira.js` and `hostcli.js`; changes need `confirmed` |
| `queue.js` | The ready queue, Engage (worktree, tab, the agent's task, which marks a tracker's text as data rather than instructions; also run for the Captain's requests), the Captain button and epics |
| `closeout.js` | The Captain's close-out, sent through `ask.sh`: a check that changes nothing, then close the crew's space and remove its worktree and branch on a SAFE sweep verdict; with no worktree of its own it says why (crew started by hand in `.claude/worktrees/` need manual cleanup, a folder named for the bead may hold another branch) |
| `captain-watch.py` | The Captain's read-only watch: waits with `hc wait`, exits only with news of the crew (blocked, stopped, stalled, ready to clean), held for a minute so close changes arrive together |
| `guard.js` | What Engage looks at first: a bead someone may hold, agents sharing a checkout, other beads in progress |
| `filter.js` | The queue filter's logic (search, epics, label groups, type, priority) |
| `brief.js` | The bead brief |
| `markdown.js`, `mdcontrols.js` | Markdown for every panel that shows it (bead fields and comments, PR/MR and issue descriptions and comments): rendered through Herdr's `TextView`, links open in the browser, HTML stays text, and `- [ ]` checkboxes and `- ( )` radios in a description or bead field are clickable and saved. `mdcontrols.js` is the pure part that finds and flips them |
| `adf.js` | Jira's description and comment format (ADF) as Markdown, for the Jira brief to draw through `markdown.js`; text typed in Jira stays text |
| `create.js` | The new-bead dialog |
| `hostcreate.js` | The new PR/MR (and issue) dialog |
| `jiracreate.js` | The new Jira ticket dialog (`jira.js` discovers its types, required fields and sprints and makes the issue) |
| `watcher.js`, `alerts.js` | NEEDS YOU's watcher. It polls the focused repo, and `alerts.js` decides what counts |
| `needs.js` | The NEEDS YOU list |
| `captains.js` | Which repo each running Captain belongs to, and the popup under the top bar's `CAPTAIN` listing them |
| `sprint.js`, `overview.js` | The top bar's Jira lanes (board, active sprint, your issues per column) and the overview of every space |
| `jira.js`, `jiraview.js`, `jirabrief.js`, `jiraactions.js`, `jiradelete.js`, `jirasetup.js` | The Jira reader and its settings, the Jira panel (with a one-click LOAD UNASSIGNED when its query limits by assignee), its brief (fields, description, comments, an actions row) with the list of actions it draws, the delete confirm dialog, and the setup dialog. `jira.js` also holds the one place Jira is changed (assign, comment, story points, status, sprint, watchers, create, delete), over REST or twg |
| `hosted.js` | The Issues and PRs/MRs panels |
| `review.js`, `issue.js`, `hostbrief.js` | Read one PR/MR or issue into one shape for both hosts, and the brief that draws either with its controls |
| `hostcli.js` | Runs `gh` and `glab` for the briefs, the new PR/MR and issue dialog and the Captain: every change, who you are, the repo's labels, merge methods and default branch |
| `sweepview.js`, `sweep.js` | The worktree sweep dialog and its rules (ported from Coordinator's fleet-sweep, see `NOTICE.md`) |
| `worktree.js` | Finds the main checkout, and makes a bead's worktree where Herdr's own New worktree would (and tells a plain, non-Git folder, where Engage works in place) |
| `common.js` | Fonts, glyphs, the `bd` runner, the focused folder (and any space's), origin parsing and which host it is (github.com, gitlab.com, or one `gh`/`glab` is signed in to), opening links (web and mail only) |
| `fonts/` | Chakra Petch and ShureTechMono Nerd Font, with their licenses |

## What it needs

- `bd` 1.3.3 or newer for everything bead-related (the queue warns about an
  older one, which runs commands from a cloned repo's `.beads/.env`). It runs in
  the focused folder, and `bd` decides the database (local or a shared Dolt
  server).
- `git`. Claude Code (`claude`) for Engage, bead review, the Captain and the
  research and planning agents.
- For the Captain: `hc` and `python3` (its watch, `captain-watch.py`), and
  `herdr-app` and `sh` (its engage, Jira, host and close-out requests; not
  available on a remote machine with only Herdr core, where the Captain launches
  crew with `engage.sh`, a request folder the helm reads every 15 s, watches with
  a copy of `captain-watch.py` that the helm puts in that machine's
  `~/.cache/herdr-helm/` (so `python3` is needed there) and closes crew out by
  hand).
- `gh` or `glab`, signed in, for Issues, PRs/MRs, NEEDS YOU's merged and
  failed-check alerts, and the sweep. Without one, those parts are left out or
  explain what to sign in to. A host other than github.com and gitlab.com
  counts only once one of them is signed in to it.
- Jira Cloud: a site, and either Atlassian's `twg` program signed in
  (`twg login`, no variables) or your Jira email and Jira key in environment
  variables Herdr can see (export them in `~/.profile`, then log out and back
  in). With variables the mod reads them for each request, never stores or shows
  them, and uses Herdr's built-in `fetch`; with `twg` it runs that program.
  Changing issues needs a sign-in that may write (a scoped token needs
  `write:jira-work`); a read-only one is told so on the first change.
- `lsof` for the sweep and the Captain's close-out (on a remote machine with only
  Herdr core, the Captain's by-hand close-out runs it there). They also read git status
  through `sh`, with `mktemp`, `xargs` and `cp`.

## Settings and state

- Layout options (Settings › Look while the helm is shown): bezel, the work
  column and which sources it shows, Engage in a worktree or the current
  checkout, stale-bead age, bead review, the Captain and its voice, worktree
  sweep, display font. See the repo's `README.md`.
- Jira: `<app home>/integrations/jira.json` (connections, per-repo project
  bindings). The first time it's missing, it is copied once from Mission
  Control's `mission-control/config.json`. The ⚙ in the Jira panel opens
  the setup dialog (which also moves a renamed site's connection, and removes
  saved ones): site, how to sign in (`twg`, or the names of the two
  variables, each marked by whether Herdr can see it), a check, and what to show: a
  project, My work or a JQL query, for this repo or as the default for every
  space without its own (`preferences.jiraDefault`).
  A folder with no binding shows that default, else your open issues from the
  only connection.
- Shared state other mods can see: `helm.queue` (the counts), `helm.bead`,
  `helm.jira.issue`, `helm.review` and `helm.issue` (what each brief shows),
  `helm.refresh`, `helm.jira.changed` and `helm.hosted.changed` (something was
  written: read again), `helm.engage` and `helm.captain` (engage requests),
  `helm.closedHere` and `helm.watch.since` (NEEDS YOU's last look, per repo).

`RECIPE.md` at the repo root is the spec: every panel's look, a summary of how
each behaves, the traps already hit and the acceptance checks. The behavior in
full is in `docs/behavior.md`, the checks by area in `docs/checks.md`.
