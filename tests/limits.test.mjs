import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TOOLS, WINDOWS, STALE_MS, TIGHT_AT, codexLimits, claudeCacheLimits, quotaFileLimits, labelLimit, normalize,
  forecast, urgent, stale, publishable, parseLimits,
} from "../mods/lazuli/core/limits.js";

const D = 86400000;
const H = 3600000;
const now = 1000 * D;
const L = (o) => ({ tool: "codex", window: "5h", usedPct: 10, resetsAt: null, at: 1, source: "label", plan: null, ...o });

test("constants", () => {
  assert.deepEqual([...TOOLS], ["claude", "codex", "agy", "omp"]);
  assert.deepEqual({ ...WINDOWS }, { "5h": 18000000, week: 604800000, month: 2592000000 });
  assert.equal(STALE_MS, 1800000);
  assert.equal(TIGHT_AT, 85);
});

// ---- codexLimits

const AT = "2026-12-10T12:41:00.000Z";
const codexRecord = (rl, extra = {}) => ({ timestamp: AT, type: "event_msg", payload: { type: "token_count", rate_limits: rl }, ...extra });
const rl = (o = {}) => ({
  limit_id: "codex", limit_name: null,
  primary: { used_percent: 10, window_minutes: 300, resets_at: 1796923247 },
  secondary: { used_percent: 2, window_minutes: 10080, resets_at: 1797510047 },
  plan_type: "plus", ...o,
});

test("codexLimits: contract example", () => {
  const at = Date.parse(AT);
  assert.deepEqual(codexLimits(codexRecord(rl())), [
    { tool: "codex", window: "5h", usedPct: 10, resetsAt: 1796923247000, at, source: "codex-session", plan: "plus" },
    { tool: "codex", window: "week", usedPct: 2, resetsAt: 1797510047000, at, source: "codex-session", plan: "plus" },
  ]);
});

test("codexLimits: another model's own limit is skipped", () => {
  assert.deepEqual(codexLimits(codexRecord(rl({ limit_name: "gpt-6-spark" }))), []);
  assert.deepEqual(codexLimits(codexRecord(rl({ limit_id: "codex_other" }))), []);
  assert.equal(codexLimits(codexRecord(rl({ limit_id: null }))).length, 2);
  assert.equal(codexLimits(codexRecord(rl({ limit_id: undefined }))).length, 2);
  assert.equal(codexLimits(codexRecord(rl({ limit_name: "" }))).length, 2);
});

test("codexLimits: each side needs finite numbers in range and a known window", () => {
  const only = (o) => codexLimits(codexRecord(rl(o)));
  assert.deepEqual(only({ primary: { used_percent: 101, window_minutes: 300, resets_at: 1 } }).map((l) => l.window), ["week"]);
  assert.deepEqual(only({ primary: { used_percent: -1, window_minutes: 300, resets_at: 1 } }).map((l) => l.window), ["week"]);
  assert.deepEqual(only({ primary: { used_percent: 5, window_minutes: 60, resets_at: 1 } }).map((l) => l.window), ["week"]);
  assert.deepEqual(only({ primary: { used_percent: 5, window_minutes: 300 } }).map((l) => l.window), ["week"]);
  assert.deepEqual(only({ primary: { used_percent: "5", window_minutes: 300, resets_at: 1 } }).map((l) => l.window), ["week"]);
  assert.deepEqual(only({ secondary: undefined }).map((l) => l.window), ["5h"]);
  assert.deepEqual(only({ primary: null, secondary: null }), []);
  // the window comes from window_minutes, not from the slot
  assert.deepEqual(
    only({ primary: { used_percent: 5, window_minutes: 10080, resets_at: 2 }, secondary: { used_percent: 7, window_minutes: 300, resets_at: 3 } }).map((l) => l.window),
    ["week", "5h"],
  );
});

