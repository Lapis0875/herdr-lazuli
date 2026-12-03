// Text the overview pictures show that lazuli's catalogs do not hold, English. Every UI string of lazuli itself comes
// from mods/lazuli/core/catalog/ (i18n.js reads it); here are only the made-up scenario's words (tab titles the
// agents chose, the coding agent's conversation) and Herdr's own tab bar, which Herdr draws in English in every
// language. build.py checks that catalog.ko.js has the same keys.

export default {
  "overview.herdr.files": "Files",
  "overview.herdr.changes": "Changes",

  "overview.tab.outbox": "Outbox backoff",
  "overview.tab.retryTests": "Retry policy tests",
  "overview.tab.rateLimit": "Rate limiter review",
  "overview.tab.searchIndex": "Search index tuning",
  "overview.tab.changelog": "Changelog draft",
  "overview.tab.backfill": "Backfill March events",

  "overview.term.prompt": "The outbox retries every queued write at once after a reconnect, and the server sees a spike. Add jittered backoff, and show the pending count in the sync badge.",
  "overview.term.earlier": "The sync URL now comes from SYNC_URL, and .env.example lists it with a comment.",
  "overview.term.intro": "I'll start with how the outbox drains today.",
  "overview.term.finding": "drain() waits a fixed 500 ms before each retry, so after a reconnect all 40 queued writes go out together. I'll move the delay into backoff.rs, add full jitter and cap it at 30 s.",
  "overview.term.todo.backoff": "Add jittered backoff to the outbox drain",
  "overview.term.todo.tests": "Cover the backoff with tests",
  "overview.term.todo.badge": "Show the pending count in SyncBadge",
  "overview.term.spinner": "Wiring the pending count into the badge…",
};
