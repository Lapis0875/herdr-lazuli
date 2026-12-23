// Agent subscription quota limits from session logs, statusline caches, quota files and labels
// (CONTRACTS "Agent Sidebar, Machine Stats, Agent Usage and lazuli-office"). Pure.

import { percentOf } from "./vitals.js";

export const TOOLS = Object.freeze(["claude", "codex", "agy", "omp"]);
export const WINDOWS = Object.freeze({ "5h": 18000000, week: 604800000, month: 2592000000 });
export const STALE_MS = 1800000;
export const TIGHT_AT = 85;

const WINDOW_ORDER = ["5h", "week", "month"];
const MIN_SPAN = { "5h": 0.2, week: 1 / 7, month: 1 / 30 };
const LEVEL_RANK = { ok: 0, tight: 1, over: 2, dry: 3 };
const PROVIDER_RE = /^[a-z][a-z0-9-]{0,23}$/;
const ACCOUNT_RE = /^[a-z0-9][a-z0-9-]{0,23}$/;
const PROVIDER_TOOL = {
  anthropic: "claude",
  claude: "claude",
  openai: "codex",
  codex: "codex",
  google: "agy",
  gemini: "agy",
  agy: "agy",
  antigravity: "agy",
};

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isFiniteNum = (v) => typeof v === "number" && Number.isFinite(v);

