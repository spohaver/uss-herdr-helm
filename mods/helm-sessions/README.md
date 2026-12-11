# helm-sessions

The **Sessions** panel in the helm's work column: your previous coding-agent
sessions, so you can find one and pick it back up.

This is Mission Control's `mission-control-sessions` mod (MIT, by the Mission
Control contributors), included with the helm and renamed so it can't collide
with a Mission Control install. `NOTICE.md` at the repo root says where it
came from and lists every change made for the helm.

## What it does for the layout

- Lists past Claude Code, Codex and Grok sessions: this space's, or all
  spaces' with the toggle. You can search them and narrow them by agent. Each
  row shows the title, branch, machine and how long ago it ran.
- Clicking a session that's still running focuses its terminal. Otherwise
  it resumes the session in its original checkout (`claude --resume <id>`,
  `codex resume <id>`), which needs that repository open in a space.
- It is the `sessions` child of the right column's `helm-work` stack. Its
  own header is hidden, and the source strip's SESSIONS tab shows it. The
  layout's Previous sessions option hides it.

## What it needs

- `python3`. `collector.py` reads the agents' session folders
  (`~/.claude/projects`, `~/.codex/sessions`, `~/.grok/sessions`). It only
  reads them, and with size limits.
- The agents themselves, to resume a session.

## Settings and state

- Settings: `<app home>/integrations/sessions.json`, which holds where each
  agent keeps its sessions and the launcher's preferences. The first time it's
  missing, it is copied once from Mission Control's `mission-control/config.json`,
  and that file is left unchanged.
- Running state (names, session bindings, launch journal) stays in
  `<app home>/mission-control/`, as in Mission Control.
- `mod.json` says `"place": "none"`, so Herdr never adds it to a layout by
  itself. The helm's layout places it.
