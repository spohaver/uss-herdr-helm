# Third-party code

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
