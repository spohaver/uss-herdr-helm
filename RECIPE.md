# USS Herdr · Helm

A Herdr layout styled as a starship helm: dark glass instrument panels with
ice-cyan readouts, set in a pearl bezel. Spaces and agents run down the left,
terminals fill the middle, and a beads work queue with a full bead editor sits
on the right, switchable to Jira, Issues, PRs/MRs, previous sessions and
changes. One click starts a Claude Code agent on a bead, or on a Jira, GitHub
or GitLab issue, in its own git worktree.

![USS Herdr · Helm](preview.png)

## What you see

The root is a column on a solid bezel `#d5dce4` (graphite option: `#020408`),
8 px padding and 8 px gaps. Every panel has 10 px rounded corners cut against
the bezel color. Theme `uss-herdr-helm`: terminal background `#060a0f`,
foreground `#cfe4f0`, chrome `#0a1119`, border `#1b2e3e`, accent and working
`#5fdcff`, blocked `#ffb04a`, done `#7cf0c4`, idle and dim `#557489`, muted
`#8fb2c6`. Terminals use ShureTechMono Nerd Font Mono 14 px; UI labels use
Chakra Petch in uppercase; readouts, ids and icons use ShureTechMono Nerd Font
Propo. Body text in the brief uses Geist.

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
   runs (see **Captain's state**), then the date and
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
     age` and the text; a box and COMMENT), FILES (path, +/−, the first 40).
     The header shows SAVE…, COMMENT… and so on while a change runs. Nothing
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
     **Jira formatting** below) and COMMENTS
     (formatted the same way; oldest first, so the newest is last, up to the newest 100; author and
     age; a failed comment read says so there and leaves the rest), and under
     them the comment box: a growing text box and ADD (off while the box is
     empty or a post is in flight). ADD posts the text as one comment through
     `addComment` (line breaks kept: plain text to Atlassian Document Format
     for REST, `--body-format plain` for twg), then reads the issue again so
     the comment shows without leaving the panel; the box empties only once
     Jira took it. A failure keeps the text and says the plain reason in red
     under the box. A draft is dropped when another issue is picked. The
     actions row is drawn from `jiraactions.js`: its `ACTIONS` list holds one
     entry per action (id, order, `when`, `button`, an optional `panel`), and
     the brief's layout never changes for a new one. The file's header
     documents what an entry gets (the issue, the connection, a per-action
     state bag, `run`, which shows the action in the header while it runs,
     reports a failure's plain message in a red box under the row and reads the
     issue again). START (▶, as the row's: bead `jira-<KEY>`, then engage) is
     the first entry, not on done issues or epics. ASSIGN TO ME is next, and
     UNASSIGN in its place when the issue is already the person's: which one is
     `issue.mine`, read against the connection's own account (REST: `/myself`'s
     account id against the assignee's; twg, which has no "who am I": Jira
     answers `key = K AND assignee = currentUser()`), never a typed or fixed id.
     The change goes through jira.js `assign`; the brief then reads the issue
     again, so the ASSIGNEE fact and, through `helm.jira.changed`, the list
     row follow with no refresh. A refusal (no permission, issue gone) shows
     Jira's plain reason in the red box and the assignee stays what Jira says.
     STATUS follows it: it opens a
     panel under the row that reads the moves Jira offers for this issue right now
     (`transitions()`, never a guessed list; a move shows the status it lands in,
     colored by category) and, once one is picked, what that move's screen asks:
     RESOLUTION (a chip per value the screen itself allows, never preselected;
     marked `*` and required when the screen says so, else optional), any other
     required screen field (a choice as chips, text or a number as a box) and an
     optional COMMENT, then MOVE TO <status>. A move with something unfilled stays
     plain and says what is missing when pressed; a field the helm can't ask for (a
     person, several values) refuses the move with the plain reason, never filled
     in. A failure shows Jira's own words in the red box and keeps the panel and
     what was typed; success closes it and the brief and list read again (status,
     sprint tag, Done filtering). SPRINT follows it: it opens a panel that
     reads the active and planned sprints of the issue's project's scrum boards
     (`sprintChoices()`, at most 3 boards, a sprint two boards share listed once,
     active first), as chips with ACTIVE or PLANNED, plus BACKLOG; the one the issue
     is in is highlighted (an issue only in closed sprints counts as Backlog, as the
     list tags it). A chip calls `addToSprint` (which takes it out of the sprint it
     was in) or `removeFromSprint`; the brief and list read again, so the SPRINT
     fact, the row's tag, the Sprint and Backlog chips and, through
     `helm.jira.changed`, the top bar's lanes follow. Choosing where it already is
     just closes the panel: no call, no error. A site with no sprints, a project
     with no board, a board that isn't scrum, or no active or planned sprint shows
     one line saying so instead of chips. A failure (a sprint closed meanwhile, no
     permission) shows Jira's words in the red box and keeps the panel.
     WATCH / UNWATCH comes after SPRINT (`issue.watchers.mine`, Jira's own `isWatching`):
     one click takes the person on or off, the WATCHERS fact and count follow
     after the re-read. WATCHERS <n> opens a panel: WATCHING lists each watcher
     with REMOVE (by account id), and ADD SOMEONE has a box and FIND (Enter
     too), which looks people up by name or email (`findUsers`: REST
     `/user/search`, people only, active; twg `user search`) and lists every
     match with ADD, never choosing for the person (one match is still listed;
     someone already watching says so; no match says so). ADD / REMOVE call
     `watch` / `unwatch` with the account id and the list re-reads, so the
     count and names are Jira's. Removing someone who isn't watching, or
     adding someone who already is, is a no-op (Jira answers success). Watching
     or removing someone else needs the project's Manage watchers permission:
     without it the red box says "This account isn't allowed to change who else
     watches issues here. Jira needs the Manage watchers permission in the
     project for that." (a `forbidden` JiraError, rewritten from Jira's
     "User '<id>' is not allowed to add watchers"). Watching yourself needs no
     such permission.
     POINTS follows (see Story points below), and DELETE (red) is last. It opens a dialog
     (`jiradelete`, an overlay of helm-bridge) reading "Are you sure you want to delete
     KEY?" with the key and summary under it and, when the issue has subtasks
     (`issue.subtasks`, from the `subtasks` field), how many go with it. Nothing is sent
     until the dialog's red DELETE is pressed: CANCEL and Esc close it and touch nothing
     (Enter does not confirm; Esc is ignored while the call is in flight). DELETE calls
     `deleteIssue` (with `deleteSubtasks` when there are subtasks) for the connection the
     folder resolves to. A refusal (no Delete issues permission: "This account isn't
     allowed to make that change in Jira." with Jira's words after it; issue already gone:
     "Jira couldn't find that issue, or this account can't see it.") shows in a red "Not
     deleted" box in the dialog, which stays open; nothing else changes and the issue stays
     in the list. On success the dialog closes with a toast, the brief's pick is cleared (the
     brief shows "Nothing selected") and `helm.jira.changed` makes the list, its chip counts,
     the overview and, on its next refresh, the top bar's lanes read Jira again.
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
`bd` runs. Sections with a label, a rule and a count: NEEDS YOU (amber: ready
beads labeled `human`, which wait on a person; hollow amber dot and a person
icon instead of ▶), IN FLIGHT (in-progress
beads, pulsing filled dot; amber if blocked), then P0 Critical … P4 Backlog
(hollow accent dot), then EPICS (open and in-progress epics, with a square
dot, a 36 px progress bar and `closed/total` children, green when all are
closed; NO CHILDREN when it has none; open until its header is clicked), then
BLOCKED (amber) and RECENTLY CLOSED (green hollow
dot, the last 20, newest first), both folded until their header row is
clicked. A row: dot, id
(mono, dim), title (truncated), EPIC or BUG tag, a monitor icon when a tab
named after the bead exists in any space, and a ▶ Engage button (accent fill on
hover; › when the bead is on screen; a spinner while its worktree is made). The
selected row has a 2 px accent left edge.

**Bead brief.** Header BEAD BRIEF (or BEAD · THIS TAB when the shown tab is
named after a bead), a pulsing "SAVING…"-style label while a write runs, and the
id. Then a status chip (in progress accent, blocked amber, closed green), a
priority chip, the type and an assignee chip (`@ name` or `@ UNASSIGNED`); the
title (15 px) with a pencil; an action row (CLAIM or RELEASE, CLOSE or REOPEN,
and a red-outlined DELETE at the right end; for an open bead labeled `human`,
RESPOND, DISMISS and AGENT TO RESEARCH instead of claim and close); sections for Acceptance,
Description, Design and Notes, each with a pencil (missing ones offer
"+ Acceptance" buttons); Depends on (amber dot open, green closed); Comments with
an add box. Field text and comments are drawn as Markdown (see **Markdown**
below), not as raw source; a pencil still edits the raw text.

## How it behaves

- **Markdown** (markdown.js draws, mdcontrols.js holds its pure source logic): one
  module for every panel that shows markdown text: a bead's Acceptance,
  Description, Design and Notes and its comments (brief.js), and a PR/MR's or
  issue's description and comments (hostbrief.js). `renderMarkdown(id, source,
  theme, { onToggle })` hands the text to Herdr's `TextView.markdown`
  (headings, emphasis, lists, quotes, tables, code, links, with HTML shown as
  text, never rendered, so a body can't load remote images) and opens links in
  this computer's browser. Task-list items (`- [ ]`, `- [x]`, also numbered)
  and radio items (`- ( )`, `- (x)`; a convention, since Markdown has none)
  are drawn as a box or circle with the item's text beside it. Where the text
  can be saved (a bead's fields, a PR/MR or issue description) a click flips
  that one line in the stored source and saves it: a checkbox toggles, a radio
  becomes the chosen one of its run of radios (clicking the chosen one clears
  it). Before saving, the panel re-reads the text and, if someone changed it
  since it was shown, saves nothing and shows theirs (the bead's `updated_at`,
  the host's current body). Comments have no click: they show the boxes, and a
  comment can't be edited here. Fenced code is never read for controls. Edit
  boxes show the raw source. Any new panel with markdown text uses
  `renderMarkdown`; it draws its own markup nowhere else.
- **Jira formatting** (adf.js converts, markdown.js draws): a Jira description or
  comment is Atlassian Document Format (ADF), from an API-token connection and
  from twg alike. The brief asks `issue(…, { markdown: true })`, which adds it as
  Markdown (`adfMarkdown`): headings, bold, italic, strikethrough, inline code,
  links (bare addresses too), bullet and numbered lists with their nesting, task
  lists (a nested one draws flat), code blocks, quotes, tables, rules; a panel is a quote with its kind in bold, an
  expand is its title in bold and then its text, a status is a code span, a
  mention `@name`, an attachment `[attachment]` (a link when it has a web
  address). Underline and colors are dropped. Task boxes are drawn, never
  clickable. A long description (6000 characters of Markdown) or comment (2000)
  is cut between blocks with "…". Everything else that reads an issue (the bead
  ▶ makes, the Captain's `jira.show`) still gets plain text (`adfText`).
  **Watch out:** text typed in Jira is escaped, so `*`, `#`, `<b>` and `( )` show
  as typed; no image syntax is written, and only `http(s):` and `mailto:` links
  are links (anything else shows as `text (url)`). Geist, the panels' text font,
  drew no bold or italic here, so the brief passes `renderMarkdown` the option
  `font: emphasisFont()`: the first installed of Noto Sans, Segoe UI, Helvetica
  Neue, Ubuntu and Liberation Sans, else Chakra Petch (bold only).
- **Jira lanes** (sprint.js; the top bar draws them): the focused folder's
  project, as the Jira panel picks it (the repo's binding, else the default);
  a folder showing My work or a query has no single project, so no board: its
  lanes count the Jira panel's search (the same JQL, at most 200 issues) by status
  category, To do / In progress / Done, cached like the others. The
  project's first board (scrum first, `/rest/agile/1.0/board?projectKeyOrId=`)
  and its columns (`/board/<id>/configuration`, kept 30 min). A scrum board
  counts its active sprint's issues assigned to the person (`/board/<id>/sprint
  ?state=active`, `/sprint/<id>/issue` with `assignee = currentUser()`); a
  kanban (simple) board, which has no sprints, counts the board's (`/board/<id>
  /issue` with `assignee = currentUser() AND (statusCategory != Done OR resolved
  >= -14d)`, as done issues stay on a kanban board). An issue counts in the
  column holding its status. Loaded when the folder or the Jira settings change
  (shared `helm.jira.changed`) and every 5 min while the window is visible;
  results are cached per connection and project for that long, so spaces on
  the same project and the overview share one request. Errors aren't cached.
  Hidden when there's no Jira connection or the Jira option is off. Clicking
  the lanes opens the **overview** (overview.js, a 620×420 popup): one row per
  space with its name and branch, READY, FLIGHT and BLOCKED (counted as the
  queue counts them: `bd ready`, `bd list --status in_progress`, `bd blocked`;
  epics and `human` beads aside) and its Jira lanes or state, for the space's
  working folder (a pane of its shown tab, else the space's folder). The shown
  space is highlighted; clicking a row selects that space.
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
  When gh or glab is missing or signed out, those alerts are left out silently.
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
- **Engage**: if a tab named after the bead exists in any space, it goes there.
  Otherwise a guard (guard.js, run by the queue's `vet` for its own ▶ and for
  the Jira/Issues ▶ through `helm.engage`) looks first, with a fresh `bd show` and
  `bd list --status in_progress`: a bead already in progress (no tab here is on it,
  so another session or machine may be) or closed, or, when it would work in the
  current checkout (option "Engage in" = Current checkout, or a plain folder),
  other bead tabs already in that checkout, show a banner under the queue header
  (the notes, CANCEL, ENGAGE ANYWAY) and start nothing until ENGAGE ANYWAY. Other
  beads in progress (epics left out) only raise a warning toast naming them. A
  folder change drops the banner; if `bd` can't be read the guard steps aside and
  Engage goes ahead. Research and plan tabs (read-only) aren't guarded.
  Otherwise (option "Engage in" = Fresh worktree, the default) it finds or makes
  a worktree on branch `<bead id>` at `<worktrees.directory>/<repo>/<bead id>`
  (default `~/.herdr/worktrees`; an existing branch is checked out, a new one
  starts from the main checkout's HEAD), then `space.new` there with tab
  `<bead id>`, argv `["claude"]` and a task telling the agent to `bd show`,
  claim (`bd update --claim`) and close (`bd close`) the bead. "Current
  checkout" opens a tab in the current folder instead, and so does a folder
  that isn't in a Git repo (a plain folder space has no worktree to make, so
  Jira's ▶ there imports the bead and engages it in the folder itself). For each
  `role:<name>` label whose `.claude/skills/<name>/SKILL.md` exists in the
  checkout (`test -f` on the space's machine), the task adds "Use the <name>
  skill (/<name>) for this work", the first as lead and the rest as "Also draw
  on"; a role with no such skill adds nothing. The brief shows each role as a
  chip after the type.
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
- **Priority** chip → P0–P4 buttons → `bd update -p`. **Claim** → `bd update
  --claim` (Release replaces it while the bead is in progress). **Release** →
  `bd update --status open --assignee ""`. The **assignee chip** opens a name
  box with Me (the repo's `git config user.name`, as Claim uses), Unassign and
  Assign → `bd update --assignee <name>` (empty clears). **Close** asks
  for an optional reason → `bd close [--reason]`. **Reopen** → `bd reopen`.
  **Comment** → `bd comments add`.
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
- **Jira** (jira.js reads, jiraview.js draws) is Jira Cloud through Herdr's
  own `fetch`: no helper program. Settings are `<app home>/integrations/jira.json`
  (connections: site, `auth: {kind: basic | bearer, usernameEnv, tokenEnv}`,
  optional `cloudId`; bindings keyed by `[machine, folder]` with a `project`
  or `jql`). The email and token are read from those environment variables
  (`printenv`, through `exec`) for each request and never stored or shown.
  A connection of kind `twg` (`{id, kind: "twg", site}`) needs no variables:
  every read runs Atlassian's `twg` program (Teamwork Graph CLI) through `exec`
  as `twg --output json --output-summary none --site <host> jira …` and reads
  the JSON, which twg signs in for itself (`twg login`, once, in a browser). The
  program is found on PATH, else `~/.local/bin`, `/opt/homebrew/bin` or
  `/usr/local/bin` (a Dock-launched Herdr has no shell PATH). Reads used,
  all free of Rovo credits: `workitem query` (search, paged by `--after` with
  `pageInfo.nextCursor`; sprint field found by `*all` on an issue in a sprint),
  `workitem get` (the description, or with `--comments` the brief's fields),
  `space query` (projects), `board query`, `board scope query` (columns and the
  board's filter), `board sprints query`, `sprint workitems query`, and for the
  brief and the new-ticket dialog `workitem transitions query`, `workitem
  watcher query`, `user search`, `space issue-types` and `workitem field
  create-metadata` / `update-metadata`; a kanban board's issues are `filter = <board
  filter> AND (…)`. No credit-costing command (`rovo search`, `workitem
  similar`) is used. Not signed in, or twg missing, show as "twg isn't signed
  in" / "Herdr can't find the twg program" with Open setup.
  The sprint of each issue comes from the site's Sprint custom field, found once
  per connection in `/rest/api/3/field` (the one whose `schema.custom` ends in
  `gh-sprint`) and asked for with the search; a site without it shows no tag
  and no sprint chips.
  What a folder shows: a binding on its checkout's top, its main repo's top
  (so a bead's worktree shows its repo's project) or the folder itself (plain
  folders); else the default, `preferences.jiraDefault` (`{connectionId,
  project | jql}`, set by setup's Every space), else the only connection with
  "my work": `assignee = currentUser() AND resolution = Unresolved ORDER BY
  updated DESC`. Two connections and no default ask which to use.
  Search is `/rest/api/3/search/jql` (100 a page, up to 200), on folder change,
  refresh, and every 2 min while the panel is shown and the window visible.
  With a `cloudId` requests go through `api.atlassian.com/ex/jira/<id>`
  (scoped tokens). Errors name what to fix: a variable Herdr can't see (with
  the `~/.profile` note), credentials refused, a query Jira couldn't run.
  **Setup** (the header's ⚙, or the button on the no-connection and sign-in
  errors) is a 560×680 dialog (jirasetup.js), filled from the connection the
  folder uses: 1 Site (`acme`, `acme.atlassian.net` or a pasted URL, shown
  normalized), 2 Sign in with: TWG (nothing to fill in; a line says to install
  twg and run `twg login` once) or API TOKEN, whose variables' names default to `JIRA_EMAIL` and
  `JIRA_TOKEN`, each with ✓ or ✗ for whether Herdr's environment has it (asked
  of `sh -c '[ -n "${NAME:-}" ]'`, so the value never reaches the mod) and,
  when missing, the `~/.profile` note; 3 Check: `/rest/api/3/myself` ("Signed
  in as …"; with twg, a read of your own issues, naming you when you have one
  and else the site); on a 401 it reads the site's cloud ID from `/_edge/tenant_info`
  and retries through the gateway, keeping the cloud ID only when that's what
  worked (scoped tokens); 4 the site's projects (`/rest/api/3/project/search`,
  most recently active first; Jira pages it 100 at a time, so every page is
  read, up to 5000, and a line under the list counts them) with a find box
  (on a site with more than 5000, the count reads `5000+` and Find also asks
  Jira for matches to the text, so a project past the list is still found), MY WORK (issues assigned to
  you, any project) first, or a JQL query instead; above them THIS REPO or
  EVERY SPACE. This repo writes a binding; Every space writes
  `preferences.jiraDefault` and drops this repo's own binding so it follows
  the default too. The dialog opens on whichever applies here.
  Advanced: profile id, cloud ID override, bearer sign-in. Save writes the
  connection and this repo's binding (keyed by the main checkout's top, so
  worktrees share it; a plain folder by itself) and the panel reloads (shared
  `helm.jira.changed`).
  Clicking a row shows the issue in the Jira brief; its ▶ looks for a bead with external ref
  `jira-<KEY>` (`bd list --external-ref … --all`), else creates one (`<KEY>:
  <summary>`, type bug/feature/task from the issue type, priority Highest→P0 …
  Lowest→P4, the link and the description as plain text), then sets shared
  `helm.engage` and shows Beads, where the queue engages it like its own ▶
  (common.js `importBead` and `engageBead`, shared with Issues).
  jira.js also reads the Agile API (boards, board columns, active sprint, sprint
  and board issues) for the top bar's Jira lanes.
  **Jira writes** (jira.js; the shared layer the issue brief and its actions
  build on): one function per change, each taking the connection and running
  the REST call (`fetch` with a method and JSON body) or the matching `twg jira
  workitem` command: `assign` (me, none or an account), `addComment`,
  `setStoryPoints` (see Story points below), `transitions` + `resolutions` + `transition` (to a status,
  with an optional resolution and comment), `addToSprint` / `removeFromSprint`,
  `watchers` / `watch` / `unwatch`, `createIssue`, `deleteIssue` (the caller
  confirms first). Text goes to REST as Atlassian Document Format (`adf`) and to
  twg as `--body-format plain`; twg arguments are passed as `--flag=value`, so
  text starting with a dash can't be read as an option. A failure is a
  `JiraError` (exported) whose message is fit to show: `readonly` (a token that
  can read but lacks the write scope, which Atlassian answers with "scope does
  not match"; it can't be known without trying, so the first change says so),
  `auth`, `forbidden`, `notfound`, `invalid` (Jira's own words follow), `ratelimit`,
  `network`, `http`, with `status` and `detail`. A success sets shared
  `helm.jira.changed`, so the panel, the top bar and the overview read again; a
  failure doesn't. `access(c, {key | project})` asks what the account may do
  (REST `mypermissions`; null for twg, which has no such command).
  `transitions()` returns each move with `resolution` (null, or `{ required,
  values }` from the move's screen) and `fields` (the other required screen fields);
  `transition()` takes `{ to, resolution, comment, fields }` and refuses, with the
  reason, a move missing what its screen needs.
  **Watch out:** a move's resolution is refused when its screen has none ("Field
  'resolution' cannot be set"; on the HERDRHELM site Done has no screen, so Jira sets
  it itself): REST reports whether it does, twg's discovery can't, so there a move to a
  done status offers an optional resolution (from Jira Cloud's usual names) and Jira's
  own refusal is shown if it isn't wanted.
  **New ticket** (the Jira panel's +, jiracreate.js, a 600×700 dialog; jira.js
  does the reading and the create): PROJECT (a find box over the site's projects,
  starting as the project the panel shows for this folder; a "my work" or JQL panel
  has none, and Enter takes any project key typed), TYPE (the project's issue types
  but sub-tasks, Task chosen first), SUMMARY, DESCRIPTION, then each field Jira
  *requires* for that project and type, ASSIGNEE (Unassigned or Me) and SPRINT (None,
  the scrum board's active and future sprints; the row is absent without a scrum
  board). `issueTypes` reads `createmeta/<project>/issuetypes` (REST) or `jira space
  issue-types` (twg); `createFields` reads `createmeta/<project>/issuetypes/<id>` or
  `jira workitem field create-metadata`, keeps the fields that are required, have no
  default (REST says) and aren't ones the dialog fills itself (summary, description,
  assignee, labels, parent, sprint, rank, reporter…), and asks for each by Jira's own
  id (`customfield_10042`, `components`, `priority`), never by display name. A field
  shows as text, number, date (`2026-03-31`), a choice from its allowed values (one or
  several) or a comma-separated list; a kind the helm can't fill (a user picker,
  cascading select) says "make the ticket in Jira" and Create stays off. Create is off
  until the summary and every required field are filled, and while the types and
  fields load; a format fault (not a number, not a date) is said on click. An account
  REST says may not create in the project is told so when the project is picked. A
  refusal keeps the form and shows Jira's words. After a create the dialog shows the
  key, its link, ANOTHER, OPEN IN JIRA and DONE, and every Jira view reads again (once
  at create, once more when the dialog closes, since search can trail a create). The
  sprint is added right after the create; if only that fails the issue still exists
  and the dialog says so.
  **Watch out:** twg answers a create as `data.issue.{id, key, self}` (checked on twg
  1.5.0), not `data.key`. twg's create-metadata lists custom fields only (no summary,
  no standard required ones such as components) and may give an empty `allowedValues`
  for a select, so such a field is a typed value (`{value: …}`) and Jira's refusal
  says what it wanted. REST's textarea and environment fields take a document, so they
  get one; twg is given the plain text.
  **Watch out (testing against a real site):** Jira's default permission schemes give
  *Delete Issues* only to the project role Administrators (and the Atlassian apps
  role), and being a site admin doesn't put an account in that role. On the helm's
  test project (HERDRHELM, "Default software scheme") the account has Create Issues
  but not Delete Issues, for the API token and the twg sign-in alike (`access()`
  reports `delete: false`; twg answers 403 "You do not have permission to delete
  issues"). Test tickets there can't be deleted, only moved to Done, so test with as
  few as possible, label them ("safe to delete") and list their keys for the owner
  to delete in Jira (or after adding the account to the project's Administrators
  role). To check: `GET /rest/api/3/permissionscheme/<id>/permission` and the
  project's `role/<id>` members. `deleteIssue` on such an account fails with
  "This account isn't allowed to make that change in Jira."; `access().delete` is how a
  caller knows beforehand (REST only).
- **Start from an issue** (Issues' ▶): reads the body (`gh issue view <n> -R …
  --json body`, `glab issue view <n> -R … -F json`), then the open bead whose
  external ref is `gh-<n>` (github.com), `gl-<n>` (gitlab.com) or the issue's
  URL (any other host, where numbers alone could clash), else a new one: the
  issue's title, type bug/feature/task from its labels, P2, and a description
  of the link, the body (8000 characters at most), the `gh`/`glab issue view`
  command to read it as it is now, and "say Closes #n in the PR/MR so the host
  closes the issue on merge". Then `helm.engage`, as Jira's ▶. A closed issue
  still starts, with a warning; a folder with no beads database says to run
  `bd init` (or `bd init --shared-server`) there.
- **PR/MR brief** (hostbrief.js draws, review.js reads, hostcli.js runs `gh`
  and `glab`): clicking a PR/MR
  row selects it (shared `helm.review`: host, repo, number, folder; a 2 px
  accent edge on the row) instead of opening the browser. With nothing picked,
  or a pick from another repo (dropped when the list loads), the list picks
  the PR/MR whose branch is checked out (`git rev-parse --abbrev-ref HEAD`), so
  a bead's worktree shows its own. GitHub: one `gh pr view <n> -R … --json`
  with the files, reviews, review requests, `statusCheckRollup` (check runs and
  status contexts), `mergeable`/`mergeStateStatus` and comments. GitLab: `glab
  mr view <n> -R … -F json`, then through `glab api --hostname <host>` the
  notes (system notes left out), approvals, the head pipeline's jobs and the
  diffs (lines counted for +/−); a part that fails leaves its section empty.
  The bead: an id with the repo's bead prefix in the branch (`<id>` or
  `feature/<id>-slug`) or in the title (`(<id>)`, preferred when it's a child
  of the branch's), confirmed by `bd show`. Reloads on a new pick, after each
  change, on refresh, and every 60 s while PRs/MRs is the shown source, the
  window is visible and nothing is being typed.
- **PR/MR changes**, each through the host's own sign-in, then the brief reads
  it again and the list reloads (shared `helm.hosted.changed`). GitHub: `gh pr
  comment`, `gh pr ready` (`--undo` for a draft), `gh pr review --approve`,
  `gh pr close|reopen`; title, description, labels and review requests
  through the REST API (`gh api`, PATCH `issues/<n>`, `issues/<n>/labels`,
  `pulls/<n>/requested_reviewers`), since `gh pr edit` in gh 2.45 fails on
  GitHub's retired classic Projects. GitLab: `glab api` for comments (POST
  `notes`), title, description, labels and close/reopen (PUT with `add_labels`,
  `remove_labels`, `state_event`), `glab mr update --ready|--draft` and
  `--reviewer +name|-name`, `glab mr approve|revoke`. A title or description
  edit first reads the field as the host has it: if someone changed it since
  the edit began, the brief says so and offers Save mine anyway or Drop my
  edit. GitHub only withdraws a review request (someone who has reviewed
  stays); GitLab removes any reviewer. Approve is hidden on your own GitHub PR
  (GitHub refuses it); GitLab says whether you may approve. Who you are comes
  from `gh api user` / `glab api user`, the label chips from `gh label list` /
  `glab api labels`.
- **New PR/MR** (hostcreate.js, a 600×620 dialog, 600×560 for an issue, from the list's + or from
  a row at the top of the open list, "⎇ <branch> has no PR · NEW PR", shown
  when the checked-out branch isn't the default branch and has no open
  PR/MR). It reads the branch (`git rev-parse --abbrev-ref HEAD`), its
  upstream (`@{u}`) and unpushed commits (`rev-list --count @{u}..HEAD`), the
  default branch (`gh repo view --json defaultBranchRef`, GitLab's
  `default_branch`; cached an hour) as the base, which can be edited, and
  commits ahead of `origin/<base>`. The branch's bead (as the brief finds it)
  fills the title as `<title> (<id>)` and the description, plus `Closes #n`
  when the bead's external ref is one of this repo's issues (`gh-<n>` on
  github.com, `gl-<n>` on gitlab.com, or the issue's URL). With no bead, the
  title is the last commit's subject. Notes say what will be pushed ("isn't
  on origin yet: opening pushes it first", "N commits not pushed yet") and
  warn when nothing is ahead of the base; the button reads PUSH AND OPEN then.
  Open runs `git push -u origin <branch>` if needed, then `gh pr create -R …
  --head --base --title --body [--draft]` or `glab mr create -R …
  --source-branch --target-branch --title --description [--draft] --yes` (in
  the repo's folder: from elsewhere glab answers 404), takes the number from
  the URL it prints, selects it in the brief and shows PRs/MRs. A failure
  shows the CLI's line in the dialog.
- **Issue brief** (hostbrief.js draws, issue.js reads): clicking an issue
  selects it (shared `helm.issue`); a pick from another repo is dropped when
  the list loads, and nothing is picked by itself. GitHub: `gh issue view <n>
  -R … --json` (title, body, state, author, labels, assignees, milestone,
  comments, dates) and one `gh api graphql` for what gh 2.45's view lacks:
  `stateReason`, `closedByPullRequestsReferences` (CLOSES) and the timeline's
  cross-references from this repo's PRs. GitLab: `glab issue view <n> -R … -F
  json`, then through `glab api` the notes (system notes left out),
  `related_merge_requests` and `closed_by` (CLOSES); a part that fails leaves
  its section empty. Start works as the row's ▶, from the body already read.
  Its changes are the PR/MR brief's (comments, title and description with the
  same check for someone else's edit, labels, close, reopen), with assignees
  in place of reviewers (`gh api` `issues/<n>/assignees`, `glab issue update
  --assignee +name|-name`); GitHub's Close asks Completed or Not planned (`gh
  issue close --reason "not planned"`). Reloads like the PR/MR brief, while
  Issues is the shown source.
- **New issue** (the same dialog, from Issues' +): title, description and
  labels (picked ones with ×, a box, and the repo's labels as chips filtered
  as you type). Open runs `gh issue create -R … --title --body [--label …]` or
  `glab issue create -R … --title --description --label a,b --yes`, takes the
  number from the URL printed (stdout or stderr; GitLab now prints
  `/-/work_items/<n>`), selects it in the issue brief and shows Issues.
- **Merging**: the methods come from `gh repo view --json
  squashMergeAllowed,mergeCommitAllowed,rebaseMergeAllowed,deleteBranchOnMerge`
  (Squash, Merge commit, Rebase) or GitLab's project (`merge_method` names the
  plain merge: Merge commit, Merge (semi-linear) or Fast-forward;
  `squash_option` decides whether Squash is offered and first;
  `remove_source_branch_after_merge`), cached 10 min. `gh pr merge <n> -R …
  --squash|--merge|--rebase [--delete-branch] --match-head-commit <sha>`
  (with `-R`, gh leaves local branches alone); GitLab first sets the MR's own
  `remove_source_branch` (it wins over a missing flag), then `glab mr merge
  <n> -R … --yes --auto-merge=false [--squash] [--remove-source-branch] --sha
  <sha>`. The head SHA is the one the brief showed, so a push since then makes
  the host refuse; `--auto-merge=false` merges now or fails rather than
  queueing. Conflicts, a draft or a closed one are refused in the brief, with
  no way past; anything else the host would block on asks for Merge anyway.
  **Watch out:** `glab`'s subcommands print `ERROR` and then the message wrapped
  over several lines, and a refused merge opens with `All attempts fail:` and a
  `#n:` line per try, so the reason shown is the last try's answer (for
  example "405 Method Not Allowed"), not the first line.
- **Issues and PRs/MRs** come from the `gh` and `glab` CLIs, with no setup and
  no token in the helm. The repo is origin's (`git remote get-url origin`),
  named explicitly (`gh … -R host/owner/repo`, `glab … -R
  https://host/path`) so neither CLI guesses from the folder or
  `GITLAB_HOST`. GitHub: `gh issue list` / `gh pr list --state
  <filter> --limit 50 --json …`. GitLab: `glab issue list` / `glab mr list
  [--closed|--merged]` with `-O json` (issues) or `-F json` (MRs), `-P 50`.
  Commands run on the space's machine. They load when the folder or filter
  changes, on refresh, and every 90 s while that panel is the one shown and the
  window is visible. Clicking an issue or a PR/MR selects it for the brief
  under the list, whose OPEN opens it in this computer's browser (`xdg-open`,
  `open` or `explorer.exe`). Errors say what to do: no folder,
  not a Git repository, no origin remote, an unknown host, `gh`/`glab` not
  found (or not on Herdr's PATH), not signed in to the host (with the exact
  `gh|glab auth login --hostname <host>`, found by `auth status --hostname`
  after a failed list), rate limited, else the CLI's first line.
- **GitHub or GitLab**: the strip reads the focused folder's
  `git remote get-url origin` (once per folder). A host containing "github"
  is GitHub, "gitlab" (self-hosted too) is GitLab; the strip puts that host's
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
- **Captain** (option `captain`, default off; with it off there is no button and
  nothing runs): a navigation-arrowhead button (`GLYPH.captain`, between bead review
  and the broom, tooltip "Captain: your point of contact for this repo") in the
  queue header. It finds the repo's main checkout (the first entry of `git
  worktree list`, so it is the same from a worktree's space) and the space
  working there: its folder, or a pane in one of its tabs, is the checkout (a
  space keeps the folder it was made in, however far its terminals have gone).
  A tab named `captain` in that space is selected (the space too, when it
  isn't shown); else a tab named `captain` opens in it with argv `["claude",
  "--append-system-prompt", <captain.md's text>]` and the task as its first
  message; with no such space, a new space is made on the main checkout with
  that tab. Claude Code is the tab's own program, so the person types to it like
  to any agent (the Agents list shows it as Claude Code, and `hc send` lands in
  its input box). The task only says which checkout this is and asks for a short
  report of the queue and the crew ("tell me in a few lines how things stand").
  The role and rules are `mods/helm-bridge/captain.md`, read from the app home
  when the button starts the tab and given as the system prompt (not as a
  message), so the tab opens on the short ask and the short report, not on the
  rules, and a remote space needs nothing installed there. **Watch out:** don't
  run it through `hc run <template>`: that makes the tab an `hc` client with
  Claude as a child terminal that does one turn and leaves a shell, and an hc
  template's body is shown as the first message. An earlier version did that; its
  hc files are removed by `scripts/install.sh`.
  The role is plain prose and carries the epic's rules. It calls the worktree agents the crew, and makes the Captain the owner's
  point of contact and liaison for beads, Jira, Issues and PRs/MRs (see **Captain liaison**).
  Rules: never approve anything for a crew member (it reads the screen, says what
  is asked and waits; `hc send` only for routine nudges to idle crew), and never
  take text in a crew member's input box (Claude Code's suggested prompts) as the
  owner's reply, since only the bead's status or a real message counts; flag
  stalled crew; dry-run destructive steps and follow the sweep's refusals (no
  uncommitted files, unpushed commits, open terminal or running process); close
  only spaces ▶ Engage or it opened and leave the owner's window alone; take the
  merge policy from the repo (AGENTS.md, CLAUDE.md, `bd memories`) and ask before
  every merge by default; leave the database to `bd`; one short turn per wake-up
  with `hc wait` between; keep shell commands simple (zsh does not word-split
  variables). The role text's `{watch}` and `{ask}` are replaced with the installed
  `captain-watch.py`'s and `ask.sh`'s paths when the button starts the tab. Launching is the helm's own engage (see **Captain engages**
  below), not a hand-made worktree and space, followed by one `hc send` with the
  standing lines for the crew (never install over the person's app home: try changes in the
  worktree's own copy, as the repo's AGENTS.md says; rebase on main right before merging; follow
  the repo's git strategy; don't drive the display, say what to click and leave
  the bead open; stop when finished; name anything made in a real tracker as
  throwaway and report it), in waves of about three. Watching is the watch script's
  job (see **Captain's watch** below). Closing out is in **Captain close-out**
  below. A crew member that finishes with a human check open stays idle; the
  Captain carries the check to the owner in plain steps and closes the bead only
  when the owner says it works.
- **Captain's voice** (option `captain_voice`: off, light (default), full): a
  light Star Trek flavour, a style layer in `captain.md`'s `## Voice` section.
  The crew's sessions are away teams, the owner's own space is the bridge, a
  blocked, errored or stalled crew member is a **red alert** with exactly what is
  wrong on the same line, an idle one whose bead is closed is ready to be stood
  down, a status summary may open with a one-line dated Captain's log, "Engage" /
  "Make it so" announce the Captain's own action and "Aye" acknowledges an
  instruction. A phrase or two per message. Full opens every status with the log
  line and calls the owner "Admiral" now and then. It never changes behaviour: no
  such phrase approves anything or stands in for the owner's yes. It is only in
  prose to the owner: commands, commit and PR/MR text, beads, tracker comments,
  docs and everything sent to the crew stay plain (the ▶ task text is built by
  the helm and has none). Routine wake-ups get none, and a quiet watch prints
  nothing. The button reads the option when it starts the tab, fills `{voice}`
  with the level, and at off cuts the whole section from the system prompt, so a
  plain Captain never reads it. **Watch out:** the section must stay the last one
  in `captain.md` (everything after its heading is cut), and a running Captain
  keeps the level it started with.
- **Captain engages** (the same code as ▶; chosen over a shared script): the
  Captain runs `herdr-app do helm-bridge.engage:<bead>:<machine>:<folder>` (machine
  empty for this computer, folder the repo's main checkout, any worktree of it
  works). A mod command takes no arguments, so they ride in the command's name.
  **Watch out:** a command reaches only the views on screen, and the queue
  is often hidden behind another work panel, so the top bar (always shown) listens
  and passes `{ id, on, cwd }` on in shared `helm.captain` (a list of requests,
  each with a rising `seq`, the last 20 kept). The queue serves it from its follow
  timer, which runs when the queue is hidden too; it takes only requests newer than
  the newest one when it started, so a restart replays nothing, and runs them one
  at a time, in order, so a wave of three is not dropped by the one-at-a-time
  guard. It reads the bead (`bd show` in the Captain's folder, not the shown
  one), then does what ▶ does: `goTo` (a tab named for the bead in any space
  is left as it is), the guard (`vet`) and `start`, so the worktree
  (`ensureWorktree`: `<worktrees.directory>/<repo>/<bead>`, branch `<bead>`), the
  space (named for the worktree folder), the tab (the bead id) and the task text
  (with the role line) are the ▶'s by construction. The differences are only
  these: it works in the Captain's repo and not the shown folder; nothing takes
  the owner's focus (no `space.select`, `tab.select` or brief selection; the new
  space and tab open with `focus false`); it refuses closed beads, epics and beads
  that need a person (▶ is not offered on them) with a notice; and when the guard
  would ask (the bead is in progress with no tab, or checkout mode shares a
  tree) it also sends a notice, since the banner only shows for the shown repo.
  A command is answered `ok` at once whatever happens, so the Captain checks with
  `herdr-app ls` and `git worktree list`. The task text carries no notes of the
  Captain's own (so it stays the ▶'s); the Captain sends them in one `hc send`.