test("codexLimits: plan is null unless a string; bad timestamp or record gives []", () => {
  assert.equal(codexLimits(codexRecord(rl({ plan_type: 5 })))[0].plan, null);
  assert.equal(codexLimits(codexRecord(rl({ plan_type: undefined })))[0].plan, null);
  assert.deepEqual(codexLimits({ ...codexRecord(rl()), timestamp: "not a date" }), []);
  assert.deepEqual(codexLimits({ type: "event_msg", payload: { type: "token_count", rate_limits: rl() } }), []);
  assert.deepEqual(codexLimits({ ...codexRecord(rl()), type: "response_item" }), []);
  assert.deepEqual(codexLimits({ timestamp: AT, type: "event_msg", payload: { type: "agent_message" } }), []);
  assert.deepEqual(codexLimits({ timestamp: AT, type: "event_msg", payload: { type: "token_count" } }), []);
  for (const bad of [null, undefined, 5, "x", []]) assert.deepEqual(codexLimits(bad), []);
});

// ---- claudeCacheLimits

const R5 = "2026-12-10T15:00:00.000Z";
const RW = "2026-12-14T00:00:00.000Z";

test("claudeCacheLimits: five-hour and week windows with ISO or numeric resets", () => {
  const out = claudeCacheLimits({ fiveHour: 20, fiveHourResets: R5, sevenDay: 40, sevenDayResets: Date.parse(RW) }, 777);
  assert.deepEqual(out.find((l) => l.window === "5h"), {
    tool: "claude", window: "5h", usedPct: 20, resetsAt: Date.parse(R5), at: 777, source: "claude-statusline", plan: null,
  });
  assert.deepEqual(out.find((l) => l.window === "week"), {
    tool: "claude", window: "week", usedPct: 40, resetsAt: Date.parse(RW), at: 777, source: "claude-statusline", plan: null,
  });
  assert.equal(out.length, 2);
});

test("claudeCacheLimits: unreadable reset times are null; a missing number drops the window", () => {
  const out = claudeCacheLimits({ fiveHour: 20, fiveHourResets: "soon", sevenDay: "x" }, 1);
  assert.equal(out.length, 1);
  assert.equal(out[0].window, "5h");
  assert.equal(out[0].resetsAt, null);
  assert.deepEqual(claudeCacheLimits({ sevenDay: 10 }, 1).map((l) => [l.window, l.resetsAt]), [["week", null]]);
  assert.deepEqual(claudeCacheLimits({}, 1), []);
});

test("claudeCacheLimits: usedPct outside 0..100 drops that window only", () => {
  const out = claudeCacheLimits({ fiveHour: 120, sevenDay: 30, sevenDayResets: RW }, 1);
  assert.deepEqual(out.map((l) => l.window), ["week"]);
  assert.deepEqual(claudeCacheLimits({ fiveHour: -1, sevenDay: 101 }, 1), []);
});

test("claudeCacheLimits: the week's peak and samples raise the figure when they share the window", () => {
  const base = { sevenDay: 40, sevenDayResets: RW };
  const week = (o) => claudeCacheLimits({ ...base, week: o }, 1).find((l) => l.window === "week").usedPct;
  assert.equal(week({ resets: RW, peak: 60 }), 60);
  assert.equal(week({ resets: RW, peak: 30 }), 40);
  assert.equal(week({ resets: RW, samples: [[1, 70], [2, 50]] }), 70);
  assert.equal(week({ resets: RW, peak: 55, samples: [[1, 70]] }), 70);
  // another window's peak and samples do not count
  assert.equal(week({ resets: "2026-12-07T00:00:00.000Z", peak: 90, samples: [[1, 95]] }), 40);
  assert.equal(week({ peak: 90 }), 40);
});

test("claudeCacheLimits: a peak with `seen` is authoritative even when lower than sevenDay", () => {
  const out = claudeCacheLimits({ sevenDay: 40, sevenDayResets: RW, week: { resets: RW, peak: 30, seen: {} } }, 1);
  assert.equal(out.find((l) => l.window === "week").usedPct, 30);
  // seen not an object: the ordinary maximum
  const out2 = claudeCacheLimits({ sevenDay: 40, sevenDayResets: RW, week: { resets: RW, peak: 30, seen: "x" } }, 1);
  assert.equal(out2.find((l) => l.window === "week").usedPct, 40);
});

test("claudeCacheLimits: non-objects give []", () => {
  for (const bad of [null, undefined, 5, "x", true]) assert.deepEqual(claudeCacheLimits(bad, 1), []);
});

// ---- quotaFileLimits