function ms(x) {
  if (isFiniteNum(x)) return x;
  if (typeof x === "string") {
    const t = Date.parse(x);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

/** Extracts account-level 5h/week rate limits from a Codex rollout `token_count` event; `[]` otherwise. */
export function codexLimits(record) {
  if (!isObj(record) || record.type !== "event_msg") return [];
  const payload = record.payload;
  if (!isObj(payload) || payload.type !== "token_count" || !isObj(payload.rate_limits)) return [];
  const rl = payload.rate_limits;
  if (rl.limit_id !== undefined && rl.limit_id !== null && rl.limit_id !== "codex") return [];
  if (rl.limit_name !== undefined && rl.limit_name !== null && rl.limit_name !== "") return [];
  if (typeof record.timestamp !== "string") return [];
  const at = Date.parse(record.timestamp);
  if (!Number.isFinite(at)) return [];
  const plan = typeof rl.plan_type === "string" ? rl.plan_type : null;
  const out = [];
  for (const slot of [rl.primary, rl.secondary]) {
    if (!isObj(slot)) continue;
    if (!isFiniteNum(slot.used_percent) || slot.used_percent < 0 || slot.used_percent > 100) continue;
    if (!isFiniteNum(slot.resets_at)) continue;
    const window = slot.window_minutes === 300 ? "5h" : slot.window_minutes === 10080 ? "week" : null;
    if (!window) continue;
    out.push({
      tool: "codex",
      window,
      usedPct: slot.used_percent,
      resetsAt: slot.resets_at * 1000,
      at,
      source: "codex-session",
      plan,
    });
  }
  return out;
}

/** Extracts Claude 5h and week limits from a parsed statusline `.usage-cache.json` and its mtime. */
export function claudeCacheLimits(cache, at) {
  if (!isObj(cache)) return [];
  const out = [];
  if (typeof cache.fiveHour === "number") {
    const p = cache.fiveHour;
    if (p >= 0 && p <= 100) {
      out.push({
        tool: "claude",
        window: "5h",
        usedPct: p,
        resetsAt: ms(cache.fiveHourResets),
        at,
        source: "claude-statusline",
        plan: null,
      });
    }
  }
  if (typeof cache.sevenDay === "number") {
    const resetsAt = ms(cache.sevenDayResets);
    const w = isObj(cache.week) ? cache.week : null;
    const same = w !== null && ms(w.resets) === resetsAt;
    let p;
    if (same && typeof w.peak === "number" && isObj(w.seen)) {
      p = w.peak;
    } else {
      p = cache.sevenDay;
      if (same && typeof w.peak === "number" && w.peak > p) p = w.peak;
      if (same && Array.isArray(w.samples)) {
        for (const s of w.samples) {
          if (Array.isArray(s) && isFiniteNum(s[1]) && s[1] > p) p = s[1];
        }
      }
    }
    if (p >= 0 && p <= 100) {
      out.push({
        tool: "claude",
        window: "week",
        usedPct: p,
        resetsAt,
        at,
        source: "claude-statusline",
        plan: null,
      });
    }
  }
  return out;
}

function checkQuotaWindow(obj, at, hours) {
  if (!isObj(obj)) return null;
  if (!isFiniteNum(obj.pct) || obj.pct < 0 || obj.pct > 100) return null;
  if (!Number.isSafeInteger(obj.resets)) return null;
  const maxResets = at + (hours * 60 + 5) * 60000;
  if (obj.resets <= at || obj.resets > maxResets) return null;
  return { pct: obj.pct, resets: obj.resets };
}

/** Validates a parsed v1 `herdr-usage` quota observation file and returns its 5h/week limits; `[]` on failure. */
export function quotaFileLimits(file, now) {
  if (!isObj(file) || file.v !== 1) return [];
  if (typeof file.provider !== "string" || !PROVIDER_RE.test(file.provider)) return [];
  if (typeof file.source !== "string" || !PROVIDER_RE.test(file.source)) return [];
  if (file.account !== undefined && (typeof file.account !== "string" || !ACCOUNT_RE.test(file.account))) return [];
  if (!Number.isSafeInteger(file.at) || file.at < 1e12 || !isFiniteNum(now) || file.at > now) return [];
  const tool = own(PROVIDER_TOOL, file.provider) ? PROVIDER_TOOL[file.provider] : null;
  if (!tool) return [];

  let fiveHour = null;
  if (file.fiveHour !== undefined) {
    fiveHour = checkQuotaWindow(file.fiveHour, file.at, 5);
    if (!fiveHour) return [];
  }
  let week = null;
  if (file.week !== undefined) {
    week = checkQuotaWindow(file.week, file.at, 168);
    if (!week) return [];
  }

  const out = [];
  if (fiveHour) {
    out.push({
      tool,
      window: "5h",
      usedPct: fiveHour.pct,
      resetsAt: fiveHour.resets,
      at: file.at,
      source: "quota-file",
      plan: null,
    });
  }
  if (week) {
    out.push({
      tool,
      window: "week",
      usedPct: week.pct,
      resetsAt: week.resets,
      at: file.at,
      source: "quota-file",
      plan: null,
    });
  }
  return out;
}

/** Reads a 5h limit from terminal labels (`agent.quota`, then `<tool>.quota`, as percent remaining); null if absent. */
export function labelLimit(labels, tool, at) {
  if (!TOOLS.includes(tool) || !isObj(labels)) return null;
  for (const k of ["agent.quota", `${tool}.quota`]) {
    if (!own(labels, k)) continue;
    const q = percentOf(labels[k]);
    if (q !== null) {
      return { tool, window: "5h", usedPct: 100 - q, resetsAt: null, at, source: "label", plan: null };
    }
  }
  return null;
}

function cleanEntry(item) {
  if (!isObj(item)) return null;
  if (!TOOLS.includes(item.tool)) return null;
  if (typeof item.window !== "string" || !own(WINDOWS, item.window)) return null;
  if (!isFiniteNum(item.usedPct) || !isFiniteNum(item.at)) return null;
  const clamped = Math.min(100, Math.max(0, item.usedPct));
  return {
    tool: item.tool,
    window: item.window,
    usedPct: clamped === 0 ? 0 : clamped,
    resetsAt: isFiniteNum(item.resetsAt) ? item.resetsAt : null,
    at: item.at,
    source: typeof item.source === "string" ? item.source : "label",
    plan: typeof item.plan === "string" ? item.plan : null,
  };
}

function rankTuple(entry, now) {
  return [entry.resetsAt !== null && now - entry.at < STALE_MS ? 1 : 0, entry.at, entry.usedPct];
}

function tupleGt(a, b) {
  if (a[0] !== b[0]) return a[0] > b[0];
  if (a[1] !== b[1]) return a[1] > b[1];
  return a[2] > b[2];
}

/** Filters, resets expired windows, deduplicates per (tool, window) and sorts limits by tool then window order. */
export function normalize(list, now) {
  if (!Array.isArray(list)) return [];
  const best = new Map();
  for (const raw of list) {
    const entry = cleanEntry(raw);
    if (!entry) continue;
    if (entry.resetsAt !== null && entry.resetsAt <= now) {
      entry.usedPct = 0;
      entry.resetsAt = null;
    }
    const key = `${entry.tool}\0${entry.window}`;
    const t = rankTuple(entry, now);
    const cur = best.get(key);
    if (!cur || tupleGt(t, cur.t)) best.set(key, { entry, t });
  }
  return [...best.values()]
    .map((v) => v.entry)
    .sort((a, b) => TOOLS.indexOf(a.tool) - TOOLS.indexOf(b.tool) || WINDOW_ORDER.indexOf(a.window) - WINDOW_ORDER.indexOf(b.window));
}

/** Projects end-of-window usage, run-out time and urgency level for a limit with a future reset; null otherwise. */
export function forecast(limit, now) {
  if (!isObj(limit) || !isFiniteNum(now)) return null;
  if (typeof limit.window !== "string" || !own(WINDOWS, limit.window)) return null;
  if (!isFiniteNum(limit.usedPct) || !isFiniteNum(limit.resetsAt) || !(limit.resetsAt > now)) return null;
  const W = WINDOWS[limit.window];
  const start = limit.resetsAt - W;
  const elapsed = Math.min(W, Math.max(0, now - start));
  const span = Math.max(elapsed, MIN_SPAN[limit.window] * W);
  const projected = Math.round(((limit.usedPct * W) / span) * 10) / 10;
  let runsOutAt = null;
  if (limit.usedPct >= 100) {
    runsOutAt = now;
  } else if (limit.usedPct > 0) {
    const t = Math.round(now + ((100 - limit.usedPct) * span) / limit.usedPct);
    if (t < limit.resetsAt) runsOutAt = t;
  }
  const level = limit.usedPct >= 100 ? "dry" : runsOutAt !== null ? "over" : projected >= TIGHT_AT ? "tight" : "ok";
  return { projected: projected === 0 ? 0 : projected, runsOutAt, level };
}

/** Picks the single most urgent normalized limit per tool, in `TOOLS` order. */
export function urgent(list, now) {
  const norm = normalize(list, now);
  const out = [];
  for (const tool of TOOLS) {
    let best = null;
    for (const entry of norm) {
      if (entry.tool !== tool) continue;
      const f = forecast(entry, now);
      const rank = f ? LEVEL_RANK[f.level] : 0;
      const score = f ? f.projected : entry.usedPct;
      const wIdx = WINDOW_ORDER.indexOf(entry.window);
      if (
        !best ||
        rank > best.rank ||
        (rank === best.rank && score > best.score) ||
        (rank === best.rank && score === best.score && wIdx < best.wIdx)
      ) {
        best = { entry, rank, score, wIdx };
      }
    }
    if (best) out.push(best.entry);
  }
  return out;
}

/** True when a limit reading is at least `STALE_MS` old or has a non-finite timestamp. */
export function stale(limit, now) {
  if (!isObj(limit) || !isFiniteNum(limit.at) || !isFiniteNum(now)) return true;
  return !(now - limit.at < STALE_MS);
}

/** Builds a v1 publishable limits snapshot (normalized, stripped of `source` and `plan`). */
export function publishable(list, now) {
  return {
    v: 1,
    at: now,
    list: normalize(list, now).map(({ tool, window, usedPct, resetsAt, at }) => ({
      tool,
      window,
      usedPct,
      resetsAt,
      at,
    })),
  };
}

/** Validates a v1 limits snapshot, cleaning each entry via normalize rule 1 and tagging `stale`; null if invalid. */
export function parseLimits(value, now) {
  if (!isObj(value) || value.v !== 1 || !isFiniteNum(value.at) || !Array.isArray(value.list)) return null;
  const list = [];
  for (const raw of value.list) {
    const e = cleanEntry(raw);
    if (!e) continue;
    const { tool, window, usedPct, resetsAt, at } = e;
    list.push({ tool, window, usedPct, resetsAt, at, stale: stale(e, now) });
  }
  return { at: value.at, list };
}
