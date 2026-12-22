# Third-party notices

lazuli is released under the MIT licence (see `LICENSE`). Some of its files are ported from, or ship parts of, other
open-source projects, which keep their own licences. This file names them and carries their notices. Every path below
is relative to this repository.

| Project | Licence | What lazuli has from it | Licence text |
|---|---|---|---|
| [cockpit](#cockpit) 0.38.5 | MIT | code ported to JavaScript: review diff, walkthrough, GitHub query, to-do, queue and routine formats | below |
| [herdr-walkthrough](#herdr-walkthrough) | MIT | the walkthrough prompt, schema and checks, through cockpit | below |
| [marked](#marked) 18.2.1 | MIT | `mods/lazuli/vendor/marked.esm.js` | `mods/lazuli/vendor/marked.LICENSE` |
| [Herdr app](#herdr-app) | Apache-2.0 | the Files panel's folder listing and tree, the tab row, program-colored ink, space marks and panel memory, ported; the sidebar glyph and the tab feet | `LICENSES/Apache-2.0.txt` |
| [herdr-powertools](#herdr-powertools) `2b4ec19` | Apache-2.0 | the machine stats shell scripts, copied and changed; the behavior of the agent priority list, task lists, machine stats row and card, limits and pace, reimplemented | `LICENSES/Apache-2.0.txt` |
| [Lucide](#isc-license-lucide) | ISC (Feather icons: MIT) | the icons in `mods/lazuli/ui/icons/` | `LICENSES/Lucide.txt` |
| [Pretendard](#sil-open-font-license-11-pretendard) | SIL OFL 1.1 | `mods/lazuli/fonts/Pretendard-*.otf` | `mods/lazuli/fonts/Pretendard-OFL.txt` |

Loaded at run time, not shipped: [mermaid and KaTeX](#mermaid-and-katex) and [Herdr's Antigravity
mark](#herdrs-antigravity-mark).

## MIT License

### cockpit

- Source: https://github.com/quaresc/cockpit, release 0.38.5.
- No cockpit file ships here. These lazuli files port cockpit's code (Rust, or JavaScript of its Herdr mod) to
  lazuli's JavaScript, and each says so in its header comment:

  | lazuli file | Ported from cockpit 0.38.5 |
  |---|---|
  | `mods/lazuli/sys/review.js` | `herdr/tui/show/src/review.rs` and `patch.rs`: the diff parser and changed-word marking |
  | `mods/lazuli/views/diff.js` | the behavior of its mod's `diff.js`: the diff view |
  | `mods/lazuli/sys/review-walk.js` | `herdr/tui/show/src/walkthrough.rs`: the walkthrough's prompt, JSON schema and the checks on the answer (after herdr-walkthrough, below) |
  | `mods/lazuli/views/panels/review-walk-view.js` | the walkthrough view over that data |
  | `mods/lazuli/core/gh-map.js` | `hub/src/feed/github.rs`, `github_ci.rs` and `hub/src/events.rs`: the GitHub GraphQL query and what is read from it |
  | `mods/lazuli/sys/gh.js` | the review-thread query and detail cache of `hub/src/fetch.rs` (`docs/ARCHITECTURE.md` §4.1) |
  | `mods/lazuli/core/todo-doc.js`, `mods/lazuli/sys/todo.js` | `herdr/tui/todo/src/doc.rs` and `todo/src/gui.rs`: the to-do file format and its edits |
  | `mods/lazuli/core/queue-doc.js`, `mods/lazuli/sys/queue.js` | `herdr/tui/cli/src/queue.rs`: the prompt queue (`prompt`, `edit`, `act`) |
  | `mods/lazuli/core/routine-file.js` | `core/src/routines.rs`: the routine file format and `when` |
  | `mods/lazuli/core/routine-sched.js` | `hub/src/routines.rs`: the scheduler (`round`, `schedule`, `listen`, `start_queued`, `finish`) |
  | `mods/lazuli/sys/routines.js`, `mods/lazuli/sys/runner.js` | `hub/src/routines.rs`: `problems`, the run argv, and the worktree handling (`worktree`, `settle`, `remove_worktree`) |
  | `mods/lazuli/core/ledger.js` | `agents/src/ledger.rs`: the working-time ledger format |
  | `mods/lazuli/core/agent-cmd.js` | `core/src/agent.rs`: the headless argv forms |

```text
MIT License

Copyright (c) 2026 quaresc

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

### herdr-walkthrough

- Source: https://github.com/dmazlum/herdr-walkthrough
- In cockpit: `herdr/tui/show/src/walkthrough.rs`, the review walkthrough's prompt, JSON schema and the checks on the
  answer (as cockpit's own notices say).
- In this repository: `mods/lazuli/sys/review-walk.js` and `mods/lazuli/views/panels/review-walk-view.js`, ported
  from cockpit's walkthrough (above).

```text
MIT License

Copyright (c) 2026 Devrim Mazlum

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

### marked

- Source: https://github.com/markedjs/marked, version 18.2.1, its one-file ES module build `lib/marked.esm.js`.
- In this repository: `mods/lazuli/vendor/marked.esm.js`, the one vendored file (its header: `marked v18.2.1`). The
  Markdown preview of file tabs parses with it, and so does the HTML viewer's rendered Markdown page
  (`mods/lazuli/bin/lib/md-page.mjs`).
- Its licence file ships beside it as `mods/lazuli/vendor/marked.LICENSE`: the MIT License (© 2018+ MarkedJS,
  © 2011-2018 Christopher Jeffrey) and the licence of the original Markdown (© 2004 John Gruber).

## Apache License 2.0

The full licence text is in `LICENSES/Apache-2.0.txt`.

### Herdr app

- Source: the Herdr app (https://herdr.dev), 0.1.16 (the `files` and `workspace-chrome` parts) and 0.1.20 (the `sheet-*`
  parts), and the mods it ships. The app's `LICENSE` is the Apache License 2.0 text and names no copyright holder, so the
  credit goes to the Herdr app (herdr.dev).
- From its `files` mod: the folder tree of the Files panel, ported (through lstack-herdr's Files panel, which ported
  it first) and changed by lazuli:
  - `mods/lazuli/views/files-ops.js`: the folder listing (Herdr's `sh -c` listing script byte for byte, run with
    `lazuli-files` as its `$0`, and the PowerShell listing for Windows) and the git marks from
    `git status --porcelain=v1`. Changed: new file, new folder, rename and delete added, and the branch read with the
    marks.
  - `mods/lazuli/views/files-tree.js`: the tree that loads a folder when it opens, with 500 entries a folder and 5,000
    in all. Changed: redrawn in lazuli's design, files open in center tabs, and the file operations above.
  - Both files say in their header comment that they come from Herdr's `files` mod under the Apache License 2.0, as
    section 4(b) of the licence asks of changed files.
- From its `workspace-chrome` mod: `mods/lazuli/ui/icons/sidebar.svg`, its `sidebar.svg` glyph with a stroke width of
  1.75 instead of 1.5.
- From its `sheet-tabs`, `sheet-pane` and `sheet-side` mods (0.1.20), ported and changed by lazuli:
  - `mods/lazuli/views/tabs.js`: the tab row whose active tab joins the sheet below it, takes the program's color, scrolls
    a tab per wheel notch or swipe and reorders by drag. Changed: redrawn with lazuli's tokens and text, file-tab marks,
    lazuli's tab menu, no panel or window buttons, no sidebar handling, and joined only while the work view shows.
  - `mods/lazuli/ui/tab-foot-left.svg` and `tab-foot-right.svg`: the concave feet of the joined tab.
  - `mods/lazuli/core/tab-label.js`: how a tab follows its agent's live title (`sheet-tabs`' `label` and `clean`).
  - `mods/lazuli/core/ink.js`: black or white ink on a program's background, and the mixed tones of the pane header
    (`sheet-tabs`' `inkOn` and `mix`, `sheet-pane`'s `programInk`).
  - `mods/lazuli/core/panel-memory.js`: the side panel remembered per space (`sheet-tabs`' `syncPanel`). Changed: kept
    in `shared("lazuli.panels")`, and restoring or closing it never moves lazuli's center stack.
  - `mods/lazuli/core/space-mark.js`: the six space colors, their strong fills and ink, the leading-emoji rule, the
    least-used color for a new space and the cleanup of gone spaces (`sheet-side`'s `spaces.js`). Changed: an icon per
    space, and cleanup waits per machine.
  - Each file says in its header comment where it comes from, under the Apache License 2.0.

### herdr-powertools

- Source: https://github.com/stefanoginella/herdr-powertools, commit `2b4ec19`, © 2026 Stefano Ginella. Its `LICENSE`
  is the Apache License 2.0 text of `LICENSES/Apache-2.0.txt`, with that copyright line in the appendix.
- Copied and changed: `mods/lazuli/core/machine-stats.js`. `SH_MAC` and `SH_LINUX` are the shell script `SH` of
  powertools' `packages/machine-stats/mods/machine-stats/parse.js` (its prelude and `Darwin)` branch; its prelude,
  `milli()`, `nv()` and `*)` branch), and `parse` and `osOf` are its `parseSh` and `osFromUname`. Changed: one script
  per OS, without the `case`; the Windows parts (typeperf, PowerShell) left out; an answer that is not text, and a
  figure that is not a finite number, read as null; `level`, `fresh` and `same` added. The file's header comment says
  so, as section 4(b) of the licence asks of changed files.
- Reimplemented, with no code copied, after the behavior of its mods: `mark-agents-unread`'s attention order
  (`mods/lazuli/core/attention.js`, without its unread marker) and task lists (`mods/lazuli/core/agent-tasks.js`, the
  parsing rules of its `task-data.js`; `mods/lazuli/views/shell/agent-list.js`); `machine-stats`' stats row and card
  (`mods/lazuli/views/shell/machine-stats.js`, `mods/lazuli/views/machine-card.js`); `agent-usage`'s limits and pace
  (`mods/lazuli/core/limits.js`: the Claude statusline cache and quota-file readings, the forecast). These files name
  powertools in their header comment where they follow it.
- Its NOTICE file, as section 4(d) of the licence asks:

```text
Herdr Power Tools
Copyright 2026 Stefano Ginella

This repository includes files derived from Herdr (https://herdr.dev), which is
licensed under the Apache License, Version 2.0:

- packages/spaces-sidebar/mods/spaces-sidebar/main.js is a modified copy of Herdr's `spaces` mod
  (version 0.1.21), with parts of its successor `sheet-side` (version 0.1.21). It adds folders to the sidebar.
- packages/mark-agents-unread/mods/mark-agents-unread/main.js is a modified copy of Herdr's `agents` mod
  (version 0.1.21), with parts of its successor `sheet-side` (version 0.1.21). It lets an idle agent be marked unread.
  The `shortcut.js` in both of these mods is copied from `sheet-side` (version 0.1.21).
- packages/file-explorer/mods/file-explorer/main.js is a modified copy of Herdr's `files` mod
  (version 0.1.21). It adds file type icons, a right-click menu and drag to move.
- packages/hide-names/mods/tabs-names/ is a modified copy of Herdr's `sheet-tabs` mod (version 0.1.21),
  packages/hide-names/mods/pane-names/ of `sheet-pane` (version 0.1.21), packages/hide-names/mods/side-names/
  of `sheet-side` (version 0.1.21), packages/hide-names/mods/hide-names/ of `workspace-status` (version 0.1.21)
  and packages/hide-names/mods/toast-names/ of `toast` (version 0.1.21). They draw made-up names while names
  are hidden. Their icons, and tabs-names' `sidebar.js`, are unmodified copies of those mods' files.
- packages/pane-menu/mods/pane-menu/main.js adapts the terminal pane menu from Herdr's `menu` mod
  (version 0.1.21) and adds Equalize panes.
- layouts/herdr-powertools.json is a modified copy of Herdr's `main` layout
  (version 0.1.21). Its Spaces block shows `spaces-sidebar` and its Agents
  block `mark-agents-unread`, in place of `sheet-side`; its Files block shows
  `file-explorer` instead of `files`, and its Changes block `git-panel`
  instead of `changes`. It also has two blocks of its own for
  `project-search` (the Search panel, and one that only takes a key), one
  for `issues`, the Usage widget, and a status row. Its tab bar, pane headers, sidebar top and
  foot, and status bar show `tabs-names`, `pane-names`, `side-names` and
  `hide-names`, and its notifications are drawn by `toast-names`.

The optional native indent-guide patch changes the Apache-2.0 gpui-base editor
from longbridge/gpui-kit as vendored in Herdr 0.1.19.

The full layout also includes Back and forward from PostHog/herdr and Quick
Actions from dougcunha/herdr-mods. Each is distributed under its MIT license
in the corresponding mod folder.

Spotify Mini adapts the macOS notification listener from
jeffarese/herdr-spotify. Its MIT license is included in
packages/spotify-mini/mods/spotify-mini/LICENSE.
The Spotify wordmark and its icon are Spotify trademarks. The player logo
comes from https://developer.spotify.com/documentation/design.

This repository also includes the icons of Material Icon Theme
(https://github.com/material-extensions/vscode-material-icon-theme, version
5.40.0), which is licensed under the MIT License:

- packages/file-explorer/mods/file-explorer/icons/*.svg are unmodified copies of its icons, and
  packages/file-explorer/mods/file-explorer/icons/map.js is generated from its manifest. Its license
  is in packages/file-explorer/mods/file-explorer/icons/LICENSE.
```

## ISC License: Lucide

- Source: https://github.com/lucide-icons/lucide. 37 of the icons were taken from the `lucide-static` package, version
  1.75.0; `coffee.svg` (the herdr-caffeinate chip) was taken from the Lucide repository (`main`, commit `891daab`); 8
  more for the Assistant screen (`at-sign.svg`, `brain.svg`, `folder-open.svg`, `folder-x.svg`, `laptop.svg`,
  `navigation.svg`, `paperclip.svg`, `square-slash.svg`) were taken from Lucide for its prototype
  (`docs/mockups/assistant/icons-new/`) and copied with the same paths, in the file layout of the rest of the set;
  `tablet-smartphone.svg` (the herdr-relay chip) was taken from `lucide-static` 1.82.0; 30 more for the Files panel's
  kind icons were taken from `lucide-static` 1.87.0 under their Lucide names: `file-archive`, `file-badge`, `file-box`,
  `file-braces`, `file-check`, `file-cog`, `file-database`, `file-digit`, `file-image`, `file-key`, `file-lock`,
  `file-minus`, `file-music`, `file-play`, `file-spreadsheet`, `file-terminal`, `file-type`, `folder-archive`,
  `folder-bookmark`, `folder-check`, `folder-code`, `folder-cog`, `folder-down`, `folder-git-2`, `folder-input`,
  `folder-kanban`, `folder-key`, `folder-lock`, `folder-output`, `folder-root`; 14 more for space marks were taken from
  `lucide-static` 1.87.0 under their Lucide names: `book-open`, `briefcase`, `bug`, `cloud`, `cpu`, `database`,
  `flask-conical`, `gamepad-2`, `heart`, `house`, `music`, `package`, `rocket`, `star`; 9 more for the agent sidebar,
  machine stats, Agent Usage and the lazuli-office panel tab were taken from `lucide-static` 1.87.0 under their Lucide
  names: `armchair`, `calendar`, `chart-line`, `flame`, `gauge`, `hard-drive`, `layout-grid`, `memory-stick`,
  `thermometer`.
- In this repository: every icon in `mods/lazuli/ui/icons/` except `sidebar.svg` (Herdr's, above), drawn with a stroke
  width of 1.75; a few under other file names (for example, `external.svg` is Lucide's `external-link`).
- The licence, with the MIT License of the icons Lucide derives from Feather (© 2013-present Cole Bemis), is in
  `LICENSES/Lucide.txt`.

## SIL Open Font License 1.1: Pretendard

- Source: https://github.com/orioncactus/pretendard, © 2021 Kil Hyung-jin, with Reserved Font Name Pretendard.
- In this repository: `mods/lazuli/fonts/Pretendard-Regular.otf`, `Pretendard-Medium.otf`, `Pretendard-SemiBold.otf`
  and `Pretendard-Bold.otf`. Herdr loads them from the mod's `fonts/` folder; the layout names
  `"ui_font": "Pretendard"`.
- The licence ships beside the fonts, as the licence requires: `mods/lazuli/fonts/Pretendard-OFL.txt`.

## Loaded at run time, not shipped

### mermaid and KaTeX

The HTML viewer's rendered Markdown page ("View in Chrome", `mods/lazuli/bin/lib/md-page.mjs`) loads these from
`cdn.jsdelivr.net` into the headless browser, pinned by version and by subresource integrity (sha384), and only when the
page has a diagram or math. No file of either project is in this repository.

- mermaid 12.3.0 (MIT): https://github.com/mermaid-js/mermaid
- KaTeX 0.19.1 (MIT): https://github.com/KaTeX/KaTeX

### Herdr's Antigravity mark

The Usage screen, Home's spend strip and the status bar's usage chip draw agy's mark from the Herdr app's own
`icons/antigravity.svg` in the app home, by path, at run time. No copy is in this repository. Herdr's notices for its
icons are in its app home's `icons/LICENSES.md` (agent marks from LobeHub icons, MIT, and the agents' own marks); the
mark is its owner's trademark.