const QAT = 1.7e12;
const QNOW = QAT + 60000;
const quota = (o = {}) => ({
  v: 1, provider: "anthropic", source: "statusline", at: QAT,
  week: { pct: 40, resets: QAT + 100 * H },
  fiveHour: { pct: 25, resets: QAT + 3 * H },
  ...o,
});
const win = (list, w) => list.find((l) => l.window === w);

test("quotaFileLimits: a valid file gives both windows", () => {
  const out = quotaFileLimits(quota(), QNOW);
  assert.equal(out.length, 2);
  assert.deepEqual(win(out, "5h"), { tool: "claude", window: "5h", usedPct: 25, resetsAt: QAT + 3 * H, at: QAT, source: "quota-file", plan: null });
  assert.deepEqual(win(out, "week"), { tool: "claude", window: "week", usedPct: 40, resetsAt: QAT + 100 * H, at: QAT, source: "quota-file", plan: null });
});

test("quotaFileLimits: a window may be absent", () => {
  assert.deepEqual(quotaFileLimits(quota({ fiveHour: undefined }), QNOW).map((l) => l.window), ["week"]);
  assert.deepEqual(quotaFileLimits(quota({ week: undefined }), QNOW).map((l) => l.window), ["5h"]);
});

test("quotaFileLimits: provider maps to a tool, another provider is skipped", () => {
  const tool = (provider) => quotaFileLimits(quota({ provider }), QNOW)[0]?.tool ?? null;
  assert.equal(tool("anthropic"), "claude");
  assert.equal(tool("claude"), "claude");
  assert.equal(tool("openai"), "codex");
  assert.equal(tool("codex"), "codex");
  for (const p of ["google", "gemini", "agy", "antigravity"]) assert.equal(tool(p), "agy", p);
  assert.equal(tool("mistral"), null);
});

test("quotaFileLimits: every check failing gives []", () => {
  const bad = [
    quota({ v: 2 }),
    quota({ v: undefined }),
    quota({ provider: "Anthropic" }),
    quota({ provider: "1abc" }),
    quota({ provider: "a".repeat(25) }),
    quota({ source: "has space" }),
    quota({ source: "" }),
    quota({ account: "-x" }),
    quota({ account: "UPPER" }),
    quota({ account: "a".repeat(25) }),
    quota({ at: QNOW + 1 }),
    quota({ at: 1e12 - 1 }),
    quota({ at: 1.7e12 + 0.5 }),
    quota({ at: "1700000000000" }),
    quota({ week: { pct: 101, resets: QAT + H } }),
    quota({ week: { pct: -1, resets: QAT + H } }),
    quota({ week: { pct: 5, resets: QAT } }), // resets must be > at
    quota({ week: { pct: 5, resets: QAT + (168 * 60 + 5) * 60000 + 1 } }), // beyond 168 h + 5 min
    quota({ week: { pct: 5, resets: QAT + 1.5 } }),
    quota({ fiveHour: { pct: 5, resets: QAT + (5 * 60 + 5) * 60000 + 1 } }),
    quota({ fiveHour: { pct: "5", resets: QAT + H } }),
  ];
  for (const [i, f] of bad.entries()) assert.deepEqual(quotaFileLimits(f, QNOW), [], `case ${i}`);
  for (const f of [null, undefined, 5, "x", []]) assert.deepEqual(quotaFileLimits(f, QNOW), []);
});

test("quotaFileLimits: the limits are inclusive where the contract says so", () => {
  assert.equal(quotaFileLimits(quota({ at: QNOW }), QNOW).length, 2); // at <= now
  assert.equal(quotaFileLimits(quota({ at: 1e12, week: { pct: 5, resets: 1e12 + 1 }, fiveHour: undefined }), QNOW).length, 1); // 1e12 <= at, resets > at
  const edge = quota({ week: { pct: 5, resets: QAT + (168 * 60 + 5) * 60000 }, fiveHour: { pct: 100, resets: QAT + (5 * 60 + 5) * 60000 } });
  assert.equal(quotaFileLimits(edge, QNOW).length, 2);
  assert.equal(quotaFileLimits(quota({ week: { pct: 0, resets: QAT + 1 }, fiveHour: undefined }), QNOW)[0].usedPct, 0);
  assert.equal(quotaFileLimits(quota({ account: "work-1" }), QNOW).length, 2);
});

