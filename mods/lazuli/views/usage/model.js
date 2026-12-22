// What the Usage screen, Home's spend strip and the status bar chip draw, from the `STORE.scan` usage Report
// (core/spend.js `summarize`), the `STORE.limits` value (sys/limits.js) and the settings (CONTRACTS "Agent Sidebar,
// Machine Stats, Agent Usage and lazuli-office", "Views at contract level"). No herdr or gpui imports and `now` an
// argument, so Node tests can load it.

import { WINDOWS, TIGHT_AT, forecast, normalize, stale, urgent } from "../../core/limits.js";
import { USAGE_SOURCES } from "../../sys/state.js";

/** The Usage screen's ranges: the report holds today and the week holding today (Monday to Sunday). */
export const RANGES = Object.freeze(["today", "week"]);

/** Limit levels from calm to urgent (core/limits.js `forecast`). */
export const LEVELS = Object.freeze(["ok", "tight", "over", "dry"]);
const RANK = Object.freeze({ ok: 0, tight: 1, over: 2, dry: 3 });
const WINDOW_ORDER = Object.freeze(["5h", "week", "month"]);

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const list = (v) => (Array.isArray(v) ? v : []);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pad = (n) => String(n).padStart(2, "0");

/** Whether Agent Usage is on (`features.usage`; absent reads as on). */
export const usageOn = (settings) => settings?.features?.usage !== false;

/** Whether a tool's files are read (`usage.sources.<tool>`; absent reads as on). */
export const sourceOn = (settings, tool) => settings?.usage?.sources?.[tool] !== false;

/** The tools whose files are read, in `USAGE_SOURCES` order. */
export const toolsOn = (settings) => USAGE_SOURCES.filter((tool) => sourceOn(settings, tool));

/** The tools turned off, in `USAGE_SOURCES` order. */
export const toolsOff = (settings) => USAGE_SOURCES.filter((tool) => !sourceOn(settings, tool));

