import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RANGES, LEVELS, usageOn, sourceOn, toolsOn, toolsOff, dayText, limitView, limitViews, limitGroups, moreUrgent,
  urgentViews, mostUrgent, paceLine, spendView,
} from "../mods/lazuli/views/usage/model.js";

const D = 86400000;
const H = 3600000;
const now = 1000 * D;
const lim = (o) => ({ tool: "codex", window: "week", usedPct: 10, resetsAt: now + 3.5 * D, at: now, source: "codex-session", plan: null, ...o });
const value = (...list) => ({ v: 1, at: now, list });
const ON = {};

test("constants", () => {
  assert.deepEqual([...RANGES], ["today", "week"]);
  assert.deepEqual([...LEVELS], ["ok", "tight", "over", "dry"]);
});

test("usageOn / sourceOn: absent reads as on, only false turns off", () => {
  assert.equal(usageOn(undefined), true);
  assert.equal(usageOn({}), true);
  assert.equal(usageOn({ features: { usage: false } }), false);
  assert.equal(usageOn({ features: { usage: 0 } }), true);
  assert.equal(sourceOn(undefined, "agy"), true);
  assert.equal(sourceOn({ usage: { sources: { agy: false } } }, "agy"), false);
  assert.equal(sourceOn({ usage: { sources: { agy: false } } }, "omp"), true);
});

test("toolsOn / toolsOff: USAGE_SOURCES order", () => {
  const s = { usage: { sources: { claude: false, agy: false } } };
  assert.deepEqual(toolsOn(s), ["omp", "codex"]);
  assert.deepEqual(toolsOff(s), ["claude", "agy"]);
  assert.deepEqual(toolsOn(ON), ["omp", "claude", "codex", "agy"]);
  assert.deepEqual(toolsOff(ON), []);
});

test("dayText: local YYYY-MM-DD", () => {
  const d = new Date(2026, 11, 5, 13, 0);
  assert.equal(dayText(d.getTime()), "2026-12-05");
  assert.equal(dayText(new Date(2026, 0, 31, 23, 59).getTime()), "2026-01-31");
});

test("limitView: forecast level and projection, pace and stale", () => {
  const v = limitView(lim({ usedPct: 60 }), now);
  assert.equal(v.level, "over");
  assert.equal(v.projected, 120);
  assert.equal(v.pace, 0.5);
  assert.equal(v.stale, false);
  assert.equal(v.forecast.level, "over");
  const ok = limitView(lim({ usedPct: 10, resetsAt: now + 6.5 * D }), now);
  assert.equal(ok.level, "ok");
  assert.equal(ok.projected, 70);
  assert.ok(ok.pace > 0 && ok.pace < 0.1);
});

test("limitView: without a future reset the level comes from the used percent alone", () => {
  const base = { resetsAt: null };
  assert.deepEqual(
    [50, 84, 85, 99, 100].map((u) => limitView(lim({ ...base, usedPct: u }), now).level),
    ["ok", "ok", "tight", "tight", "dry"],
  );
  const v = limitView(lim({ ...base, usedPct: 42 }), now);
  assert.equal(v.forecast, null);
  assert.equal(v.pace, null);
  assert.equal(v.projected, 42);
  assert.equal(limitView(lim({ ...base, usedPct: 150 }), now).usedPct, 100);
  assert.equal(limitView(lim({ ...base, at: now - 2 * H }), now).stale, true);
});

test("limitViews: tools off and Usage off are left out; order is tool then window", () => {
  const val = value(
    lim({ tool: "agy", window: "5h", resetsAt: null }),
    lim({ tool: "codex", window: "week" }),
    lim({ tool: "claude", window: "week" }),
    lim({ tool: "claude", window: "5h", resetsAt: now + 3 * H }),
    lim({ tool: "omp", window: "5h", resetsAt: null }),
  );
  assert.deepEqual(limitViews(val, ON, now).map((l) => `${l.tool}/${l.window}`), ["omp/5h", "claude/5h", "claude/week", "codex/week", "agy/5h"]);
  assert.deepEqual(limitViews(val, { usage: { sources: { claude: false, omp: false } } }, now).map((l) => l.tool), ["codex", "agy"]);
  assert.deepEqual(limitViews(val, { features: { usage: false } }, now), []);
  for (const bad of [null, undefined, 5, "x", [], {}]) assert.deepEqual(limitViews(bad, ON, now), []);
});

test("limitViews: a window whose reset passed since the read shows as started again", () => {
  const val = value(lim({ usedPct: 90, resetsAt: now + 1000, at: now - 1000 }));
  const [v] = limitViews(val, ON, now + 5000);
  assert.equal(v.usedPct, 0);
  assert.equal(v.level, "ok");
  assert.equal(v.resetsAt, null);
});