// ---- labelLimit

test("labelLimit: quota left becomes used percent", () => {
  assert.deepEqual(labelLimit({ "agent.quota": "75" }, "claude", 9), { tool: "claude", window: "5h", usedPct: 25, resetsAt: null, at: 9, source: "label", plan: null });
  assert.equal(labelLimit({ "agent.quota": "n/a" }, "claude", 9), null);
  assert.equal(labelLimit({ "agent.quota": 0 }, "codex", 1).usedPct, 100);
  assert.equal(labelLimit({ "agent.quota": "100" }, "codex", 1).usedPct, 0);
});

test("labelLimit: agent.quota first, then <tool>.quota; unreadable values fall through", () => {
  assert.equal(labelLimit({ "claude.quota": "60" }, "claude", 1).usedPct, 40);
  assert.equal(labelLimit({ "agent.quota": "90", "claude.quota": "60" }, "claude", 1).usedPct, 10);
  assert.equal(labelLimit({ "agent.quota": "", "agy.quota": "30" }, "agy", 1).usedPct, 70);
  assert.equal(labelLimit({ "agent.quota": "n/a", "claude.quota": "60" }, "claude", 1).usedPct, 40);
  assert.equal(labelLimit({ "codex.quota": "60" }, "claude", 1), null);
});

test("labelLimit: unknown tool, empty or non-object labels give null", () => {
  assert.equal(labelLimit({ "agent.quota": "75" }, "gemini", 1), null);
  assert.equal(labelLimit({ "agent.quota": "75" }, null, 1), null);
  assert.equal(labelLimit({}, "claude", 1), null);
  for (const bad of [null, undefined, "x", 5]) assert.equal(labelLimit(bad, "claude", 1), null);
});

// ---- normalize

test("normalize: a passed reset reads 0 % with no reset time", () => {
  assert.deepEqual(
    normalize([{ tool: "claude", window: "week", usedPct: 80, resetsAt: 1000, at: 500, source: "claude-statusline", plan: null }], 2000),
    [{ tool: "claude", window: "week", usedPct: 0, resetsAt: null, at: 500, source: "claude-statusline", plan: null }],
  );
  // resetsAt exactly now is passed too
  assert.equal(normalize([L({ resetsAt: 2000, usedPct: 50 })], 2000)[0].usedPct, 0);
  assert.equal(normalize([L({ resetsAt: 2001, usedPct: 50 })], 2000)[0].usedPct, 50);
});

test("normalize: per tool and window the fresh reading with a reset time wins over a newer label", () => {
  const a = { tool: "codex", window: "5h", usedPct: 10, resetsAt: 5000, at: 100, source: "codex-session", plan: "plus" };
  const b = { tool: "codex", window: "5h", usedPct: 30, resetsAt: null, at: 4000, source: "label", plan: null };
  assert.deepEqual(normalize([b, a], 4500), [a]);
  assert.deepEqual(normalize([a, b], 6000), [b]); // a's reset passed: 0 %, no reset time, older
});

test("normalize: stale readings lose the reset-time preference; then newer, then higher usedPct", () => {
  const t = 10 * STALE_MS;
  const withReset = L({ resetsAt: t + D, at: t - STALE_MS - 1, usedPct: 10 });
  const label = L({ resetsAt: null, at: t - 5, usedPct: 20 });
  assert.equal(normalize([withReset, label], t)[0].usedPct, 20);
  assert.equal(normalize([L({ at: 5, usedPct: 10 }), L({ at: 9, usedPct: 1 })], t)[0].at, 9);
  assert.equal(normalize([L({ at: 5, usedPct: 10 }), L({ at: 5, usedPct: 40 })], t)[0].usedPct, 40);
});

test("normalize: a full tie keeps the first", () => {
  const first = L({ source: "first" });
  const second = L({ source: "second" });
  assert.equal(normalize([first, second], 100)[0].source, "first");
  assert.equal(normalize([second, first], 100)[0].source, "second");
});

