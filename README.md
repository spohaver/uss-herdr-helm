# USS Herdr · Helm

A [Herdr](https://herdr.dev) layout for running coding agents against a
[beads](https://github.com/gastownhall/beads) work queue, styled like a starship
helm: dark glass instrument panels with ice-cyan readouts inside a pearl
(or graphite) bezel.

![USS Herdr · Helm](preview.png)

## What's on screen

- **Top bar:** the space and its branch; the repo's Jira board (the active
  sprint on a scrum board) with your issues counted per column, or for My work
  or a JQL query its issues by status; ready, in-flight and blocked bead counts;
  working agents; **Needs you**: agents waiting on you, beads labeled `human`,
  and what happened since you last looked (PRs/MRs merged and checks failed on
  bead branches, beads closed by agents); the Captain's state while one runs;
  then the date and a clock. Click Needs you for the list; opening it clears
  what you've seen. Click the Jira lanes for an overview of every space: its
  beads and its lanes, and a click goes there. A soft cyan comet sweeps along
  the bar while any agent works.
- **Left:** your spaces (with branch and ahead/behind) and agents by status,
  from Herdr's own sidebar.
- **Center:** the tab strip and terminals. A tab named after a bead id shows
  the bead's title, and the brief follows that tab.
- **Right:** a work column you switch with the strip on top:
  - **Beads:** the ready queue over the bead brief.
  - **Jira:** the repo's own project, else a default for every other space (your
    open issues until you pick one), over the issue's brief.
  - **Issues** and **PRs** or **MRs:** a list over a brief. They follow the
    repo's origin: GitHub in a GitHub repo, GitLab (self-hosted too, once
    `glab` is signed in to it) in a GitLab repo.
  - **Sessions** (previous agent sessions to resume) and **Changes**.

## Jira, Issues and PRs/MRs

▶ on a Jira, GitHub or GitLab issue makes it a bead and starts an agent on it.
Clicking a row shows it in the brief under the list, with OPEN for the browser.

- **Jira list:** search, chips to narrow by person (WHO), sprint or backlog
  (WHERE) and status, and on each issue its sprint or BACKLOG. Finished issues
  outside a current sprint show only under DONE. A query limited by assignee
  offers to load the unassigned issues too. **+** makes a new ticket: project,
  type, summary, description, assignee and sprint, plus whatever fields Jira
  requires for that project and type.
- **Jira brief:** fields, description and comments in Jira's own formatting, with a box to add one.
  Start, assign to me or unassign, change status (with its resolution), move to
  a sprint or the backlog, set story points, watch and manage watchers, and
  delete (after an Are-you-sure box).
- **Issue brief:** state, labels, milestone, assignees, linked PRs/MRs,
  description and comments. Comment, edit the title and description, change
  labels and assignees, close and reopen. **+** opens a new issue.
- **PR/MR brief:** state, review, checks or pipeline, merge readiness,
  description, comments, files and the bead it's for (the branch you're on opens
  by itself). Comment, edit the title and description, mark it ready or draft,
  change labels and reviewers, approve, close or reopen, and merge (after a
  confirmation box; never with conflicts). On a bead's branch with no PR/MR yet,
  NEW PR or NEW MR opens one with the bead's title and description, pushing the
  branch first.

## Working with beads