test("moreUrgent: level, then projection, then the earlier window", () => {
  const v = (level, projected, window = "week") => ({ level, projected, window });
  assert.equal(moreUrgent(v("over", 100), v("tight", 200)), true);
  assert.equal(moreUrgent(v("tight", 200), v("over", 100)), false);
  assert.equal(moreUrgent(v("tight", 95), v("tight", 90)), true);
  assert.equal(moreUrgent(v("tight", 90, "5h"), v("tight", 90, "week")), true);
  assert.equal(moreUrgent(v("tight", 90, "week"), v("tight", 90, "5h")), false);
  assert.equal(moreUrgent(v("ok", 1), v("ok", 1)), false);
  assert.equal(moreUrgent(v("dry", 100), v("over", 500)), true);
});

test("limitGroups: per tool in USAGE_SOURCES order with plan and the most urgent as top", () => {
  const views = limitViews(
    value(
      lim({ tool: "codex", window: "5h", usedPct: 10, resetsAt: now + 4.5 * H, plan: "plus" }),
      lim({ tool: "codex", window: "week", usedPct: 60 }),
      lim({ tool: "claude", window: "5h", usedPct: 5, resetsAt: null }),
    ),
    ON,
    now,
  );
  const groups = limitGroups(views);
  assert.deepEqual(groups.map((g) => g.tool), ["claude", "codex"]);
  assert.equal(groups[0].plan, null);
  assert.equal(groups[1].plan, "plus");
  assert.equal(groups[1].limits.length, 2);
  assert.equal(groups[1].top.window, "week");
  assert.deepEqual(limitGroups([]), []);
});

test("urgentViews / mostUrgent: one limit per tool; the chip picks the tightest overall", () => {
  const val = value(
    lim({ tool: "codex", window: "5h", usedPct: 10, resetsAt: now + 4.5 * H }),
    lim({ tool: "codex", window: "week", usedPct: 60 }), // over
    lim({ tool: "claude", window: "week", usedPct: 20, resetsAt: now + 3.5 * D }), // ok, projected 40
    lim({ tool: "agy", window: "5h", usedPct: 100, resetsAt: now + 2 * H }), // dry
  );
  assert.deepEqual(urgentViews(val, ON, now).map((l) => `${l.tool}/${l.window}`), ["claude/week", "codex/week", "agy/5h"]);
  const top = mostUrgent(val, ON, now);
  assert.equal(`${top.tool}/${top.window}`, "agy/5h");
  assert.equal(top.level, "dry");
  // the dry tool turned off: the chip falls to the next
  const off = { usage: { sources: { agy: false } } };
  assert.equal(mostUrgent(val, off, now).tool, "codex");
  assert.deepEqual(urgentViews(val, off, now).map((l) => l.tool), ["claude", "codex"]);
});

test("mostUrgent: null when Usage is off, nothing is on or the value is unusable", () => {
  assert.equal(mostUrgent(value(lim()), { features: { usage: false } }, now), null);
  assert.equal(mostUrgent(value(), ON, now), null);
  assert.equal(mostUrgent(null, ON, now), null);
  assert.equal(mostUrgent(value(lim({ tool: "codex" })), { usage: { sources: { codex: false } } }, now), null);
  assert.deepEqual(urgentViews(undefined, ON, now), []);
});

test("paceLine: projection to the reset, or to the run-out time", () => {
  const ok = paceLine(limitView(lim({ usedPct: 50 }), now));
  assert.deepEqual(ok, { x: 50, used: 50, endX: 100, endY: 100, out: false });
  const calm = paceLine(limitView(lim({ usedPct: 10, resetsAt: now + 6.5 * D }), now));
  assert.equal(calm.out, false);
  assert.equal(calm.endX, 100);
  assert.equal(calm.endY, 70);
  const over = paceLine(limitView(lim({ usedPct: 60 }), now));
  assert.equal(over.out, true);
  assert.equal(over.endY, 100);
  assert.ok(over.endX > over.x && over.endX < 100);
  assert.ok(Math.abs(over.endX - (100 * (3.5 + 7 / 3)) / 7) < 0.01);
  assert.equal(over.x, 50);
  assert.equal(over.used, 60);
});

test("paceLine: null without a forecast", () => {
  assert.equal(paceLine(limitView(lim({ resetsAt: null }), now)), null);
  assert.equal(paceLine(null), null);
  assert.equal(paceLine({}), null);
});

// ---- spendView