test("normalize: invalid entries are dropped, fields coerced", () => {
  const out = normalize(
    [
      L({ tool: "gemini" }),
      L({ window: "day" }),
      L({ usedPct: NaN }),
      L({ usedPct: "5" }),
      L({ at: NaN }),
      L({ at: "1" }),
      null,
      "x",
      L({ tool: "claude", window: "5h", usedPct: 150, resetsAt: "later", source: 5, plan: 7 }),
      L({ tool: "omp", window: "month", usedPct: -20 }),
    ],
    10,
  );
  assert.deepEqual(out, [
    { tool: "claude", window: "5h", usedPct: 100, resetsAt: null, at: 1, source: "label", plan: null },
    { tool: "omp", window: "month", usedPct: 0, resetsAt: null, at: 1, source: "label", plan: null },
  ]);
});

test("normalize: sorted by TOOLS order, then 5h, week, month", () => {
  const out = normalize(
    [
      L({ tool: "omp", window: "5h" }),
      L({ tool: "codex", window: "month" }),
      L({ tool: "claude", window: "week" }),
      L({ tool: "codex", window: "5h" }),
      L({ tool: "agy", window: "5h" }),
      L({ tool: "claude", window: "5h" }),
      L({ tool: "codex", window: "week" }),
    ],
    10,
  );
  assert.deepEqual(out.map((l) => `${l.tool}/${l.window}`), [
    "claude/5h", "claude/week", "codex/5h", "codex/week", "codex/month", "agy/5h", "omp/5h",
  ]);
});

test("normalize: non-array gives [] and the input is not mutated", () => {
  for (const bad of [null, undefined, "x", {}, 5]) assert.deepEqual(normalize(bad, 1), []);
  const input = [L({ resetsAt: 5, usedPct: 70 })];
  const copy = JSON.parse(JSON.stringify(input));
  normalize(input, 100);
  assert.deepEqual(input, copy);
});

// ---- forecast

test("forecast: contract examples", () => {
  assert.deepEqual(forecast({ window: "week", usedPct: 50, resetsAt: now + 3.5 * D }, now), { projected: 100, runsOutAt: null, level: "tight" });
  const over = forecast({ window: "week", usedPct: 60, resetsAt: now + 3.5 * D }, now);
  assert.equal(over.projected, 120);
  assert.equal(over.runsOutAt, Math.round(now + (7 / 3) * D));
  assert.equal(over.level, "over");
  assert.deepEqual(forecast({ window: "week", usedPct: 10, resetsAt: now + 6.5 * D }, now), { projected: 70, runsOutAt: null, level: "ok" });
  assert.deepEqual(forecast({ window: "5h", usedPct: 30, resetsAt: now + 4.5 * H }, now), { projected: 150, runsOutAt: now + 8400000, level: "over" });
  assert.equal(forecast({ window: "week", usedPct: 100, resetsAt: now + D }, now).level, "dry");
});

test("forecast: a dry window runs out now", () => {
  const f = forecast({ window: "5h", usedPct: 100, resetsAt: now + 2 * H }, now);
  assert.equal(f.runsOutAt, now);
  assert.equal(f.level, "dry");
});

test("forecast: nothing used runs out never and projects 0", () => {
  assert.deepEqual(forecast({ window: "week", usedPct: 0, resetsAt: now + 3 * D }, now), { projected: 0, runsOutAt: null, level: "ok" });
});

test("forecast: projected is rounded to one decimal", () => {
  // elapsed = 4 h of 5 h; 33 % * 5/4 = 41.25 → 41.3
  const f = forecast({ window: "5h", usedPct: 33, resetsAt: now + 1 * H }, now);
  assert.equal(f.projected, 41.3);
  assert.equal(f.level, "ok");
});

test("forecast: tight starts at TIGHT_AT", () => {
  // 85 % at the very end of the week projects 85 → tight, no run-out before the reset
  assert.equal(forecast({ window: "week", usedPct: 85, resetsAt: now + 1 }, now).level, "tight");
  assert.equal(forecast({ window: "week", usedPct: 84, resetsAt: now + 1 }, now).level, "ok");
});

