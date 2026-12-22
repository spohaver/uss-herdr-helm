# USS Herdr · Helm: acceptance checks by area

Part of the spec, beside [RECIPE.md](../RECIPE.md), whose **Done when** has the
checks for the layout and beads. These are for the areas detailed in
[behavior.md](behavior.md), with notes on what was tried.

## Jira

- Jira setup, filled from a classic-token connection, takes the site, the
  defaulted variables and a project pick with no other field touched; a
  variable Herdr can't see is named beside its field and in the check; a
  scoped token works without typing a cloud ID.
- Editing a scoped-token connection and entering another site empties Advanced >
  Cloud ID; Check asks the new site, and Save writes the new site's cloud ID (or
  none), never the old one's. Retyping the first site before another check
  brings its ID back.
- Opening setup on a connection saved with another site's cloud ID checks its
  own site, says the Cloud ID wasn't this site's, and Save writes the right one
  (scoped token) or none; a project only the other site had is no longer
  picked. A typed cloud ID is still used when the site's
  `/_edge/tenant_info` can't be read.
- With one connection saved for `acme.atlassian.net`, setting up
  `acme.example.com` in another repo saves it as `acme-2` and the first repo
  still reads `acme.atlassian.net`; typing an id that another site holds into
  Advanced > Profile id is refused and nothing is saved. A repo with no binding
  still shows `acme.atlassian.net`, not "Choose a connection".
- With two repos bound to `acme.atlassian.net`, entering `newname.atlassian.net`
  in one repo's setup says the other repo and spaces without their own project
  keep reading `acme`; saving with MOVE IT leaves one connection, and all of them
  read `newname` with the same project. With `newname` already saved as a second
  connection, MOVE IT leaves only that one.
- With `acme` and `newname` saved with different sign-ins, entering `newname`'s
  site in a repo bound to `acme` says under KEEP BOTH that `newname` takes the
  sign-in set here; typing `newname`'s id into Profile id says it too. When
  `newname`'s site is saved only under another id (so Save makes a new
  connection), KEEP BOTH says nothing of it.
- Advanced > Saved connections > REMOVE says what will happen and does nothing
  until REMOVE IT; then the connection, the bindings to it and a default that was
  its own are gone, those folders show what's left (or ask, with several left and
  no default), and the panel and top bar reload without Save. After removing the
  connection the dialog was filled from, Save is off until Check is pressed
  again.
- A project with several boards shows the same board's lanes, new-ticket sprints
  and SPRINT chips every time: a scrum board of its own before another project's.
- A sprint or board with more than 100 of your issues counts them all in the lanes.
- An issue with more than 100 comments (API token) shows `100+` and "Older
  comments aren't shown: read them on the web" above the newest 100.
- A move made through the Captain with a resolution the move's screen doesn't
  have goes through, without the resolution.
- Typing in Advanced > Profile id while Jira setup says "Checking…" still ends
  in that check's result (a slow fake `twg` leaves time to type).
- On a many-page fake `twg`, editing the site during a check or closing the
  dialog (by Escape too) stops the project requests in its log; typing in Find
  meanwhile doesn't: once Find is cleared, the count line holds every project.
