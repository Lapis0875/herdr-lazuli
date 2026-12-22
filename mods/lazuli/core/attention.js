// Attention ordering for the fleet (CONTRACTS attention.js): sections, seen state, ranking, and marking seen. Pure.
// Ordering idea from herdr-powertools `mark-agents-unread` attention.js (2b4ec19, Apache-2.0), rewritten without its
// unread marker: lazuli uses `lazuli.seen`, snooze and stage.

/** Attention sections, in display order: Needs you, Done, Working, Idle. */
export const SECTIONS = Object.freeze(["needs", "done", "working", "idle"]);

const SECTION_INDEX = new Map(SECTIONS.map((s, i) => [s, i]));

function isObject(x) {
  return x !== null && typeof x === "object";
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/** Section of one row. First matching rule wins: active snooze -> idle; blocked or stage needs -> needs;
 *  working or stage working -> working; done or stage ready -> done; else idle. */
export function sectionOf(row, o = {}) {
  if (!isObject(row)) return "idle";
  const opts = isObject(o) ? o : {};
  const now = Number.isFinite(opts.now) ? opts.now : 0;

  if (isObject(opts.snooze) && typeof row.address === "string" && hasOwn(opts.snooze, row.address)) {
    const until = opts.snooze[row.address];
    if (Number.isFinite(until) && until > now) return "idle";
  }
  if (Number.isFinite(row.snoozedUntil) && row.snoozedUntil > now) return "idle";

  if (row.status === "blocked" || row.stage === "needs") return "needs";
  if (row.status === "working" || row.stage === "working") return "working";
  if (row.status === "done" || row.stage === "ready") return "done";
  return "idle";
}

/** Whether `row` was seen at or after its last state change (`row.since`). */
export function isSeen(row, seen) {
  if (!isObject(row) || typeof row.address !== "string" || row.address.length === 0 || !isObject(seen)) {
    return false;
  }
  if (!hasOwn(seen, row.address)) return false;
  const at = seen[row.address];
  if (!Number.isFinite(at)) return false;
  if (Number.isFinite(row.since)) return at >= row.since;
  return true;
}

/** Deduplicate rows by non-empty string `address`, attach `{section, seen}`, and sort by section, unseen before
 *  seen, finite `since` first (ascending for "needs", descending otherwise), then original input order. */
export function rank(rows, o = {}) {
  if (!Array.isArray(rows)) return [];
  const opts = isObject(o) ? o : {};
  const sectionOpts = { snooze: opts.snooze, now: opts.now };
  const addresses = new Set();
  const entries = [];

  for (const row of rows) {
    if (!isObject(row) || typeof row.address !== "string" || row.address.length === 0) continue;
    if (addresses.has(row.address)) continue;
    addresses.add(row.address);

    const section = sectionOf(row, sectionOpts);
    const seen = isSeen(row, opts.seen);
    entries.push({
      item: { ...row, section, seen },
      sectionIdx: SECTION_INDEX.get(section),
      seen,
      hasSince: Number.isFinite(row.since),
      since: row.since,
      index: entries.length,
    });
  }

  entries.sort((a, b) => {
    if (a.sectionIdx !== b.sectionIdx) return a.sectionIdx - b.sectionIdx;
    if (a.seen !== b.seen) return a.seen ? 1 : -1;
    if (a.hasSince !== b.hasSince) return a.hasSince ? -1 : 1;
    if (a.hasSince && a.since !== b.since) {
      return a.item.section === "needs" ? a.since - b.since : b.since - a.since;
    }
    return a.index - b.index;
  });

  return entries.map((e) => e.item);
}

/** Return an updated copy of `seen` pruned to finite values (and `live` addresses when `live` is an array) with
 *  `row.address` marked at `now` if unseen; returns null when the result matches `seen` exactly. */
export function markSeen(seen, row, now, live = null) {
  const orig = isObject(seen) ? seen : {};
  const liveSet = Array.isArray(live) ? new Set(live) : null;
  const next = {};

  for (const key of Object.keys(orig)) {
    const val = orig[key];
    if (!Number.isFinite(val)) continue;
    if (liveSet && !liveSet.has(key)) continue;
    next[key] = val;
  }

  if (
    isObject(row) &&
    typeof row.address === "string" &&
    row.address.length > 0 &&
    !isSeen(row, seen) &&
    Number.isFinite(now)
  ) {
    next[row.address] = now;
  }

  const origKeys = Object.keys(orig);
  const nextKeys = Object.keys(next);
  if (origKeys.length === nextKeys.length) {
    let same = true;
    for (const key of nextKeys) {
      if (!hasOwn(orig, key) || orig[key] !== next[key]) {
        same = false;
        break;
      }
    }
    if (same) return null;
  }

  return next;
}