test("forecast: the minimum span stops a fresh window from exploding", () => {
  // just reset: 5 % used 1 minute in → span is clamped to 1 h: projected 25, not 1500
  const f = forecast({ window: "5h", usedPct: 5, resetsAt: now + 5 * H - 60000 }, now);
  assert.equal(f.projected, 25);
  assert.equal(f.level, "ok");
  // a month window is clamped to 1/30 of the month
  const m = forecast({ window: "month", usedPct: 3, resetsAt: now + 30 * D - 60000 }, now);
  assert.equal(m.projected, 90);
  assert.equal(m.level, "tight");
});

test("forecast: null when the inputs cannot be forecast", () => {
  assert.equal(forecast({ window: "day", usedPct: 5, resetsAt: now + D }, now), null);
  assert.equal(forecast({ window: "week", usedPct: NaN, resetsAt: now + D }, now), null);
  assert.equal(forecast({ window: "week", usedPct: "5", resetsAt: now + D }, now), null);
  assert.equal(forecast({ window: "week", usedPct: 5, resetsAt: null }, now), null);
  assert.equal(forecast({ window: "week", usedPct: 5, resetsAt: now }, now), null);
  assert.equal(forecast({ window: "week", usedPct: 5, resetsAt: now - 1 }, now), null);
  assert.equal(forecast({ window: "week", usedPct: 5 }, now), null);
  for (const bad of [null, undefined, 5, "x"]) assert.equal(forecast(bad, now), null);
});

// ---- urgent

test("urgent: contract example picks the week", () => {
  const out = urgent(
    [
      { ...L({ tool: "codex", window: "5h", usedPct: 10, resetsAt: now + 4.5 * H, at: now, source: "codex-session" }) },
      L({ tool: "codex", window: "week", usedPct: 60, resetsAt: now + 3.5 * D, at: now, source: "codex-session" }),
    ],
    now,
  );
  assert.deepEqual(out.map((l) => l.window), ["week"]);
});

test("urgent: one entry per tool in TOOLS order, tightest level first", () => {
  const out = urgent(
    [
      L({ tool: "omp", window: "5h", usedPct: 5 }),
      L({ tool: "codex", window: "5h", usedPct: 50, resetsAt: now + 4 * H, at: now }), // projected 250 → over
      L({ tool: "codex", window: "week", usedPct: 100, resetsAt: now + 3 * D, at: now }), // dry
      L({ tool: "claude", window: "5h", usedPct: 10, resetsAt: now + 2 * H, at: now }), // ok
      L({ tool: "claude", window: "week", usedPct: 20, resetsAt: now + 3.5 * D, at: now }), // ok, projected 40
    ],
    now,
  );
  assert.deepEqual(out.map((l) => `${l.tool}/${l.window}`), ["claude/week", "codex/week", "omp/5h"]);
});

test("urgent: over beats tight, tight beats ok, regardless of usedPct", () => {
  const out = urgent(
    [
      L({ window: "week", usedPct: 90, resetsAt: now + 0.1 * D, at: now }), // tight (projected ~91)
      L({ window: "5h", usedPct: 5, resetsAt: now + 4.5 * H, at: now }), // ok (projected 25)
      L({ window: "month", usedPct: 80, resetsAt: now + 15 * D, at: now }), // over
    ],
    now,
  );
  assert.deepEqual(out.map((l) => l.window), ["month"]);
});

test("urgent: without a forecast the highest usedPct wins, a tie goes to the earlier window", () => {
  assert.deepEqual(urgent([L({ window: "week", usedPct: 30 }), L({ window: "5h", usedPct: 60 })], now).map((l) => l.window), ["5h"]);
  assert.deepEqual(urgent([L({ window: "week", usedPct: 30 }), L({ window: "5h", usedPct: 30 })], now).map((l) => l.window), ["5h"]);
  assert.deepEqual(urgent([L({ window: "month", usedPct: 30 }), L({ window: "week", usedPct: 30 })], now).map((l) => l.window), ["week"]);
});

test("urgent: stale entries still count; invalid input gives []", () => {
  assert.equal(urgent([L({ usedPct: 50, at: 1 })], now).length, 1);
  for (const bad of [null, undefined, "x", {}]) assert.deepEqual(urgent(bad, now), []);
  assert.deepEqual(urgent([], now), []);
});

// ---- stale