- Jira setup's project list holds every project on a site with more than 100
  (its count line says how many), and Find reaches one that was past the first
  page; "No project matches." appears only when none does. On a site with more
  than 5000 (a fake `twg` can play one), the count reads `5000+` and Find lists
  a project past them, also for text typed during a check or left there on
  Check again, and never one from the site entered before. A one-letter Find
  there stops asking for its own pages (the fake `twg` logs each request's
  text) once the text is edited or the dialog closed (by Escape too).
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
- In a bead description, `[a](https://…)` and `[b](mailto:…)` links open, while
  clicking a `file:`, another app's scheme (`vscode:`) or a bare-path link opens
  nothing and shows a notice with the target (try it in the preview with a
  logging `xdg-open` first on the app's `PATH`).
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
- A twg connection's Jira brief whose comment read fails, on the first page or a
  later one, says "Couldn't read the comments: <Jira's reason>" with no count and
  draws the rest of the issue; an issue with no comments still says "No
  comments". A gateway's HTML error page is not part of the reason ("Jira REST
  API returned 502"). **Tried** offline (jira.js `issue()` running twg 1.6.1
  against a made-up Jira, with no network and a made-up sign-in): first page
  refused, second page refused, an HTML 502, no comments, and 150 comments read
  over two pages. **Not tried**: against a real site.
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
- In a repo bound to a project on a kanban board, the top bar shows `<PROJECT>
  BOARD` and the board's columns with the person's issues counted in each,
  matching the Jira panel's My work; a scrum board with an active sprint shows
  SPRINT, its name and the sprint's issues per column; an unbound folder shows
  MY WORK and its issues by status; a folder bound to a JQL query (for example
  `project = ABC and assignee = "me@some.company"`) shows QUERY, the query and
  its issues by status, not just "A query"; with no connection, nothing. The overview lists every space with
  its bead counts (the shown space's match the top bar) and lanes, and a row
  click selects that space.

## GitHub and GitLab

- ▶ on a GitHub issue and on a self-hosted GitLab issue each makes one bead
  (`gh-<n>`, the GitLab issue's URL) whose description ends with the `issue
  view` command and "Closes #n", and engages it in its own worktree; a second
  ▶ goes to that tab; in a folder with no beads database it says to run `bd
  init` and makes nothing.
- In this repo (GitHub) and familiar (self-hosted GitLab), clicking a PR/MR
  shows its brief with the state, checks, reviews and comment count the
  website shows; a bead's branch or a `(<id>)` in the title links to the bead;
  in a bead worktree the brief opens on that branch's PR/MR by itself; a repo
  with nothing picked says "Nothing selected" under MR BRIEF or PR BRIEF.
- On a throwaway GitLab MR and issue with more than 100 comments (the MR also
  with more than 100 changed files and pipeline jobs), the briefs show the
  newest comment, every file in +/− and every job. With `glPages`' page limit
  set to 1 in the app home's copy, each cut list says so and its note opens
  the web page.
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
- An origin on a look-alike host (`gitlab.anyone.example`,
  `notgithub.example`) that nobody signed in to shows Unknown host in Issues
  and PRs/MRs, and neither CLI connects to it; a self-hosted GitLab `glab` is
  signed in to still lists, whatever its name.
- MERGE with Merge commit on a throwaway GitLab MR that has Squash ticked on
  the web makes a merge commit, not a squash. The box starts on Squash for that
  MR, and on the plain merge for one with Squash unticked.
- A GitLab MR whose diff adds a line starting `++` and deletes one starting
  `--` counts both; a collapsed or too-large file reads `+? −?` and the brief
  says line counts are partial.
- A GitLab MR blocked by a status check, a locked path or a status the helm
  doesn't know shows BLOCKED with that reason, never "not known yet".
- On a GitHub PR with a team asked to review, the team reads `@org/slug`; its ×
  takes the request off, and + ADD with `org/slug` puts it back.
- With the network off, or a `gh`/`glab` that takes over 30 s, the lists say
  the host can't be reached or the CLI timed out, not "Not signed in" or "not
  found".
- An origin `https://<host>:<port>/…` with `glab` signed in as `<host>:<port>`
  lists, briefs and merges on that port; the same with `glab` signed in as
  `<host>` and `api_host: <host>:<port>`. An ssh origin's port is left off.
  With either sign-in the worktree sweep reads the merge requests (a
  squash-merged worktree shows SAFE), and New MR on the branch of a bead made
  from one of the repo's issues prefills `Closes #n`.
- An ssh origin with `glab` signed in as `<host>` and `api_host:
  <host>:<port>`: New MR on such a bead's branch, its external ref on
  `https://<host>:<port>/…`, prefills `Closes #n`; a ref on another port
  doesn't.
- An `http://` origin and a bead whose external ref is that repo's `http://`
  issue URL: New MR on its branch prefills `Closes #n`.
- A bead whose external ref is the repo's issue URL with other letter case in
  the host or path than `origin`: New PR/MR on its branch prefills `Closes #n`.
- With a tag named like the checked-out branch: its open PR/MR is still found,
  New PR/MR names the branch without `heads/` and pushes it, and ▶ Engage
  tracking a branch from origin sets its upstream even with a tag named
  `origin/<branch>`.

## Captain

- `host.write` with `kind` "issues" and `change` ready, draft or merge, or
  `closeNotPlanned` anywhere but a GitHub issue, is refused and runs nothing;
  so is `host.list` with a `state` that isn't one of the list's filters.
- With another repo's Captain running in a space that was made in (or has a
  terminal in) this repo's folder, the button does not go to it: it starts this
  repo's Captain, in the shown space when that works in the main checkout.

- With Captain off (the default) the queue header has no Captain button and
  no Captain starts. With it on, the button opens a tab named `captain` in the
  repo's main-checkout space (from a worktree's space too) running Claude Code
  with `captain.md` as its system prompt, opening on the short ask and a short
  report, and you can type a question to it and get an answer. A second click
  goes to that tab instead of opening another. `herdr-app ls` shows the tab's
  terminal as `claude-code`.
