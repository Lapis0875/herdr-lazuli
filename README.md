# lazuli

[한국어](README.ko.md)

A [Herdr app](https://herdr.dev) layout for working with coding agents: your agents and their pull requests on one
board, a sidebar that lists your agents by what needs you with their task lists, machine stats, what your agents cost
and how close they are to their subscription limits (from files on this Mac only), a GitHub inbox, a to-do list and
scheduled routines, a review panel that sends line comments to an agent, files opened as tabs with Markdown, HTML, PDF
and picture previews, and an Assistant screen that chats with [Hermes Agent](https://hermes-agent.nousresearch.com) in
a folder you choose. One hand-written mod, `lazuli`, draws all of it; it needs nothing besides Herdr, Node.js and the
GitHub CLI, plus Hermes Agent for the Assistant.

![lazuli](docs/mockups/overview/shots/overview-en-dark.png)

*A mockup of the layout in the Lapis dark theme: sidebar with spaces (each with its color and icon mark), tabs and
agents; the tab row with the active tab joined to the sheet, and the bell; the sheet holding an agent pane under its
header (program, `~/folder · branch`) and the Files panel with its kind icons; the activity rail; the status bar.
Made-up content, drawn from the mod's own text and icon rules by `docs/mockups/overview/build.py`. The layout picker's
thumbnail is `layouts/lazuli.svg`.*

lazuli replaces `lstack-herdr`, which was a generated fork of [cockpit](https://github.com/quaresc/cockpit). It keeps
what that layout did and drops its cockpit dependency; cockpit's Runbook, Documents, Meetings, Monitor and Mail are not
part of it. A one-time migration brings your to-do list, routines, sidebar pins and queued prompts over
([Moving from lstack-herdr and cockpit](#moving-from-lstack-herdr-and-cockpit)).

## Features

**Center views** (⌥⌘0 to ⌥⌘5):

- **Home.** The next thing that needs you, then your agents on a board by stage (needs you, working, ready, done)
  with their pull request and CI state, summaries of Inbox, To-do and Routines, this week's spend, recent GitHub
  events, and the terminals whose session restore is pending or failed. Answer a waiting agent from its card (reply,
  pick a numbered choice, snooze).
- **Inbox.** GitHub through `gh`: review requests (yours, then your teams'; bots apart), CI failures of your pull
  requests, your other open pull requests, and what you merged in the last 30 days. A row's details show the failing
  job with its failed tests and log tail, the unresolved review threads and the changed files. Actions: open on
  GitHub, merge, rerun failed jobs, plan with AI, start an agent on it, send it to an agent.
- **To-do.** Add, edit, check, reorder, delete and undo, all from the keyboard. A URL, `owner/repo#12` or `#12` in an
  item opens. The list is a plain Markdown file, `data/lazuli/todo.md`.
- **Routines.** Prompts for a headless agent or shell scripts that run on a schedule (`every 30m`, `daily 09:00`,
  `weekdays 9:00,17:30`, cron), on a GitHub event (`on review`, `on ci-failed`, …) or by hand. Each shows its next and
  last run, output, cost and history; it can run in its own git worktree. Run now, stop, pause, edit, delete.
- **Assistant** (비서). Chats with Hermes Agent in one folder: your chats on the left, grouped by Hermes profile; the
  chat in the middle, with replies streaming as Markdown, tool calls as cards (file edits as a diff), approval cards,
  Stop, steering a running reply with Enter and queueing the next message with ⌥Enter or ⌘Enter; the folder's files
  and the chat's model, context, tokens and cost on the right ([Assistant](#assistant)).
- **Agent Usage** (⌥⌘5). What your agents cost and how close their subscriptions are to their limits, read from files
  on this Mac. Spend: today or this week, in dollars and tokens, the week's days with a running total, by tool (OMP,
  Claude Code, Codex, agy) and by model; tokens without a price are marked unpriced. Limits: each tool's 5-hour,
  weekly or monthly window as a bar with the projection to its reset and an even-pace mark, the forecast in words (on
  pace, tight, runs out at a time, used up) and the reset time. Nothing is looked up online and nothing asks you to
  sign in ([What it runs, reads and writes](#what-it-runs-reads-and-writes)).

**Side panel** (⌘1 to ⌘4), with an activity rail at the right edge that stays visible on every center view:

- **Review.** The focused agent's repository as a diff: uncommitted changes, the branch against its base, or its pull
  request. Comment on lines and send every comment to the agent as one message, or read an AI walkthrough of the
  changes in steps.
- **Files.** The focused pane's folder as a tree with git marks and a kind icon on every row: a file's by its name or
  extension (a plain page otherwise), a folder's by what it holds (a repository, a Java, Node, Rust, Go, Python, Swift
  or other project) or by a well-known name (`src`, `tests`, `docs`, …). New file, new folder, rename, delete behind a
  confirm, and drag a row onto a folder to move it there (never over anything already there). Files and folders
  dragged in from Finder or another app are copied into the folder they are dropped on (a file's row: its folder; the
  root row or the space below the rows: the top level); the originals stay and nothing already there is replaced. A
  click opens the file in a center tab.
- **Changes.** Herdr's own `changes` mod.
- **Call tree.** Who started whom: each OMP session with its task subagents nested under it, and `hc` child terminals
  under the terminal that started them, live. A row opens its task, shared context and result; "Open Transcript"
  follows a subagent's transcript read-only. The run view shows one run as cards, also in a window of its own.

**Side-panel tabs from other mods.** Another mod can add its own tab to the side panel: its installer adds a block to
the `panel-body` stack of the installed `layouts/lazuli.json` with `props.panel = {icon, label, key}` (`icon` one of
lazuli's icon names, `label` a text or `{"en": …, "ko": …}`, `key` the shortcut shown with it, optional). The block's id
(lowercase letters, digits and `-`, starting with a letter, not one of lazuli's own tabs) names the tab: the rail shows
it after lazuli's tabs, the palette lists it, `lazuli.panel:<id>` toggles it, and each space remembers it like the
others. The shortcut itself is a key in the `layout:lazuli` section of `keys.json`. lazuli's installer keeps such
blocks, and the keys other mods added to that section, when it updates lazuli. The rules are in
[docs/CONTRACTS.md](docs/CONTRACTS.md), "Panel extensions".

[lazuli-office](#credits) (the separate repository herdr-lazuli-office) is one such mod: a pixel office of your agents
in a side-panel tab (⌘6). lazuli shares each agent's context use and the subscription limits with it
(`lazuli.vitals`, `lazuli.limits` in Herdr's shared state), and shows the role the office gives a pane as a badge in
that pane's header. Without it lazuli is the same.

**File tabs.** A file opens as a Herdr tab in the center. A single click opens the space's preview tab (an eye in the
tab row; its Herdr name starts with `◦`), reused for the next file; a double click or your first edit pins it. A file
already open gets its tab focused. Unsaved edits show as a ring in the tab row and `●` elsewhere. ⌘⇧V cycles the modes,
⌘⇧O opens a file by fuzzy search.

| File | Opens in | Modes |
|---|---|---|
| `.md`, `.markdown` | Split | Edit, Split, Preview |
| `.html`, `.htm` | Preview | Edit, Split, Preview |
| `.svg` | Split | Edit, Split, Preview |
| `.pdf` | Preview | Preview |
| PNG, JPEG, GIF, WebP | Preview, with zoom | Preview |
| other text | Edit | Edit |
| binary | an info card: size, type, "Open in default app" | none |

- Edit is Herdr's native editor with syntax highlighting; ⌘S saves. A file changed on disk since it was read asks
  whether to reload or overwrite; with no unsaved edits it reloads by itself, for example when an agent rewrites it.
- Unsaved edits are kept as a draft every second. Reopening the file offers to restore or discard them.
- Markdown preview is drawn natively and follows your typing: headings, lists with task items, tables, quotes, code
  blocks highlighted, local pictures, links. "View in Chrome" opens the saved file as a web page with mermaid
  diagrams and math.
- HTML preview is a live page in headless Chrome, drawn in a terminal pane beside the editor: click, scroll and type
  into it. It shows the saved file and reloads after each save, keeping the scroll position. Links to other sites open
  in your browser.
- PDF: continuous scroll, zoom steps (fit width, 50 to 200%), page jump, outline, search with highlighted hits, links,
  "Copy page text".

**Across the window:**

- **Tab row and sheet.** The work view is one sheet with rounded corners, and the active tab is part of it. A
  full-screen program that paints its own background (btop, Vim) colors the tab, the pane header and the sheet alike,
  with the header's text in black or white. Pane headers show the program, then its folder and branch. Drag tabs to
  reorder (the other tabs make room as you drag), double-click to rename, scroll the row a tab at a time. Each space
  reopens the side panel it last showed.
- **Space colors and icons.** Every space has a tile in its color, with the icon you chose, else the emoji its name
  starts with, else its first letter. Right-click a space › "Color and icon…", or the palette command "Space: Color and
  icon", picks from six colors and 36 icons. The colors are Herdr's own, so its main layout shows the same ones.
- **Agent list.** The sidebar's header switches between Spaces (the tree) and Agents: one list in four sections, Needs
  you (the longest wait first), Done, Working and Idle, each agent with its space. An agent you have not looked at
  since it changed is in full ink; a snoozed one waits in Idle. The palette command "Agents: Sort" switches too, and
  ⌘J follows the order shown.
- **Tasks and context.** In both views an agent's row shows its context use (from a statusline's `agent.context`
  label, else from its session file; in the warning color from 80 %, the error color from 95 %) and its task list from
  OMP's todo tool, Claude Code's TodoWrite or Tasks, or Codex's plan: the agent in front and agents that need you show
  the steps around the current one, a working agent its current step, the others a done/total count you can unfold.
- **Machine stats.** Under each machine in the sidebar: CPU, GPU, memory and disk with small bars, and power and
  temperature beside the machine's name (on macOS with [macmon](https://github.com/vladkens/macmon)); a click opens a
  card with the details. Read every 10, 30 or 60 seconds while the window and the sidebar show (at most once a minute
  while the window is not the active one; never while it is hidden); other machines only when you turn that on.
- **Usage in the status bar and on Home.** The status bar shows the most urgent subscription limit (tool, window,
  percent in the forecast's color); Home's spend includes agy and a bar per tool's most urgent limit. Both open Agent
  Usage.
- **Session restore.** When Herdr gives a terminal a fresh shell (a reboot, a logout, a crash), the Claude Code, Codex
  or OMP session that ran in it comes back: lazuli types the tool's resume command, with its original flags. Home
  lists the terminals whose restore is pending or failed; ⌥⌘R tries them again.
- **Palette** (⇧⌘P). lazuli's and Herdr's commands with their keys, layouts, the language, spaces, tabs, agents, pull
  requests, to-dos, routines, the Assistant's chats, and past sessions of OMP, Claude Code and Codex (Enter resumes one
  in a new tab, ⌘Enter forks it), and lazuli's settings.
- **Prompt queue** (⌥⌘Q). Write follow-ups while an agent works; send one, or all of them as one numbered prompt. A
  drawer on the right edge shows what waits for the agent in front.
- **Recap** (⌘R). Every agent by stage with an AI recap of what it did, the question it waits on answered in place,
  snooze, fork into a new tab, and a Time tab with this week's agent time per ticket.
- **Jumps.** ⌘J goes to the next agent waiting for you, ⇧⌘J the next blocked one, ⇧⌘U the next finished one; ⌘G and
  ⌘L open the focused agent's pull request and ticket.
- **Notifications.** An agent turning blocked or done, a routine ending, GitHub events, and the Assistant asking for an
  approval or finishing a reply. While Herdr is in front they show inside the window. In the background they become
  macOS notifications through `terminal-notifier`; clicking one about an agent focuses that agent, one about an
  Assistant chat opens it. Without `terminal-notifier`, lazuli falls back to the in-window toast and a Dock badge.
- **Korean and English.** The macOS language decides at first (Korean → Korean, anything else → English). Switch in
  lazuli's settings or with the palette command "Language"; it applies at once, and AI-written recaps and walkthroughs
  follow it.

## Requirements

| | |
|---|---|
| macOS | built and used on macOS 27, Apple silicon |
| [Herdr app](https://herdr.dev) | 0.1.19 or newer (built on 0.1.20: the sheet frame needs its corner cut, program-colored pane headers and bare Changes panel), with its shipped `changes` and `new-menu` mods; `herdr-app` on `PATH` for the install steps |
| [Node.js](https://nodejs.org) | `node` on `PATH`, 22 or newer (the HTML viewer uses Node's built-in WebSocket); built with 26.13 |
| [GitHub CLI](https://cli.github.com) | `gh`, signed in with `gh auth login`: Inbox, pull requests, CI, Review's PR scope |
| An agent CLI | for the AI features (recap, walkthrough, AI plan, agent routines): [OMP](https://omp.sh) (`omp`) by default; Claude Code (`claude`) or Codex (`codex`) through the settings |

Optional:

| | Without it |
|---|---|
| Google Chrome, Chromium, Microsoft Edge or Brave (looked up in that order) | HTML tabs show a plain render without CSS or scripts, plus "Open in browser" |
| Xcode command line tools (`xcode-select --install`), for `swiftc` | the PDF renderer cannot be built: PDFs render with Poppler's `pdftocairo` (`brew install poppler`), without search, links or outline; without Poppler too, "Open in Preview" |
| [`terminal-notifier`](https://github.com/julienXX/terminal-notifier) (`brew install terminal-notifier`) | in-window toasts and a Dock badge instead of macOS notifications |
| `zstd` (`brew install zstd`) | compressed Codex transcripts (`.jsonl.zst`) are skipped in spend, past sessions, task lists, context use and limits |
| [`macmon`](https://github.com/vladkens/macmon) (`brew install macmon`) | the machine stats of a Mac show no temperature or power |
| the OMP extension `lazuli-tree.ts` (install step 4) | the call tree still finds OMP sessions from OMP's own files, and marks their statuses as estimated |
| [Hermes Agent](https://hermes-agent.nousresearch.com) (`hermes`), tested with 0.17.0 | the Assistant screen shows how to install it and has nothing else to show |

## Install

Paths below assume the Herdr app's home is `~/.config/herdr-app` (`HERDR_APP_HOME` otherwise). The names are fixed: the
mod must be `mods/lazuli`. Start the Herdr app once before you install, so that the `keys.json` it writes, with its
default keys, is there for the installer to merge into. Without one the installer adds no keys and says so; everything
else installs, and running it again after Herdr's first start adds the keys.

1. Get the files:

   ```sh
   git clone https://github.com/Lapis0875/herdr-lazuli.git
   cd herdr-lazuli
   ```

2. See what the installer would change. This writes nothing:

   ```sh
   node scripts/install.mjs --dry-run
   ```

3. Install:

   ```sh
   node scripts/install.mjs
   ```

   It copies the mod, the layout, its picture and the two themes, merges the keys, keeps a backup of what it replaces
   and runs `herdr-app check ~/.config/herdr-app/mods/lazuli` ([What the installer does](#what-the-installer-does)).

4. Optional, for the live call tree in OMP: link the extension and remove lstack-herdr's, if you had it.

   ```sh
   mkdir -p ~/.omp/agent/extensions
   rm -f ~/.omp/agent/extensions/lstack-herdr-tree.ts
   ln -s ~/.config/herdr-app/mods/lazuli/omp/lazuli-tree.ts ~/.omp/agent/extensions/
   ```

   Then restart omp.

5. Switch to the layout:

   ```sh
   herdr-app do layout.switch '{"name":"lazuli"}'
   ```

   `ctrl-shift-l` cycles back through your other layouts.

On its first start lazuli runs the migration once ([Moving from lstack-herdr and
cockpit](#moving-from-lstack-herdr-and-cockpit)) and, if `swiftc` is there, builds its PDF renderer in the background.
For macOS notifications, open lazuli's settings (sidebar footer → Settings) and press "Allow notifications": macOS asks
once.

### What the installer does

`scripts/install.mjs` needs Node.js, `git`, and `herdr-app` for the check.

- **Source.** The files of the commit you have checked out (`HEAD`), read with `git archive`: uncommitted changes are
  left out. `--ref <git ref>` installs another commit. `--worktree` installs the working tree as it is, uncommitted and
  untracked files included, ignored ones (`gpui-kit.d.ts`, `jsconfig.json`, `*.error`, `.DS_Store`) left out.
- **Mod and files.** The new `mods/lazuli` is built in a staging folder in the app home (`.lazuli-install-…`) and
  swapped in by a rename. `layouts/lazuli.svg` and the two themes are copied. A file whose content would not change is
  left alone.
- **Layout.** `layouts/lazuli.json` is this repository's, plus what other mods added to the installed one, among the
  nodes whose ids this repository's layout lacks: side-panel tabs (children of the `panel-body` stack) that another mod
  hosts or that declare a tab with `props.panel` ([Side-panel tabs from other mods](#features)), and floating entries
  (the root `floating` list) that another mod hosts. A kept tab stays right after the tab it followed. Other nodes
  hosting lazuli itself follow this repository's layout: one an older lazuli had and this one no longer has is
  removed, and the installer lists it.
- **Keys.** Only the `layout:lazuli` section of `keys.json` changes, key by key: lazuli's keys are set, keys you or
  other mods added to the section stay, and the other sections are left as they are. The installer lists every key
  whose action it changed. Herdr treats an edited `keys.json` as yours from then on: new default shortcuts in later
  Herdr releases have to be added by hand. An app home without `keys.json` gets none: Herdr writes its own, with its
  default keys, on its first start, and would treat one the installer wrote as yours and leave its defaults out.
- **Backup.** Before anything changes, the previous `mods/lazuli` and every file the installer replaces go to
  `~/.cache/herdr-lazuli/backups/<YYYYMMDD-HHMMSS>/`, under their paths in the app home, never under `mods/` (Herdr
  would load them there). `LAZULI_BACKUP_DIR` names another folder for these backups. The installer never deletes a
  backup.
- **Check.** Then `herdr-app check` on the installed mod. When it fails, the install stays in place and the installer
  prints the backup folder and the commands that put the previous files back.
- **Refusals.** It stops before writing anything when the app home is not a folder, the installed layout or
  `keys.json` is not valid JSON, the installed `mods/lazuli`, layout, picture, a theme or `keys.json` is a
  symbolic link (move it away first), or an earlier run was interrupted and left its `.lazuli-install-…` folder in the
  app home (put back what you need from it, then delete it).

| Option | Effect |
|---|---|
| `--ref <git ref>` | installs that commit instead of `HEAD` |
| `--worktree` | installs the working tree, uncommitted and untracked files included |
| `--app <dir>` | installs into another Herdr app home (default `HERDR_APP_HOME`, else `~/.config/herdr-app`) |
| `--dry-run` | prints what would change and writes nothing |
| `--no-check` | skips `herdr-app check` |

Exit status: 0 done (or a dry run), 1 refused or stopped, 2 bad arguments, 3 installed but `herdr-app check` failed.

### Without the installer

By hand there is no backup folder, and copying the layout replaces it whole: what other mods added to an installed
`layouts/lazuli.json` (their side-panel tabs, herdr-relay's floating entry) has to be added again.

1. Make sure nothing is overwritten:

   ```sh
   APP=~/.config/herdr-app
   for p in mods/lazuli layouts/lazuli.json layouts/lazuli.svg themes/lazuli-light.json themes/lazuli-dark.json; do
     [ -e "$APP/$p" ] && echo "already there: $APP/$p"
   done
   ```

   If that prints anything, stop: another copy is installed.

2. Copy the mod, the layout and its two themes:

   ```sh
   mkdir -p "$APP/themes"
   cp -R mods/lazuli "$APP/mods/"
   cp layouts/lazuli.json layouts/lazuli.svg "$APP/layouts/"
   cp themes/lazuli-light.json themes/lazuli-dark.json "$APP/themes/"
   ```

3. Merge this repository's `keys.json` (one section, `layout:lazuli`) into yours. With `jq`, keeping a backup; `*`
   merges the section key by key, so keys you added to it stay:

   ```sh
   cp "$APP/keys.json" "$APP/keys.json.before-lazuli"
   jq -s '.[0] * .[1]' "$APP/keys.json.before-lazuli" keys.json > "$APP/keys.json"
   ```

4. Check the mod with `herdr-app check ~/.config/herdr-app/mods/lazuli`, then go on with steps 4 and 5 above.

## Update

```sh
cd herdr-lazuli
git pull
node scripts/install.mjs --dry-run   # optional: what would change
node scripts/install.mjs
```

The installer replaces the mod and the files it copies, and keeps what other mods added to the layout and to the
`layout:lazuli` keys ([What the installer does](#what-the-installer-does)). It prints every key whose action changed
and the backup folder it made. To go back, install an older commit with `--ref <commit>`, or move the backup's
`mods/lazuli` and files back into the app home. Backups stay in `~/.cache/herdr-lazuli/backups` until you delete them.

Without the installer: move the installed `mods/lazuli` out of `mods/`, then repeat steps 2 to 4 of
[Without the installer](#without-the-installer). Copying `layouts/lazuli.json` again drops what other mods added to the
installed layout; add those parts back.

## Moving from lstack-herdr and cockpit

On its first start, lazuli copies what it can use from cockpit and lstack-herdr. It runs once: when every step is
done it writes `data/lazuli/migrated.json` in the Herdr app's home and shows one toast with the counts. A step that
fails writes no marker, and the next start runs it again; every step is safe to repeat.

1. **To-do:** `~/.config/cockpit/todo.md` is copied to `data/lazuli/todo.md`, unless lazuli's list already holds
   anything.
2. **Routines:** `~/.config/cockpit/routines/*.md` (not dot files) are copied to `data/lazuli/routines/`; a routine
   lazuli already has is kept.
3. **Sidebar pins:** the Inbox, To-do and Routines entries of `.spaces` in `~/.config/cockpit/config.json` become
   lazuli's pinned apps. That file holds tokens: only the `.spaces` value is read into memory, and nothing else of it
   is kept or logged.
4. **Prompt queue:** the queues of Herdr app terminals in `~/.cache/cockpit/queue.json` are copied to
   `data/lazuli/queue.json`, unless lazuli's queue already holds prompts. Other frontends' queues are left out.
5. **Session restore records:** every terminal labelled `lstack-herdr.resume` is relabelled `lazuli.resume`. Terminals
   on a machine that is still loading are relabelled once it is ready.
6. **Cache:** `~/.cache/lstack-herdr` is deleted. This is the only thing the migration deletes.

The files lazuli copies keep cockpit's formats, so they work unchanged. Nothing in `~/.config/cockpit` or
`~/.cache/cockpit` is changed or removed, and cockpit stays installed.

Routine triggers that only cockpit's hub produced (`on ticket`, `on assigned`, `on live`, `on release…`, `on alert`,
`on error`) show as not available in lazuli. Shell routines get `LAZULI_ROUTINE`, `LAZULI_ROUTINE_WHY`,
`LAZULI_EVENT`, `LAZULI_EVENT_KEY` and `LAZULI_EVENT_KIND` in their environment, not cockpit's `COCKPIT_*` names.

**Removing lstack-herdr**, after lazuli has started once (so the migration has run):

```sh
APP=~/.config/herdr-app
rm -r "$APP/mods/lstack-herdr" "$APP/mods/lstack-herdr-cockpit" "$APP/layouts/lstack-herdr.json" "$APP/layouts/lstack-herdr.svg"
cp "$APP/keys.json" "$APP/keys.json.before-lstack-removal"
jq 'del(.["layout:lstack-herdr"])' "$APP/keys.json.before-lstack-removal" > "$APP/keys.json"
rm -f ~/.omp/agent/extensions/lstack-herdr-tree.ts
```

**Removing cockpit** is optional; lazuli never does it. cockpit 0.38.5's own command takes its Herdr app parts out:
`cockpit app uninstall` removes its layout, its mod and `cockpit.json`, and leaves the keys (its `cockpit app` help
says so); remove the `layout:cockpit` section of `keys.json` by hand. For the rest of cockpit (its command, hub and
folders), follow [cockpit's README](https://github.com/quaresc/cockpit).

## Keys

The section `layout:lazuli` in `keys.json` applies only while this layout shows. A side panel key pressed while its
tab already shows closes the panel.

| Key | Action | What it does |
|---|---|---|
| ⇧⌘P `cmd-shift-p` | `lazuli.palette` | the palette |
| ⌥⌘0 `cmd-alt-0` | `lazuli.home` | Home, or back to the work view |
| ⌥⌘1 `cmd-alt-1` | `lazuli.go:inbox` | Inbox in the center |
| ⌥⌘2 `cmd-alt-2` | `lazuli.go:todo` | To-do in the center |
| ⌥⌘3 `cmd-alt-3` | `lazuli.go:routines` | Routines in the center |
| ⌥⌘4 `cmd-alt-4` | `lazuli.go:assistant` | the Assistant in the center |
| ⌥⌘5 `cmd-alt-5` | `lazuli.go:usage` | Agent Usage in the center |
| ⌥⌘A `cmd-alt-a` | `lazuli.agent-view` | the work view switches between the panes and the focused agent |
| ⌥⌘B `cmd-alt-b` | `lazuli.panel` | shows or hides the side panel |
| ⌘1 `cmd-1` | `lazuli.panel:review` | side panel tab Review |
| ⌘2 `cmd-2` | `lazuli.panel:files` | side panel tab Files |
| ⌘3 `cmd-3` | `lazuli.panel:changes` | side panel tab Changes |
| ⌘4 `cmd-4` | `lazuli.panel:tree` | side panel tab call tree |
| ⇧⌘V `cmd-shift-v` | `lazuli.file-mode` | the focused file tab's next mode: Edit → Split → Preview |
| ⇧⌘O `cmd-shift-o` | `lazuli.quickopen` | quick open under the focused folder |
| ⌘J `cmd-j` | `lazuli.next-waiting` | the next agent that needs you, else the next finished one |
| ⇧⌘J `cmd-shift-j` | `lazuli.next:blocked` | the next agent that needs you |
| ⇧⌘U `cmd-shift-u` | `lazuli.next:done` | the next finished agent |
| ⌥⌘Q `cmd-alt-q` | `lazuli.queue` | the prompt queue of the agent in front |
| ⌥⌘R `cmd-alt-r` | `lazuli.resume` | retries every pending or failed session restore |
| ⌘R `cmd-r` | `lazuli.recap` | the recap |
| ⌘G `cmd-g` | `lazuli.pr` | opens the focused agent's pull request |
| ⌘L `cmd-l` | `lazuli.ticket` | opens the focused agent's ticket: the first tracker link in the PR body, else a `KEY-123` in the branch name |

⌘1–⌘4 replace Herdr's tab selection keys while the lazuli layout is shown; ⌘5–⌘9 still select tabs. The palette
command "Agents: Sort" (`lazuli.agents.sort`) switches the sidebar between Spaces and Agents; it has no key. Updating
from a lazuli without the Assistant or Agent Usage: run the installer again ([Update](#update)) for their screens, ⌥⌘4
and ⌥⌘5.

## Settings

lazuli's settings view (sidebar footer → Settings, or the palette) writes `data/lazuli/settings.json` in the Herdr
app's home. Changes apply at once. A field that is missing or invalid takes its default; fields lazuli does not know
are kept.

| Field | Default | Meaning |
|---|---|---|
| `language` | `"system"` | `"system"`, `"ko"` or `"en"`; `system` follows the first language in macOS's preferred languages |
| `agent.command` | `["omp"]` | the headless agent's command for recaps, walkthroughs, AI plans and agent routines, and the command "Start an agent on it" opens in a new tab. `{prompt}` in a word marks where the prompt goes; without it, `omp`, `claude` and `codex` get their own flags (`omp -p`, `claude -p … --output-format stream-json --verbose`, `codex exec --skip-git-repo-check`) |
| `agent.model` | none | a model for tools that take it |
| `notifications.system` | `true` | macOS notifications through `terminal-notifier` while Herdr is in the background |
| `gh.org` | `[]` | only pull requests in these GitHub organizations; empty means all |
| `gh.pollSec` | `120` | seconds between GitHub refreshes while the window is active (at least 30); in the background it is 600 |
| `routines.maxParallel` | `3` | routines running at once |
| `pins` | `["inbox", "todo", "routines", "assistant"]` | the apps pinned in the sidebar, in order; `"usage"` (Agent Usage) can be pinned too. Settings from before the Assistant gain `"assistant"` once |
| `pdf.zoom` | `"fit"` | the zoom a PDF opens at: `"fit"`, `50`, `75`, `100`, `125`, `150` or `200` |
| `editor` | `"code"` | the external editor command for "Open in editor" (`code`, `cursor`, `zed`, …); a remote folder opens with `--folder-uri vscode-remote://ssh-remote+<host><path>` |
| `assistant.folder` | `null` | the folder on this Mac the Assistant works in; the screen asks for one while it is unset. A folder the picker reports under `/private` (`/private/tmp/x` for `/tmp/x`) is kept in its short form |
| `features.agentTasks` | `true` | task lists under the agents in the sidebar, read every 5 seconds while the sidebar shows |
| `features.machineStats` | `true` | machine stats under each machine in the sidebar |
| `stats.interval` | `10` | seconds between machine stats reads: `10`, `30` or `60` |
| `stats.remote` | `false` | read the other connected machines too (those whose layout is ready), by running the read-only stats script on them; off, this Mac only |
| `features.usage` | `true` | Agent Usage: its screen's spend and limits, the status bar chip and Home's limit bars (Home's spend stays) |
| `usage.sources` | every tool `true` | `omp`, `claude`, `codex`, `agy`: the tools whose files are read for spend and limits |

## Assistant

The Assistant screen (⌥⌘4, or "비서 / Assistant" in the sidebar) is a chat with
[Hermes Agent](https://hermes-agent.nousresearch.com) in one folder of this Mac. It is tested with Hermes Agent
**0.17.0**; it reads parts of Hermes that other versions may change (below).

1. Install Hermes and set up a model:
   `curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash`, then `hermes setup`. The screen shows the same
   two commands while `hermes` is missing, and the output of `hermes acp --check` when that fails.
2. Open the Assistant and choose a folder; the settings view's Assistant section changes it later. Hermes works in
   that folder, and the list shows only the chats held there.

Using it:

- **Chats.** Grouped by Hermes profile: `default` always, first; another profile only when it has chats in the folder;
  "Nod · Planned" last and disabled. "+" starts a chat in a profile; a chat row opens it with its history, or forks it.
  The selected chat and the collapsed groups are remembered.
- **Composer.** Enter sends, ⇧Enter starts a new line, `@` attaches a file from the folder (not pictures), `/` lists
  Hermes's commands. While Hermes answers, Enter steers the running reply (Hermes's `/steer`) and ⌥Enter or ⌘Enter adds
  the message as a chip that is sent when the reply ends; ⌘Enter is there because the Korean input source takes
  ⌥Enter. With Korean input, Enter sends the whole text, the syllable being typed included. Stop ends the reply and
  pauses the chips.
- **Approvals.** When Hermes asks to run something, a card offers Allow once, Allow always and Deny, with Hermes's other
  choices under More, and counts down Hermes's 60 seconds; an answer after that is refused as too late.
- **Model.** The chat header shows the chat's model and changes it for that chat; Hermes's own default stays as it is.
- **Side column.** The chat's model, mode, context used, last reply's tokens, and the totals and cost Hermes recorded;
  under it the folder's files: a click opens a file in the work view, Attach adds it to the message.
- **Notifications.** An approval request, a finished reply and a failed one notify you while the Assistant is not in
  front; the notification opens that chat.
- **When Hermes fails.** Hermes ends a reply it could not give (a model your provider rejects, an expired login) with
  no message and writes the reason to its error output. The chat then shows a failed notice with Hermes's error line
  (Show all opens a long one), or says Hermes ended the turn without a reply; the whole story is in the bridge log,
  `~/.cache/lazuli/assistant/<home8>/v2/<profile>.log`.

How it runs: for each Hermes profile in use, lazuli starts a small bridge, `mods/lazuli/bin/acp-bridge.mjs`, with
`hc run --bg` in the folder. The bridge runs `hermes -p <profile> acp` and talks to lazuli over 127.0.0.1, only with
clients that hold the token in its discovery file. Its files are in `~/.cache/lazuli/assistant/<home8>/v2/` (the
folder is 0700; discovery, lock, and log are 0600; `<home8>` names the Herdr app home). The bridge holds the
profile lock until it exits. The log holds method names and sizes, never the token or prompt text. A bridge keeps running behind
other screens and across reloads, and exits after 30 minutes with nothing running or waiting for you, or when Herdr
quits. A reload reuses it only while it runs the same `hermes`; a turn that was running shows once, whole. Every
minute lazuli removes the terminals of bridges that ended.

## What it runs, reads and writes

This list is derived from the source: every `exec` and `hc` call in `mods/lazuli/`, the programs inside the `sh -c`
scripts they run (shell built-ins such as `[`, `printf` and `command` left out), and the child processes of the Node
scripts in `mods/lazuli/bin/`. In a space on another machine, the commands that read files and repositories (the Files
panel's listing, file reads, quick open, `git`, Review's `gh`, the session lookup) run on that machine.

**Programs**

- `gh`: the Inbox query (`gh api graphql`), review threads (`gh api graphql`), a failed job's steps
  (`gh api repos/<repo>/actions/jobs/<id>`), allowed merge methods (`gh api repos/<repo>`), PR files
  (`gh pr view <n> --json files`), the CI log (`gh run list` then `gh run view <id> --log-failed`), and Review's PR
  scope (`gh pr view --json …`, `gh pr diff --color never`). Two write to GitHub, only when you press them: Merge
  (`gh pr merge <n> -R <repo> --squash|--merge|--rebase`) and Rerun failed jobs (`gh run rerun <id> --failed`).
- `git`, reading: `rev-parse`, `config --get remote.origin.url` and `remote -v` (branch and repository of agents,
  spaces and to-do links), `status --porcelain=v1` (Files marks), `diff`, `ls-files`, `symbolic-ref`, `merge-base`
  and `rev-list --count` (Review), `ls-files` (quick open). Writing, only for routines with `worktree: true`:
  `git worktree add -q -b auto/<slug>-<id>` before the run; afterwards, or when you remove a kept worktree in
  Routines, `git worktree remove` (never forced) and `git branch -d`, or `-D` when the branch has no commits of its
  own.
- `node`: `bin/scan.mjs` (call tree, transcripts, spend, past sessions, and the agents' task lists, context use and
  limits); `bin/run-agent.mjs` (headless runs, started detached with `hc run --bg`); `bin/html-view.mjs` (the HTML
  viewer, in a terminal pane split into the file tab). `/usr/bin/which node` finds node's path for `hc run`.
- Machine stats, on this Mac (and on another machine only with `stats.remote`): `uname -s` once, then `sh -c <script>`
  at each read. On macOS the script runs `sysctl`, `date`, `mount`, `df` and `awk`, `diskutil` on the first read, and
  `macmon pipe -s 1` where installed, else `iostat`, `ioreg`, `sed`, `head` and `vm_stat`. On Linux it reads `/proc` and
  `/sys` with `cat` and `awk`, and runs `df`, `sleep 1`, `grep`, `readlink`, `basename`, and `nvidia-smi` where
  installed. It changes nothing.
- Your agent command (`agent.command`, `omp` by default) for headless runs, and `/bin/sh -c <script>` for shell
  routines, both under `run-agent.mjs`. In new tabs, through Herdr: your agent command (Start an agent on it), and a
  past session's resume or fork command (palette, Recap).
- `hc`: `send` (queued prompts, review comments, answers, resume commands), `keys` (a numbered answer), `read` (an
  agent's screen for answers and recaps), `label` (restore records, migration, the HTML viewer's pane), `run --bg`
  (headless runs, the PDF renderer), `kill` and `rm` (stopping and removing those), `machine ls --json` (a remote
  machine's host for the external editor).
- PDF: `swiftc -O` (builds `bin/pdfd.swift` once per source change), the built `pdfd-<hash>` (started with
  `hc run --bg`), `mkdir`, `mv`, `rm` and `find … -delete` (builds older than 30 days). Fallback: Poppler's
  `pdftocairo`, `pdfinfo` and `pdftotext`, `stat` (a PDF's size and time), and `find`, `stat` and `rm` to keep its
  page cache under 300 MB. `open -a Preview` for "Open in Preview".
- Files panel, through `sh -c`: new folder `mkdir`; rename `mkdir`, `rmdir`, `mv` (`mv -T` where `mv --version`
  works, else `perl`), `link`, `readlink`, `ln -s`, `rm`; move the same, plus `cd -P`/`pwd -P` (a folder never goes
  inside itself) and `stat` (nor onto another file system); delete `/usr/bin/trash -s` where it exists, else `rm`;
  counting a folder's contents `find`, `head`, `wc`. Listing (with the marker files that tell a project folder) and
  new file use the shell alone. Also `test -x /usr/bin/trash`, and `powershell` to list a folder on Windows.
- File tabs: `test -w` (writable), `head -c` (the start of a file over 1 MiB), `wc`, `tr` and `file -b` (the info
  card), `sips -g pixelWidth -g pixelHeight` (a picture's size), `wc`, `tr`, `shasum -a 1`, `cut`, `mkdir`, `cp` and
  `mv` (copying a picture into the image cache), `git ls-files` or `find` with `head` (quick open), `open <file>`
  ("Open in default app").
- Session restore and Recap, through `sh -c`: `pgrep`, then `readlink` on `/proc/<pid>/fd` where it exists, else
  `lsof` and `sed`, then `grep` and `head` (which session a Codex or OMP process has open); `sed` and `head` (Claude
  Code's session file); `find`, `head`, `wc` and `tr` (a transcript's size, to know when a recap is stale).
- Notifications: `sh -c 'command -v terminal-notifier; command -v herdr-app'`, `terminal-notifier -diagnose`, and
  `terminal-notifier -title lazuli … -activate dev.herdr.app`, with
  `-execute "env HERDR_APP_HOME=… herdr-app do agent.focus --terminal <address>"` when it is about an agent.
- Other: `defaults read -g AppleLanguages` (the system language), `open <url>` (links, pull requests, tickets), your
  editor command (`code` by default, else `open -a <app>`), `tail -c 65536` (a run's output), `/bin/kill -0` and
  `/bin/kill -KILL` (a run's process group), `/bin/sh -c` with `mkdir`, `dirname` and `mv` (writing run files),
  `mkdir -p`, `test -d`, `rm -rf` (run files), `find ~/.cache/lazuli/runs … -mtime +7 -exec rm -rf` (headless runs
  older than 7 days), and once, in the migration, `rm -rf ~/.cache/lstack-herdr`.
- Started by the Node scripts: `scan.mjs` runs `ps -o tty= -p <pid>`, `ps -t <tty> -o comm=`, `zstd -dc`, and
  `lsof -Fn -p <pid>` for a running agy (only the name of the `presence/<id>.lock` it holds is used);
  `run-agent.mjs` runs the run's command in its own process group, with `/opt/homebrew/bin`, `/usr/local/bin`,
  `~/.local/bin` and `~/.claude/local` added to `PATH`; `html-view.mjs` runs `hc label`, `git rev-parse
  --show-toplevel`, `open <url>`, `pbpaste` and `pbcopy`, and starts `chrome-broker.mjs` with node, which runs the
  browser (`--headless=new --remote-debugging-port=0 --user-data-dir=~/.cache/lazuli/chrome-profile --no-first-run
  --no-default-browser-check`) and `ps -o command= -p <pid>`.
- Assistant: `/bin/sh -c` with `command -v`, and the login shell's `command -v` with `tail` (finding `hermes` and
  `node`), `hermes acp --check` (once per start), `/bin/sh -c 'echo "$PPID"'` (Herdr's pid),
  `/usr/bin/sqlite3 -readonly -json` (the chat list from Hermes's `state.db`), `/usr/bin/find` (Hermes's profiles and
  the folder's files for @), `cd -P` and `pwd -P` under `/bin/sh -c` (where a folder really is: a chat made in `/tmp/x`
  belongs to `/private/tmp/x`), `/bin/test`, `/bin/ls`, `/bin/kill -0`, `/bin/ps -p … -o pid=` (liveness only),
  and `hc run --bg`, `hc kill`, `hc rm`, `hc ls --all --json` (bridge terminals). The bridge runs `hermes -p
  <profile> acp` in its own process group, in the folder, with the same `PATH` additions as `run-agent.mjs`.
  Orphans from a hard-killed bridge are not signalled using saved PIDs.
- herdr-relay's switch in the status bar (on the Mac only): `hc get herdr-relay --json` about every 10 s while the
  window shows, and, while no bridge Herdr started is live, `/bin/ps -p <pid> -o pid=` for the pid in
  `mirror-endpoint.json`. When you turn it off: `/usr/bin/env PATH=<path> /bin/sh <launcher> autostart off`, then
  `hc kill herdr-relay`. When you turn it on: the same `… autostart on`, then `… autostart run`. `<launcher>` and
  `<path>` come from herdr-relay's `autostart.json`, or from the copy lazuli saved when it turned it off.

**Reads**, outside its own folders:

- `~/.omp/agent/sessions/`, `~/.omp/agent/terminal-sessions/<tty>`, `~/.claude/projects/`, `~/.claude/sessions/<pid>.json`
  and `~/.codex/sessions/`: the call tree, transcripts, spend, past sessions, session restore, and the agents' task
  lists and context use. Of a running Codex, or an OMP without the extension, only the name of the session file it
  holds open.
- For the agents and Agent Usage: `~/.claude/tasks/<session>/*.json` (Claude Code's tasks),
  `~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript.jsonl` (agy's steps), and, when they exist,
  `~/.claude/statusline/.usage-cache.json` (a Claude Code statusline script's cache) and
  `~/.local/state/herdr-usage/quotas/*.json`; Codex's limits come from its session files. Herdr gives the terminals'
  labels (`agent.context`, `agent.model`, `agent.effort` and `agent.quota`, or the same under `claude.` or `agy.`, and
  `codex.quota` or `omp.quota` for a limit). Never opened: a file whose name has `token` in it, `auth.json`,
  `.credentials.json` or a `.key` file (agy's `antigravity-oauth-token`, Claude Code's `sessions/*.key`), the keychain;
  `agy usage` and `codex app-server` are never run, and nothing is looked up online.
- The files and folders you open, the Files panel's folders, and the repositories of your spaces and agents.
- Once, in the migration: `~/.config/cockpit/todo.md`, `~/.config/cockpit/routines/*.md`, the `.spaces` value of
  `~/.config/cockpit/config.json` and `~/.cache/cockpit/queue.json`.
- The Assistant: `~/.hermes/state.db` and `~/.hermes/profiles/<profile>/state.db`, read-only (the chat list, tokens and
  cost), the folder names under `~/.hermes/profiles`, and the files of the Assistant's folder. lazuli never writes under
  `~/.hermes`; Hermes itself does (its chats, and its provider login when it refreshes it).
- herdr-relay's state folder `~/.herdr/herdr-relay/`: whether it exists, `autostart.json` and `mirror-endpoint.json`
  (never its token).

**Writes**

- `data/lazuli/` in the Herdr app's home: `settings.json`, `todo.md`, `queue.json`, `routines/<slug>.md`,
  `routines-state.json` (schedule state and the last 20 runs of each routine), `ledger.jsonl` (agent working time),
  `migrated.json`, `snap/<name>.json` (snapshots of each store, for a warm start and herdr-relay), `drafts/` (unsaved
  edits), `cache/img/` (pictures for previews: 20 MB each at most, 200 MB in all), `cache/pdf/` (rendered pages, 300 MB
  at most), `cache/walkthrough/` (finished walkthroughs), `tmp/` (a text file in flight before it is moved into place),
  `relay.json` (herdr-relay's launcher and `PATH`, saved before the status bar turns its autostart off).
- `~/.cache/lazuli/`: `scan-cache.json`, `run-cache.json`, `usage-cache.json`, `sessions-index.json`,
  `tasks-cache.json` and `vitals-cache.json` (the transcript reader's caches), `recaps/`, `routines/<slug>/<id>.*` and
  `runs/<id>.*` (run files: command, pid, output, exit), `bin/pdfd-<hash>`, `pdfd-<home>.json` (one per Herdr app
  home), `chrome.json` (both 0600), `broker.lock`, `chrome-profile/`, `chrome.log`, `broker.log`; Assistant bridge
  discovery, stable lock, and logs in `assistant/<home8>/v2/` (log rotated at 5 MiB).
- `~/.herdr/worktrees/<repo>/auto/<slug>-<id>`: a routine's worktree, removed after the run when it left nothing.
- Herdr's shared state (`shared.json`): `lazuli.*` keys, among them the open file tabs, the Assistant's selected chat
  and collapsed groups (`lazuli.assistant.ui`), each space's icon (`lazuli.space.icons`) and side panel
  (`lazuli.panels`), the sidebar's sort (`lazuli.agents.sort`), when you last looked at each agent (`lazuli.seen`), the
  last machine stats (`lazuli.stats`), and each agent's context use and the limits (`lazuli.vitals`, `lazuli.limits`,
  for lazuli-office); and Herdr's own `space.colors`, each space's color, shared with Herdr's main layout on purpose.
- Terminal labels: `lazuli.resume` (what to restore), `lazuli.run`, `lazuli.sidecar`, `lazuli.view` and
  `lazuli.assistant.v2` (a bridge's profile; `lazuli.assistant` for older bridges).
- What you save, create, rename or delete. A delete goes to the Trash where `/usr/bin/trash` exists.
- The OMP extension writes OSC 7501 records to the terminal OMP runs in.

**Network**

- `gh` talks to GitHub with your `gh` login; your agent CLIs, and Hermes, talk to their providers.
- The HTML viewer's headless browser loads what the page loads, with its own profile in
  `~/.cache/lazuli/chrome-profile`. The rendered Markdown page ("View in Chrome") loads mermaid 12.3.0 and KaTeX
  0.19.1 from `cdn.jsdelivr.net`, pinned by subresource integrity, only when the page has a diagram or math.
- Loopback only (`127.0.0.1`, random ports): the viewer's file server, the browser's DevTools port, the Chrome
  broker's lease port, the PDF renderer and the Assistant's bridges, which answer only a client holding the token in
  their 0600 discovery files. The mod's own network use is the connections to the PDF renderer and the bridges, and a
  connection to herdr-relay's port that it closes at once, without a request (is a bridge started outside Herdr up?).
- Links open in your default browser.

## On your phone and tablet: herdr-relay

[herdr-relay](https://github.com/Lapis0875/herdr-relay) puts your Herdr window on your phone and tablet. It runs on the
Mac next to Herdr, renders the same layouts and mods there, and serves them over your Tailscale network to a web app
you add to the home screen. It is at 0.1.0, macOS and Tailscale only, needs [Deno](https://deno.com) 2.9 or newer,
and is tested with Herdr 0.1.14 to 0.1.16.

On a device, lazuli is read-only. A herdr-relay policy profile decides what a mod may do there, and no profile can
allow `gh`, `omp` or `sh`, saving a file, or opening a tab (herdr-relay's `docs/PROFILES.md` §1 and §6, `docs/POLICY.md`
§2.4). This repository ships the profile `relay/lazuli.profile.json`:

| On a device | Result |
|---|---|
| Home, Inbox, To-do, Routines, sidebar, status bar | drawn from the snapshots the Mac writes under `data/lazuli/` |
| git marks, branches | work (read-only `git`) |
| call tree, spend | work: `scan.mjs` runs in herdr-relay's sandbox with read access to your home folder, write access to `~/.cache/lazuli` and `ps` |
| a Markdown file tab already open | its preview |
| a link | opens on the device |
| `gh`, agent runs, the HTML viewer, sending to agents | refused |
| saving, editing the to-do list, opening a file tab | refused |
| pictures in Markdown, PDF pages | not drawn |
| the Assistant | a desktop-only notice; no snapshot holds its folder, chats or bridge token, and the bridge is refused |

To install it:

1. Install herdr-relay as its README describes, then its mirror mod (`herdr-relay install-mod`), and add the entry it
   prints to the root `floating` list of `~/.config/herdr-app/layouts/lazuli.json`, after `queue`; lazuli's installer
   keeps that entry when it updates the layout. Check it with
   `herdr-app check ~/.config/herdr-app/mods/herdr-relay-mirror`.
2. Install the profile; herdr-relay accepts only a regular file with mode 0600:

   ```sh
   mkdir -p ~/.herdr/herdr-relay/profiles
   cp relay/lazuli.profile.json ~/.herdr/herdr-relay/profiles/lazuli.json
   chmod 600 ~/.herdr/herdr-relay/profiles/lazuli.json
   ```

3. Restart the bridge: it reads profiles when it starts, and its log names each user profile it loaded or ignored.
   herdr-relay's `docs/PROFILES.md` §9 shows how to check a profile without starting the bridge.

**Turning it on and off.** On the Mac the status bar shows a herdr-relay chip once `~/.herdr/herdr-relay/` exists:
"Relay on" in the accent color while the bridge Herdr started runs, a dimmed icon while it is off, "Relay (external)"
while a bridge started in a terminal or by the launchd agent runs (shown only: lazuli never stops it), and a spinner
while it turns on or off. Click it for its menu. Turn off runs `herdr-relay autostart off` (otherwise the mirror mod
starts the bridge again) and `hc kill herdr-relay`; Turn on runs `herdr-relay autostart on` and `autostart run` with the
launcher and `PATH` autostart recorded, which lazuli saves to `data/lazuli/relay.json` before it turns autostart off.
Each is confirmed by reading the status again; a failure shows "Relay failed" with the reason. The palette has the same
commands ("Relay: Turn on", "Relay: Turn off"), and `herdr-app do lazuli.relay:on`, `relay:off` and `relay:status` run
them too. Set autostart up once with `herdr-relay autostart on` (herdr-relay's `docs/INSTALL.md` §9); until then the
chip says so. Devices never show the chip.

## Limits

- **macOS only.** The PDF renderer is PDFKit, and notifications, picture sizes and the system language use macOS
  programs. Built on Herdr 0.1.20; versions before 0.1.19 cannot draw the layout, and other versions are untested.
- **One copy per Herdr app home**, in `mods/lazuli`: the scripts' paths and the commands use that name.
- **GitHub only.** Inbox, pull requests and CI come from `gh`; there is no Linear or Jira inbox. ⌘L finds a ticket in
  the PR body or the branch name only.
- **Routines run only while Herdr runs.** After a restart, a routine that missed runs runs once if its latest missed
  time is within its `catch-up` window (12 hours by default); later than that, a "missed" record is written instead.
  Event triggers are GitHub's alone: `review`, `approved`, `changes`, `opened`, `merged`, `ci-failed`, `ci-passed`,
  `any`.
- **Spend.** OMP records dollars. Claude Code, Codex and agy record tokens, priced with a table in `core/pricing.js`
  that is updated by hand; a model missing from it shows tokens, marked unpriced (agy's Gemini models: no local file
  prices them), and long-context surcharges are not counted.
- **Agent Usage limits** are what local files hold: Codex's session files, a Claude Code statusline script's cache,
  herdr-usage's quota files and the `agent.quota` label. Without them a tool shows no limits; lazuli never asks a
  service. A reading over 30 minutes old is dimmed.
- **Agent list.** Task lists come from OMP, Claude Code and Codex, not agy, and only for agents on this Mac. Context
  use needs the model's context window: lazuli's table (taken from OMP's model list) or, for Codex, its session file.
  Gemini models have none, so agy's Gemini sessions show it only when a statusline sets `agent.context`; lazuli's
  figure for Codex may be a few points above Codex's own meter.
- **Machine stats** read macOS and Linux machines, not Windows. On a Mac, temperature and power need `macmon`; on Linux,
  CPU power only where the account can read the RAPL counter.
- **The call tree reads OMP only.** Claude Code and Codex subagents do not appear. Without the OMP extension, statuses
  come from transcripts and are marked estimated. Herdr keeps 255 records a terminal; the extension sends its session
  record again every 64 subagent reports.
- **Session restore** reads each tool's flags as these versions list them: Claude Code 2.1.311, Codex 0.167.0, OMP
  18.20.3. Only terminals Herdr keeps as panes take part.
- **Editing.** Files over 400,000 characters open read-only and cut short, as do files containing NUL, files you
  cannot write, and every file in a space on another machine.
- **Remote spaces.** Markdown and text only: Markdown previews, HTML and SVG show their source, PDFs and pictures show
  the info card.
- **HTML preview** shows the saved file, never unsaved edits, and needs one of the four browsers. **Markdown preview**
  has no italic (Pretendard has no italic face; emphasis is weight or color) and no diagrams or math: those need "View
  in Chrome", which needs the network for its CDN scripts.
- **PDF.** No drag selection ("Copy page text" instead). The `pdftocairo` fallback has no search, links or outline.
- **Assistant.** Hermes Agent only, tested with 0.17.0; Nod is listed as planned. The chat list and the totals and cost
  come from Hermes's own `state.db`, a private schema read with Hermes 0.17.0's query: another version may fail it, and
  the list then comes from Hermes's ACP `session/list`, without tokens or cost. Totals of a chat Hermes compressed may
  count only part of it. File edits show as a diff only while the chat is live (Hermes's history replay has none).
  Pictures cannot be attached; archive, delete and rename of chats, and Hermes's auto-allow modes, are not there. One
  folder at a time, on this Mac only. A failed reply shows Hermes's reason only when Hermes logs it as a `❌` line or an
  `[ERROR]` record; otherwise the chat says the turn ended without a reply.
- **Files panel:** 500 entries a folder and 5,000 in all. Without `/usr/bin/trash` a delete is permanent, and the
  confirm says so. Moving is by mouse drag (or `files:move`), with no keyboard move; only a link moves to another file
  system (a file or folder there is refused). Files dropped in from outside are copied, never moved, and only in a
  space on this computer (one on another machine says it is read-only); a name already taken there is refused, never
  renamed. Nothing is highlighted while such a drag hovers, only the folder a copy goes into, while it runs. A copy has
  no size limit and no cancel (up to 10 minutes an item), and its `.lazuli-copy-…` holding folder can show as a row
  meanwhile (or stay after a timeout: delete it there). `files:copy` does the same as a drop. On macOS the tree never
  looks inside a folder the system guards behind a permission prompt (Desktop, Documents, Downloads, Pictures, Movies,
  Music and Library in your home, anything in `~/Library`, the volumes in `/Volumes`), so those show a plain or named
  folder icon, never a project's.
  **Quick open** lists at most 20,000 files (outside git, `find` to depth 6) and shows the best 50.
- **herdr-relay devices** are read-only (above).

## Uninstall

1. Stop any routine that is running, switch to another layout with `ctrl-shift-l`, and wait 5 minutes: the PDF
   renderer and the shared Chrome exit 5 minutes after their last use. The Assistant's bridges exit when Herdr quits,
   or 30 minutes after their last use.
2. Remove the files:

   ```sh
   APP=~/.config/herdr-app
   rm -r "$APP/mods/lazuli" "$APP/layouts/lazuli.json" "$APP/layouts/lazuli.svg"
   rm "$APP/themes/lazuli-light.json" "$APP/themes/lazuli-dark.json"
   rm -rf ~/.cache/lazuli
   rm -f ~/.omp/agent/extensions/lazuli-tree.ts ~/.herdr/herdr-relay/profiles/lazuli.json
   ```

3. Remove the `layout:lazuli` section of `keys.json`, by hand or with `jq 'del(.["layout:lazuli"])'`.
4. `data/lazuli/` in the Herdr app's home holds your to-do list, routines, queue and settings. Delete it with
   `rm -r ~/.config/herdr-app/data/lazuli` once you no longer want them. A routine's kept worktree stays under
   `~/.herdr/worktrees/` until you remove it with `git worktree remove`.

Terminals keep their `lazuli.resume` label until they close; nothing reads it once lazuli is gone.

## Development

[RECIPE.md](RECIPE.md) describes how lazuli is built and how to work on it: the structure, the tests, previewing views,
adding text and icons. The design decisions are in [docs/DESIGN.md](docs/DESIGN.md), the architecture in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Credits

- [cockpit](https://github.com/quaresc/cockpit) by quaresc: lazuli ports its review diff, walkthrough, GitHub query,
  and its to-do, queue and routine formats; lstack-herdr, lazuli's predecessor, was built on it.
- [herdr-walkthrough](https://github.com/dmazlum/herdr-walkthrough) by Devrim Mazlum, through cockpit's walkthrough.
- The [Herdr app](https://herdr.dev): its `files` mod, where the Files panel's tree comes from, and its sidebar glyph.
- [herdr-powertools](https://github.com/stefanoginella/herdr-powertools) by Stefano Ginella: the machine stats
  scripts (copied and changed), and the agent list, task lists, machine stats card and usage limits lazuli rebuilt after
  its mods.
- lazuli-office (herdr-lazuli-office): the optional companion mod that draws your agents as a pixel office in the side
  panel.
- [Lucide](https://github.com/lucide-icons/lucide) and Feather: the icons.
- [marked](https://github.com/markedjs/marked): the Markdown parser.
- [Pretendard](https://github.com/orioncactus/pretendard) by Kil Hyung-jin: the UI font.
- [Hermes Agent](https://hermes-agent.nousresearch.com) by Nous Research: the agent the Assistant talks to (not
  bundled); its adapter source is where the Assistant's protocol details come from.

## License

MIT © 2026 Lapis0875, see [LICENSE](LICENSE). The parts from other projects keep their own licences:
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), with the Apache License 2.0 in
[LICENSES/Apache-2.0.txt](LICENSES/Apache-2.0.txt), Lucide's licence in [LICENSES/Lucide.txt](LICENSES/Lucide.txt),
Pretendard's beside the fonts and marked's beside it in `mods/lazuli/vendor/`.
