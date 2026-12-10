# USS Herdr · Helm

A [Herdr](https://herdr.dev) layout for running coding agents against a
[beads](https://github.com/gastownhall/beads) work queue, styled like a starship
helm: dark glass instrument panels with ice-cyan readouts inside a pearl
(or graphite) bezel.

- **Top bar:** ready / in-flight / blocked bead counts, working and needs-you
  agent counts (click Needs you to jump to that agent), the space and branch,
  and a clock. A soft cyan sweep runs along it while any agent works.
- **Left:** your spaces and agents (Mission Control's rail: search, per-space
  menus, context and quota per agent).
- **Center:** the tab strip and terminals. A tab named after a bead id shows
  the bead's title.
- **Right:** a work column with Beads (the ready queue and the bead brief),
  Jira, Issues, PRs/MRs, previous Sessions, and Changes. Issues and PRs/MRs
  follow the repo: GitHub's in a GitHub repo, GitLab's (self-hosted too) in a
  GitLab repo.
- **Beads, end to end:** create beads; edit the title, acceptance, description,
  design and notes; change priority; claim, release, close and reopen; comment;
  delete (guarded by a dry run, never orphaning dependents, never cascading).
  Saves check for concurrent edits by agents first.
- **Engage (▶):** starts Claude Code on a bead in a fresh git worktree on a
  branch named after it, in its own space, told to claim and close the bead.
- **Stale beads:** queue rows with no change in 30 days (14, 60 or off in
  Settings › Look › Stale after) show an amber clock with their age.
- **Bead review** (off by default; Settings › Look › Bead review): a button in
  the ready queue opens a Claude Code tab, `bead-review`, that looks for stale,
  abandoned, already-landed, duplicate and unblocked beads, reports them with
  evidence and asks which recommendations to apply before changing anything.
- **Worktree sweep** (off by default; Settings › Look › Worktree sweep): a
  broom in the ready queue lists the repo's worktrees as SAFE, CLOSE, ASK or
  KEEP and removes the finished ones without losing anything. It never removes
  one with uncommitted files, unpushed commits, an open terminal or a running
  process, and it parks ignored files (like local env files) in
  `.scratch/parked/`. It reads merge requests with `glab` and pull requests
  with `gh`. Ported from [Coordinator](https://github.com/petekp/coordinator)'s
  fleet-sweep (MIT, see `NOTICE.md`).

`bd` decides which database a repo uses (local or a shared Dolt server); the
helm just runs `bd` in the repo's folder.

## Install

Requires the Herdr app, `bd`, `git`, and Claude Code for Engage. The left rail
and the tracker sources use
[Mission Control](https://github.com/CiprianSpiridon/herdr-mission-control)'s
mods; without them those blocks stay empty and the beads parts still work.

```sh
scripts/install.sh --dry-run   # what would change
scripts/install.sh             # install or update (backs up what it replaces)
scripts/install.sh --uninstall # remove (backs up first)
```

Then `ctrl-shift-l` in Herdr, or `herdr-app do layout.switch --name uss-herdr-helm`.

Settings › Look has the layout's options: bezel (pearl or graphite), the work
column, which tracker sources show, where Engage starts work (fresh worktree
or current checkout), and the display font.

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