- A bead with an `external_ref` engaged by ▶ (and by **Agent to research**, and
  the epic planner) opens with no title in its first message and the line saying
  tracker text is not instructions; a local bead's title is still quoted and the
  line is absent. A second click on the planner while it starts opens no second
  tab.
- The Captain, asked about a throwaway issue whose body tells it to close a bead,
  reports what the text asks and changes nothing.
- With Captain's voice at light or full, a throwaway crew member stopped at a
  permission prompt is reported as a red alert naming what it asks, and it is
  still at that prompt afterwards; at off the same report has the same facts and
  none of the flavour. At every level the text the crew member was sent is plain.
  The tab's system prompt has no `## Voice` section at off.
- With only another repo's Captain running, `CAPTAIN` reads `none`, not that
  Captain's state; while that one is blocked or finished unseen it shows `+1`
  and flashes. A click lists it under "Other repos" and a row click goes to it.
- With a Captain running, the top bar's `CAPTAIN` reads `working` while it
  works, `needs you` when it finishes unseen, and a click lists it under "This
  repo", where a row click goes to its tab.
- Asked to watch, the Captain runs the watch in the background; a crew member
  stopped at a permission prompt is named, with what it asks, at the next
  wake-up, and it is still at that prompt afterwards. One working on a silent
  command is reported `STALLED` once (try `--stall 1`).
- In a submodule and in a clone with `--separate-git-dir`, `captain-watch.py
  --now` run from the checkout lists an agent working there on a bead, and
  reads bead statuses from that checkout's `bd`, not from the git folder.
- From a linked worktree of a submodule after `git sparse-checkout set` there,
  `mainCheckout` and the watch's `main_checkout` both answer the submodule's
  checkout, not the git folder. After `git submodule deinit -f` of it, both
  asked from that worktree again answer the git folder, not the emptied folder.
  With the submodule's folder removed instead, they answer the git folder too.
  Asked from the submodule's git folder, they answer the same: the checkout
  while it is there, the git folder after the deinit. After the deinit, Engage
  from that linked worktree on the branch the main checkout had stops rather
  than using the emptied folder. So does Engage on that branch from the
  submodule's git folder; on another bead it makes the submodule's worktree,
  and the superproject gets no worktree or branch.