/** "YYYY-MM-DD" of the local day holding `now`, as the report's `days[].date`. */
export function dayText(now) {
  const d = new Date(now);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Limits.

/**
 * A normalized limit as drawn: `forecast` (or null), `level` (the forecast's, else from the used percent alone: 100
 * dry, from `TIGHT_AT` tight), `pace` (the share of the window gone, 0..1, the even-pace mark; null without a future
 * reset), `projected` (the forecast's, else the used percent) and `stale`.
 */
export function limitView(limit, now) {
  const f = forecast(limit, now);
  const used = clamp(num(limit.usedPct), 0, 100);
  const level = f ? f.level : used >= 100 ? "dry" : used >= TIGHT_AT ? "tight" : "ok";
  const w = WINDOWS[limit.window];
  const pace = f && w ? clamp((now - (limit.resetsAt - w)) / w, 0, 1) : null;
  return { ...limit, usedPct: used, forecast: f, level, pace, projected: f ? f.projected : used, stale: stale(limit, now) };
}

const order = (a, b) => USAGE_SOURCES.indexOf(a.tool) - USAGE_SOURCES.indexOf(b.tool) || WINDOW_ORDER.indexOf(a.window) - WINDOW_ORDER.indexOf(b.window);

/** The limits of the tools turned on, as drawn, in `USAGE_SOURCES` then window order; [] when Usage is off or none.
 *  Normalized again at `now`, so a window whose reset passed since the read shows as started again. */
export function limitViews(value, settings, now) {
  if (!usageOn(settings) || !isObj(value)) return [];
  return normalize(list(value.list).filter((l) => isObj(l) && sourceOn(settings, l.tool)), now)
    .map((l) => limitView(l, now))
    .sort(order);
}

/** Those limits grouped per tool: `[{tool, plan, limits, top}]`, `top` the most urgent of the tool's limits. */
export function limitGroups(views) {
  const out = [];
  for (const tool of USAGE_SOURCES) {
    const limits = views.filter((l) => l.tool === tool);
    if (!limits.length) continue;
    const plan = limits.find((l) => typeof l.plan === "string" && l.plan)?.plan ?? null;
    out.push({ tool, plan, limits, top: limits.reduce((a, b) => (moreUrgent(b, a) ? b : a)) });
  }
  return out;
}

/** Whether limit view `a` is more urgent than `b`: a higher level, then a higher projection, then the earlier window. */
export function moreUrgent(a, b) {
  if (RANK[a.level] !== RANK[b.level]) return RANK[a.level] > RANK[b.level];
  if (a.projected !== b.projected) return a.projected > b.projected;
  return WINDOW_ORDER.indexOf(a.window) < WINDOW_ORDER.indexOf(b.window);
}

/** The most urgent limit per tool turned on (core/limits.js `urgent`), as drawn, in `USAGE_SOURCES` order. */
export function urgentViews(value, settings, now) {
  if (!usageOn(settings) || !isObj(value)) return [];
  const on = list(value.list).filter((l) => isObj(l) && sourceOn(settings, l.tool));
  return urgent(on, now)
    .map((l) => limitView(l, now))
    .sort(order);
}

/** The single most urgent limit of all tools turned on (the status bar chip), or null when there is none. */
export function mostUrgent(value, settings, now) {
  const views = urgentViews(value, settings, now);
  return views.length ? views.reduce((a, b) => (moreUrgent(b, a) ? b : a)) : null;
}

/**
 * The pace chart of a limit with a forecast, in percent of the chart (x: the window from its start to its reset, y:
 * used percent, 0 at the bottom): the reading at `x`, `used`; the projection to `endX`, `endY` (the reset at the
 * forecast's `projected`, or the forecast's run-out time at 100 %); `out` when it runs out before the reset. Null
 * without a forecast.
 */
export function paceLine(v) {
  if (!v?.forecast || v.pace === null || v.pace === undefined) return null;
  const x = v.pace * 100;
  const used = v.usedPct;
  const f = v.forecast;
  const w = WINDOWS[v.window];
  if (f.runsOutAt !== null && w) {
    const endX = clamp(((f.runsOutAt - (v.resetsAt - w)) / w) * 100, x, 100);
    return { x, used, endX, endY: 100, out: true };
  }
  return { x, used, endX: 100, endY: clamp(f.projected, 0, 100), out: false };
}

// ---------------------------------------------------------------------------------------------------------------------
// Spend.

const sum = (s) => ({ usd: num(s?.usd), tokens: num(s?.tokens) });

/**
 * The spend as the Usage screen draws it from the report and the settings:
 * `state`: "loading" (no report yet), "failed" (a failed first read), "empty" (nothing this week) or "ok";
 * `error` (the last read's, also when earlier data is kept); `at`; `today`, `week`; `days` (Monday to Sunday with
 * `isToday`, `future`); `priced` (some day has a USD, else bars measure tokens); `running` (the week's running total
 * per day up to today); `tools` (the week by tool, tools turned on with any use, `share` of the week's tokens,
 * `unpriced` when the tool has tokens without USD); `off` (tools turned off); `models` (the week by model, most
 * expensive first, `unpriced` for a model without a price); `unpricedTokens`, `unpricedModels`.
 */
export function spendView(report, settings, now) {
  const off = toolsOff(settings);
  if (!isObj(report)) return { state: "loading", error: null, off };
  const error = typeof report.error === "string" && report.error ? report.error : null;
  if (!isObj(report.week)) return { state: error ? "failed" : "loading", error, off };
  const today = dayText(now);
  const days = list(report.days).map((d) => ({ date: String(d?.date ?? ""), ...sum(d), isToday: d?.date === today, future: String(d?.date ?? "") > today }));
  const priced = days.some((d) => d.usd > 0);
  const week = sum(report.week);
  const running = [];
  let acc = 0;
  for (const d of days) {
    if (d.future) break;
    acc += priced ? d.usd : d.tokens;
    running.push(acc);
  }
  const unpriced = list(report.unpriced).filter((u) => isObj(u));
  const unpricedSet = new Set(unpriced.map((u) => u.model ?? null));
  const by = isObj(report.byTool) ? report.byTool : {};
  // Shares by tokens: every tool has them, priced or not (agy's Gemini models have no USD).
  const total = Math.max(1, week.tokens);
  const tools = toolsOn(settings)
    .map((tool) => ({ tool, ...sum(by[tool]) }))
    .filter((x) => x.tokens > 0 || x.usd > 0)
    .map((x) => ({ ...x, share: clamp(x.tokens / total, 0, 1), unpriced: x.usd === 0 && x.tokens > 0 }));
  const models = list(report.byModel)
    .filter((m) => isObj(m))
    .map((m) => ({ model: typeof m.model === "string" && m.model ? m.model : null, ...sum(m) }))
    .filter((m) => m.tokens > 0 || m.usd > 0)
    .map((m) => ({ ...m, unpriced: unpricedSet.has(m.model) && m.usd === 0 }));
  return {
    state: week.tokens > 0 || week.usd > 0 ? "ok" : "empty",
    error,
    at: typeof report.at === "number" ? report.at : null,
    today: sum(report.today),
    week,
    days,
    priced,
    running,
    tools,
    off,
    models,
    unpricedTokens: unpriced.reduce((s, u) => s + num(u.tokens), 0),
    unpricedModels: unpriced.map((u) => u.model ?? null),
  };
}
