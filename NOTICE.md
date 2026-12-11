# Third-party code

## Mission Control's tracker mods

`mods/helm-jira` and `mods/helm-sessions` are Mission Control's
`mission-control-jira` and `mission-control-sessions` mods, by the Mission
Control contributors (Ciprian Spiridon's project). Earlier versions also
included `mission-control-github` and `mission-control-gitlab` as
`helm-github` and `helm-gitlab`; the helm's own Issues and PRs/MRs views
(`mods/helm-bridge/hosted.js`, written for the helm, using the `gh` and `glab`
CLIs) replaced them, and `scripts/install.sh` removes them.

- Project: https://github.com/CiprianSpiridon/herdr-mission-control
- Original code, at the commit they were copied from:
  https://github.com/CiprianSpiridon/herdr-mission-control/tree/594284673251bf085d2395b301868147de6e7ca3/mission-control/mods

Changed for the helm, and nothing else:

- Renamed `mission-control-<name>` to `helm-<name>`: the folder, the mod's
  name in its code (its shared-state keys, dialogs, icons) and the path to its
  helper script, so it can't collide with a Mission Control install.
- The local machine is called "This computer" instead of "This Mac".
- `helm-jira` only: a space whose terminals aren't in a Git repository
  (e.g. `~/mystuff`) binds Jira to the terminal's folder, so its setup asks
  only for the Jira connection. Starting an agent from such an issue still
  needs a Git repository and says so.
- Settings: each mod reads and writes its own file,
  `integrations/jira.json` or `integrations/sessions.json` in Herdr's app home
  (folder created with mode 0700), instead of Mission Control's shared
  `mission-control/config.json`. A missing file is filled once from that mod's
  part of the old file, which is left unchanged (`configPath`,
  `createConfigIO`, `readConfig`, and the new `settingsPart` and
  `migrateConfig`). `helm-jira`'s launcher reads the usage sources from
  `integrations/sessions.json`. Three error messages say "Helm settings"
  instead of "Mission Control settings".
- `mod.json`: title "Helm · <name>", and `"place": "none"` instead of
  `"right"` so Herdr doesn't add it to the shown layout on its own.
- A comment at the top of each `main.js` saying where it came from.

Their artwork notices are in each mod's own `NOTICE.md`. Their running state
(launch journal, tab names, session bindings) is still kept in Mission
Control's `mission-control/` folder; only the settings moved.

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

What changed in the port is listed at the top of `sweep.js`.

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