const day = (date, usd, tokens) => ({ date, usd, tokens });
const T = new Date(2026, 11, 16, 12).getTime(); // Wednesday
const week = [day("2026-12-14", 1, 100), day("2026-12-15", 2, 200), day("2026-12-16", 3, 300), day("2026-12-17", 0, 0), day("2026-12-18", 0, 0), day("2026-12-19", 0, 0), day("2026-12-20", 0, 0)];
const report = (o = {}) => ({
  at: 5, today: { usd: 3, tokens: 300 }, week: { usd: 6, tokens: 31880 }, days: week,
  byTool: { omp: { usd: 6, tokens: 600 }, claude: { usd: 0, tokens: 0 }, codex: { usd: 0, tokens: 0 }, agy: { usd: 0, tokens: 31280 } },
  byModel: [{ model: "claude-opus-5-5", usd: 6, tokens: 600 }, { model: "gemini-4-neon", usd: 0, tokens: 31280 }, { model: "idle", usd: 0, tokens: 0 }],
  unpriced: [{ model: "gemini-4-neon", tokens: 31280 }],
  ...o,
});

test("spendView: loading, failed and empty states", () => {
  assert.deepEqual(spendView(null, ON, T), { state: "loading", error: null, off: [] });
  assert.deepEqual(spendView(undefined, { usage: { sources: { omp: false } } }, T).off, ["omp"]);
  assert.deepEqual(spendView({ error: "boom" }, ON, T), { state: "failed", error: "boom", off: [] });
  assert.equal(spendView({}, ON, T).state, "loading");
  const empty = spendView(report({ week: { usd: 0, tokens: 0 }, today: { usd: 0, tokens: 0 } }), ON, T);
  assert.equal(empty.state, "empty");
  // earlier data is kept next to an error
  const kept = spendView(report({ error: "later failure" }), ON, T);
  assert.equal(kept.state, "ok");
  assert.equal(kept.error, "later failure");
});

test("spendView: days, today marker, future days and the running total", () => {
  const v = spendView(report(), ON, T);
  assert.equal(v.state, "ok");
  assert.equal(v.at, 5);
  assert.deepEqual(v.today, { usd: 3, tokens: 300 });
  assert.deepEqual(v.week, { usd: 6, tokens: 31880 });
  assert.deepEqual(v.days.map((d) => d.isToday), [false, false, true, false, false, false, false]);
  assert.deepEqual(v.days.map((d) => d.future), [false, false, false, true, true, true, true]);
  assert.equal(v.priced, true);
  assert.deepEqual(v.running, [1, 3, 6]);
});

test("spendView: with no USD any day the bars and running total count tokens", () => {
  const tokensOnly = week.map((d) => ({ ...d, usd: 0 }));
  const v = spendView(report({ days: tokensOnly }), ON, T);
  assert.equal(v.priced, false);
  assert.deepEqual(v.running, [100, 300, 600]);
});

test("spendView: agy's unpriced Gemini tokens show as an unpriced tool and model, with token shares", () => {
  const v = spendView(report(), ON, T);
  assert.deepEqual(v.tools.map((t) => t.tool), ["omp", "agy"]);
  const agy = v.tools.find((t) => t.tool === "agy");
  assert.equal(agy.unpriced, true);
  assert.ok(Math.abs(agy.share - 31280 / 31880) < 1e-9);
  assert.equal(v.tools.find((t) => t.tool === "omp").unpriced, false);
  assert.deepEqual(v.models.map((m) => [m.model, m.unpriced]), [["claude-opus-5-5", false], ["gemini-4-neon", true]]);
  assert.equal(v.unpricedTokens, 31280);
  assert.deepEqual(v.unpricedModels, ["gemini-4-neon"]);
});

test("spendView: tools turned off are left out of tools and listed in off", () => {
  const v = spendView(report(), { usage: { sources: { agy: false, claude: false } } }, T);
  assert.deepEqual(v.tools.map((t) => t.tool), ["omp"]);
  assert.deepEqual(v.off, ["claude", "agy"]);
});

test("spendView: malformed parts degrade instead of throwing", () => {
  const v = spendView({ week: { usd: "x", tokens: 5 }, days: [null, { date: 5 }], byTool: "x", byModel: [null, { model: 3, usd: 0, tokens: 2 }], unpriced: [null, { tokens: 4 }] }, ON, T);
  assert.equal(v.state, "ok");
  assert.deepEqual(v.week, { usd: 0, tokens: 5 });
  assert.deepEqual(v.tools, []);
  assert.deepEqual(v.models, [{ model: null, usd: 0, tokens: 2, unpriced: true }]); // the unpriced entry without a model matches a model-less row
  assert.equal(v.unpricedTokens, 4);
  assert.deepEqual(v.unpricedModels, [null]);
  assert.equal(v.at, null);
});