test("stale: exactly 30 minutes old is stale", () => {
  assert.equal(stale({ at: 0 }, 1799999), false);
  assert.equal(stale({ at: 0 }, 1800000), true);
  assert.equal(stale({ at: 1000 }, 1000), false);
  assert.equal(stale({ at: NaN }, 1000), true);
  assert.equal(stale({ at: "1" }, 1000), true);
  assert.equal(stale({}, 1000), true);
  assert.equal(stale({ at: 1000 }, NaN), true);
});

// ---- publishable

test("publishable: cross-mod value without source and plan, normalized", () => {
  const out = publishable(
    [
      L({ tool: "claude", window: "week", usedPct: 80, resetsAt: 1000, at: 500, source: "claude-statusline", plan: "max" }),
      L({ tool: "codex", window: "5h", usedPct: 10, resetsAt: now + H, at: 400, source: "codex-session", plan: "plus" }),
    ],
    now,
  );
  assert.deepEqual(out, {
    v: 1,
    at: now,
    list: [
      { tool: "claude", window: "week", usedPct: 0, resetsAt: null, at: 500 },
      { tool: "codex", window: "5h", usedPct: 10, resetsAt: now + H, at: 400 },
    ],
  });
});

test("publishable: an empty or invalid list still publishes an empty value", () => {
  assert.deepEqual(publishable([], now), { v: 1, at: now, list: [] });
  assert.deepEqual(publishable(null, now), { v: 1, at: now, list: [] });
});

// ---- parseLimits

test("parseLimits: contract examples", () => {
  assert.equal(parseLimits({ v: 2, at: 1, list: [] }, 5), null);
  assert.equal(parseLimits({ v: 1, at: 1, list: [{ tool: "codex", window: "5h", usedPct: 10, resetsAt: null, at: 1 }] }, 1800001).list[0].stale, true);
});

test("parseLimits: round-trips a published value and marks stale", () => {
  const pub = publishable([L({ tool: "claude", window: "5h", usedPct: 30, resetsAt: now + H, at: now - 1000 })], now);
  const out = parseLimits(pub, now + 5000);
  assert.equal(out.at, now);
  assert.deepEqual(out.list, [{ tool: "claude", window: "5h", usedPct: 30, resetsAt: now + H, at: now - 1000, stale: false }]);
  assert.equal(parseLimits(pub, now - 1000 + STALE_MS).list[0].stale, true);
});

test("parseLimits: null for other versions and malformed shapes", () => {
  const ok = { v: 1, at: 5, list: [] };
  assert.deepEqual(parseLimits(ok, 5), { at: 5, list: [] });
  for (const bad of [
    null, undefined, 5, "x", [], { ...ok, v: 2 }, { ...ok, v: "1" }, { at: 5, list: [] }, { ...ok, at: NaN }, { ...ok, at: "5" },
    { v: 1, list: [] }, { v: 1, at: 5 }, { ...ok, list: {} }, { ...ok, list: "x" },
  ]) assert.equal(parseLimits(bad, 5), null, JSON.stringify(bad));
});

test("parseLimits: entries are validated and cut to five fields; rules 2-4 do not apply", () => {
  const out = parseLimits(
    {
      v: 1,
      at: 5,
      list: [
        { tool: "omp", window: "month", usedPct: 20, resetsAt: 1, at: 2, source: "x", plan: "y", extra: true },
        { tool: "claude", window: "5h", usedPct: 130, resetsAt: "z", at: 3 },
        { tool: "bogus", window: "5h", usedPct: 1, at: 1 },
        { tool: "codex", window: "day", usedPct: 1, at: 1 },
        { tool: "codex", window: "5h", usedPct: "1", at: 1 },
        { tool: "codex", window: "5h", usedPct: 1 },
        null,
        { tool: "claude", window: "5h", usedPct: 40, resetsAt: 2, at: 4 }, // duplicate window kept; reset passed, not zeroed
      ],
    },
    10,
  );
  assert.deepEqual(out.list, [
    { tool: "omp", window: "month", usedPct: 20, resetsAt: 1, at: 2, stale: false },
    { tool: "claude", window: "5h", usedPct: 100, resetsAt: null, at: 3, stale: false },
    { tool: "claude", window: "5h", usedPct: 40, resetsAt: 2, at: 4, stale: false },
  ]);
});