- **Ready queue:** in-flight beads, then ready beads by priority (P0–P4), then
  folded Blocked, Deferred and Recently closed groups (click a group's header to open it).
  Rows untouched for a while show an amber clock with their age, like `21D`.
- **Engage (▶):** starts Claude Code on a bead in a fresh git worktree on a
  branch named after it, in its own space, told to claim and close the bead.
  If a tab for the bead is already open anywhere, it takes you there. A bead
  labeled `role:<name>` tells the agent to use the repo's `<name>` skill when
  `.claude/skills/<name>/` exists. In a plain (non-Git) folder, or with
  **Engage in** set to Current checkout, the agent works in the folder itself.
  It asks first (ENGAGE ANYWAY) when the bead is already in progress or closed,
  or when the agent would share a checkout with another bead's.
- **Needs a person:** beads labeled `human` wait under Needs you with no ▶.
  The brief offers Respond (answer and close), Dismiss, and Agent to research
  (an agent that lays out the options and recommends one, without deciding).
- **Epics:** their own section with child progress. An epic whose children
  are all closed gets a ✓ to close it; one with no children gets a ▶ that
  opens a planning agent to propose its child beads.
- **Filter:** the funnel narrows the queue (and the top bar's counts) by
  search text, epic, label (grouped by `key:` prefix, like `milestone:` or
  `role:`), type and priority.
- **From an issue:** ▶ on a Jira, GitHub or GitLab issue makes it a bead
  (external ref `jira-<KEY>`, `gh-<n>` on github.com, `gl-<n>` on gitlab.com,
  or the issue's link on any other host; reused while it's open) and engages it
  like any other. The bead carries the issue's text, and a GitHub or GitLab
  one tells the agent to name the issue in its PR/MR so merging closes it.
- **New bead (+):** title, type, priority, description and acceptance.
- **Bead brief:** everything about the selected bead, and the controls to
  change it:
  - Pencils edit the title, acceptance, description, design and notes;
    "+ Field" buttons add missing ones. Saving first checks whether an agent
    changed the bead meanwhile and asks before overwriting.
    Unsaved text stays with its bead if you switch to another, and is there
    when you come back.
  - Text and comments are shown as Markdown, and `- [ ]` checkboxes and `- ( )`
    radios in a field can be clicked (also in PR/MR and issue descriptions).
  - The priority chip picks P0–P4. The `@ name` chip assigns: Me (your git
    name), anyone you type, or Unassign.
  - Claim (assigns you, in progress) becomes Release once claimed. Close asks
    for an optional reason; closed beads show Reopen.
  - Comments, with a box to add one.
  - Delete (red) runs a dry run first, refuses beads other beads depend on,
    shows what goes with it, and offers Close instead. It never cascades.
- **Bead review** (switch, off by default): a button in the queue header
  opens a Claude Code tab, `bead-review`, that looks for stale, abandoned,
  already-landed, duplicate and unblocked beads, reports them with evidence,
  and asks which recommendations to apply before changing anything.
- **Worktree sweep** (switch, off by default): a broom in the queue header
  lists the repo's worktrees as SAFE, CLOSE, ASK or KEEP and removes the
  finished ones without losing anything. It never removes one with
  uncommitted files, unpushed commits, an open terminal or a running process,
  and it parks ignored files (like local env files) in `.scratch/parked/`.
  Worktrees Claude Code or Codex made are left to them. Ported from
  [Coordinator](https://github.com/petekp/coordinator)'s fleet-sweep.

`bd` decides which database a repo uses (local or a shared Dolt server); the
helm just runs `bd` in the repo's folder.

## The Captain

A switch, off by default. A button (a navigation arrowhead) in the queue
header starts, or goes to, a Claude Code tab named `captain` in the repo's
main checkout: an ordinary interactive Claude Code session you can type to,
whose rules (`mods/helm-bridge/captain.md`) are part of its system prompt, so
the tab opens on a short ask and its short report, not on the rules. It is your
one point of contact for the repo: you ask it about the queue, Jira, Issues
and PRs/MRs and about the crew (its name for the worktree agents), and it
launches, watches and closes out the crew. Ask "what needs me?" and it answers
in order: blocked crew, crew waiting on your check, reviews waiting, failing
checks. It reads freely; it comments, assigns, changes status or sprint, opens
and merges only after your yes, through the same code the panels use. It never approves anything for a
crew member (and never takes a suggested prompt in a crew member's input box
for your answer), asks before every merge, dry-runs anything destructive,
closes a finished crew member out (checks the bead and branch, merges, then
removes the worktree and branch only on a SAFE sweep verdict), closes only
spaces Engage or it opened, puts your own space back after closing one,
launches crew in waves of about three through the same engage the
▶ button uses (same worktree, branch, space, tab and task, without moving your
window), and takes the merge policy from the repo itself. For a repo on a
remote machine with only Herdr core it can't reach Jira and the host (those run
in the app on your computer), but it launches crew through a request folder on
that machine, which the helm reads every 15 seconds while that Captain runs (same
refusals and questions as ▶; a bead someone else holds asks you in the queue
panel), watches with a copy of the watch script the helm puts on that machine,
messages the crew through `hc`, and closes a finished crew member out by hand
after similar checks and your yes (no sweep verdict; it needs `lsof` there). Edit
`mods/helm-bridge/captain.md` to change how it behaves. While it has crew it
keeps a small read-only watch running in the background and is woken only by
news, held for a minute so changes close together arrive at once: a
crew member waiting on your answer (it tells you what is asked and presses
nothing), stopped, finished or stalled. The top bar shows whether the Captain
is working, needs you or is idle. It talks to you with a light Star Trek
flavour (the crew's sessions are away teams, a blocked or stalled crew member
is a red alert with the reason on the same line, a status may open with a
Captain's log line). **Captain's voice** sets it to off, light or full; the
facts are the same at each, and none of it goes into commands, commits, beads
or what it sends the crew. The setting applies to a Captain started after you
change it; a running one drops the voice if you ask.

## Settings

All in Settings › Look while the helm is shown.

| Setting | Choices | Default |
|---|---|---|
| Bezel | Pearl, Graphite | Pearl |
| Work column | On, Off (hides the right column) | On |
| Jira, Previous sessions | Show or hide each in the work column (Jira off also hides the top bar's lanes) | All on |
| GitHub, GitLab | Use each host for Issues and PRs/MRs in repos whose origin is on it | All on |
| Engage in | Fresh worktree, Current checkout | Fresh worktree |
| Worktree sweep | On, Off | Off |
| Stale after | 14, 30 or 60 days, Off | 30 days |
| Bead review | On, Off | Off |
| Captain | On, Off | Off |
| Captain's voice | Off (plain), Light, Full | Light |
| Display font | Chakra Petch, Roddenberry (if installed) | Chakra Petch |

## Install

| Needs | For |
|---|---|
| [Herdr app](https://herdr.dev), `git`, [`bd`](https://github.com/gastownhall/beads) 1.3.3 or newer | Everything |
| [Claude Code](https://claude.com/claude-code) | Engage, Bead review and the Captain |
| `python3` | The Sessions panel's helper and the Captain's watch |
| A Jira Cloud site, and either Atlassian's [`twg`](https://developer.atlassian.com/cloud/twg-cli/) signed in (`twg login`, no variables), or your email and Jira key in variables Herdr can see (`~/.profile`) | Jira |
| `gh` (GitHub) or `glab` (GitLab), signed in | Issues and PRs/MRs; worktree sweep: recognizing squash-merged work |
| `lsof` | Worktree sweep and the Captain's close-out: making sure nothing still runs in a worktree |

**Use `bd` 1.3.3 or newer**, on every machine you open a repo on. Older
versions run commands that a repo's committed `.beads/.env` names
([beads#7878](https://github.com/gastownhall/beads/issues/7878)), and the helm
runs `bd` by itself in whatever repo the focused terminal is in. The queue says
so when it finds an older one.
[1.3.4](https://github.com/gastownhall/beads/releases/tag/v1.3.4) adds no
database migration over 1.3.x; 1.4.0 has a one-way one, so plan that apart.

```sh
git clone https://github.com/spohaver/uss-herdr-helm.git
cd uss-herdr-helm
scripts/install.sh --dry-run   # what would change
scripts/install.sh             # install or update (backs up what it replaces)
scripts/install.sh --uninstall # remove (backs up first)
```

Then `ctrl-shift-l` in Herdr, or `herdr-app do layout.switch --name uss-herdr-helm`.

Herdr started from the desktop menu doesn't read your shell's rc files: export
the Jira variables in `~/.profile`, then log out and back in, and link any
program installed through a shell rc (like a `gh` or `glab` under your home) into a
folder on the desktop session's PATH. See **Watch out** in `RECIPE.md`.

Jira: open the Jira tab and its ⚙ (or Set up Jira). Give the site and pick how
to sign in. **twg** needs nothing more once `twg login` has been run (Herdr looks
for the program on PATH, then in `~/.local/bin`, `/opt/homebrew/bin` and
`/usr/local/bin`), which suits a Mac where Herdr can't see your shell's
variables. **API token** takes the names of the variables holding your email and
Jira key (`JIRA_EMAIL` and `JIRA_TOKEN` by default; each shows whether Herdr can
see it). Then Check, and
pick a project (or My work) for this repo or for every space. Settings live in
`~/.config/herdr-app/integrations/jira.json`; a Mission Control install's Jira
connections are copied in the first time.

## Mods

| Mod | What it is |
|---|---|
| [`helm-bridge`](mods/helm-bridge/README.md) | The helm's own mod: the top bar, tab strip, source strip, ready queue, bead brief, Jira, Issues and PRs/MRs with their briefs, the Needs you list, the Captain and the worktree sweep |
| [`helm-sessions`](mods/helm-sessions/README.md) | Mission Control's Sessions panel, included: previous agent sessions to resume |

The left column, panes, Changes and menus are Herdr's own built-in parts.

## Developing

Herdr hot-reloads `~/.config/herdr-app`, so edit the installed files there, try
them in the window, then copy them back and commit:

```sh
scripts/sync-from-herdr.sh   # live files → repo, then git diff
```

Run `herdr-app check ~/.config/herdr-app/mods/helm-bridge` after every change.

In a linked git worktree both scripts use that worktree's own app home
(`~/.cache/uss-herdr-helm/<worktree>`), so sessions working side by side don't
replace each other's files; `--live` uses yours instead. `scripts/preview.sh
start` runs a private Herdr on it, on a virtual display (Linux; screenshots
need Xvfb), with its own herdr-core session: `scripts/preview.sh shot x.png`,
then `scripts/preview.sh stop`. `herdr-app` in one of the preview's terminals
drives the preview, not your window, and those terminals don't get your
display. `RECIPE.md` describes the whole build, with the detail in
`docs/behavior.md` and `docs/checks.md`.

**`preview.sh` is a developer tool, not a security sandbox.** It runs a
branch's code as you, so don't run it on code you don't trust. Its terminals
can still reach your files and your desktop session's D-Bus (notifications, for
example).

## Fonts

- Chakra Petch (labels): SIL Open Font License, `mods/helm-bridge/fonts/OFL-ChakraPetch.txt`.
- ShureTechMono Nerd Font (terminals, readouts, icons): Share Tech Mono patched
  by Nerd Fonts, renamed under the OFL's reserved-name rule;
  `mods/helm-bridge/fonts/OFL-ShureTechMono.txt`.
- Roddenberry is an optional display font you install yourself; it isn't
  shipped (its license doesn't allow redistribution).

## License

MIT, see `LICENSE`. Third-party code and fonts, with their licenses, are
listed in `NOTICE.md`: the Sessions panel (`mods/helm-sessions`) is
Mission Control's mod (MIT), the
worktree sweep is ported from Coordinator's fleet-sweep (MIT), and the fonts
are under the SIL Open Font License.
