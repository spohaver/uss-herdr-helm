# USS Herdr · Helm

A [Herdr](https://herdr.dev) layout for running coding agents against a
[beads](https://github.com/gastownhall/beads) work queue, styled like a starship
helm: dark glass instrument panels with ice-cyan readouts inside a pearl
(or graphite) bezel.

## What's on screen

- **Top bar:** ready, in-flight and blocked bead counts; working and needs-you
  agent counts (click Needs you to jump to that agent); the space, its branch,
  the date and a clock. A soft cyan comet sweeps along it while any agent works.
- **Left:** your spaces (with branch and ahead/behind) and agents by status:
  Herdr's own sidebar, or Mission Control's rail (search, per-space menus,
  context and quota per agent) if you have it.
- **Center:** the tab strip and terminals. A tab named after a bead id shows
  the bead's title, and the brief follows that tab.
- **Right:** a work column you switch with the strip on top: Beads (the ready
  queue over the bead brief) and Changes, plus Jira, Issues, PRs or MRs and
  previous Sessions when Mission Control is installed. Issues and PRs/MRs
  follow the repo's origin: GitHub's panels in a GitHub repo, GitLab's
  (self-hosted too) in a GitLab repo.

## Working with beads

- **Ready queue:** in-flight beads, then ready beads by priority (P0–P4), then
  folded Blocked and Recently closed groups (click a group's header to open it).
  Rows untouched for a while show an amber clock with their age, like `21D`.
- **Engage (▶):** starts Claude Code on a bead in a fresh git worktree on a
  branch named after it, in its own space, told to claim and close the bead.
  If a tab for the bead is already open anywhere, it takes you there.
- **New bead (+):** title, type, priority, description and acceptance.
- **Bead brief:** everything about the selected bead, and the controls to
  change it:
  - Pencils edit the title, acceptance, description, design and notes;
    "+ Field" buttons add missing ones. Saving first checks whether an agent
    changed the bead meanwhile and asks before overwriting.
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

## Settings

All in Settings › Look while the helm is shown.

| Setting | Choices | Default |
|---|---|---|
| Bezel | Pearl, Graphite | Pearl |
| Rail | Herdr, Mission Control (if installed) | Herdr |
| Work column | On, Off (hides the right column) | On |
| Jira, GitHub, GitLab, Previous sessions | Show or hide each in the work column (needs Mission Control) | All on |
| Engage in | Fresh worktree, Current checkout | Fresh worktree |
| Worktree sweep | On, Off | Off |
| Stale after | 14, 30 or 60 days, Off | 30 days |
| Bead review | On, Off | Off |
| Display font | Chakra Petch, Roddenberry (if installed) | Chakra Petch |

## Install

| Needs | For |
|---|---|
| [Herdr app](https://herdr.dev), `git`, [`bd`](https://github.com/gastownhall/beads) | Everything |
| [Claude Code](https://claude.com/claude-code) | Engage and Bead review |
| [Mission Control](https://github.com/CiprianSpiridon/herdr-mission-control) (optional) | The Jira, GitHub, GitLab and Sessions panels, and its rail as an alternative to Herdr's; they appear once it's installed, and everything else works without it |
| `glab` (GitLab) or `gh` (GitHub), signed in | Worktree sweep: recognizing squash-merged work |
| `lsof` | Worktree sweep: making sure nothing still runs in a worktree |

```sh
scripts/install.sh --dry-run   # what would change
scripts/install.sh             # install or update (backs up what it replaces)
scripts/install.sh --uninstall # remove (backs up first)
```

Then `ctrl-shift-l` in Herdr, or `herdr-app do layout.switch --name uss-herdr-helm`.

## Developing

Herdr hot-reloads `~/.config/herdr-app`, so edit the installed files there, try
them in the window, then copy them back and commit:

```sh
scripts/sync-from-herdr.sh   # live files → repo, then git diff
```

Run `herdr-app check ~/.config/herdr-app/mods/helm-bridge` after every change.
`RECIPE.md` describes the whole build.

## Fonts

- Chakra Petch (labels): SIL Open Font License, `mods/helm-bridge/fonts/OFL-ChakraPetch.txt`.
- ShureTechMono Nerd Font (terminals, readouts, icons): Share Tech Mono patched
  by Nerd Fonts, renamed under the OFL's reserved-name rule;
  `mods/helm-bridge/fonts/OFL-ShureTechMono.txt`.
- Roddenberry is an optional display font you install yourself; it isn't
  shipped (its license doesn't allow redistribution).

## License

MIT, see `LICENSE`. Third-party code and fonts, with their licenses, are
listed in `NOTICE.md`: the worktree sweep is ported from Coordinator's
fleet-sweep (MIT), and the fonts are under the SIL Open Font License.
Mission Control's mods are used as installed, not copied.
