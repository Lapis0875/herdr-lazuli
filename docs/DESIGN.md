# lazuli: design decisions

Status: approved by the owner on 2026-11-19; section E (the Assistant screen) on 2026-11-23. This file records **what**
the redesign must do. The module structure, contracts and task split come from the architect design that follows it.

lazuli replaces `lstack-herdr` (a generated fork of cockpit 0.38.5 plus hand-written additions) with one hand-written
Herdr app layout that has no cockpit dependency. Section IDs (A1, B4, …) are stable; refer to them in reviews.

## Platform facts the design relies on

Herdr app 0.1.20 (0.1.16 until section F), macOS arm64. `H` = `~/.config/herdr-app`.

| Fact | Evidence |
|---|---|
| A mod can be a workspace tab's only pane: `tab.new {name?, space?, mod, props?, focus?}`; tabs, splits and props survive restart, JS state does not. | `H/AGENTS.md:580-595` |
| `pane.split {direction, pane?, argv? \| mod?, props?}`, `pane.zoom`, `pane.close`; no pane hide. | `H/AGENTS.md:596-615` |
| Mods return a declarative native GPUI element tree; no DOM, CSS, iframe or webview. JS engine is QuickJS. | `H/AGENTS.md:27-47`; `rquickjs` symbols in the Herdr binary |
| `TextView.markdown/html` render rich text; HTML has no CSS. | `H/gpui-kit.d.ts:20737-20747` |
| `image(path)` draws PNG/JPEG/SVG from a path inside the app home only; no bytes/data-URI source. | `H/gpui-kit.d.ts:20301-20318`; binary error strings |
| Native editor: `EditorState.new` + `Editor.new`, bundled grammars. | `H/gpui-kit.d.ts:21490-21525` |
| `exec(cmd,args,{cwd,on,timeout})` resolves after exit; 8 MiB output; ≤600 s. Long-lived processes must be started detached (`hc run --bg`, as `H/mods/task-browser/main.js:112`). | `H/herdr.d.ts:4-17`; `H/AGENTS.md:1101-1108` |
| `net.connect(host, port)` TCP client exists; a capability-gated `websocket` module exists (ws:// only). | `H/gpui-kit.d.ts:22205-22234` |
| `readTextFile` ≤1 MiB (remote via `on`); `writeTextFile(path, text, expected)` local only, refuses stale saves; `fs/promises` reads binary; writes allowed under the app home. | `H/herdr.d.ts:27-32`; `H/AGENTS.md:1113-1142` |
| `watchFolder(dir)` local only, ≤64 pending folders. | `H/AGENTS.md:1115-1131` |
| Keys: bind `<mod-folder>.<command>` in `keys.json`; the shown mod receives it via `nextCommand()`. Built-ins bind as `{command, args}`. | `H/AGENTS.md:508-540` |
| `notify()` draws an in-app toast only (click runs a command); `setBadge(text)` sets the Dock badge. | `H/AGENTS.md:1090-1091,1132-1135` |
| Themes: layout root `"theme": {"light": "...", "dark": "..."}`; `themes/<name>.json` = `{background, foreground, selection, cursor?, ansi[16], colors?}`; `theme()` names: background, canvas, chrome, surface, popover, raised, hover, selected, border, input, foreground, muted, dim, accent, accent_foreground, solid, solid_foreground, selection, working, blocked, done, idle, unknown, ansi0..15. | `H/AGENTS.md:319-338,1066-1072` |
| `cx.notify()` redraws the whole window; `close()` gets ≤250 ms. | `H/AGENTS.md:990-1003` |

Measured on this Mac (research prototypes in `/tmp`, deleted):

- Headless Chrome 157 over CDP: click → next screencast frame median 6–11 ms; 60 fps on light pages; `Input.insertText` delivers Hangul; Chrome's built-in PDF viewer works headless.
- PDF to JPEG q90 at 1600 px, PDFKit compiled helper: 43–100 ms per spawned call, 11–59 ms per page as a persistent daemon (needs an `autoreleasepool` per render). PNG encoding is the slow part for every engine; use JPEG.

## A. Scope

**A1. Remove cockpit entirely.** No cockpit mod, CLI, hub connection, `cockpit.json` read, Sync, `sync.mjs` or anchor
hooks. Uninstalling cockpit itself is documented in the README only; this project never removes it.

**A2. Removed features.** Runbook (center view and side panel), Documents (`show` panel), Meetings, Monitor, Mail, and
every trace of them in Home, the palette, the sidebar badges and keys.

**A3. Rebuilt with the same function and a new design.** The current fork is the behavioral reference
(`mods/lstack-herdr-cockpit/`, `mods/lstack-herdr/`):

| Feature | Reference source | Function to keep |
|---|---|---|
| Home | `home.js`, `fleet.js` | stage board of agents/PRs, next action, app summaries (Inbox, To-do, Routines), recent events, spend, restore-pending terminals |
| Inbox | `inbox.js` | grouped reviews, PRs and CI; details (CI log, failed tests, review threads, PR files); actions incl. start plan |
| To-do | `todo.js` | add, edit, check, reorder, delete, undo, open linked issue/PR/URL |
| Routines | `routines.js` | schedule, run, stop agent or shell routines; output, cost, history; settings; worktrees |
| Review panel | `review.js`, `diff.js` | uncommitted / branch / PR diff, line comments sent to the agent, AI walkthrough |
| Files panel | `lh-files.js`, `lh-files-ops.js` | folder tree, git marks, new file/folder, rename, delete with confirm; opens files in center tabs (B1) |
| Changes panel | Herdr's shipped `changes` mod | used as is |
| Call tree and run view | `lh-tree-*.js`, `lh-run.js`, `lh-scan.mjs`, `lh-transcript.js`, `omp/` | unchanged behavior, new UI |
| Session restore | `lh-resume.js`, `lh-resume-tools.js` | unchanged behavior |
| Sidebar, bell, status bar | `sidebar.js`, `bell.js`, `status.js`, `agentsui.js` | pinned apps with badges, agents, machines/spaces/tabs/worktrees, attention bell, stage counts and contextual links |
| Palette | `palette.js` | commands, keys, layouts, spaces, tabs, agents, plus search (A4) |
| Queue | `queue.js` | per-terminal prompt queue: add, edit, reorder, remove, clear, send one or all |
| Recap | `recap.js`, `agentsui.js` | agents by stage, answer / recap / snooze / fork, weekly time |
| Keys | `status.js`, `fleet.js` | next-waiting, next blocked, next done, PR, ticket, agent view, panel toggles |

**A4. Data sources.**
- Inbox, PR and CI data: `gh` only (GitHub). No Linear or other tracker.
- Ticket key (⌘L) and ticket fields: the ticket link found in the PR body or branch name.
- Home stage board: Herdr agent state joined with `gh` PR/CI data.
- Spend (Home, the Usage screen G4): usage recorded in OMP, Claude Code, Codex and agy (Antigravity CLI) transcripts.
  OMP records carry USD; Claude Code, Codex and agy carry tokens only, converted with a per-model price table in the
  code (`core/pricing.js`, updated by hand when prices change). Models missing from the table show tokens, marked
  unpriced: agy's Gemini models are, since no local file prices them. agy is read from its local brain logs only
  (`~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript.jsonl`; added 2026-12-21).
- Limits (G4, G5): local files only: Codex rollouts, a Claude Code statusline cache, herdr-usage quota files, and the
  terminal label `agent.quota`. Never an online lookup, an OAuth or token file, `agy usage`, or a helper on another
  machine; without those files the limits are empty.
- Palette search: commands, layouts, spaces, tabs, agents, PRs, to-dos, routines, past sessions (OMP, Claude Code, Codex).

**A5. AI features** (Recap summaries, Review walkthrough, agent routines, Inbox start plan) run a headless agent. The
default command is `omp`; the command is configurable in settings (C3).

**A6. Routines** run only while Herdr runs (in-mod scheduler). After a restart, each routine that missed runs executes
once if the latest missed time is within its `catch-up` window (cockpit's field; default 12 h); later than that, a
"missed" record is written instead of a run.

**A7. Restore.** ⌥⌘R and Home's "lost agents" become part of lazuli session restore: Home lists terminals whose
automatic restore failed or is pending; ⌥⌘R retries all of them.

**A8. System notifications.** While the Herdr window is not active, notifications go through `terminal-notifier`
(installed with Homebrew); clicking one focuses the agent (`herdr-app do agent.focus`). If it does not work on this
macOS, fall back to the in-app toast plus `setBadge`. While the window is active, use `notify()`.

**A9. Migration (runs once, never deletes sources).**
- Copy `~/.config/cockpit/todo.md`, `~/.config/cockpit/routines/*.md`, the sidebar pins (from cockpit's config) and the
  pending queue into `H/data/lazuli/`. File formats stay compatible with cockpit's so the copies work unchanged.
- Rewrite the terminal label `lstack-herdr.resume` to `lazuli.resume` on terminals that have it.
- Delete `~/.cache/lstack-herdr`.
- No code reads old names after migration.

## B. File viewer

**B1. Placement.** Files open as Herdr workspace tabs in the center (`tab.new` with the lazuli mod). The right Files
panel is only the folder tree; clicking a file opens it in a center tab.

**B2. Tab rules.**
- Single click opens a preview tab: one per space, reused, name prefixed with `◦`. Editing or a double click pins it.
- A file already open in the space focuses its tab instead of opening another.
- Tabs open in the space of the pane the Files tree follows, focused.
- Tab name is the file name; `●` prefix while there are unsaved edits.
- A preview tab that switches files keeps its current file across restart (the mod persists it per tab).

**B3. Modes.** Edit / Split / Preview, cycled by ⌘⇧V.

| File | Default | Available |
|---|---|---|
| `.md`, `.markdown` | Split | Edit, Split, Preview |
| `.html`, `.htm` | Preview | Edit, Split, Preview |
| `.pdf` | Preview | Preview (read-only) |
| `.svg` | Split | Edit, Split, Preview |
| PNG, JPEG, GIF, WebP (formats Herdr draws) | Preview | Preview, with zoom |
| other text | Edit | Edit |
| binary / undecodable | info card | size, type, "Open in default app" |

**B4. Editing behavior** carried over from the current Files editor:
- Saving when the file changed on disk asks: reload or overwrite. If the disk version is no longer text (binary or
  undecodable), it asks reload or "save a copy" instead: the edits go to a new sibling file, because a non-text file
  can't be replaced conditionally (review fix).
- With no unsaved edits, a file changed on disk (e.g. by an agent) reloads by itself.
- Files over 400,000 characters, NUL-containing text, non-writable files and remote files open read-only (truncated
  where too large).

**B5. Unsaved drafts.** While dirty, the buffer is saved as a draft under `H/data/lazuli/drafts/` every second.
Reopening the file shows a "recovered unsaved edits" banner (restore / discard). A save or discard deletes the draft.

**B6. Markdown preview.** A native renderer: `marked` (MIT) parses; lazuli draws headings, lists, tables, quotes, code
blocks (highlighted with Herdr's editor grammars) and local images (copied into the app home cache for `image()`), in
theme colors. It follows the buffer as you type. A "View in Chrome" button opens the HTML viewer (B7) on a rendered
page with mermaid and math; that view shows the saved file only.

**B7. HTML viewer.**
- The HTML tab gets a terminal pane running lazuli's Node viewer, which drives headless Chrome over CDP directly
  (screencast frames drawn with Kitty graphics; mouse, wheel, keys, paste and `Input.insertText` forwarded). Modeled on
  `H/bin/herdr-browser-view`, without agent-browser.
- Split: editor pane left, viewer pane right. Preview: the viewer pane zoomed to the whole tab. Edit: the viewer pane
  closed; reopening shows it again within about a second.
- Only the saved file is shown. The page reloads after each save, keeping the scroll position.
- Pages are served by a loopback HTTP server (127.0.0.1, random port) so module scripts and `fetch()` work. Root: the
  git top-level, else the file's folder. It serves disk content only, and never a path with a dot-segment (`.git`,
  `.env*` and any other name starting with `.`): those answer 404 (review fix: a previewed page must not read
  repository secrets). A file inside a dot-folder (e.g. `.github/x.md`) is served with its own folder as the root; a
  file whose own name starts with `.` is not served and the viewer says so.
- The viewer's top line: file path, reload, open in browser, console error count.

**B8. Chrome policy.**
- One shared headless Chrome; one Chrome tab per HTML tab; it exits 5 minutes after the last HTML tab closes.
- Separate profile at `~/.cache/lazuli/chrome-profile`. Network: requests to anything but the viewer's own loopback
  server are blocked by default (every resource type through CDP Fetch, service workers and out-of-process frames
  included; WebSockets and shared-worker requests refused by the server's CSP); Markdown pages may also load the pinned
  mermaid/KaTeX files. The viewer's top line shows how many were blocked and an "Allow network" toggle (Ctrl+N) that
  allows them for that tab until it closes, reloading the page (review fix). Not covered: DNS prefetch/preconnect and
  WebRTC STUN.
- In-page anchors and local HTML navigate inside the viewer; an external http(s) link opens in the default browser
  only when the person clicked it in the viewer. A navigation the page starts by itself (script, meta refresh,
  redirect) to an external URL is blocked and noted in the top line instead (review fix).
- Browser lookup: Google Chrome → Chromium → Microsoft Edge → Brave. With none: static `TextView.html` plus "Open in
  browser".

**B9. PDF viewer.**
- Renderer: a PDFKit Swift helper running as a loopback TCP daemon, writing JPEG q90 pages into the app home cache.
- The helper is compiled with `swiftc -O` into `~/.cache/lazuli/bin/` when the lazuli layout starts (Herdr start or
  layout switch) if it is missing or its source changed; in the background, without blocking the UI. A PDF opened
  before the build finishes shows "Preparing PDF renderer" and renders when ready.
- If the build fails (no Xcode tools): one toast, then render with `pdftocairo -jpeg` (no search, no links); without
  that, an "Open in Preview" button.
- Continuous vertical scroll; render visible pages ±2.
- Fixed zoom steps: fit width, 50, 75, 100, 125, 150, 200%.
- Page number jump; outline side panel toggle.
- Search with highlighted hits on the page and next/previous.
- Links: internal → page, external → default browser.
- No drag selection; "Copy page text" instead.
- Render cache capped at 300 MB, least recently used first. Every render goes to a unique file name.

**B10. Remote spaces.** Files are read-only; text and Markdown preview only. HTML and PDF previews are local only.

**B11. Quick open (⌘⇧O)**: fuzzy file search under the focused folder, opens per B2.

## C. Design and language

**C1. Theme.** New `themes/lazuli-light.json` and `themes/lazuli-dark.json`; the layout root sets
`"theme": {"light": "lazuli-light", "dark": "lazuli-dark"}`. Mods use `theme()` colors only.

**C2. Visual design.** Redesigned from scratch; no cockpit UI code is reused. Three directions are mocked up (Home and a
Markdown file tab in Split), each with its palette:

| Direction | Palette | Dark bg / text / accent / secondary | Light bg / text / accent |
|---|---|---|---|
| Calm and dense (Zed, Linear) | Lapis | `#0E1626` / `#E6ECF7` / `#5B8FE0` / `#D4A84B` | `#F6F8FC` / `#14213D` / `#26619C` |
| Information-dense IDE | Cobalt | `#0A1020` / `#E4EAF5` / `#4C93F0` / `#F2994A` | `#F5F7FB` / `#0F1B33` / `#1A5FC2` |
| Warm editorial | Denim | `#161B26` / `#E9E4D8` / `#8AA6DA` / `#D9895B` | `#F7F4EC` / `#1E2A44` / `#35528F` |

All text and accent pairs above measure ≥4.9:1 (WCAG AA).

**Chosen (2026-11-19): A · Lapis, calm and dense.** Reference screens and tokens: `docs/mockups/a-lapis/` (`tokens.json`
is the source for `themes/lazuli-*.json`). The lazuli logo (SVG) is drawn in this palette. UI font: Pretendard (Regular,
Medium, SemiBold, Bold OTF shipped in `mods/lazuli/fonts/`, SIL OFL 1.1; the layout root sets `"ui_font": "Pretendard"`).
Monospace font: D2Coding; terminals keep the font from the person's `settings.json`.

**C3. Language.** Korean and English. Default: the macOS system language (Korean → Korean, anything else → English).
Switch in lazuli's settings view and the palette command "Language / 언어"; applies immediately. AI-written text
(recaps, walkthroughs) follows the setting. Settings live in `H/data/lazuli/settings.json` (language, headless agent
command, and other lazuli settings). Product terms stay English in both (PR, CI, Diff).

**C4. Docs.** `README.md` in English, `README.ko.md` in Korean. Code comments and commit messages in English.

## D. Structure, keys, delivery

**D1. Naming.**

| Before | After |
|---|---|
| `mods/lstack-herdr`, `mods/lstack-herdr-cockpit` | `mods/lazuli` (one mod; views chosen by props) |
| `layouts/lstack-herdr.json` | `layouts/lazuli.json` |
| keys `layout:lstack-herdr`, actions `lstack-herdr-cockpit.*` | `layout:lazuli`, `lazuli.*` |
| `~/.cache/lstack-herdr` | `~/.cache/lazuli` |
| terminal label `lstack-herdr.resume` | `lazuli.resume` |
| OMP extension `lstack-herdr-tree.ts` | `lazuli-tree.ts` |

**D2. Keys** (section `layout:lazuli`).

| Key | Action |
|---|---|
| ⇧⌘P | palette |
| ⌥⌘0 | Home, or back to the work view |
| ⌥⌘1 / ⌥⌘2 / ⌥⌘3 / ⌥⌘4 | Inbox / To-do / Routines / Assistant (E1) |
| ⌥⌘5 | Agent Usage (G4) |
| ⌥⌘A | work view: panes ↔ focused agent |
| ⌥⌘B | side panel show/hide |
| ⌘1 / ⌘2 / ⌘3 / ⌘4 | panel Review / Files / Changes / call tree (pressing the shown tab's key closes the panel; closing never changes the center view) |
| ⌘⇧V | file tab mode: Edit → Split → Preview |
| ⌘⇧O | quick open |
| ⌘J / ⇧⌘J / ⇧⌘U | next waiting (an agent that needs you, else a finished one waiting for its next prompt, with a toast saying so) / next blocked (needs you only) / next done; with none, focus stays and a toast says so |
| ⌥⌘Q | prompt queue |
| ⌥⌘R | retry pending restores (A7) |
| ⌘R | recap |
| ⌘G / ⌘L | open focused agent's PR / ticket |

New keys were checked against the `global` section of the installed `keys.json`. ⌘1–⌘4 replace Herdr's global tab selection (`tab.select:1–4`) while this layout is shown; ⌘5–⌘9 still select tabs.

**D3. Layout.** Keep the current frame: left sidebar, top bar (tabs and bell), center stack (Home, Inbox, To-do,
Routines, Assistant, work, Usage), work row (active tab or focused agent, right panel with Review, Files, Changes and
call tree), bottom status bar, floating queue. The right panel's default tab is Files.
- The activity rail sits at the right edge of the main area, outside the panel, and is visible on every center view.
  Clicking an icon from Home, Inbox, To-do, Routines or Assistant switches the center to the work view and opens that
  panel tab.
- The top tab strip is lazuli's own `tabs` view (F1), not a shipped Herdr mod. File tabs keep the `●` (unsaved) and `◦`
  (preview) markers in their Herdr tab name; the strip draws them as marks instead of text.
- The status bar ends with the herdr-caffeinate chip while that mod is installed in the app home (its own repository;
  herdr-caffeinate plan D6, D11 and its contract C9, owner-approved 2026-11-20). lazuli imports nothing from it. On
  every services start (Herdr start, a switch back to lazuli, a reload) it checks `mods/herdr-caffeinate/mod.json`;
  when present it opens that mod's hidden 2×2 host window (no `keep`), which keeps its engine running, and draws the
  chip from `shared("herdr-caffeinate.state")`:

  | State | Chip |
  |---|---|
  | starting (no state, not version 1, or published before the host opened) | Lucide `coffee`, unknown tone, no words |
  | Off | `coffee`, tertiary, no words |
  | Agent mode, no agent working | `coffee`, secondary, "Agent mode" |
  | Awake: On, Agent (agents working), power-adapter trigger | `coffee` and its word in the accent: "Awake", "Agents working", "On power" |
  | Awake: Timer | `coffee` and the minutes left in the accent, code font ("42m", "1h 5m") |
  | Lid closed will not sleep the Mac | a `lock` mark: accent when ours (engaged), secondary when another app set it (external) |
  | Lid-closed mode blocked or unavailable | a `triangle-alert` mark in the warning tone |

  Its tooltip (also its accessibility label) states the mode, a display kept on, the lid state with the block reason,
  and that a click opens the menu; a click runs `herdr-caffeinate.menu`. The palette lists that mod's commands with
  Herdr's: menu, toggle, On, Agent, Off, 15/60/120-minute timers (the herdr-caffeinate plan's D1 presets), cancel while
  a timer runs, display and lid-closed toggles, install while the lid-closed helper is missing or incomplete, uninstall
  while any part of it is installed. Without the mod: no chip, no host window, no palette entries and no log lines; the
  rest of the bar is unchanged.

**D4. herdr-relay.** Relay devices get read-only lazuli: Home, Inbox, To-do and Routines from snapshots the Mac writes
under `data/lazuli/`, the call tree, spend, and Markdown preview of file tabs already open. Actions (`gh`, `omp`, `sh`,
saving, opening tabs) are refused on devices, because a herdr-relay profile cannot enable them (herdr-relay
`docs/PROFILES.md` §1, §6; `docs/POLICY.md` §2.4). A policy profile for the `lazuli` folder ships in `relay/`, and the
README documents installing it. Extending herdr-relay itself is a separate, later project. The Assistant is desktop only
(E12).

**D5. Delivery.**
- Work on branch `redesign/no-cockpit`. Every commit is confirmed with the owner first.
- After acceptance testing passes, back up the installed `lstack-herdr`, `lstack-herdr-cockpit`, layout and key
  section, then replace them, with a confirmation right before replacing.
- Rename the GitHub repository to `herdr-lazuli` (and the local folder) right before deployment, after confirmation.

**D6. Verification.**
- Pure logic under `node:test`: gh result mapping, routine scheduling, drafts, path handling, migration, i18n key
  completeness (every key exists in both languages).
- `herdr-app check` on the mod, then scenario checks in a live Herdr window with screenshots as evidence.
- herdr-relay with the shipped profile: the base screens render.

**D7. Notices.** cockpit notices are removed with the cockpit code. Notices stay or are added for anything reused or
shipped: the folder tree ported from Herdr's `files` mod (Apache-2.0), the machine stats scripts copied from
herdr-powertools with its NOTICE (Apache-2.0, G3), Lucide icons (ISC), `marked` (MIT), Pretendard (SIL OFL 1.1, license
file beside the fonts).

## E. Assistant screen

An agentic chat with [Hermes Agent](https://hermes-agent.nousresearch.com) in one folder, tested with Hermes Agent
0.17.0. Structure: ARCHITECTURE §13; contracts: CONTRACTS "Assistant".

**E1. Place.** A center screen "비서 / Assistant" beside Home, Inbox, To-do and Routines: ⌥⌘4, a sidebar item pinned
by default, a palette row and `lazuli.go:assistant`. No Herdr layout file of its own and no binding to a Herdr space.
Three columns: chats grouped by Hermes profile; the chat; a side column with session info above the folder's files.

**E2. Folder.** One assistant folder on this Mac, in lazuli's settings (`assistant.folder`). Unset, the screen opens
with a folder picker; gone from disk, it shows the folder-missing state with the picker and Retry. Changing the folder
while a turn runs asks first, then cancels the turn and restarts the bridges there; with no turn running it switches
at once and lists the new folder's chats. The macOS picker reports `/tmp/x` as `/private/tmp/x` (a firmlink); such a
folder is kept in its short form when both name the same folder, and a chat counts as the folder's when its cwd is
either form (paths are compared after resolving symlinks and firmlinks).

**E3. Agent.** Hermes only, behind an adapter registry. Nod (n8n-io/nod) is "Planned": disabled in the new-chat picker
and as a disabled "Nod · Planned" group at the bottom of the list. A chat stays with the profile it was made in.
lazuli never edits `~/.hermes` (approval mode, default model, profiles); a model change stays with its session.

**E4. Transport and lifetime.** ACP through a Node bridge lazuli ships, one per profile: started with `hc run --bg` in
the folder, it runs `hermes -p <profile> acp` and serves line JSON on 127.0.0.1 to clients holding the token from its
0600 discovery file. A bridge starts when the screen opens; it keeps running while Herdr runs, also behind other
screens and across mod reloads; it exits after 30 minutes idle with no running turn and no open approval, and with
Herdr.

**E5. List.** `default` is always shown and first; another profile only when it has chats in the folder; every profile
can be picked for a new chat. A group header shows the name, the chat and running counts, the bridge dot, "+" and a
collapse control. Only Hermes ACP sessions whose cwd is the folder appear: no terminal agents, messaging gateways,
Hermes Desktop or other folders. A row opens the chat or forks it; titles are Hermes's. Archive, delete and rename are
Planned. The selected chat and the collapsed groups survive a restart. Source: each profile's `state.db`, read-only
(a private schema), with ACP `session/list` as the fallback.

**E6. Chat.** Replies stream as Markdown; thinking is collapsed; tool calls are cards collapsed to kind, title, status
and duration that open to input, changes as a diff, and output; a plan shows as a strip above the composer; Stop ends
the turn. Diffs show only in a live conversation: Hermes's history replay carries none. Agent errors are notices, a
lost bridge or crashed agent a banner with Retry.

**E7. Approvals.** A card in the chat with Allow once, Allow always and Deny as buttons, chosen by Hermes's option ids
(Hermes marks "allow for this session" with the kind `allow_always`), and Hermes's other options under More. An edit
approval shows the two options Hermes sends with the diff. The time left counts down from 60 s after the card
arrives (Hermes waits 60 s and sends no deadline). A card is answered once: a late answer to an expired card, or to
one the turn's end closed (cancelled), is refused with a "too late" notice; a card Hermes gives up at its own 60 s
(within 2 s of the deadline) reads as expired.

**E8. Composer.** Enter sends, ⇧Enter is a new line, @ lists the folder's files (images excluded) and attaches the pick,
/ lists the commands Hermes advertises without `/steer` and `/queue`. While a turn runs, Enter steers it (Hermes's
`/steer`) and ⌥Enter or ⌘Enter adds a chip that lazuli holds and sends as a plain prompt when the turn ends (⌘Enter
because the Korean input source takes ⌥Enter; owner, 2026-11-23); chips are removable, and Stop pauses them until
resumed. With an input method composing (Korean), Enter sends the whole text, the last syllable included. A typed
`/queue x` makes a chip, `/model x` changes the model. Image attachments are Planned.

**E9. Model and mode.** The chat header shows the session's model and changes it for that session, not while a turn
runs; new chats take Hermes's own default. The info panel shows the mode read-only; Hermes's auto-allow modes are
Planned.

**E10. Side column.** The Files tree fixed to the folder, whatever pane has focus: a click opens the file in the work
view of the active space, Attach adds a file to the composer. Session info: model, mode, context used of its size,
last-turn tokens, and from Hermes's database the totals with API calls and the cost with its status ("unknown" when
absent).

**E11. Notifications.** An approval request, a finished turn and a failed turn raise a lazuli notification unless the
Assistant shows that chat in the active window; a click shows the screen with that chat selected.

**E12. Gates.** Hermes missing, or `hermes acp --check` failing: the reason, the install and setup commands, where
lazuli looked, and Retry. On herdr-relay devices the screen shows a desktop-only notice, and no snapshot holds
Assistant data.

**E13. Testing.** A setting the README leaves out, `assistant.debugAgent` (an argv), replaces the Hermes command with a
fake ACP agent, so only the scenarios that need real answers run Hermes; those cost tokens and run only with the
owner's approval.

## F. Sheet frame and space marks

Owner request, 2026-12-04: bring Herdr 0.1.19's new tab layout into lazuli, and let every space carry a color and an
icon instead of its name alone. Reference: Herdr's `main` layout and its `sheet-tabs`, `sheet-pane` and `sheet-side`
mods (0.1.20, Apache-2.0); `H/update-notes-cache.md` 0.1.19.

**F1. Tab row.** lazuli draws its own tab row (`views/tabs.js`, props `{view: "tabs", inset}`), ported from
`sheet-tabs`. Embedding `sheet-tabs` was rejected: it resizes the sidebar and toggles a `sheet-left-margin` node on every
render, closes the panel with `layout.hide` (which moves lazuli's center stack), keeps panel memory per layout in its own
localStorage, opens Herdr's `menu` for tabs, writes English text only, and is replaced whenever Herdr updates. The row has
no Files/Changes buttons (the activity rail and ⌘2/⌘3 do that; owner decision 2026-12-04) and no window buttons.

**F2. Sheet.** The `work` row is the sheet: `background: "background"`, `corners {radii: [10, 10, 10, 10], outside:
"canvas"}` and a 1 px `border` divider before the panel. Herdr turns the corner cut off silently when the node or a
descendant has a radius, a visible border or a shadow, so `agent` and `panel` lose their card keys and `changes` is
embedded `bare`. Panes follow Herdr's `main` frame: gap 1, borders in the background color, an accent focus ring that a
lone pane does not get, a 0.15 veil on panes without focus, and a 32 px header with `program_background: true`. The top
bar is 46 px, level with the brand row.

**F3. Joined tab.** While the center shows the work view, the active tab is one surface with the sheet: two concave feet
join it, and when the selected tab's zoomed pane, or its only pane, runs a program that paints a solid background
(`program_background`), the tab, the pane header and the terminal take that color with black or white ink, whichever
reads better (`core/ink.js`). On Home, Inbox, To-do, Routines and Assistant no tab is joined; clicking a tab selects it
and shows the work view, leaving the single-agent view for the tab view when that tab has no agent.

**F4. Panel per space.** The side panel each space last showed is restored on a space switch (`lazuli.panels`,
`core/panel-memory.js` ported from `sheet-tabs`, `sys/panel-memory.js`). Restoring or closing it never moves the
center stack. An explicit open in the same moment as the switch wins over the restore (a call-tree toast opening the
tree on another space's agent). Entries of gone spaces are dropped with F5's machine rule. The activity rail no longer
writes Herdr's `workspace.panels`, and lazuli removes the entries earlier versions left there (Review, the call tree),
keeping Files and Changes, so Herdr's own layout never restores a panel it does not have.

**F5. Space marks.** Every space shows a mark: a rounded tile in the space's color carrying, in this order, the icon
chosen for it, the emoji its name starts with, or its first letter.
- Color: Herdr's own `shared("space.colors")` (`{[spaceId]: "ansi1".."ansi6" | "#rrggbb"}`), so switching between
  lazuli and Herdr's layout keeps every space's color. A new space gets the least used of the six colors, in Herdr's
  order; the home space (`~`) gets none. Tiles fill with Herdr's strong color per hue, the same in light and dark, with
  white ink (custom hex colors get near-black ink when light). lazuli writes only the six tokens and leaves other values
  as they are.
- Icon: `shared("lazuli.space.icons")` (`{[spaceId]: iconName}`), one of 36 Lucide icons (`SPACE_ICONS`); none by
  default.
- Entries of a space that is gone are removed only once its machine's layout has loaded, so a machine that is away keeps
  its spaces' marks.
- Picker: "Color and icon…" in a space's menu (at the pointer) or the palette command `lazuli.space-mark` (a dialog for
  the active space). Six swatches, a 6×6 icon grid and "No icon"; a choice applies at once and the picker stays open.
  Arrows move, Tab switches between colors and icons, Enter or Space picks, Esc closes.
- The mark shows in the sidebar's space tree, the folded rail, the palette's space rows and the picker. The status bar,
  the bell, Recap and Home still name spaces in text.

**F6. Verification.** Unit tests pin the pure parts (`tests/ink`, `tab-label`, `space-mark`, `panel-memory`) and the
layout rules the corner cut needs (`tests/layout.test.mjs`). The corner cut, the program-colored ink and the veil show
only in a live window: the owner approved installing into the live app home after the automated checks, with the old
install backed up (2026-12-04; docs/TESTING.md, section R).

## G. Agent Sidebar, Machine Stats, Agent Usage and lazuli-office

Owner request, 2026-12-21: bring herdr-powertools' agent list, machine stats and agent usage (commit `2b4ec19`,
Apache-2.0) into lazuli in its own design, and give the separate pixel-office mod lazuli-office what it needs.
Contracts: CONTRACTS "Agent Sidebar, Machine Stats, Agent Usage and lazuli-office".

**G1. Agent Sidebar.** The sidebar's spaces header is a Spaces / Agents toggle; the palette command "Agents: Sort"
switches it too, and the choice is kept (`lazuli.agents.sort`). Spaces is the tree as before. Agents is one list in
four sections, Needs you, Done, Working and Idle, each with its count and foldable by a click on its header:
- Needs you holds blocked agents and agents whose PR needs a fix, the longest wait first; the other sections show the
  newest change first; inside a section an agent not looked at since it changed comes before the others.
- A snoozed agent goes to Idle until its snooze ends.
- No unread marker (owner decision 4b): "looked at" is when the agent was last in front while the window was active
  (`lazuli.seen`, also kept with Spaces). An agent not looked at in Needs you or Done is drawn in full ink.
- A row is the tree's agent row plus its space's mark and name, how long it has been in its state, and an alarm clock
  while snoozed. ⌘J and Herdr's own agent order follow the order the sidebar shows, whichever view.

**G2. Tasks and context.** Under an agent's row, in both views, the agent's task list read from its session file:
OMP's todo tool, Claude Code's TodoWrite and Tasks, Codex's `update_plan`.
- The agent in front and agents that need you show up to 8 lines around the current task ("3 earlier", "2 more"); a
  working agent shows its current task; every other one a `done/total` count that unfolds the list.
- A task still "in progress" in the log of an agent that stopped is drawn stopped; one of a blocked agent, blocked.
- Context %: the terminal label `agent.context` when a statusline sets it, else used tokens over the model's context
  window from the session file (OMP, Claude Code, Codex, agy); warning from 80 %, error from 95 %. A model with no
  known window shows none.
- Task lists can be turned off (Settings › Agent sidebar); the order and context % stay.

**G3. Machine Stats.** Under each machine's header in the tree, a row with CPU, GPU (when the machine reports one), RAM
and disk: a Lucide icon, the figure in D2Coding and a 2 px bar, warning from 70 % and error from 85 % (the disk from
85 % and 95 %). Power and temperature go on the header line when known: on macOS only with
[macmon](https://github.com/vladkens/macmon) installed. A click opens a card with the details (CPU name, per-core load
and clock, GPU, memory and swap, each disk, uptime, the read's age).
- The figures come from a shell script copied from herdr-powertools (macOS and Linux; Windows is not read, owner
  decision 5a), run every 10, 30 or 60 seconds while the window shows and the sidebar shows. While the window is not
  the active one (Herdr reports that also when it is worked in from another macOS Space or display), each machine is
  read at most once a minute (or each interval, when that is longer); a hidden window reads nothing.
- Other machines are read only with Settings › Machine stats › "Read the other machines too" (off by default): the
  same read-only script runs on each connected machine whose layout is ready.
- A failed read keeps the last figures, dimmed, and waits longer each time (up to 5 minutes); a machine with no good
  read for 3 minutes loses its row.

**G4. Agent Usage screen.** A center view, Usage (⌥⌘5, the palette row "Agent usage", Home's spend, the status bar
chip, and a sidebar pin when the person pins it; not pinned by default):
- Spend: Today | This week, in USD and tokens, the week's days as bars with the running total, then the week by tool
  and by model; unpriced tokens are marked and named; tools turned off are named as not read.
- Limits: a card per tool with a bar per window (5 hours, week, month) showing the used share, the projection to the
  reset and the even-pace mark; the forecast in words (on pace, tight from a projected 85 %, runs out at a time, used
  up), the reset time and the plan; a reading over 30 minutes old is dimmed; a pace chart for the most urgent window.
- Data from local files only (A4). With no limits the screen lists the local sources it looked at and whether each
  was found; it never asks to sign in.
- Agent Usage can be turned off, and each tool's files left unread (Settings › Agent usage); off, the screen says so
  with a button to the settings.

**G5. Status bar chip and Home.** The status bar shows the single most urgent limit of the tools turned on: the tool's
mark, the window when there is room, the used percent in the forecast's color, dimmed when old; a click opens Usage.
Home's spend adds agy and a row with each tool's most urgent limit; the spend heading and the limits open Usage. No
view has a timer of its own: the limits are read 10 s after start and every 5 minutes, and opening Usage reads again
what is over a minute old.

**G6. lazuli-office.** The pixel office is a separate mod in its own repository (herdr-lazuli-office, owner decision
2c). It adds an "Office" tab to the side panel through Panel extensions (icon `armchair`, ⌘6) and its badge. lazuli
publishes `lazuli.vitals` (each agent's context %, model and effort) and `lazuli.limits` (the limits), and shows the
role the office gives a pane as one badge in that pane's header. Neither mod imports the other's files; without the
office nothing in lazuli changes.

**G7. Settings.** Three sections, on by default except reading other machines: Agent sidebar (task lists), Machine
stats (on; read every 10, 30 or 60 s; other machines off), Agent usage (on; sources OMP, Claude Code, Codex, agy).

**G8. Verification.** Unit tests pin the pure parts and the scanner end to end on temporary folders
(`tests/attention`, `agent-tasks`, `machine-stats`, `limits`, `vitals`, `spend-agy`, `scan-tasks`, `scan-vitals`,
`scan-limits`, `stats-service`). The views are checked in the live window (`docs/TESTING.md`, section S).

## Open items

- Development preview: `~/.config/herdr-app/mods/lazuli` is a symlink to this repository's `mods/lazuli` (owner approved
  2026-11-19); remove it before deployment replaces it with the real install.
- `terminal-notifier` on macOS 27 (A8): verify early; fallback is defined.
- Kitty graphics and SGR mouse in a Herdr terminal pane inside a mod tab (B7): verify early with a spike.