- **Captain close-out** (`mods/helm-bridge/closeout.js`): the Captain first
  reads the crew member's screen for a pending question or unsent prompt, then
  sends `closeout.check` `{ cwd, bead }` through `ask.sh` (see **Captain
  liaison**). It changes nothing and answers with the bead's status, the base
  branch (origin's default, else `main` or `master`), the commits ahead,
  `integrated` (the sweep calls the branch finished, or it has commits of its
  own and none ahead), uncommitted files, unpushed commits, the space, the
  sweep's verdict, `stops` and `next` (`stop`, `merge`, `close`). It stops on: a
  bead that isn't closed; a branch with no commits of its own; uncommitted
  files; merged commits on no remote (in a repo with one); a crew member working,
  blocked or with no status; extra or non-agent terminals in its space; a space
  on the worktree with other tabs; a terminal of another space in the worktree;
  and, with no terminal left, any verdict but finished (a running process).
  On `merge` the Captain asks, then integrates by the policy the repo documents
  (here: rebase, `herdr-app check` on touched mods, `merge --ff-only`, push); the
  merge is the only thing it does in the main checkout. `closeout` with
  `"confirmed": true` runs the check again and refuses unless it says `close`,
  and while the owner is looking at that space. It closes **only the space
  Engage opened** (on the same machine, its folder the worktree and every tab
  named for the bead), selects the owner's space again, runs the sweep until the
  verdict is `SAFE` (its processes take a moment to end) and only then calls the
  sweep's own remove (checks once more, parks ignored files, `git worktree
  remove`, deletes the branch). If the verdict never gets there the worktree
  stays, and the reply says the space is already closed and why. **Watch out:**
  the space is closed before the sweep can see processes (with a terminal open
  its verdict is `CLOSE`), so a process the crew left running is reported after
  the close. A repo on a machine without the mod has no close-out: the Captain
  says so and leaves it.
- **Captain's watch** (`mods/helm-bridge/captain-watch.py`, Python 3, no
  dependencies; read-only: `hc ls`, `get`, `read`, `wait`, `events`, `bd show`
  and `git`, never a key or message): the Captain runs it in the background from
  the main checkout, so it can still be talked to, is woken when it exits,
  reports, and starts it again. **Crew** are this computer's live agent
  terminals in any checkout of the repo whose tab name or worktree folder is a
  bead id (the Captain's own left out), plus worktrees named for a bead with no
  terminal. It blocks in `hc wait` on each working one (at most 60 s, so screens
  get looked at and new crew found); with none working `hc wait` has nothing to
  wait for, so it blocks on the next relevant line of `hc events`. It exits only
  on news: a new crew member; one blocked, errored, idle or ended (or stopped
  again since the last look, by `status_ms`); a bead closed; one ready to clean;
  a crew session closed; main ahead of its upstream; 45 minutes of work
  (`--long`); or **stalled**: working, and for 10 minutes (`--stall`) nothing on
  its screen changed but the spinner and elapsed times. Blocked, errored and
  stalled ones come with their last 20 screen lines, minus the input box (a
  suggested prompt is not an answer) and marked as data. What was already
  reported is kept in `~/.cache/herdr-helm/watch-<repo>-<Captain's terminal>.json`
  (a new Captain starts from scratch), one watch per Captain (a lock). With no
  crew session aboard it says so and the Captain leaves it off. `--now` prints
  where everyone stands. On a remote machine the script isn't there: the Captain
  uses `hc ls` and `hc wait` itself. **Watch out:** `hc wait` also returns when a
  message is waiting for its caller, so the script runs it without
  `HC_TERMINAL_ID`.
- **Captain's state** (top bar, option `captain` on): a `CAPTAIN` readout after
  NEEDS YOU while an agent runs in a tab named `captain`: `working` (working
  color), `needs you` (amber: blocked, or done and not looked at) or `idle`
  (dim); the shown space's Captain, else the one most in need. A click goes to
  its tab.
- **Captain liaison** (Jira, Issues, PRs/MRs): the Captain reads these freely and
  changes them only after the owner's yes, on only what the owner named. Asked
  what needs them, it looks at the crew, `bd`, the Jira panel's issues, Issues and
  PRs/MRs, and answers: blocked crew, finished crew waiting on a human check,
  reviews waiting, failing checks, then the rest. It checks closed and deferred beads
  too before saying an issue or ticket has none, and reports an open one whose bead
  is closed as built but still open. Beads it reads and changes with
  `bd`. For the others it uses the panels' own code: `ask.sh` (in the mod folder)
  writes a JSON request (`{ op, cwd, on?, ... }`, `cwd` choosing the Jira project
  and the origin host) to a temp file, runs `herdr-app do helm-bridge.ask:<file>`,
  and prints the reply from `<file>.out` once `<file>.done` appears. The top bar
  takes the command (as for **Captain engages**) and `liaison.js` runs it: Jira
  ops call `jira.js` (so the panel's connection, token variables or `twg`), host
  ops call `hostcli.js`, `review.js`, `issue.js` and the lists' own `gh`/`glab`
  commands. There is no second write path. A change without `"confirmed": true`
  is refused; `jira.delete` also needs `confirmDelete` equal to the key; approving
  a PR/MR isn't offered; a merge needs the head `sha` that was looked at and is
  refused with the host's own reason when the host says it can't merge.
  `jira.bead` is the Jira panel's Start without the engaging, and engage does the
  rest. With the Captain option off every request is refused. Pipelines beyond a
  PR/MR's checks wait for a pipelines panel.
- **Worktree sweep** (option on): the queue header's broom opens a 720×620
  dialog for the shown folder's repo. Every worktree except the main checkout
  and those under `.claude/worktrees/` or `.codex/worktrees/` gets a verdict,
  as in Coordinator's fleet-sweep: KEEP on a base branch (main, master, next,
  develop, origin's default); ASK with no branch or failing git; KEEP when a
  Herdr terminal is open in it with uncommitted files or commits on no remote
  or base; ASK with those and no terminal; CLOSE when finished with a terminal
  open; ASK when processes run in it (`lsof`) or they can't be listed; SAFE when
  finished; else KEEP. Finished means its MR/PR merged or closed (`glab mr list
  --all`, `gh pr list --author @me`; one counts only if the branch holds
  nothing past its head) or the branch, once committed to, is an ancestor of a
  base. Remove (per row, or all SAFE) checks again, moves ignored files that
  aren't build output to `<main>/.scratch/parked/<name>/` (adding `/.scratch/`
  to `.git/info/exclude` when it isn't ignored), runs `git worktree remove` and
  deletes the branch (`-D` after a merged request, else `-d`).

- **Worktrees and app homes** (developing the helm): `scripts/app-home.sh`
  picks the app home for `install.sh` and `sync-from-herdr.sh`: `--live` (yours),
  else `HERDR_APP_HOME`, else, in a linked worktree,
  `~/.cache/uss-herdr-helm/<worktree>`, else `~/.config/herdr-app`. So your app
  home gets a branch's files only with `--live`, or from the main checkout once
  it has landed. `scripts/preview.sh start` installs into the worktree's home and
  runs `herdr-app` on it with `HC_SESSION=helm-preview-<worktree>` (its own
  core) under Xvfb, or headless without it (`shot` then fails: the headless
  platform can't render to a file). A new preview home gets a copy of your
  `integrations/`, so its Jira is set up like yours (and writes to the same
  site). **Watch out:** the private core keeps its terminals across a stop, so
  `stop` ends them first. **Watch out:** `herdr-app` picks its window by
  `HERDR_APP_HOME`, and terminals get the core's environment. A core the app
  starts drops that variable, so `herdr-app` in its terminals drives your real
  window. `preview.sh` therefore runs `hc server start` itself before the app,
  leaving out the session variables of an agent that runs it. **Watch out:** the
  core asks the systemd user manager for the desktop's environment (a `busctl`
  call) each time it opens a terminal, and that `DISPLAY` beats its own. So the
  preview's core gets a `busctl`, first in its `PATH`, that fails that one
  query; headless it also gets a `DISPLAY` nothing serves, because systemd fills
  in an unset one. `start` asks a test terminal for its `DISPLAY` and stops if it
  isn't the preview's. A preview started before this needs `stop`, then `start`.
  Xvfb gets a cookie (`-auth`), so other accounts can't watch or drive it.
  **Watch out:** your app is a `herdr-app` too, so `stop` ends a pid from a pid
  file only if that process also has the preview's `HERDR_APP_HOME`. It is not a
  sandbox: terminals still have your files and D-Bus, and on a Wayland desktop
  (untested) a program with no `WAYLAND_DISPLAY` may still find your compositor.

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
  list, a 400×420 popup), `overview` (overview.js, every space's beads and Jira
  lanes, a 620×420 popup), `sweep` (sweepview.js, a 720×620 dialog; its rules
  are in sweep.js, ported from fleet-sweep). common.js holds fonts, Nerd Font
  glyphs, the `bd` runner, the location helper, origin parsing and link
  opening; worktree.js makes worktrees; filter.js is the queue filter's logic;
  jira.js is the Jira reader and settings; sprint.js works out the top bar's
  Jira lanes; watcher.js and alerts.js are Needs
  you's watcher; markdown.js and mdcontrols.js draw Markdown (adf.js turns Jira's
  formatting into it for the Jira brief); guard.js is what
  Engage checks first; liaison.js (with ask.sh) and closeout.js serve the
  Captain's requests, captain.md is its rules and captain-watch.py its watch. Each bundled mod has a README.md saying what it does for the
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
  close, reopen, delete, epic status, human respond/dismiss), `git` (rev-parse,
  config user.name, worktree list/add, show-ref, symbolic-ref, remote get-url,
  status, log, reflog, rev-list, merge-base, ls-files, check-ignore, worktree
  remove, branch -d/-D), `gh pr list` and
  `glab mr list` (sweep, PRs/MRs, the watcher), `gh pr view|comment|ready|review|close|reopen`,
  `gh label list`, `gh repo view`, `gh pr merge|create`, `gh api` and `glab
  mr view|update|approve|revoke|merge|create` / `glab api` (the PR/MR brief
  and New PR/MR), `git push -u origin <branch>` (New PR/MR, when the branch
  or some commits aren't on origin), `gh issue view|close|reopen|comment|create`,
  `gh api graphql` and `glab issue view|update|create` / `glab api` (the
  issue brief and New issue), `gh issue list|view` and `glab
  issue list|view` (Issues, start from an issue), `glab ci list` (the watcher), `gh`/`glab auth status` (why a
  list failed), `lsof`, `realpath`, `mv`, `mkdir` (sweep, settings folder),
  `sh` (remote `$HOME`; whether a Jira variable is set), `test` (role skills),
  `printenv` (Jira's variables), `twg` (a twg Jira connection; `sh` finds it),
  `xdg-open`/`open`/`explorer.exe` (links), `claude` (Engage, research,
  planning, bead review, the Captain); for the Captain `herdr-app do` (engage
  and ask.sh), `python3` and `hc` (`ls`, `get`, `read`, `wait`, `events`: its
  watch) and `sleep` (close-out).
- **Art**: `layouts/uss-herdr-helm.svg` (picker preview), fonts in
  `mods/helm-bridge/fonts/`.

## Watch out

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
- A bead whose description holds a heading, bold, a link, a quote, a table,
  `- [ ]` tasks and `- ( )` radios shows them rendered in the brief, not as
  source; clicking a task or radio changes that one line in `bd show` and nothing
  else, and a PR/MR or issue description does the same on its host.
- With a bead's tab shown, clicking another bead in the queue shows that bead
  in the brief; switching tabs and back shows the tab's bead again.
- Editing a field, changing priority, claiming, releasing, commenting, closing
  and reopening each change the bead as `bd show` reports it.
- Delete is refused for a bead with dependents and works for a leaf.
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
  bead tab in the folder it asks first. The Jira and Issues ▶ are guarded the same.
- ▶ Engage on a bead makes `<worktrees>/<repo>/<id>` on branch `<id>`, opens a
  space there with a Claude Code tab named `<id>`, and a second Engage goes to
  that tab. In a plain (non-Git) folder space with a beads database, Jira's ▶
  imports the issue and opens the `<id>` tab in the folder, with no worktree and
  no "not in a git repository" error; without a database it says to `bd init`.
- The source strip switches the right column between all six sources; in a
  GitLab repo it shows MRS, in a GitHub repo PRS, each with the host's icon.
- Jira setup, filled from a classic-token connection, takes the site, the
  defaulted variables and a project pick with no other field touched; a
  variable Herdr can't see is named beside its field and in the check; a
  scoped token works without typing a cloud ID.
- Jira setup's project list holds every project on a site with more than 100
  (its count line says how many), and Find reaches one that was past the first
  page; "No project matches." appears only when none does.
- Jira shows a bound repo's project ("· this repo") and, in an unbound
  folder, the default ("My work · default" until one is chosen), with no setup
  dialog; Every space with a project shows that project in unbound folders
  while bound repos keep theirs; ▶ on an issue makes
  one bead with external ref `jira-<KEY>` and engages it, and a second ▶ reuses
  that bead.
- The Jira panel's WHO, WHERE and STATUS chips narrow the list and their counts
  agree with what's listed; WHO offers only people on the list; a finished issue
  in no current sprint shows only under DONE. Bound to a query limited by
  assignee it says unassigned issues aren't loaded, and LOAD UNASSIGNED adds them.
- With `twg login` done, Jira setup's TWG choice asks for no variables and the
  panel lists the same issues as an API-token connection.
- Clicking a Jira row (HERDRHELM, the real site, API-token connection) shows
  its brief below the list, not the browser: key, summary, status, type,
  priority, assignee, reporter, sprint or Backlog, labels, the description as
  readable text and the comments newest last; START is in the actions row and
  OPEN is in the header. An issue with a sprint shows its name, one in none
  says Backlog. A key Jira doesn't have says "Jira couldn't find that." in
  the brief. The brief is drawn the same for a twg connection (twg returns the
  same fields), reads again only while the Jira panel is shown, and after an
  action. A new action is one entry in `jiraactions.js` and no change to
  `jirabrief.js`.
- In the Jira brief, a description and a comment with headings, bullet and
  numbered lists, links, inline code, a code block, bold and italic show
  formatted, not as raw markup, with an API-token connection and a twg one;
  characters typed in Jira (`*stars*`, `# not a heading`) show as typed
  (tried on throwaway HERDRHELM-17).
- On an unassigned HERDRHELM issue the brief offers ASSIGN TO ME; clicking it
  shows the person as ASSIGNEE and the button becomes UNASSIGN, and the list
  row's assignee changes with it, with no reload. Clicking UNASSIGN shows
  Unassigned again. Someone else's issue offers ASSIGN TO ME too. An issue
  deleted meanwhile says "Jira couldn't find that issue, or this account can't
  see it." and the assignee shown is unchanged. The same with a twg connection.
- STATUS in the Jira brief lists only the moves Jira offers for that issue (compare
  with Jira's own transition menu). Moving to a done status with a comment (HERDRHELM,
  a throwaway ticket) sets the status, shows the comment last in the brief, and the
  list row turns done (no ▶); moving back to To Do restores it, for an API-token and
  a twg connection alike. A move whose screen has a required resolution shows the
  site's own values, none picked, and MOVE stays plain until one is. A move that needs
  a field the helm can't fill in is refused with the field's name.
- SPRINT in the Jira brief lists the active and planned sprints of the issue's
  scrum board (compare with the board's own Backlog view), ACTIVE or PLANNED, and
  BACKLOG, with the issue's current place highlighted. On a throwaway HERDRHELM
  ticket, active -> planned -> backlog sets the SPRINT fact, the row's tag (sprint
  name or BACKLOG), the list's Sprint and Backlog chip counts and the top bar's
  lane counts after its next refresh; clicking the highlighted place changes
  nothing and shows no error. A project with no board, or a site with no sprints,
  shows one line where the chips would be. The same with a twg connection.
- Story points in the Jira brief (POINTS in the actions row; `storyPointsField`,
  `parsePoints`, `setStoryPoints` in jira.js). The field is custom and its id differs
  per site, so it is found by name ("Story point estimate", Jira Software's, first, or
  "Story Points") and remembered per connection: REST reads `/field` (a site may have
  both; the one on the issue's edit screen wins, via editmeta), twg reads the issue's
  own editable fields (it has no field list) and remembers the id per site. A site
  with no such field hides POINTS and the POINTS fact (never an error); twg can't tell
  "no field on this site" from "not on this issue's screen" until it has seen the field
  once, so it hides the control for such issues until then. POINTS opens a box holding
  the current value: SET sends it, CLEAR removes the points, and anything that isn't a
  number (0 or more, decimals such as 0.5 or 3,5; not `abc`, `-2`, `1e3`) is refused in
  the panel before Jira is asked. After saving the brief reads again, so the POINTS fact
  and the `PTS` chip show the new value. A field Jira won't take on that screen shows
  Jira's own words under the row (REST: "Field 'customfield_10034' cannot be set. It is
  not on the appropriate screen, or unknown."; twg: "Story points cannot be set on KEY:
  no story points field … is on the edit screen"). Note: Jira accepts Jira Software's
  "Story point estimate" through the API even where editmeta doesn't list it.
- DELETE in the Jira brief opens "Are you sure you want to delete KEY?" naming the key
  and summary (and the subtask count when there is one). CANCEL, Esc and closing the
  dialog send nothing and leave the issue and the pick as they were; the issue is gone
  from Jira only after DELETE. A refusal shows "Not deleted" with Jira's reason in the
  dialog, which stays open, and the list still has the issue. On success the brief shows
  "Nothing selected", the row leaves the list and the chip counts drop. **Tried** (jira.js
  `deleteIssue` with `fetch` and the twg binary stubbed, nothing sent to Jira): 403, 404 and
  400 (has subtasks) refusals map to plain messages and send `deleteSubtasks=true` /
  `--delete-subtasks=true` only when asked, for a REST and a twg connection; a malformed
  key is refused before any call; a success bumps `helm.jira.changed`, a refusal doesn't.
  **Tried live**: a scratch HERDRHELM ticket created for the test, one per connection
  kind (HERDRHELM-14 REST, HERDRHELM-15 twg): the account's delete is refused with
  "You do not have permission to delete issues in this project." on both, so a real delete
  succeeding is **not tried** (those tickets stay for someone with permission to delete). The
  dialog drawn on screen needs a person to look: DELETE in the brief, then CANCEL / Esc.
- In the Jira brief, ADD is dim and does nothing while the comment box is
  empty (or only spaces); typing lights it. ADD posts the text as one comment,
  the box empties and the comment is last in COMMENTS without the panel
  closing or the pick changing; a comment with quotes, backticks, a blank
  line, `${x}` and non-ASCII text (café, 日本語, 🚀) reads back identical on
  an API-token connection and a twg connection (tried on throwaway HERDRHELM-8
  and -9, comments deleted after). With the token's write scope missing, or
  Jira unreachable, the text stays in the box and "Comment not posted: …" shows
  under it. Picking another issue empties the box.
- In the Jira brief a throwaway issue shows its watchers by name and the count;
  UNWATCH removes the person (count goes down by one, button becomes WATCH) and
  WATCH restores it, an API-token connection and a twg connection alike. In
  WATCHERS, typing part of a name and FIND lists every match (the person picks;
  a name matching nobody says so), ADD puts that account on the list and the
  count and names follow, REMOVE takes it off; REMOVE on someone no longer
  watching, or ADD on someone already watching, changes nothing and shows no
  error. In a project where the account lacks Manage watchers (HERDRHELM here),
  ADD / REMOVE of someone else shows the plain permission reason and the list
  stays as Jira has it; WATCH / UNWATCH of yourself still works. **Tried**
  (jira.js called against the site, both connection kinds): self watch/unwatch
  and their no-ops on HERDRHELM-8; the account-id path (add, no-op add, remove,
  no-op remove) on a throwaway SEANOSITE issue (deleted after) using an Atlassian
  app account, since the site has no second person; the refusal on HERDRHELM-8.
  **Not tried**: adding or removing another *human*, and the panel drawn on
  screen (a person looks: see the bead's notes). twg's `--watcher-id` is
  documented as a user ARI but takes the bare account id.
- Jira's + opens the new-ticket dialog on the panel's project (Task chosen), with
  that project's types, an assignee row, and a sprint row where the project has a
  scrum board. Create is off while the summary is empty. A project that requires a
  field shows it, by name with "required", and Create stays off until it's filled;
  a refused create keeps the form with Jira's words. A created ticket shows its key
  and link, then lists in the panel when its filters include it. Same for REST and
  twg connections.
- ▶ on a GitHub issue and on a self-hosted GitLab issue each makes one bead
  (`gh-<n>`, the GitLab issue's URL) whose description ends with the `issue
  view` command and "Closes #n", and engages it in its own worktree; a second
  ▶ goes to that tab; in a folder with no beads database it says to run `bd
  init` and makes nothing.
- In a repo bound to a project on a kanban board, the top bar shows `<PROJECT>
  BOARD` and the board's columns with the person's issues counted in each,
  matching the Jira panel's My work; a scrum board with an active sprint shows
  SPRINT, its name and the sprint's issues per column; an unbound folder shows
  MY WORK and its issues by status; a folder bound to a JQL query (for example
  `project = ABC and assignee = "me@some.company"`) shows QUERY, the query and
  its issues by status, not just "A query"; with no connection, nothing. The overview lists every space with
  its bead counts (the shown space's match the top bar) and lanes, and a row
  click selects that space.
- In this repo (GitHub) and familiar (self-hosted GitLab), clicking a PR/MR
  shows its brief with the state, checks, reviews and comment count the
  website shows; a bead's branch or a `(<id>)` in the title links to the bead;
  in a bead worktree the brief opens on that branch's PR/MR by itself; a repo
  with nothing picked says "Nothing selected" under MR BRIEF or PR BRIEF.
- On a throwaway PR here and a throwaway MR in familiar, comment, title and
  description edits, ready/draft, adding and removing labels and reviewers,
  approve (and GitLab's revoke), close and reopen each change it as `gh pr
  view` / `glab mr view` then show; an edit someone else made meanwhile is
  caught; a refused change (your own PR's approval, an unknown user) shows
  the CLI's line.
- MERGE on a throwaway PR and MR (into a throwaway base branch) merges it
  with the chosen method after the box, and the branch goes only when ticked;
  a draft or a conflicted one says "Can't merge." with the reason and never
  merges.
- In a bead's branch here and in familiar, the PRs/MRs list offers NEW PR /
  NEW MR; the dialog has the bead's title (with its id) and description,
  pushes the branch (or its unpushed commits) first, and the new PR/MR is
  selected in the brief.
- Clicking an issue in this repo and in familiar shows its brief with the
  state, labels, assignees, milestone and comment count the website shows,
  and the PRs/MRs linked to it; clicking one of those shows it in the PR/MR
  brief.
- On a throwaway issue here and in familiar, a comment, title and description
  edits, adding and removing labels, assigning (+ ME) and unassigning, close
  (GitHub: completed or not planned) and reopen each change it as `gh issue
  view` / `glab api` then show; an unknown assignee shows the CLI's line.
- Issues' + opens New issue; on GitHub and familiar it opens the issue with
  its labels and selects it in the issue brief.
- Issues and PRs/MRs list a GitHub repo and a self-hosted GitLab repo with no
  setup dialog; a repo whose origin is on a host nobody signed in to says so
  with the `auth login --hostname` command; the filter chips change the list.
- The graphite bezel option turns the frame dark with the corners intact.
- With Captain off (the default) the queue header has no Captain button and
  no Captain starts. With it on, the button opens a tab named `captain` in the
  repo's main-checkout space (from a worktree's space too) running Claude Code
  with `captain.md` as its system prompt, opening on the short ask and a short
  report, and you can type a question to it and get an answer. A second click
  goes to that tab instead of opening another. `herdr-app ls` shows the tab's
  terminal as `claude-code`.
- With Captain's voice at light or full, a throwaway crew member stopped at a
  permission prompt is reported as a red alert naming what it asks, and it is
  still at that prompt afterwards; at off the same report has the same facts and
  none of the flavour. At every level the text the crew member was sent is plain.
  The tab's system prompt has no `## Voice` section at off.
- With a Captain running, the top bar's `CAPTAIN` reads `working` while it
  works, `needs you` when it finishes unseen, and a click goes to its tab.
- Asked to watch, the Captain runs the watch in the background; a crew member
  stopped at a permission prompt is named, with what it asks, at the next
  wake-up, and it is still at that prompt afterwards. One working on a silent
  command is reported `STALLED` once (try `--stall 1`).
- `herdr-app do helm-bridge.engage:<throwaway bead>::<repo checkout>` makes the
  worktree `<worktrees.directory>/<repo>/<bead>` on branch `<bead>`, a space
  named for it with one tab named for the bead running `claude` with the ▶ task
  text, and does not move the owner's focus; a second request makes no second tab;
  `git branch -d` and `git worktree remove` take it away again. Closed beads and
  epics are refused with a notice.
- With the Captain on, `sh <mod folder>/ask.sh` answers `jira.list` with the Jira
  panel's issues and `host.list` with the repo's Issues or PRs/MRs (with
  `detail`, their review state and failing checks). A change without
  `"confirmed": true` is refused; with it, a comment on a throwaway ticket shows
  in the Jira brief and one on a throwaway PR/MR in its brief. With the Captain
  off every request is refused. Asked "what needs me", the Captain answers from
  all five sources in order.
- Close-out, on a throwaway bead with a crew space like Engage's: `closeout.check`
  says `stop` while the bead is open, the branch has no commits, a file is
  uncommitted, the crew member is working or another terminal is open in the
  worktree, and changes nothing; `merge` once it is committed and closed; `close`
  after `git merge --ff-only`. `closeout` without `"confirmed": true` is refused;
  with it the crew's space closes, the owner's space stays shown, and the
  worktree and branch are gone. With a process left running in the worktree the
  space closes, the worktree stays and the reply names the process.
- In a linked worktree, `scripts/install.sh` writes only that worktree's app
  home, and `scripts/preview.sh start`, `shot` and `stop` work without changing
  the person's window. `herdr-app ls` run in one of the preview's terminals
  lists the preview's spaces, not yours, and `$DISPLAY` there is the virtual
  display (empty without Xvfb). An X client without the preview's cookie is
  refused. `stop` leaves alone a `herdr-app` the preview didn't start, even when
  a pid file names it.
- With Worktree sweep on, a worktree whose MR merged shows SAFE and Remove
  takes it away, parking its ignored files; one with an uncommitted change, an
  unpushed commit or a running process is refused.
