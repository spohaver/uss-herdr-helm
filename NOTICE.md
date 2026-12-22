# Third-party code

## Mission Control's Sessions mod

`mods/helm-sessions` is Mission Control's `mission-control-sessions` mod, by
the Mission Control contributors (Ciprian Spiridon's project). Earlier
versions also included `mission-control-jira`, `mission-control-github` and
`mission-control-gitlab` as `helm-jira`, `helm-github` and `helm-gitlab`.
The helm's own views replaced them: Jira (`mods/helm-bridge/jira.js` and
`jiraview.js`, written for the helm; it reads the `jira.json` settings in the
format Mission Control's Jira mod used) and Issues and PRs/MRs
(`mods/helm-bridge/hosted.js`, using the `gh` and `glab` CLIs).
`scripts/install.sh` removes the old copies.

- Project: https://github.com/CiprianSpiridon/herdr-mission-control
- Original code, at the commit it was copied from:
  https://github.com/CiprianSpiridon/herdr-mission-control/tree/594284673251bf085d2395b301868147de6e7ca3/mission-control/mods

Changed for the helm, and nothing else:

- Renamed `mission-control-sessions` to `helm-sessions`: the folder, the mod's
  name in its code (its shared-state keys, dialogs, icons) and the path to its
  helper script, so it can't collide with a Mission Control install.
- The local machine is called "This computer" instead of "This Mac".
- Settings: it reads and writes its own file, `integrations/sessions.json` in
  Herdr's app home (folder created with mode 0700), instead of Mission
  Control's shared `mission-control/config.json`. A missing file is filled once
  from its part of the old file, which is left unchanged (`configPath`,
  `createConfigIO`, `readConfig`, and the new `settingsPart` and
  `migrateConfig`). Two error messages say "Helm settings" instead of "Mission
  Control settings".
- `mod.json`: title "Helm · Sessions", and `"place": "none"` instead of
  `"right"` so Herdr doesn't add it to the shown layout on its own.
- A comment at the top of `main.js` saying where it came from.

Its artwork notices are in its own `NOTICE.md`. Its running state (launch
journal, names, session bindings) is still kept in Mission Control's
`mission-control/` folder; only the settings moved.

```
MIT License

Copyright (c) 2026 Mission Control contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Coordinator's fleet-sweep

`mods/helm-bridge/sweep.js` ports the worktree checks, verdicts and file
parking of fleet-sweep from Coordinator by Pete Petrash:

- Project: https://github.com/petekp/coordinator
- Original code, at the commit it was ported from:
  https://github.com/petekp/coordinator/tree/1ac4935eafc41c2933f14c30dce87575297d2b4f/skills/fleet-sweep
  (`scripts/sweep.py`, `scripts/prs.py`, `scripts/parking.py`)

What changed in the port is listed at the top of `sweep.js`. Since then the
helm also decides which host origin is on with its own `originRepo` (`common.js`:
github.com, gitlab.com, or a host `gh` or `glab` is signed in to) instead of by
the host's name. Parking and putting back also allow for a call that fails or
times out: each removal makes its own parked folder (`mkdir`, so an earlier
one's files are never moved onto) instead of testing whether the folder exists; a
move is noted before it runs; putting back looks where each item is and moves
only what isn't already in place; and the error names anything it can't confirm
is back, instead of always saying the files were put back. A command that got no
answer may still be running: a move then says so, and after `git worktree remove`
the files are left parked. A `git worktree remove` that fails after dropping its
record of the worktree (it couldn't delete the whole folder) is told apart from
a refusal by looking for that record: the files stay parked and the error says
what is left and that the branch wasn't deleted.

Later changes, for a bare repo, a submodule or a separate git dir, and so that a
repo with many requests is read right:

- The port's own `mainCheckout` is gone: `remove` and `requests` use the one in
  `worktree.js`. `remove` takes the folder to find it from, which the close-out
  runs from the main checkout.
- The report also leaves out git's first worktree entry (the main checkout, or
  the bare repo or git folder listed in its place), whatever its path.
- `requests` asks for each candidate branch's requests (of any author, from
  origin and a fork's `upstream`, six at a time, through `hostcli.js`) instead of
  one capped list, and the report carries `lookupCut` when one was cut. A failed
  lookup on `upstream` is left out.
- The status check runs no `post-index-change` hook: `update-index` gets
  `core.hooksPath=/dev/null`, and `status` takes no optional lock. `git worktree
  remove` gets the same `core.hooksPath`, for the `status` it runs itself.
- `terminals` leaves out panes whose tab is in another machine's space:
  `panes()` lists every machine's, and two machines may have the same paths.
- An open request is ignored beside a merged or closed one when it is surely from
  someone else's fork and its head is unrelated to the branch.
- `report` can keep to one branch, which the close-out does.
- A branch Engage tracked from origin with work on it counts as committed to,
  by its reflog entry (`hasWork`, which the close-out uses too).
- With no `origin/HEAD`, origin's `main` or `master` is a base beside the local
  one.
- A request only speaks for a never-committed branch with nothing a base lacks
  when the branch is its head, so a stranger's of the same name can't finish it.
- A request closed unmerged doesn't finish a branch with no commit made here
  (one tracked from origin again).
- A branch git never wrote a reflog (`git reflog exists`; a bare repo's
  untouched worktree) isn't finished by being in a base with no request at its
  head, or by a closed request while outside every base, and is dated by the
  worktree HEAD's oldest entry.
- A merged or closed request counts only if it ended after the branch and the
  worktree were made here, by the first entry of the branch's reflog and of the
  worktree HEAD's (`madeAt`), so a reopened bead's untouched worktree isn't
  finished by its earlier request. Engage's reflog entry counts
  as work only while the commit it tracked is in a base (`neverCommitted` takes
  the test), so rebasing or resetting onto the base doesn't finish it, nor does
  it a branch older than its worktree whose first commit there is in no base
  (only entries since the worktree was made are read). `gh`'s `mergedAt` and
  `closedAt` (GitLab's `merged_at` and `closed_at`) are read for that. A request
  with no date is then left out, and a reflog that can't be read is treated as a
  failed git call. `report` takes `over` to count them all, which the close-out
  passes for a closed bead.
- A branch named for a bead that isn't closed is never finished (`openBeads`
  asks `bd`), so the sweep doesn't offer to remove a reopened bead's worktree.
- `remove` deletes with `-D` a branch that a base holds (`inBase`, by full ref
  names), not only one with a merged request: `-d` refuses work that is on
  origin's base while the local one is behind.
  It also reads the worktree's branch by its full ref, as `--short` answers
  `heads/<branch>` beside a tag of the same name.
- Branches and bases are given to git by full ref name (`refs/heads/…`,
  `refs/remotes/…`) wherever a commit is read, as git takes a tag before a branch
  of the same name. `bases` returns full names, and `branchRequests` takes the
  revision and that branch's requests.

```
MIT License

Copyright (c) 2026 Pete Petrash

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Fonts

Chakra Petch and ShureTechMono Nerd Font are under the SIL Open Font License;
the license files are next to them in `mods/helm-bridge/fonts/`.
