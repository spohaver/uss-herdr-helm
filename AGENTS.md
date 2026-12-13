# Working on USS Herdr · Helm

A [Herdr](https://herdr.dev) layout, theme and set of mods that run coding
agents against a [beads](https://github.com/gastownhall/beads) work queue.
`README.md` is the user-facing tour. The full spec is `RECIPE.md` (what each
panel shows, a summary of how it behaves, what it's built from, the traps
already hit (**Watch out**) and the acceptance checks (**Done when**)) with its
longer parts in `docs/behavior.md` and `docs/checks.md`. Read the parts of all
three you're about to touch before changing anything.

## Map

| Path | What it is |
|---|---|
| `RECIPE.md` | The spec the herdr.dev gallery reads: kept small (see Rules) |
| `docs/behavior.md`, `docs/checks.md` | The spec's detail: behavior and its traps, and acceptance checks by area |
| `layouts/uss-herdr-helm.json` | The layout: panels, options (settings), theme and fonts |
| `layouts/uss-herdr-helm.svg` | The layout picker's preview art |
| `themes/uss-herdr-helm.json` | Terminal and chrome colors |
| `mods/helm-bridge/` | The helm's own mod. One mod (`main.js` picks the view from `props.view`): `top.js`, `tabs.js`, `queue.js` (with the Captain button, whose rules are `captain.md` and crew watch `captain-watch.py`), `brief.js`, `sources.js`, `create.js`, `sweepview.js`, `hosted.js` (Issues and PRs/MRs from `gh`/`glab`), `hostbrief.js` (the PR/MR and issue briefs, read by `review.js` and `issue.js`; `hostcli.js` runs its `gh`/`glab` reads and changes), `hostcreate.js` (new PR/MR or issue), `liaison.js` with `ask.sh` (the Captain's Jira and host requests, through the panels' own code), `closeout.js` (the Captain's close-out of a finished crew member), `jiraview.js` (Jira), `jirabrief.js` (its issue brief) with `jiraactions.js` (the actions row: one entry per action) and `jirasetup.js` (its setup dialog), `jiracreate.js` (its new-ticket dialog), `jiradelete.js` (its delete confirm dialog), `guard.js` (what Engage checks before starting an agent), `needs.js` (the Needs you list), `overview.js` (every space's beads and Jira lanes); `jira.js` is the Jira reader and settings, `sprint.js` the top bar's Jira lanes; `filter.js` is the queue filter's logic, `markdown.js` draws every panel's Markdown (`mdcontrols.js` finds and flips its checkboxes and radios), `watcher.js` polls the focused repo for Needs you alerts and `alerts.js` decides what counts. `common.js` holds fonts, glyphs, the `bd` runner, the location helper and origin parsing; `worktree.js` makes worktrees; `sweep.js` holds the worktree sweep rules |
| `mods/helm-sessions/` | Mission Control's Sessions mod, copied in (see below) |
| `mods/*/README.md` | What each mod is and does for the layout: keep it in step with the mod |
| `scripts/install.sh` | Installs into a Herdr app home, backing up whatever it replaces |
| `scripts/preview.sh` | A private Herdr on a virtual display, for trying a worktree's change (`app-home.sh` picks each checkout's app home) |
| `scripts/sync-from-herdr.sh` | Copies the live files from the app home back into the repo |
| `preview.png` | The herdr.dev gallery screenshot |

## Dev loop

Herdr hot-reloads its app home (`~/.config/herdr-app`, or `$HERDR_APP_HOME`),
so changes are made and tried there, then copied back:

```sh
scripts/install.sh                               # repo → app home
# edit files under ~/.config/herdr-app, watch the window
herdr-app check ~/.config/herdr-app/mods/helm-bridge   # after every mod change
herdr-app status                                 # no errors with the layout shown
herdr-app shot /tmp/helm.png                     # then look at the picture
scripts/sync-from-herdr.sh                       # app home → repo, then git diff
```

There's no build step and no test suite: `herdr-app check` on each changed mod,
`herdr-app status` showing no errors, the **Done when** list in `RECIPE.md` and
`docs/checks.md` for the area you changed are the checks. Don't call a visual change done without a `herdr-app shot` you
have actually looked at. `herdr-app --skill` explains driving the window.

In a linked worktree (every bead branch), `install.sh` and
`sync-from-herdr.sh` use that worktree's own app home, not the person's. Check
changes there with `scripts/preview.sh start`, then `scripts/preview.sh status`
and `scripts/preview.sh shot /tmp/helm.png`, and `scripts/preview.sh stop` when
done. Don't pass `--live` unless the person asks. After your branch is merged,
run `scripts/install.sh` from the main checkout so their window gets main.

## Rules

- **Third-party code.** `mods/helm-sessions` is Mission
  Control's mod (MIT) and `mods/helm-bridge/sweep.js` is ported from
  Coordinator's fleet-sweep (MIT). Change them as little as possible, and list
  every change in `NOTICE.md`.
- **`"place": "none"`** in every bundled mod's `mod.json`. Anything else makes
  Herdr insert the mod into the shown layout's file.
- **Keep the docs in step.** A change in behavior updates `docs/behavior.md`,
  and `RECIPE.md` only when it changes what a panel looks like, a behavior the
  recipe itself states or summarizes, what it's built from or a trap anyone
  rebuilding would hit (and the mod's own `README.md` when it changes what the
  mod does or needs). New acceptance checks go in `docs/checks.md`; the
  recipe's **Done when** holds only the layout, bead and sweep ones. A new or
  changed setting updates the Settings table in `README.md`; a new file or
  mod updates `scripts/install.sh` and `scripts/sync-from-herdr.sh`.
- **`RECIPE.md` stays under 55 KB** (`wc -c RECIPE.md`). The herdr.dev gallery
  drops a layout whose recipe is over 64 KB. When a change would pass 55 KB,
  move detail into `docs/behavior.md` and leave a summary and a link.
- **`bd` decides the database.** The helm runs `bd` in the repo's folder and
  never assumes a local or a shared Dolt server.
- **Destructive actions dry-run first.** `bd delete --force` only after a dry
  run with `would_orphan` 0; the worktree sweep never removes a worktree with
  uncommitted files, unpushed commits, an open terminal or a running process.
- **The person's window is theirs.** Don't stop or restart their Herdr app or
  core, and don't drive their real display with pointer or key automation.
  Only open spaces and tabs when the task needs it, and put them back after.

## Retaking preview.png

The gallery image must hold no private terminal content. Make a throwaway demo
repo with demo beads (for example under `~/demo/`, so pane headers read
cleanly), open a space on it with harmless output (tests, a diff), name a tab
after a demo bead so the brief shows it, make sure no dialog is open, then
`herdr-app shot preview.png` and look at it before committing.
