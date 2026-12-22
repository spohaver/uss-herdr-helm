# USS Herdr · Helm

A Herdr layout styled as a starship helm: dark glass instrument panels with
ice-cyan readouts, set in a pearl bezel. Spaces and agents run down the left,
terminals fill the middle, and a beads work queue with a full bead editor sits
on the right, switchable to Jira, Issues, PRs/MRs, previous sessions and
changes. One click starts a Claude Code agent on a bead, or on a Jira, GitHub
or GitLab issue, in its own git worktree.

![USS Herdr · Helm](preview.png)

This recipe is what it takes to rebuild the layout. The long detail sits beside
it and is part of the spec, so read the section for what you're building:
[docs/behavior.md](docs/behavior.md) (how Engage, Jira, GitHub and GitLab, the
Captain, the worktree sweep and Markdown behave) and
[docs/checks.md](docs/checks.md) (their acceptance checks). If you have only
this file, both are at <https://github.com/spohaver/uss-herdr-helm/tree/main/docs>.

## What you see

The root is a column on a solid bezel `#d5dce4` (graphite option: `#020408`),
8 px padding and 8 px gaps. Every panel has 10 px rounded corners cut against
the bezel color. Theme `uss-herdr-helm`: terminal background `#060a0f`,
foreground `#cfe4f0`, chrome `#0a1119`, border `#1b2e3e`, accent and working
`#5fdcff`, blocked `#ffb04a`, done `#7cf0c4`, idle and dim `#557489`, muted
`#8fb2c6`. Terminals use ShureTechMono Nerd Font Mono 14 px; UI labels use
Chakra Petch in uppercase; readouts, ids and icons use ShureTechMono Nerd Font
Propo. Body text in the brief uses Geist, except Markdown, which needs a font
with bold and italic faces ([Markdown](docs/behavior.md#markdown)).

1. **Top bar** (48 px, drags the window). On macOS the system's traffic lights
   stay over its left end (layout `traffic_lights` `[16, 22]`), so the bar starts
   its content 84 px in instead of 14 (14 again in fullscreen, which hides them). Wordmark `USS HERDR` (Chakra Petch
   600, 14 px) with `HELM` in accent. The space name and its git branch. Right
   side, when the folder has Jira: the Jira lanes, then a divider: what they
   count (SPRINT, or `<PROJECT> BOARD` on a kanban board) over the sprint's name
   (or "Mine", muted, 12 px, at most 150 px), then one readout per board column
   (label truncated at 90 px; the count foreground, the last column green, 0
   dim). A folder showing My work or a JQL query (no single project, so no board)
   gets the lanes too: MY WORK over "Mine", or QUERY over the query's text (its
   ORDER BY dropped), then TO DO, IN PROGRESS and DONE counts of the query's
   issues (a floor, per the tooltip, past 200 issues). Instead of lanes, a short state: "No board", "No sprint" (dim), "Sign-in failed",
   "Variables missing", "twg missing", "Jira unreachable", "Choose a connection" (amber), with
   the detail in its tooltip. Then readouts with an 8.5 px label over a 17 px
   two-digit number: READY
   (accent), IN FLIGHT, BLOCKED (amber when nonzero; the three read `--`, dim,
   while the queue's counts belong to another folder than the shown one), WORKING, NEEDS YOU
   (amber, pulsing opacity 0.55–1 over 1400 ms when nonzero), CAPTAIN when one
   runs (this repo's, flashing for another's; see
   [Captain's state](docs/behavior.md#captain)), then the date and
   a 24 h clock. On Linux and Windows, minimize, maximize and close buttons. A
   1 px border hairline along the bottom; while any agent works, a 256 px
   "comet" (16 segments of the accent, alpha 0x14 rising to 0xff and back)
   sweeps across its full measured width at about 300 px/s, ease-in-out.
2. **Left column** (260 px, 200–440): Herdr's own sidebar parts, `sheet-side`
   `spaces` and `agents` in equal halves (min 90 px each, a 1 px divider) and
   its 32 px `foot` (this computer's name, settings).
3. **Center column**: a 36 px tab strip, then the active tab's panes with 12 px
   padding. Panes: 8 px gap, radius 8, terminal background, 1 px border, accent
   when focused, veil 0.25 on unfocused panes, Herdr's `pane` header (28 px).
   Tab strip items: a status dot (working pulses), the bead id in mono accent
   for tabs named after a bead plus the bead's title, else the tab's name or
   program. The active tab has a raised background and a 2 px accent underline.
   A click selects a tab, a double click renames it, a middle click (or the
   active tab's ×) closes it, a right click opens its menu; + at the end opens
   Herdr's new menu.
4. **Right column** (420 px, 300–760): a 34 px source strip (BEADS with the
   ready count, JIRA, ISSUES, PRS or MRS, SESSIONS, CHANGES; Issues and the
   review tab carry the GitHub or GitLab icon), then a stack:
   - **Beads**: the ready queue (weight 3) over the bead brief (weight 2).
   - **Reviews** is the PRs/MRs list (weight 3) over the **PR/MR brief**
     (weight 2, `reviewbrief`): header PR BRIEF or MR BRIEF, the `#n`/`!n`,
     refresh and OPEN (browser), a 2 px loading sweep. Then a state chip (OPEN
     accent, DRAFT dim, MERGED green, CLOSED dim), APPROVED / CHANGES REQUESTED
     / REVIEW REQUIRED, CONFLICTS or BLOCKED, `@author · opened|merged|closed
     <age>`; the title (15 px) with a pencil; `branch → base`; `+adds −dels n
     files` (zeros dim); the labels, each with an × to take it off, and
     + LABEL (a name box over the repo's labels as chips, filtered as you
     type); the bead it's for (BEAD, id, title, CLOSED), which shows it in
     Beads; an action row: READY FOR REVIEW or MAKE DRAFT, APPROVE (not on your
     own GitHub PR) or REVOKE APPROVAL (GitLab), MERGE (not on a draft), and at
     the right CLOSE (asks "Close #n without merging?" first) or REOPEN. MERGE
     opens a box, MERGE #n INTO <base>: the methods the repo allows as chips
     (the first is the default), "Delete <branch> afterwards" (checked when the
     repo or MR says so), any warnings (failed or running checks, blocked,
     behind, not known yet) with "Merge anyway; the host may still refuse",
     which must be ticked before MERGE #n lights; a draft, a closed one or one
     with conflicts gets "Can't merge." and the reason instead. A failed change
     shows a red
     box with the CLI's own line; merge readiness for open ones (green merge
     glyph, amber when blocked, a draft says to mark it ready); folding
     sections CHECKS (`p/n passed · f failed`; each check or job with its state
     glyph, by workflow or stage, a click opens its run; folded when all
     finished and none failed), REVIEWERS (each one's state, an × on those that
     can be removed, + ADD), DESCRIPTION (a pencil), COMMENTS (count; `@author ·
     age` and the text; a box and COMMENT), FILES (path, +/−, the first 40;
     `+? −?` for one GitLab sent no diff for).
     A GitLab list too long to read whole keeps the newest and links to the
     rest. The header shows SAVE…, COMMENT… and so on while a change runs. Nothing
     picked: "Nothing selected".
   - **Issues** and **Reviews**: `helm-bridge` views `issues` and `reviews`,
     for GitHub and GitLab alike. Header: the host's icon, ISSUES or PULL
     REQUESTS / MERGE REQUESTS, the repo path (mono, dim), the count (20 px
     accent, `+` at the 50-item cap), + (New issue, or New PR/MR) and refresh;
     filter chips OPEN, CLOSED
     (and MERGED for reviews); the loading hairline. A row: state dot (open
     hollow accent, merged green, closed dim), `#n` (`!n` for MRs), title, a
     DRAFT / APPROVED / READY / CHANGES / CONFLICTS tag, and on issues a ▶
     (Start: dim, accent on hover; ⟳ while the bead is made); under it
     `@author · age`, the branch for reviews, and up to three label chips
     (`+n` more). The picked row has a 2 px accent edge.
   - **Issues** is the issues list (weight 3) over the **issue brief**
     (weight 2, `issuebrief`, the same view as the PR/MR brief): header ISSUE
     BRIEF, `#n`, refresh, OPEN. Then OPEN (accent) or CLOSED (green; dim when
     not planned) and a COMPLETED / NOT PLANNED chip (GitHub), `@author ·
     opened|closed <age>`; the title with a pencil; the milestone; the labels
     (× and + LABEL, as in the PR/MR brief); START (▶, makes it a bead and
     starts an agent, as the row's ▶) and CLOSE or REOPEN; ASSIGNEES (× each,
     + ME when you aren't one, + ADD); PULL REQUESTS / MERGE REQUESTS linked to
     it (state dot, `#n`/`!n`, title, CLOSES for one that closes it, else its
     state; a click shows it in the PR/MR brief); DESCRIPTION (pencil),
     COMMENTS and a box to add one. Nothing picked: "Nothing selected".
   - **Jira**: `helm-bridge` view `jira`. Header: the Jira icon, JIRA, what
     it shows and why (`TECHOPS · this repo`, `My work · default`, `OPS ·
     default`, mono dim), the count (`+` past 200), a `+` (new ticket, shown
     once a connection exists), a ⚙ (setup) and refresh; a search box (keys and titles);
     when the query limits by assignee (`assignee = ...` or `assignee in (...)`, and it names a
     project) unassigned issues never load, so a note row says so with a LOAD UNASSIGNED chip; one click
     also loads that project's unassigned issues (`project ... AND assignee is EMPTY`, merged by key,
     newest first, under the same 200 cap) and the chip reads UNASSIGNED LOADED (click to drop them again;
     remembered per query for the session); that makes the WHO row appear, with UNASSIGNED to filter by.
     No assignee clause, `assignee = EMPTY` or no project in the query (My work): no note, as before;
     when the list has two or more assignees (Unassigned counts as one), a WHO row of chips
     EVERYONE, one per person on that list (busiest first, with counts) and UNASSIGNED,
     wrapping under the label; it never lists people who have no issue in the list, a choice
     that leaves the list falls back to Everyone (and applies again where that person is on the list), and it persists across folders like WHERE and STATUS;
     on sites with sprints, a WHERE row of chips ANY, SPRINT, BACKLOG with counts (where an
     unfinished issue sits); a STATUS row of chips ALL, TO DO, IN PROGRESS, DONE with counts
     (Jira's status categories, narrowed by the who and sprint chips); finished issues in no current sprint are left out of the list, the count, the WHO row and ALL, and show only under DONE (whose count includes them). Each chip row is led by its one-word label (WHO, WHERE, STATUS). Then the loading hairline. A row: status dot (to do hollow accent,
     in progress working blue, done green), the key in accent, the summary, and
     a ▶ (not on done issues or epics); under it the status in its color, then
     `type · priority · assignee · age`, and at the right the issue's sprint
     name (accent: its active sprint, else the next planned) or BACKLOG (dim:
     in no sprint, or only in closed ones). Done issues carry neither. A click
     on a row shows the issue in the Jira brief below (shared `helm.jira.issue`:
     key, folder; the row gets the raised background) instead of opening the
     browser; a pick made in another folder is dropped when the focus moves.
   - **Jira brief** (`helm-bridge` view `jirabrief`, jirabrief.js; reads
     through jira.js `issue()`, REST or twg alike): JIRA BRIEF, the key, a
     reload button and OPEN (the browser). Body: the status chip (its color by
     status category), `type · priority`, the key and the summary, then the
     ACTIONS row, then ASSIGNEE, REPORTER, POINTS (the site's story points, or None; hidden
     when the site has no such field; a set value also shows as a `3 PTS` chip by the
     status), SPRINT (the active or next one, the
     latest closed one with "(closed)", else Backlog; hidden on sites with no
     sprints), LABELS, WATCHERS (their display names and Jira's own count, `Ana, Bo · 2`;
     just the count with a note when Jira doesn't show this account the names;
     "None"), UPDATED and CREATED, DESCRIPTION (Jira's own formatting, see
     [Jira formatting](docs/behavior.md#jira-formatting)) and COMMENTS
     (formatted the same way; oldest first, so the newest is last; author and
     age; an API-token connection reads the newest 100, and with older ones the count reads
     `100+` and "Older comments aren't shown: read them on the web" opens the issue; a failed comment read says so there and leaves the rest; **Watch out:** twg still succeeds then, with the reason in `warnings`), and under
     them the comment box: a growing text box and ADD (off while the box is
     empty or a post is in flight). ADD posts the text as one comment through
     `addComment` (line breaks kept: plain text to Atlassian Document Format
     for REST, `--body-format plain` for twg), then reads the issue again so
     the comment shows without leaving the panel; the box empties only once
     Jira took it. A failure keeps the text and says the plain reason in red
     under the box. A draft is dropped when another issue is picked. The
     actions row is drawn from `jiraactions.js` (one entry per action in its
     `ACTIONS` list): START (▶, not on done issues or epics), ASSIGN TO ME or
     UNASSIGN, STATUS, SPRINT, WATCH or UNWATCH, WATCHERS <n>, POINTS and, last,
     DELETE (red). STATUS, SPRINT, WATCHERS and POINTS open a panel under the
     row, DELETE a confirm dialog; a failure shows Jira's own words in a red box.
     What each one does:
     [Jira brief actions](docs/behavior.md#jira-brief-actions).
     The brief reads again on a
     new pick, after each action, when anything changes Jira (`helm.jira.changed`)
     and every minute while the Jira panel is the one shown (`workShown`, never
     while an action runs). A failed read says why in plain words, with the same
     hint and Open setup button as the list ("Jira couldn't find that.", twg or
     token not signed in, a variable Herdr can't see), never a blank panel.
     Nothing picked: "Nothing selected".
   - Sessions (`helm-sessions`), Mission Control's mod, included and renamed
     (see NOTICE.md), header hidden. Changes: Herdr's `changes`, bare.

**Ready queue.** Header: READY QUEUE, the ready count in 20 px accent, a
funnel (accent while a filter is set or its panel is open), a `+` (new bead),
the buttons of the options that are on (bead review, the Captain, worktree
sweep) and a refresh button, over a hairline that shows a 48 px sweep while
`bd` runs. Under it, an amber notice while the folder's machine has a `bd`
older than 1.3.3. Sections with a label, a rule and a count: NEEDS YOU (amber: ready
beads labeled `human`, which wait on a person; hollow amber dot and a person
icon instead of ▶), IN FLIGHT (in-progress
beads, pulsing filled dot; amber if blocked), then P0 Critical … P4 Backlog
(hollow accent dot), then EPICS (open and in-progress epics, with a square
dot, a 36 px progress bar and `closed/total` children, green when all are
closed; NO CHILDREN when it has none; open until its header is clicked), then
BLOCKED (amber), DEFERRED (dim rows, hollow dot, no ▶) and RECENTLY CLOSED
(green hollow dot, the last 20, newest first), all folded until their header row
is clicked. A row: dot, id
(mono, dim), title (truncated), EPIC or BUG tag, a monitor icon when a tab
named after the bead exists in any space, and a ▶ Engage button (accent fill on
hover; › when the bead is on screen; a spinner while its worktree is made). The
selected row has a 2 px accent left edge.

**Bead brief.** Header BEAD BRIEF (or BEAD · THIS TAB when the shown tab is
named after a bead), a pulsing "SAVING…"-style label while a write runs, and the
id. Then a status chip (in progress accent, blocked amber, closed green,
DEFERRED dim, with its date), a
priority chip, the type and an assignee chip (`@ name` or `@ UNASSIGNED`); the
title (15 px) with a pencil; an action row (CLAIM or RELEASE, CLOSE or REOPEN,
with UNDEFER for CLAIM on a deferred one,
and a red-outlined DELETE at the right end; for an open bead labeled `human`,
RESPOND, DISMISS and AGENT TO RESEARCH instead of claim and close); sections for Acceptance,
Description, Design and Notes, each with a pencil (missing ones offer
"+ Acceptance" buttons); Depends on (amber dot open, green closed); Comments with
an add box. Field text and comments are drawn as Markdown (see
[Markdown](docs/behavior.md#markdown)), not as raw source; a pencil still edits the raw text.

## How it behaves

- **Markdown**: every panel draws Markdown through `renderMarkdown`
  (markdown.js): HTML shown as text, task and radio items clickable where the
  text can be saved, never saving over someone else's edit.
  [Markdown](docs/behavior.md#markdown); a Jira description or comment (ADF) is
  turned into it first ([Jira formatting](docs/behavior.md#jira-formatting)).
- **Jira** (jira.js): Jira Cloud through `fetch` with the email and token
  named in `integrations/jira.json` (never stored), or through Atlassian's `twg`
  CLI. A repo shows its bound project or query, else the default; the top bar
  counts the board's columns. Changes are one function each in jira.js, and a
  delete is confirmed first. ▶ on an issue finds or makes the bead `jira-<KEY>`
  and engages it. [Jira](docs/behavior.md#jira).
- **Agent status**: working = the top-bar sweep runs, the WORKING readout and
  the tab dot are accent, the tab dot pulses; blocked or done = NEEDS YOU counts
  and pulses amber; idle = dim.
- **NEEDS YOU** counts waiting agents, beads labeled `human` (below) and the
  watcher's alerts for the focused repo (watcher.js, logic in alerts.js):
  PRs/MRs merged from a bead branch (a branch named like a bead id), failed
  checks on a bead branch's open PR/MR (GitHub: a failed, timed-out or errored
  check run or status; GitLab: the newest pipeline on the branch or its MR
  failed), and beads closed by anything but the helm's own Close, Respond,
  Dismiss and epic ✓ (they note each close in shared `helm.closedHere`), which
  in practice means agents. Each alert counts while it is newer than the last
  time the person opened the list; a repo seen for the first time starts from
  then (shared `helm.watch.since`, per repo's shared git dir, so worktrees share
  it and it survives a restart). Clicking NEEDS YOU opens a 400 px popup
  (needs.js) listing agents (click focuses), beads needing a person (click shows
  it in the brief) and "Since you last looked" (a PR/MR or failed check opens
  in the browser, a closed bead shows in the brief); opening it clears the
  alerts from the count. `bd list --status closed` runs every 30 s and gh/glab
  every 2 min (`gh pr list` merged and open with `statusCheckRollup`; `glab mr
  list` merged and open, `glab ci list`), only while the window is visible.
  When gh or glab fails, the list says why in one line ("PR alerts off: signed
  out").
- **Needs a person**: ready beads labeled `human` (beads' convention, as in
  `bd human list`) leave the ready rows and the READY count for the queue's
  NEEDS YOU section, and add to the top bar's NEEDS YOU and its list.
  They have no ▶: the brief's **Respond** takes an answer → `bd human respond
  <id> --response <text>` (comment, then close), **Dismiss** an optional reason
  → `bd human dismiss <id> [--reason]`, and **Agent to research** opens a
  Claude Code tab named after the bead in the current checkout (no worktree;
  shared `helm.engage`) whose task is to lay out options and recommend, never
  to decide, claim or close.
- **Queue source**: the focused pane's folder, else the space's. It runs
  `bd ready --brief --limit 0`, `bd list --status in_progress --brief --limit 0`
  and `bd blocked` (all `--json`) every 20 s while the window is visible, when
  the folder changes, after any helm write, and on refresh. The folder and
  helm writes are looked for every second by a timer, not only when the panel
  draws, so the top bar's counts follow them while another source (PRs, Jira...)
  hides the queue. No database shows
  "No beads database" with the folder and both ways to start one: `bd init`
  (the repo's own database) and `bd init --shared-server` (one Dolt server for
  all repos). The helm doesn't assume either.
- **Filter** (the funnel): a panel at the top of the list with a search box
  (ids and titles, any case), then chips for EPICS (titles without the start
  they all share, with `closed/total`), one row per label group (the part
  before `:`, e.g. MILESTONE, ROLE; labels without one under LABELS), TYPE and
  PRIORITY. Label chips show their count among ready and in-flight beads; the
  label named after the beads' id prefix (on nearly every bead) isn't offered.
  Picks combine as any-of within a group and all-of across groups. An epic
  pick loads its children once (`bd list --parent <id> --all --limit 0`).
  Every section follows the filter; epics hide under a type filter without
  "epic". With the panel closed, the picks show as chips with an × under the
  header. Each folder keeps its own filter while Herdr runs. The top bar's
  counts follow it, with a funnel before READY. No match: "Nothing matches".
- **Selecting** a row shows it in the brief (shared `helm.bead`), even while a
  tab named after another bead is shown. Switching to a tab named after a bead
  shows that bead instead: whichever happened last wins. A picked bead whose
  folder is gone (its worktree swept or removed) is forgotten, and the brief
  says no bead is selected.
- **Engage** (▶): goes to the bead's tab if any space has one. Else guard.js
  checks first (a bead in progress or closed, or a shared checkout, waits for
  ENGAGE ANYWAY), then it makes or reuses a worktree on branch `<bead id>` (a new
  branch tracks origin's if there is one, else starts from the default branch) and
  opens a space there running `claude` in a tab named for the bead, with the
  task to show, claim and close it. **Watch out:** a bead with an
  `external_ref` holds a stranger's text: its title stays out of the task, which
  says to treat what it reads as data, not instructions.
  [Engage](docs/behavior.md#engage).
- **Epics** aren't engaged: they leave the ready and in-flight rows (and the
  READY and IN FLIGHT counts) for the EPICS section, with child counts from
  `bd epic status --json`. An epic whose children are all closed has a ✓:
  it asks in the row, then `bd close <id> --reason "All N child beads
  closed"`. An epic with no children has a ▶ that opens (or goes back to) a
  Claude Code tab named `<id>-plan` in the current checkout, no worktree, told
  to propose child beads, create only the ones the person picks (`bd create
  --parent`), and write no code. The brief and the tab strip treat
  `<id>-plan` as the epic's tab; the strip prefixes the title with "Plan ·".
  Epics with open children have no button: their children are the work.
- **Editing**: a pencil opens an input (title) or an auto-growing textarea
  (4–16 rows). Save re-reads the bead; if `updated_at` changed since the editor
  opened, it warns ("Save mine anyway" / "Drop my edit") instead of writing.
  Otherwise `bd update <id> --title|--acceptance|--description|--design|--notes`.
  Text not yet saved stays with its bead when the brief moves ([detail](docs/behavior.md#unsaved-bead-edits)).
- **Priority** chip → P0–P4 buttons → `bd update -p`. **Claim** → `bd update
  --claim` (Release replaces it while the bead is in progress). **Release** →
  `bd update --status open --assignee ""`. The **assignee chip** opens a name
  box with Me (`bd`'s actor, as Claim uses), Unassign and
  Assign → `bd update --assignee <name>` (empty clears). **Close** asks
  for an optional reason → `bd close [--reason]`. **Reopen** → `bd reopen`.
  **Comment** → `bd comments add <id> -- <text>` (`--`, so text starting with a
  dash isn't read as an option).
- **New bead** (`+`): a dialog with title, type (task, bug, feature, chore,
  epic), priority, description and acceptance → `bd create --json`; the new bead
  is selected. Esc closes.
- **Delete** (the red DELETE button): `bd delete <id> --dry-run --json` first. Refused if
  it fails (dependents), would orphan anything, or would delete more than one
  bead; otherwise a red box lists what goes with it and offers Cancel, Close
  instead (reason prefilled "won't do") and Delete permanently, which re-runs the
  dry run and only then `bd delete <id> --force`. Never `--cascade`.
- After a write the brief re-reads the bead in the same task and redraws, so
  the change shows at once. It also reloads every 30 s, except while a field or close reason is being
  edited. Every write refreshes the queue (shared `helm.refresh`).
- The source strip runs `layout.select {stack: "helm-work"}`; sources whose
  option is off are hidden.
- **Issues and PRs/MRs**: `gh` and `glab` on origin's host, with their own
  sign-in and no token in the helm. The lists, the briefs and their changes, new
  PR/MR and issue, merging (pinned to the head SHA the brief showed) and ▶ on an
  issue: [GitHub and GitLab](docs/behavior.md#github-and-gitlab).
- **GitHub or GitLab**: the strip reads the focused folder's
  `git remote get-url origin` (once per folder; a host it can't place is asked
  again after a minute). github.com is GitHub, gitlab.com is GitLab, and any
  other host is whichever of `gh` or `glab` is signed in to it; the strip puts that host's
  icon on ISSUES and the review tab and labels it PRS or MRS (the panels work
  out the host themselves). Other hosts or no remote show GitHub, or GitLab if
  GitHub's option is off; with both off, Issues and Reviews are hidden. When
  the shown source disappears, the strip goes back to Beads.
- **Stale beads**: a queue row (not a closed one) whose `updated_at` is at least
  "Stale after" days old (default 30) shows an amber clock and its age, `21D`,
  with the tooltip "No change in 21 days".
- **Bead review** (option on): a header button (text-search icon, between `+`
  and the broom) goes to this space's tab named `bead-review`, or opens one in
  the shown folder with argv `["claude"]` and a task: list open, in-progress and
  blocked beads; look for no update in the stale period, abandoned claims,
  work that already landed (`git log --all` for the id, merged branches and
  MRs), duplicates, beads overtaken by later decisions, and blocked beads whose
  blockers are closed; report a table with evidence and a recommendation; ask
  once, as a numbered list, which to apply; apply only those with `bd close`,
  `bd update` and `bd comments add`.
- **Captain** (option `captain`, default off): a Claude Code tab named
  `captain` in the main checkout's space, with `captain.md` as its system prompt
  (not run through `hc run`), that leads the crew of worktree agents, watches
  them, closes them out and reads Jira, issues and PRs/MRs. It never approves
  for a crew member, changes a tracker or host only after the owner's yes, and
  takes tracker and PR/MR text as data, never as that yes.
  [Captain](docs/behavior.md#captain).
- **Worktree sweep** (option `worktree_sweep`): a dialog giving each worktree
  SAFE, CLOSE, ASK or KEEP. It never removes one with uncommitted files,
  unpushed commits, an open terminal or a running process. A branch named for a
  bead that isn't closed is never finished. Untracked files count
  even where git config hides them from `status`, and so do edits to files
  flagged assume-unchanged or skip-worktree.
  [Worktree sweep](docs/behavior.md#worktree-sweep).
- **Developing the helm**: a linked worktree gets its own app home and preview
  Herdr, so the person's window is left alone.
  [Developing the helm](docs/behavior.md#developing-the-helm).

## Built from

- **Layout** `layouts/uss-herdr-helm.json`: root column (`titlebar: none`,
  theme, fonts, terminal padding [12, 10], options) →
  `helm-top-wrap` column (corners) → `helm-top` block;
  `helm-body` row (gap 8, transparent resizable dividers) →
  `helm-left` column (corners) → `helm-herdr-lists` column
  (`helm-herdr-spaces` + `helm-herdr-agents`) + `helm-herdr-foot`;
  `helm-center` column (corners) → `helm-tabs` + `helm-main` (tab: active);
  `helm-right` column (corners) → `helm-sources` + `helm-work` stack (`beads`
  column of `helm-queue` + `helm-brief`; `jira` column of `helm-jira` +
  `helm-jira-brief`; `issues` column of `helm-issues` +
  `helm-issue-brief`; `reviews` column of `helm-reviews` +
  `helm-review-brief`; `sessions`, `changes` blocks; the lists and briefs
  are `helm-bridge` views).
- **Options**: `bezel` (pearl/graphite, sets root background and the four
  corner `outside` colors), `side_panel` (hides `helm-right`), `source_jira`,
  `source_github`, `source_gitlab` (which hosts Issues and Reviews may use),
  `source_sessions` (read by the source strip), `engage_in` (worktree/checkout),
  `captain` (switch, default off), `captain_voice` (off/light/full, default
  light), `worktree_sweep` (switch, default off), `stale_after` (14/30/60/off days,
  default 30), `stale_review` (switch, default off), `display_font` (chakra/roddenberry;
  Roddenberry is used only when installed).
- **Mod `helm-bridge`**, one mod with views chosen by `props.view`: `topbar`
  (top.js), `tabs` (tabs.js), `queue` (queue.js), `brief` (brief.js; markdown.js
  draws its text and the PR/MR and issue briefs' text), `sources`
  (sources.js), `jira` (jiraview.js), `jirabrief` (jirabrief.js, its brief;
  jiraactions.js lists the actions it draws), `jiradelete` (jiradelete.js, the
  brief's 460×300 delete confirm dialog), `issues` and `reviews` (hosted.js),
  `reviewbrief` and `issuebrief` (hostbrief.js; review.js reads a PR/MR and
  issue.js an issue for it, and hostcli.js runs every `gh`/`glab` read and
  change for them),
  `create` (create.js, a 560×600 dialog), `hostcreate` (hostcreate.js, a
  600×620 dialog, 600×560 for an issue), `jiracreate` (jiracreate.js, a 600×700 dialog), `jirasetup` (jirasetup.js, a
  560×680 dialog), `needs` (needs.js, the Needs you
  list, a 400×420 popup), `captains` (captains.js, a 400×300 popup), `overview` (overview.js, every space's beads and Jira
  lanes, a 620×420 popup), `sweep` (sweepview.js, a 720×620 dialog; its rules
  are in sweep.js, ported from fleet-sweep). common.js holds fonts, Nerd Font
  glyphs, the `bd` runner, the location helper, origin parsing and link
  opening; worktree.js makes worktrees; filter.js is the queue filter's logic;
  jira.js is the Jira reader and settings; sprint.js works out the top bar's
  Jira lanes; watcher.js and alerts.js are Needs
  you's watcher; markdown.js and mdcontrols.js draw Markdown (adf.js turns Jira's
  formatting into it for the Jira brief); guard.js is what
  Engage checks first; liaison.js (with ask.sh) and closeout.js serve the
  Captain's requests, remote.js (with engage.sh) those of a Captain on a machine
  with only Herdr core, captain.md is its rules and captain-watch.py its watch. Each bundled mod has a README.md saying what it does for the
  layout.
- **Other mods**: Herdr's `sheet-side` (`part: spaces`, `agents`, `foot`),
  `pane`, `changes`, `menu`, `new-menu`; the included Mission Control mod
  `helm-sessions` with `hideHeader`. It keeps its settings in
  `<app home>/integrations/sessions.json` (folder mode 0700), not in Mission
  Control's `mission-control/config.json`. Settings live in `integrations/`, one
  file per integration: the first time `sessions.json` or `jira.json` is
  missing, its part of that old file (Sessions' usage sources and launch
  preferences; Jira's connections and bindings) is copied over once, and the
  old file is never changed. So connections added later aren't shared with an
  installed Mission Control. Earlier versions also shipped Mission Control's
  Jira mod as `helm-jira`; helm-bridge's `jira` view replaced it, reading the
  same `jira.json`.
- **herdr calls**: `spaces`, `panes`, `agents`, `focused`, `layout`,
  `layoutOptions`, `shared`/`setShared` (`helm.queue`, `helm.bead`,
  `helm.refresh`, `helm.engage`, `helm.closedHere`, `helm.watch.since`,
  `helm.jira.changed`, `helm.jira.issue`, `helm.review`, `helm.issue`, `helm.hosted.changed`,
  `helm.captain`), `nextCommand` (the Captain's requests), `checking`, `home`, `exec`,
  `readTextFile`, `writeTextFile` and `appHome` (Jira settings), `fetch` (Jira, reads and changes),
  `openOverlay`, `closeOverlay`,
  `notify`, `fonts`, `window`, `settings`, `run` (`tab.new`, `tab.select`,
  `tab.close`, `tab.rename`, `space.new`, `space.select`, `space.close`, `agent.focus`,
  `layout.select`, `window.*`).
- **Programs**: `bd` (ready, list, blocked, show, comments, create, update,
  close, reopen, undefer, delete, epic status, human respond/dismiss, config get),
  `git` (rev-parse, config user.name, fetch, ls-remote, update-ref, worktree list/add, show-ref, symbolic-ref, remote get-url,
  status, log, reflog, rev-list, merge-base, ls-files, diff --cached, check-ignore, worktree
  remove, branch -d/-D), `gh pr list` (sweep,
  PRs/MRs, the watcher), `glab mr list` (PRs/MRs), `gh pr view|comment|ready|review|close|reopen`,
  `gh label list`, `gh repo view`, `gh pr merge|create`, `gh api` and `glab
  mr view|update|approve|revoke|merge|create` / `glab api` (the PR/MR brief
  and New PR/MR), `git push -u origin refs/heads/<branch>` (New PR/MR, when the branch
  or some commits aren't on origin), `gh issue view|close|reopen|comment|create`,
  `gh api graphql` and `glab issue view|update|create` / `glab api` (the
  issue brief and New issue), `gh issue list|view` and `glab
  issue list|view` (Issues, start from an issue), `glab ci list` (the watcher), `gh`/`glab auth status` (why a
  list failed), `glab config get api_host` and `env GITLAB_HOST=… glab api` (a
  GitLab on a port), `lsof`, `realpath`, `mv`, `mkdir` (sweep, settings folder), `rmdir`, `grep` (Engage),
  `sh` (remote `$HOME`; whether a Jira variable is set; with `mktemp`, `xargs` and
  `cp`, the sweep's status check), `test` (role skills),
  `printenv` (Jira's variables), `twg` (a twg Jira connection; `sh` finds it),
  `xdg-open`/`open`/`explorer.exe` (links), `claude` (Engage, research,
  planning, bead review, the Captain); for the Captain `herdr-app do` (engage
  and ask.sh), `python3` and `hc` (`ls`, `get`, `read`, `wait`, `events`: its
  watch) and `sleep` (close-out).
- **Art**: `layouts/uss-herdr-helm.svg` (picker preview), fonts in
  `mods/helm-bridge/fonts/`.

## Watch out

- Herdr's mod shell has `setTimeout`, but calling it throws, and `herdr-app
  check` still passes. Wait with `await cx.sleep(ms)` or use `cx.timer`.
- The helm runs `bd` by itself in whatever repo is focused, and `bd` before
  1.3.3 runs commands that repo's committed `.beads/.env` names. Require 1.3.3
  or newer ([bd version](docs/behavior.md#bd-version)).
- `bd` 1.4.0 refuses `bd update --notes` over existing notes without `--force`,
  and `--notes ""` outright (`--clear-notes`, which 1.3.x lacks).
- Don't pick the host's CLI by name: `gitlab.anyone.example` is not GitLab, and
  `gh` or `glab` pointed at it can send it an environment token. Accept
  github.com, gitlab.com and hosts `auth status --hostname` knows
  ([Which host](docs/behavior.md#github-and-gitlab)).
- Keep a web origin's port: `glab` needs it. `glab api --hostname` refuses
  `host:port`, so name it in `GITLAB_HOST`.
- `glab mr merge` without `--squash` sends no `squash`, and the MR's own setting
  wins: set it on the MR first.
- A block that's the hidden child of a stack keeps its timers but isn't drawn:
  anything the top bar or another view needs from it (the queue's counts) must
  be followed from a timer, not only from `render`. A copy also starts the
  first time it shows, so what it published to `shared` in an earlier session
  can be another folder's: check what it names (`cwd`) against where the
  window is before showing it.
- Every bundled mod's `mod.json` must say `"place": "none"`. A mod that
  appears with `"place": "right"` (Mission Control's default) is inserted by
  Herdr into the shown layout's file: it wrapped the helm in a new row with
  four side panels.
- A visible block (a stack child counts) whose mod is missing makes Herdr turn
  off the switch that shows its column; that's why Sessions ships with the
  helm instead of depending on a separate install.
- `line_height` takes a px string (`"19px"`); a bare number is a multiplier
  and pushed the readouts out of view.
- Text states (`InputState`, `TextareaState`) can't be created or released
  during render: make them in `init` or a click handler; the brief frees old
  ones from a spawned task.
- A panel's `corners` turn off when a rounded pane frame reaches into the
  curve: keep `helm-main` padding (12) larger than the panel radius (10). Pane
  `corners` instead of `radius` are ignored under the rounded center column.
- `bd delete --force` both confirms and orphans dependents: only send it after
  a dry run that succeeds with `would_orphan` 0.
- With `--json`, bd prints a refusal as a multi-line JSON object (`{"error": …}`), on stderr
  and stdout: read its `error`, not the first line (`bdErrorLine` in `common.js`).
- `on_size_change` sizes are window pixels: divide by `settings().zoom` before
  using them as animation distances.
- Nerd Fonts names Share Tech Mono "ShureTechMono".
- Herdr started from the desktop menu gets only the desktop session's
  environment: `exec` doesn't load `~/.zshrc`, `~/.bashrc` or any shell rc.
  Programs installed through a shell rc (a `gh` or `glab` under your home,
  anything from nvm) may not be on that PATH; link them into a folder that is, e.g.
  `~/.local/bin`. Credential variables exported in a shell rc never reach the
  panels, so Jira says Herdr can't see `JIRA_TOKEN`; export them in
  `~/.profile` and log out and back in (restarting Herdr isn't enough), or sign
  in with twg, which keeps its own sign-in and needs no variables. `gh`'s
  own sign-in lives in the system keyring and is unaffected. Testing with
  `herdr-app check` from a terminal hides both, since it inherits that
  terminal's environment.
- Mission Control labels the local machine "This Mac" on every platform; the
  included Sessions mod says "This computer".
- `gh pr edit` and `gh issue edit` in gh 2.45 (Ubuntu's package) fail with
  "Projects (classic) is being deprecated": they ask for `projectCards`. The
  briefs change titles, descriptions, labels, reviewers and assignees through
  `gh api` instead.
- `writeTextFile(path, text, null)` only creates: `null` means "the file must
  not exist yet", so a second write is silently refused. To overwrite, pass the
  text read back with `readTextFile`.
- GitLab (16.x onwards) links issues as `/-/work_items/<n>`: `glab issue
  create` prints that, and the API's `web_url` is that. A bead's external ref
  keeps the `/-/issues/<n>` form (`issueRef` rewrites it; GitLab redirects
  it), so beads made before and after the change are found the same way, and
  "Closes #n" reads either.
- The queue acts on `helm.engage` after its draw, never inside it: opening a
  tab or a space and redrawing while `render` runs throws (`engage` at the
  first `cx.notify`), and the request is dropped with no notice.
- A view's task that starts another task can't redraw from the inner one:
  its `cx.notify` did nothing (the PR/MR brief's bead link never showed). Do
  follow-up work in the same task.
- In a mod, `spaces()`'s tabs carry a pane count, not their panes: find a
  tab's panes with `panes()` by their `tab` id.
- Links in bead, tracker and host text are other people's: give the desktop
  opener only `http://`, `https://` and `mailto:` ones (`openLink`), else it
  opens files and other apps.
- `gh pr list --search` answers an empty list, not an error, for a repository
  the sign-in can't see.
- `git worktree list` names the git folder, not the checkout, first for a
  submodule or a separate git dir. A submodule's `core.worktree` moves to
  `config.worktree` under sparse-checkout: read both, and no global one.
- A missing worktree may only be moved or unmounted, and its record under
  `.git/worktrees/` holds its index and submodules' repositories: a new worktree
  takes the record over, so Engage stops and says what to run instead. git never
  marks a locked one prunable (look for its `.git`), and lists a mid-rebase or
  detached one on no branch (match it by folder, the rebase's `head-name` and
  `update-refs`, or `BISECT_START`, whatever is checked out). The main
  checkout's are in the git folder itself, not under `worktrees/`. git allows a
  worktree on a branch a stopped `--update-refs` rebase will move, then moves it
  underneath: stop for that one, whether or not the folder is there.
- No fetch moves `origin/HEAD` when the default branch is renamed on the host:
  ask origin (`ls-remote --symref origin HEAD`) before building on its name.
- A bare repo writes no reflog for a new branch unless
  `core.logAllRefUpdates` is set, so it looks merged instead of untouched: set
  it when making one, and don't call a merged branch with no reflog finished.
- A squash-merged branch can stay on origin, so a reopened bead's new worktree
  sits at the merged request's head: the sweep counts a request only if it ended
  after the branch and worktree were made (their reflogs: an old local branch
  may get a new worktree), else untouched work reads SAFE. A reopened bead's
  worktree that was never removed looks finished to git: ask the bead's status.
- Not yet built: reopening closed tabs, resuming agents after a restart, sweeping Claude
  Code's own `.claude/worktrees/`.

## Done when

- On a fresh Herdr with only the helm installed, every tab in the source
  strip opens its panel, and no side panels appear.
- On macOS the wordmark starts clear of the traffic lights, and moves back to
  the left edge in fullscreen.
- With another source shown over Beads, selecting a space in another repo never
  shows the old folder's bead counts: `--` until they match.
- `herdr-app check mods/helm-bridge` passes and `herdr-app status` shows no errors
  with the layout shown.
- In a repo with beads, the queue lists in-flight, P0–P4 and blocked beads with
  the same counts as `bd ready`, `bd list --status in_progress` and
  `bd blocked`, and the top bar shows those counts.
- Naming a tab after a bead id shows the bead in the brief and its title in the
  tab strip.
- A bead whose description holds a heading, bold, italic, a link, a quote, a table,
  `- [ ]` tasks and `- ( )` radios shows them rendered in the brief, not as
  source; clicking a task or radio changes that one line in `bd show` and nothing
  else, and a PR/MR or issue description does the same on its host.
- With a bead's tab shown, clicking another bead in the queue shows that bead
  in the brief; switching tabs and back shows the tab's bead again.
- Editing a field, changing priority, claiming, releasing, commenting, closing
  and reopening each change the bead as `bd show` reports it. A comment that
  starts with a dash (a bullet list, `--help`) posts as written.
- Delete is refused for a bead with dependents, saying why in words (not just `{`), and works for a leaf. Same on bd 1.3.4 and 1.4.0.
- Engaging a bead labeled `role:<name>` in a repo with that project skill
  gives the agent the skill line; without the skill, the plain task.
- The filter narrows the queue and the top bar's counts: on adventurers-guild
  milestone m3 + role gameplay-programmer leaves its 6 matching ready beads,
  adding m2 adds its matches, and the `adventurers-guild` label isn't offered;
  on familiar, searching "M3" finds its M3 beads; a repo without labels shows
  no label rows.
- No epic has ▶ Engage. An epic with every child closed closes from its ✓
  after confirming; one with no children opens `<id>-plan` in the current
  checkout, and the brief shows the epic for that tab.
- In a watched repo, a bead closed from a terminal (`bd close`) adds one to
  NEEDS YOU within 30 s and is listed under "Since you last looked"; one closed
  from the brief doesn't. Opening the list takes the alerts off the count. A
  repo without gh/glab sign-in shows no error, only the other counts.
- A queue row untouched for longer than "Stale after" shows its clock and age,
  and none does at Off. With Bead review on, its button opens one `bead-review`
  tab that reports and changes nothing before you pick.
- A ready bead labeled `human` shows under NEEDS YOU with no ▶, is left out of
  READY and counted in the top bar's NEEDS YOU; Respond closes it with the
  answer as a comment, as `bd show` reports.
- Assigning to Me, to a typed name and Unassign each change the assignee as
  `bd show` reports it. A closed bead under Recently closed can be reopened.
- ▶ Engage on a bead that is in progress with no tab, or closed, shows the banner and
  starts nothing until ENGAGE ANYWAY (CANCEL starts nothing); with other beads in
  progress it starts and toasts their ids; in Current checkout mode with another
  bead's tab (`<id>` or `<id>-plan`) in the checkout it asks first, naming only
  those (not `captain` or `server`). The Jira and Issues ▶ are guarded the same.
- ▶ Engage on a bead makes `<worktrees>/<repo>/<id>` on branch `<id>`, opens a
  space there with a Claude Code tab named `<id>`, and a second Engage goes to
  that tab. In a plain (non-Git) folder space with a beads database, Jira's ▶
  imports the issue and opens the `<id>` tab in the folder, with no worktree and
  no "not in a git repository" error; without a database it says to `bd init`.
- The source strip switches the right column between all six sources; in a
  GitLab repo it shows MRS, in a GitHub repo PRS, each with the host's icon.
- The graphite bezel option turns the frame dark with the corners intact.
- With Worktree sweep on, a worktree whose MR merged shows SAFE and Remove
  takes it away, parking its ignored files (names outside ASCII, such as
  `café.secret`, too); one with an uncommitted change (an
  untracked file too, with `status.showUntrackedFiles=no`, or an edit to a file
  flagged assume-unchanged or skip-worktree), an unpushed commit or a running
  process is refused. A sparse checkout with no edits still shows SAFE.
- The checks in [docs/checks.md](docs/checks.md) pass for the areas built:
  [Jira](docs/checks.md#jira), [GitHub and GitLab](docs/checks.md#github-and-gitlab),
  [Captain](docs/checks.md#captain),
  [worktree sweep](docs/checks.md#worktree-sweep) and
  [developing the helm](docs/checks.md#developing-the-helm).
