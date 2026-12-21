// The made-up scenario both pictures show; only its words change with the language (catalog keys). Nothing here
// comes from a real machine: the projects, branches, PR numbers and paths are invented.
//
// tidewater is a small sync product: a Rust sync engine, a web app and an Android module in one repository. Claude
// Code works on the offline outbox in the focused pane, Codex waits for an answer on the retry tests, OMP has a
// review ready to merge in orbit-api, and a remote machine runs an ingest job.

export const SCENE = {
  /** Sidebar places: what waits in each pinned app (views/sidebar.js badgeOf). */
  places: {
    selected: "work",
    inbox: { count: 4, tone: "wait" },
    todo: { count: 3, tone: "default" },
    assistant: { dot: "working" },
  },

  /** The space tree (views/shell/spaces.js): machines, spaces, their tabs. A space's `color` is what Herdr's shared
   *  `space.colors` holds for it (new spaces take the six colors in Herdr's order) and `icon` what lazuli's
   *  `lazuli.space.icons` holds; core/space-mark.js turns them into the tile: the icon, else the emoji the name starts
   *  with, else the first letter. `detail` is what a tab row shows on the right: a duration, "needs you", "preview" or
   *  a PR. */
  machines: [
    {
      name: null,
      spaces: [
        {
          name: "tidewater",
          branch: "feat/offline-sync",
          color: "ansi6",
          icon: "cloud",
          tabs: [
            {
              status: "working",
              mark: "claude",
              title: "overview.tab.outbox",
              detail: { minutes: 12 },
              current: true,
              // Terminals the agent started (`hc run`): the call tree's two running sub-agents.
              subs: [{ name: "cargo-test", status: "working" }, { name: "web-typecheck", status: "working" }],
            },
            { status: "blocked", mark: "codex", title: "overview.tab.retryTests", detail: "needs" },
            { status: "idle", file: "ARCHITECTURE.md", detail: "preview" },
            { status: "idle", mark: "terminal", name: "cargo watch" },
          ],
        },
        {
          name: "orbit-api",
          branch: "main",
          color: "ansi3",
          icon: "rocket",
          tabs: [
            { status: "done", mark: "omp", title: "overview.tab.rateLimit", detail: { pr: 128 } },
            { status: "idle", mark: "terminal", name: "2" },
          ],
        },
        {
          name: "📝 fieldnotes",
          branch: "docs/search",
          color: "ansi4",
          tabs: [
            { status: "working", mark: "codex", title: "overview.tab.searchIndex", detail: { minutes: 4 } },
            { status: "idle", mark: "claude", title: "overview.tab.changelog" },
          ],
        },
        { name: "paperplane", branch: "release/2.4", color: "ansi5", folded: true, status: "done" },
      ],
    },
    { name: "buildbox", spaces: [{ name: "ingest", branch: "main", color: "ansi2", tabs: [{ status: "working", mark: "omp", title: "overview.tab.backfill", detail: { minutes: 41 } }] }] },
  ],

  /** The tab row (views/tabs.js): the focused space's tabs, the active one joined to the sheet, each with its state;
   *  then `+`. */
  tabs: [
    { mark: "claude", title: "overview.tab.outbox", active: true, status: "working" },
    { mark: "codex", title: "overview.tab.retryTests", status: "blocked" },
    { file: "ARCHITECTURE.md", preview: true },
    { mark: "terminal", name: "cargo watch" },
  ],
  bell: 1,

  /** The focused pane (views/pane-head.js) and its terminal: Claude Code's transcript, scrolled to its end, so the
   *  input box sits at the bottom and the earliest lines leave the top. */
  pane: { mark: "claude", program: "Claude Code", title: "overview.tab.outbox", cwd: "~/code/tidewater", branch: "feat/offline-sync", status: "working" },
  transcript: [
    { kind: "tool", name: "Bash", arg: "pnpm --filter web typecheck", out: ["Done, no errors"] },
    { kind: "say", text: "overview.term.earlier" },
    { kind: "user", text: "overview.term.prompt" },
    { kind: "say", text: "overview.term.intro" },
    { kind: "tool", name: "Read", arg: "crates/sync-engine/src/outbox.rs", out: ["Read 182 lines"] },
    { kind: "tool", name: "Search", arg: 'pattern: "fn drain", path: "crates"', out: ["Found 2 files"] },
    { kind: "say", text: "overview.term.finding" },
    {
      kind: "tool",
      name: "Update",
      arg: "crates/sync-engine/src/outbox.rs",
      out: ["Updated crates/sync-engine/src/outbox.rs with 3 additions and 1 removal"],
      diff: [
        [88, " ", "    let mut attempt = 0;"],
        [89, " ", "    while let Some(write) = self.queue.front() {"],
        [90, "-", "        sleep(Duration::from_millis(500)).await;"],
        [90, "+", "        let wait = backoff::delay(attempt, &mut self.rng);"],
        [91, "+", "        sleep(wait).await;"],
        [92, "+", "        attempt += 1;"],
      ],
    },
    {
      kind: "tool",
      name: "Bash",
      arg: "cargo test -p sync-engine",
      out: [
        "running 4 tests",
        "test backoff::caps_at_thirty_seconds ... ok",
        "test backoff::grows_with_each_attempt ... ok",
        "test backoff::jitter_stays_in_range ... ok",
        "test outbox::drains_in_order_after_reconnect ... ok",
        "test result: ok. 4 passed; 0 failed; finished in 0.21s",
      ],
    },
    { kind: "todos", items: [["done", "overview.term.todo.backoff"], ["done", "overview.term.todo.tests"], ["now", "overview.term.todo.badge"]] },
    { kind: "spinner", text: "overview.term.spinner", meta: "(2m 14s · ↓ 3.1k tokens · esc to interrupt)" },
  ],

  /** The Files panel (views/files-tree.js) on the focused space's folder. Folders list `markers` (what
   *  core/file-icons.js folderIcon reads); `open` folders show their `children`. */
  files: {
    root: { name: "tidewater", markers: [".git", "package.json"], branch: "feat/offline-sync" },
    entries: [
      { name: ".github", dir: true },
      { name: "android", dir: true, markers: ["build.gradle.kts"] },
      {
        name: "apps",
        dir: true,
        open: true,
        children: [
          {
            name: "web",
            dir: true,
            open: true,
            markers: ["package.json"],
            children: [
              { name: "public", dir: true },
              { name: "src", dir: true, open: true, children: [{ name: "App.tsx" }, { name: "SyncBadge.test.tsx" }, { name: "SyncBadge.tsx" }, { name: "messages.json" }] },
              { name: "package.json" },
              { name: "vite.config.ts" },
            ],
          },
        ],
      },
      {
        name: "crates",
        dir: true,
        open: true,
        children: [
          {
            name: "sync-engine",
            dir: true,
            open: true,
            markers: ["Cargo.toml"],
            children: [
              { name: "migrations", dir: true },
              { name: "src", dir: true, open: true, children: [{ name: "backoff.rs" }, { name: "lib.rs" }, { name: "outbox.rs" }] },
              { name: "tests", dir: true },
              { name: "Cargo.toml" },
            ],
          },
        ],
      },
      { name: "docs", dir: true },
      { name: "scripts", dir: true },
      { name: ".env.example" },
      { name: ".gitignore" },
      { name: "ARCHITECTURE.md" },
      { name: "LICENSE" },
      { name: "README.md" },
      { name: "package.json" },
      { name: "pnpm-lock.yaml" },
    ],
    marks: {
      "android/build.gradle.kts": "M",
      "apps/web/src/App.tsx": "M",
      "apps/web/src/SyncBadge.test.tsx": "U",
      "apps/web/src/SyncBadge.tsx": "U",
      "crates/sync-engine/Cargo.toml": "M",
      "crates/sync-engine/src/backoff.rs": "A",
      "crates/sync-engine/src/outbox.rs": "M",
    },
    selected: "crates/sync-engine/src/outbox.rs",
    previews: ["ARCHITECTURE.md"],
  },

  /** The activity rail: Files open; two sub-agents running in the call tree. */
  rail: { open: "files", badges: { tree: { count: 2, tone: "working" } } },

  /** The status bar (views/status.js): agents by stage, the focused agent with its PR and CI, the queue, the
   *  herdr-relay chip (on) and the herdr-caffeinate chip (awake while agents work, lid engaged). */
  status: {
    stages: { needs: 1, working: 3, ready: 1, done: 2 },
    agent: { mark: "claude", program: "Claude Code", space: "tidewater", pr: 212, ci: "running" },
    queued: 2,
  },
};