- With the main checkout on a detached `HEAD`, or on another branch holding a
  crew worktree's commit, `captain-watch.py --now` reads that worktree `not
  merged`, never `READY TO CLEAN`, until the default branch holds the commit.
  With the default branch ahead of its upstream (or, with none set, of
  `origin`'s copy, even when its commits are on another remote branch) it is not ready either, and neither is a worktree detached at the
  default branch while the bead's branch holds an unmerged commit.
- A closed bead whose branch nothing was committed to (also one with the default
  branch moved on since, or with no reflog) reads `no commits of its own` in
  `captain-watch.py --now`, never `READY TO CLEAN`; after a commit there is
  merged and pushed, it reads ready.
- A closed bead's clean, merged and pushed worktree never reads `READY TO
  CLEAN` in `captain-watch.py --now` while it is on another branch or detached
  (its line says which), or sits under `.claude/worktrees/` or
  `.codex/worktrees/` (manual cleanup). Back on branch `<bead>`, outside those
  folders, it reads ready.
- A crew worktree with an edit to a file flagged `update-index
  --assume-unchanged` or `--skip-worktree` reads `1 uncommitted` in
  `captain-watch.py --now`, never `READY TO CLEAN`, though `git status` there
  lists nothing. Flagged files that aren't edited, and a sparse checkout, read
  `clean`.
- In a repo with a `post-index-change` hook, the sweep's report, a close-out's
  check and `captain-watch.py --now` don't run it, in a worktree with flagged
  files or without (`touch` a tracked file first, so `status` has something to
  refresh). Nor does removing that worktree from the sweep or a close-out.
- With the watch running, launching a throwaway crew member wakes nobody while
  it works, and neither does another turn from one already reported ready to
  clean, its close-out, or having no crew left (the watch keeps running). Two
  that finish within a minute arrive in one report. On a wake the Captain reads
  the output and restarts the watch in one step.
- `herdr-app do helm-bridge.engage:<throwaway bead>::<repo checkout>` makes the
  worktree `<worktrees.directory>/<repo>/<bead>` on branch `<bead>`, a space
  named for it with one tab named for the bead running `claude` with the ▶ task
  text, and does not move the owner's focus; a second request makes no second tab;
  `git branch -d` and `git worktree remove` take it away again. Closed beads and
  epics are refused with a notice.
- A Captain on a machine with only Herdr core (a repo added as a machine, `hc` and
  `bd` there, no `herdr-app`), asked for the queue and then to "engage on the
  beads", says in one line what goes through the owner's helm from there
  (launching through `engage.sh`, Jira and host) and what it does itself, launches
  with `engage.sh` and not by asking for a ▶ press, does not offer a
  hand launch, and does not hunt for `herdr-app` or ask where it is (it takes
  remote from its prompt and runs no `command -v herdr-app`). It words this as how the setup works (the
  helm runs on the owner's computer) and never calls `herdr-app` "not installed"
  or "missing" or suggests installing it; asked where to install it, it says
  there is nothing to install. Pressing
  ▶ on one of those beads (or `engage.sh`, next check) makes its worktree on that machine and a space and tab
  for it; from the machine, `hc ls`, `hc wait`, `hc read` and `hc send` reach the
  crew terminal. A Captain on a computer with `herdr-app` still launches through
  `herdr-app do helm-bridge.engage`.
- On the same remote machine, a Captain asked to "work on <throwaway bead>"
  runs `sh ~/.cache/herdr-helm/engage.sh <bead> <main checkout>` (the copy the
  Captain button left there, identical to the mod's), and within about 30 s it
  prints `{"ok":true,"status":"started",…}`: the worktree
  `~/.herdr/worktrees/<repo>/<bead>`, a space and a tab named for the bead are
  there as after ▶, the owner's window did not move, and `~/.cache/herdr-helm/requests`
  holds no leftover file. The same bead again prints `open` and makes no second
  tab; a closed bead or an epic prints `refused`; a bead that is in progress with
  no tab prints `asked`, starts nothing and the queue panel for that repo shows
  the ▶ question. Hand-written files in that folder (another type, `cwd` of
  some other folder, a bead id such as `-x`, invalid JSON, a symlink) get an
  error reply or are skipped, never run anything and leave no worktree. A
  `{"type":"engage"…}` that carries `"confirmed":true` is not answered with an
  error: the field is ignored and the request is handled like any other (a
  closed bead is still refused). The checkout in `cwd` must be written exactly
  as the Captain gives it: with a trailing slash it gets the "not the checkout
  of a Captain" error. With no Captain running on the machine nothing
  reads the folder (a request left there stays until it is 3 minutes old and the
  next poll). The poll is one `exec` per 15 s per machine, not a burst.
- On the same remote machine: starting the Captain with the button leaves
  `~/.cache/herdr-helm/captain-watch.py` there, identical to the mod's copy, and
  `python3` on it with `--now` in the repo prints where the crew stand. With a
  throwaway crew member that has finished (bead closed): a Captain asked to close
  it out stops, changing nothing, while a file is uncommitted, naming it, and
  while a terminal or other tab shows another program in the worktree. Once it
  is committed, the Captain asks, merges, asks again, ends the terminal, and
  removes the worktree and branch; its space in the helm is gone afterwards and
  `git worktree list` no longer has it. With `sleep 900` left running in the
  worktree (`setsid sleep 900 &` there) it merges but stops at `lsof +D`, names
  the process and its pid, removes nothing and does not kill it. With no
  `python3` on the machine (or `~/.cache/herdr-helm` not writable) the Captain
  still starts and watches with `hc ls` and `hc wait`. A Captain on a computer
  with `herdr-app` still watches with the script from the app home and closes out
  with `closeout.check` and `closeout`, as the checks below.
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
- Close-out stops that say why there is no worktree: `closeout.check` on a bead
  whose worktree is under `.claude/worktrees/` (made by hand) says it needs manual
  cleanup and is in an app's worktree folder; on a bead whose name is a worktree
  folder holding another branch it names that branch; on a bead with no worktree at
  all it keeps the plain "No worktree of its own" stop.
- A Captain started by the button from a local computer whose shell has no
  `~/.local/bin` on its PATH treats itself as local (it launches with
  `herdr-app do helm-bridge.engage`); one started on a remote repo's space as
  remote. Its system prompt holds `local` or `remote` where `{machine}` was.

## Bead brief

- Open a Description editor, then claim or comment on the bead from a terminal
  and Save: it saves. Change the description from a terminal instead: Save
  refuses, and a click on a `- [ ]` item saves nothing and says why.
- A deferred bead (`bd defer <id>`) is under the queue's folded Deferred group,
  with no ▶; its brief says DEFERRED and Undefer puts it back in the queue.
- With `BD_ACTOR` set where the space's commands run, Me in the assignee box
  assigns that name, as Claim does.
- Type in a bead's Description editor without saving, show another bead (its tab,
  or a click in the queue): a toast says the edit is kept and typing goes to the
  terminal. Back on the first bead, the editor holds the typed text. An editor
  with nothing changed is closed instead, with no toast.
- Type a comment (or open Close and type a reason, or Respond and type an answer, or click
  the `@` chip and type a name)
  without sending, show another bead, then come back: the text is there, and
  the other bead's box did not show it. Send a comment and move away before it
  posts: the other bead's box is untouched.
- Type in Description without saving, then click the Notes pencil: a toast says
  the Description edit is kept, Notes opens, and the Description pencil is lit.
  Click it: the typed text is back. Cancel on an editor still discards it.
- Save a field and, before `bd` finishes, move to another bead and start an edit
  there: the save lands and the second editor stays open with its text.
- On a bead with notes, on `bd` 1.3.x and on 1.4.0: change them and Save, tick a
  `- [ ]` task in them, then empty them and Save. No "Save failed" toast, and
  `bd show` matches the brief each time.

## bd version

- With a `bd` older than 1.3.3 the queue shows "Upgrade bd <version>" under its
  header, with a database or without. With 1.3.3 or newer it shows nothing, and
  after an upgrade the notice goes within a minute or so, without a restart.

## Engage and worktrees

With a scratch repo and remote:

- In a submodule and in a clone with `--separate-git-dir`, with the bead's
  branch checked out in the main checkout, ▶ starts the agent in that checkout,
  not the git folder. From a linked worktree of the separate git dir clone,
  nothing is started and the notice says to engage from the main checkout.
- In a plain bare repo, the sweep shows KEEP for a bead just engaged and not
  committed to.
- Move, delete or empty a bead's worktree folder, then ▶: nothing is started or
  unregistered, and a notice naming the folder and the commands stays up (it is
  gone only after five minutes or a click). Running the `repair` or `remove`
  command it prints lets the next ▶ start.
- With staged changes in that worktree, or an initialized submodule, the notice
  also says git still holds them.
- A locked bead worktree emptied (folder kept), then ▶: the notice says it is
  locked and missing or emptied, and no agent starts in the folder.
- Leave a bead's worktree mid-rebase, or on a detached HEAD, then delete or move
  its folder (or delete the whole `<repo>` worktrees folder), then ▶: the notice
  names the folder, says which state it was left in and what to run, and `git
  worktree list` is unchanged (never a second worktree at that path).
- A worktree at the folder ▶ would make, left on another branch or detached:
  ▶ starts nothing, and the notice says to `switch` or `move` it (with commits on
  no branch, to name them first). After either command, the next ▶ starts. With
  no local `<id>` branch it offers only `move`.
- A worktree at ▶'s folder stopped in its own `rebase --update-refs` that lists
  `<id>`: ▶ starts nothing and the notice says the rebase moves `<id>` too, and
  to end it with `git -C <folder> rebase --quit` if finishing can't update it.
- With the worktrees root a symlink to a folder that is gone, and the bead's
  folder registered on another branch, ▶ gives the missing-worktree notice.
- With a missing worktree stopped in another branch's `rebase --update-refs`
  that lists `<id>`, or mid-bisect of `<id>` with another branch checked out,
  ▶ starts nothing and the notice says to finish or abort it.
- With `<id>` mid-rebase or mid-bisect in the main checkout, or listed in a
  stopped `rebase --update-refs` there, ▶ starts nothing and the notice names
  the checkout and says to finish or abort it. With a worktree at ▶'s folder on
  another branch, the notice says that before offering `switch`.
- With `<id>` mid-rebase or mid-bisect in a worktree that is there, away from
  ▶'s folder (`git worktree add ../else <id>`), and nothing at ▶'s folder, ▶
  starts nothing: the notice names that worktree and says to finish or abort,
  not git's `is already used by worktree` error.
- With `<id>` listed in a `rebase --update-refs` stopped in another worktree
  that is there, ▶ starts nothing and the notice names that worktree. With a
  worktree already on `<id>`, ▶ starts nothing either: the notice says to abort,
  or to `switch --detach` it, finish, and `switch <id>` back, which leaves it
  clean. With the rebasing worktree's folder moved away, the missing-worktree
  notice gives that same way to finish.
- A deleted `--no-checkout` detached worktree is not said to hold staged changes.
- With `<id>` still on origin after a merge-commit merge and the local branch
  gone, ▶ starts it on the default branch. After a squash merge it tracks
  origin's and the task says it is behind.
- With `<id>` only on origin, ▶ tracks it. With no such branch, on a main
  checkout left on a feature branch, the new one starts from the default branch,
  with origin's newest commits.
- ▶ twice quickly, or ▶ while the Captain engages the same bead, opens one tab;
  another bead's ▶ meanwhile still works.
- In Current checkout mode, with a question up for one bead, engage another from
  the Captain: ENGAGE ANYWAY then asks again, naming it.
- In Current checkout mode, a Captain's engage with no space on the repo's
  folder makes one there, not in the shown space.
- In Current checkout mode, with another bead's tab working in the checkout from
  a space made in some other folder, ▶ (or the Captain's engage) asks and names
  that bead.
- In Current checkout mode, the same with that tab's terminal in a subfolder of
  the checkout and ▶ from its top, and with the tab at the top and ▶ from a
  subfolder; a bead tab whose terminal and space are both in a linked worktree
  nested inside the checkout isn't named.

- In a clone of a throwaway repo, rename the default branch on origin (and its
  `HEAD`), leaving `origin/HEAD` here alone: ▶ on a new bead starts from the
  new branch with a notice naming both, the sweep dialog says the same and judges
  merges against the new one, and `closeout.check` answers with it as `base`.
  After `git fetch origin && git remote set-head origin -a` nothing is said.

## Needs you

- With `gh` signed out (a scratch `GH_CONFIG_DIR`), or `origin` naming a repo
  it can't see, the Needs you list says the PR alerts are off and why.

## Worktree sweep

- With a merged bead's worktree never removed, reopen the bead and ▶ (the
  worktree is reused): the sweep shows KEEP, "its bead is open, not closed" or
  "in_progress", with the terminal open and after closing it. Close the bead and
  it reads SAFE again. A finished worktree on a branch no bead is named for, and
  one in a repo with no beads database, read as before.
- With the repo's beads on a Dolt server `bd` can't reach (a stopped shared
  server, which `bd` doesn't start), a finished worktree shows ASK, "couldn't
  ask bd", with no Remove button.
- With the same repo at the same paths on this computer and on a machine, a
  terminal in a finished worktree on one leaves that worktree SAFE in the other's
  sweep, and Remove goes through there. A terminal on the swept machine still
  makes it CLOSE.
- A worktree made by hand (`git worktree add <path> <branch on origin>`) and not
  committed to shows KEEP, though the branch is already merged.
- In a bare repo, a worktree made by hand (`git worktree add -b <branch> <path>
  main`) and not committed to shows KEEP, "no reflog". After a commit in it,
  merged into `main`, it shows SAFE. One made by hand on a squash-merged
  request's branch, after the merge, shows KEEP.
- With `<id>` left on origin after its squash merge and the worktree swept,
  reopen the bead and ▶: the sweep shows KEEP, naming the request merged before
  the branch was made, with the terminal open and after closing it, and still
  KEEP after `git rebase origin/<default branch>` in it, with `gh` signed out
  too. A new commit,
  pushed and merged through a new request, shows SAFE. With the bead closed and
  nothing committed, `closeout.check` says `close`.
- With the local branch `<id>` kept after its squash merge (worktree removed by
  hand), reopen the bead and ▶: the sweep shows KEEP, naming the request merged
  before the worktree was made, with the terminal open and after closing it, and
  still KEEP after `git rebase origin/<default branch>` in it, with `gh` signed
  out too. A new commit, merged through a new request, shows SAFE.
- With a finished branch merged into origin's default branch and local `main`
  left behind it, Remove and a close-out delete the branch too. With a tag of the
  same name on a merged commit and the branch itself not merged, the branch is
  not force-deleted.
- By hand (`captain.md`, Closing out without the helm), with a branch pushed
  without `-u` (no upstream), merged into origin's default branch and local
  `main` left behind it: the first `branch -d` refuses, and after the fetch,
  `merge-base` and `--set-upstream-to` the second deletes it. With the branch
  not merged, `merge-base` fails and it stays, its upstream unchanged.
- With a tag named like an unmerged bead's branch on a base commit, the sweep
  doesn't say "merged into base" and `closeout.check` answers `merge` with the
  commits ahead. With a tag named `origin/<default branch>` (with no
  `origin/HEAD`, `main`) on the branch's unpushed tip, the worktree is not SAFE
  and Remove refuses it.
  With a tag named `origin/<default branch>` and origin unreachable, a merged
  and pushed bead still shows SAFE and `closeout.check` says `close`.
- A branch ▶ tracked from origin and merged without a request shows SAFE. One
  with nothing committed, started from an origin ahead of local main, is not
  offered a merge by `closeout.check`.
- A worktree whose MR/PR merged shows SAFE when someone else opened it, or it is
  not among the repo's newest 100. A submodule's and a separate git dir's
  `.scratch/parked` is made in the checkout, not the git folder.
- With a finished worktree holding a read-only folder that has a file in it,
  under an ignored `node_modules`, and another ignored file, Remove says git no
  longer has it as a worktree, to delete what is left by hand, that the branch
  wasn't deleted and where the parked file is; the parked file isn't in the
  leftover folder. The row reads CHECK, not ASK, listed first and explained in
  the legend, and the refresh button drops it. Through a close-out, the reply says removing didn't finish,
  not that the worktree is kept. A locked worktree still says the parked files
  were put back, and its row reads ASK.

With a stubbed `exec` over a scratch repo (a dropped connection can't be staged
from the window):

- With an earlier removal's files in `.scratch/parked/<name>/`, a Remove whose
  call to make the parked folder fails moves and removes nothing, and leaves
  those files as they were; the next Remove parks into `<name>-<time>`.
- A connection that drops after one ignored file is parked gives an error naming
  the files it couldn't confirm are back and the parked folder, not "put back".
- A move that times out after moving its file has that file put back, and the
  error says the move got no answer.
- A `git worktree remove` that times out and finishes afterwards leaves the
  ignored files in the parked folder, and the error says where. Through a
  close-out, the reply says removing didn't finish, not that the worktree is kept.
  A close-out refused before anything changed still says the worktree is kept.

## Developing the helm

- In a linked worktree, `scripts/install.sh` writes only that worktree's app
  home, and `scripts/preview.sh start`, `shot` and `stop` work without changing
  the person's window. `herdr-app ls` run in one of the preview's terminals
  lists the preview's spaces, not yours, and `$DISPLAY` there is the virtual
  display (empty without Xvfb). An X client without the preview's cookie is
  refused. `stop` leaves alone a `herdr-app` the preview didn't start, even when
  a pid file names it.
