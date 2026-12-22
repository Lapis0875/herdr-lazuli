import { test } from "node:test";
import assert from "node:assert/strict";
import {
  WINDOWS, ENTRY_MAX_AGE_MS, HEARTBEAT_MS, percentOf, fromLabels, windowFor, contextPct, transcriptVitals, merge,
  publishable, parseVitals, roleOf,
} from "../mods/lazuli/core/vitals.js";

const NONE = { contextPct: null, model: null, effort: null, used: null, window: null };

test("constants and seed windows", () => {
  assert.equal(ENTRY_MAX_AGE_MS, 300000);
  assert.equal(HEARTBEAT_MS, 60000);
  for (const m of ["claude-opus-5", "claude-opus-4-8", "claude-opus-4-7", "claude-opus-4-6", "claude-sonnet-5", "claude-sonnet-4-6", "claude-haiku-5-5", "claude-fable-5", "claude-mythos-5", "gpt-5.4"]) {
    assert.equal(WINDOWS[m], 1000000, m);
  }
  for (const m of ["claude-opus-4-5", "claude-sonnet-4-5", "claude-haiku-4-5", "codex-mini-latest"]) assert.equal(WINDOWS[m], 200000, m);
  for (const m of ["gpt-6", "gpt-5.6", "gpt-5.5", "gpt-5.4-pro"]) assert.equal(WINDOWS[m], 1050000, m);
  for (const m of ["gpt-5.4-mini", "gpt-5.4-nano"]) assert.equal(WINDOWS[m], 400000, m);
  assert.equal(Object.keys(WINDOWS).some((k) => k.startsWith("gemini")), false);
});

// ---- percentOf

test("percentOf: numbers and numeric strings", () => {
  assert.equal(percentOf("42"), 42);
  assert.equal(percentOf(" 42.6 % "), 43);
  assert.equal(percentOf("42%"), 42);
  assert.equal(percentOf(42), 42);
  assert.equal(percentOf(42.4), 42);
  assert.equal(percentOf(130), 100);
  assert.equal(percentOf("130"), 100);
  assert.equal(percentOf("-5"), 0);
  assert.equal(percentOf(-5), 0);
  assert.equal(percentOf(0), 0);
  assert.equal(percentOf("0"), 0);
});

test("percentOf: anything else is null", () => {
  for (const bad of ["", "  ", "n/a", "12a", "a12", "1 2", "1e2", ".5", "5.", null, undefined, NaN, Infinity, {}, [], [5], true]) {
    assert.equal(percentOf(bad), null, String(bad));
  }
});

// ---- fromLabels

test("fromLabels: contract example", () => {
  assert.deepEqual(
    fromLabels({ "agent.context": "", "claude.context": "40", "agent.model": " opus ", "agent.quota": "75" }),
    { contextPct: 40, model: "opus", effort: null, quotaLeft: 75 },
  );
});

test("fromLabels: the first readable label wins, in agent, claude, agy order", () => {
  assert.equal(fromLabels({ "agent.context": "10", "claude.context": "20", "agy.context": "30" }).contextPct, 10);
  assert.equal(fromLabels({ "agent.context": "x", "claude.context": "20", "agy.context": "30" }).contextPct, 20);
  assert.equal(fromLabels({ "agy.context": "30" }).contextPct, 30);
  assert.equal(fromLabels({ "agent.quota": "x", "claude.quota": "", "agy.quota": "55" }).quotaLeft, 55);
  assert.equal(fromLabels({ "claude.model": "m1", "agy.model": "m2" }).model, "m1");
  assert.equal(fromLabels({ "agent.model": "  ", "agy.model": "m2" }).model, "m2");
  assert.equal(fromLabels({ "agent.model": 5, "claude.model": "m1" }).model, "m1");
  assert.equal(fromLabels({ "agent.effort": "", "claude.effort": " high " }).effort, "high");
  assert.equal(fromLabels({ "agy.effort": "max" }).effort, "max");
});

test("fromLabels: missing or non-object is all null", () => {
  const empty = { contextPct: null, model: null, effort: null, quotaLeft: null };
  assert.deepEqual(fromLabels({}), empty);
  for (const bad of [null, undefined, "x", 5, []]) assert.deepEqual(fromLabels(bad), empty);
});

// ---- windowFor / contextPct

test("windowFor: exact key, else the longest prefix, case-insensitive", () => {
  assert.equal(windowFor("claude-opus-5"), 1000000);
  assert.equal(windowFor("claude-opus-5-5"), 1000000);
  assert.equal(windowFor("Claude-Opus-5-5"), 1000000);
  assert.equal(windowFor("claude-opus-4-5-20260101"), 200000);
  assert.equal(windowFor("gpt-5.4-mini-2026-01"), 400000);
  assert.equal(windowFor("gpt-5.4-pro-x"), 1050000);
  assert.equal(windowFor("gpt-5.4-x"), 1000000);
  assert.equal(windowFor("gpt-6.2-sol"), 1050000);
  assert.equal(windowFor("GPT-6.2-SOL"), 1050000);
});

test("windowFor: unknown, non-string, custom windows", () => {
  assert.equal(windowFor("gemini-4-neon"), null);
  assert.equal(windowFor(""), null);
  for (const bad of [null, undefined, 5, {}]) assert.equal(windowFor(bad), null);
  assert.equal(windowFor("gemini-4-neon", { "gemini-4-neon": 123 }), 123);
  assert.equal(windowFor("gemini-4-neon-high", { "gemini-4": 10, "gemini-4-neon": 20 }), 20);
  assert.equal(windowFor("claude-opus-5", { x: 1 }), null);
});

test("contextPct: rounded share clamped to 0..100", () => {
  assert.equal(contextPct(145927, 1000000), 15);
  assert.equal(contextPct(0, 100), 0);
  assert.equal(contextPct(50, 100), 50);
  assert.equal(contextPct(1, 3), 33);
  assert.equal(contextPct(2, 3), 67);
  assert.equal(contextPct(500, 100), 100);
});

test("contextPct: null for unusable input", () => {
  assert.equal(contextPct(-1, 100), null);
  assert.equal(contextPct(1, 0), null);
  assert.equal(contextPct(1, -5), null);
  assert.equal(contextPct(NaN, 100), null);
  assert.equal(contextPct(1, NaN), null);
  assert.equal(contextPct(Infinity, 100), null);
  assert.equal(contextPct("5", 100), null);
  assert.equal(contextPct(null, 100), null);
  assert.equal(contextPct(5, null), null);
});

// ---- transcriptVitals

test("transcriptVitals omp: contract example", () => {
  assert.deepEqual(
    transcriptVitals("omp", [
      { type: "model_change", model: "anthropic/claude-mythos-5-2" },
      { type: "thinking_level_change", thinkingLevel: "medium" },
      { type: "message", message: { role: "assistant", model: "claude-mythos-5-2", usage: { input: 2, output: 57, cacheRead: 144555, cacheWrite: 1370 }, contextSnapshot: { promptTokens: 145927 } } },
    ]),
    { contextPct: 15, model: "claude-mythos-5-2", effort: "medium", used: 145927, window: 1000000 },
  );
});

test("transcriptVitals omp: usage sum when there is no snapshot; missing fields count 0", () => {
  const rec = (usage, extra = {}) => ({ type: "message", message: { role: "assistant", model: "claude-opus-5", usage, ...extra } });
  assert.equal(transcriptVitals("omp", [rec({ input: 10, cacheRead: 20, cacheWrite: 30, output: 999 })]).used, 60);
  assert.equal(transcriptVitals("omp", [rec({ input: 10 })]).used, 10);
  assert.equal(transcriptVitals("omp", [rec({ input: 10 }, { contextSnapshot: { promptTokens: 500 } })]).used, 500);
  assert.equal(transcriptVitals("omp", [rec({ input: 10 }, { contextSnapshot: { promptTokens: "x" } })]).used, 10);
});

test("transcriptVitals omp: the last record carrying a fact wins; models lose a provider prefix", () => {
  const out = transcriptVitals("omp", [
    { type: "message", message: { role: "assistant", model: "claude-opus-5", usage: { input: 100 } } },
    { type: "model_change", model: "openai/gpt-6" },
    { type: "thinking_level_change", thinkingLevel: "low" },
    { type: "thinking_level_change", thinkingLevel: "high" },
    { type: "message", message: { role: "user", model: "ignored", usage: { input: 9999 } } },
    { type: "message", message: { role: "toolResult" } },
  ]);
  assert.equal(out.model, "gpt-6");
  assert.equal(out.effort, "high");
  assert.equal(out.used, 100);
  assert.equal(out.window, 1050000);
  assert.equal(out.contextPct, 0);
  assert.equal(transcriptVitals("omp", [{ type: "model_change", model: "a/b/claude-opus-5" }]).model.endsWith("claude-opus-5"), true);
});

test("transcriptVitals claude: contract example (sidechain ignored)", () => {
  assert.deepEqual(
    transcriptVitals("claude", [
      { type: "api-request", params: { model: "claude-opus-5-5", output_config: { effort: "medium" } } },
      { type: "assistant", message: { model: "claude-opus-5-5", usage: { input_tokens: 6, cache_read_input_tokens: 120000, cache_creation_input_tokens: 4000, output_tokens: 300 } } },
      { type: "assistant", isSidechain: true, message: { model: "claude-haiku-4-5", usage: { input_tokens: 9 } } },
    ]),
    { contextPct: 12, model: "claude-opus-5-5", effort: "medium", used: 124006, window: 1000000 },
  );
});

test("transcriptVitals claude: a later assistant record wins; a synthetic one changes nothing", () => {
  const real = (n) => ({ type: "assistant", message: { model: "claude-sonnet-4-5", usage: { input_tokens: n } } });
  const later = transcriptVitals("claude", [real(100), real(50000)]);
  assert.equal(later.used, 50000);
  assert.equal(later.contextPct, 25);
  // a synthetic reply (zero usage) after a real one: the real reply's figures hold
  for (const usage of [{ input_tokens: 0, output_tokens: 0 }, { input_tokens: 9 }]) {
    const out = transcriptVitals("claude", [real(50000), { type: "assistant", message: { model: "<synthetic>", usage } }]);
    assert.equal(out.model, "claude-sonnet-4-5");
    assert.equal(out.used, 50000);
    assert.equal(out.window, 200000);
    assert.equal(out.contextPct, 25);
  }
  // a synthetic reply alone gives nothing
  assert.deepEqual(transcriptVitals("claude", [{ type: "assistant", message: { model: "<synthetic>", usage: { input_tokens: 0 } } }]), NONE);
  // an assistant record without an object usage carries no `used`
  assert.equal(transcriptVitals("claude", [{ type: "assistant", message: { model: "claude-sonnet-4-5" } }]).used, null);
});

test("transcriptVitals codex: contract example (the log's window wins)", () => {
  assert.deepEqual(
    transcriptVitals("codex", [
      { type: "turn_context", payload: { model: "gpt-6.2-sol", effort: "high" } },
      { type: "event_msg", payload: { type: "token_count", info: { last_token_usage: { input_tokens: 34432, output_tokens: 240, total_tokens: 34672 }, model_context_window: 475000 } } },
    ]),
    { contextPct: 7, model: "gpt-6.2-sol", effort: "high", used: 34672, window: 475000 },
  );
});

test("transcriptVitals codex: input+output without a total, table window without one in the log", () => {
  const out = transcriptVitals("codex", [
    { type: "turn_context", payload: { model: "gpt-5.4-mini", effort: "low" } },
    { type: "event_msg", payload: { type: "token_count", info: { last_token_usage: { input_tokens: 100000, output_tokens: 100000 } } } },
  ]);
  assert.deepEqual(out, { contextPct: 50, model: "gpt-5.4-mini", effort: "low", used: 200000, window: 400000 });
  // model_context_window <= 0 or not finite does not count
  assert.equal(
    transcriptVitals("codex", [
      { type: "turn_context", payload: { model: "gpt-6", effort: null } },
      { type: "event_msg", payload: { type: "token_count", info: { last_token_usage: { total_tokens: 10 }, model_context_window: 0 } } },
    ]).window,
    1050000,
  );
  // info that is not an object carries nothing
  assert.equal(transcriptVitals("codex", [{ type: "event_msg", payload: { type: "token_count", info: null } }]).used, null);
});

test("transcriptVitals codex: the last record wins", () => {
  const tc = (total) => ({ type: "event_msg", payload: { type: "token_count", info: { last_token_usage: { total_tokens: total }, model_context_window: 1000 } } });
  const out = transcriptVitals("codex", [tc(100), { type: "turn_context", payload: { model: "m1", effort: "low" } }, tc(200), { type: "turn_context", payload: { model: "m2", effort: "high" } }]);
  assert.equal(out.used, 200);
  assert.equal(out.model, "m2");
  assert.equal(out.effort, "high");
  assert.equal(out.contextPct, 20);
});

test("transcriptVitals agy: contract example, with and without a window", () => {
  const rec = { type: "PLANNER_RESPONSE", model: "gemini-4-neon-high", input_tokens: 1200, cache_read_tokens: 30000, output_tokens: 80 };
  assert.deepEqual(transcriptVitals("agy", [rec]), { contextPct: null, model: "gemini-4-neon", effort: "high", used: 31200, window: null });
  assert.equal(transcriptVitals("agy", [rec], { "gemini-4-neon": 1000000 }).contextPct, 3);
  assert.equal(transcriptVitals("agy", [rec], { "gemini-4-neon": 1000000 }).window, 1000000);
});

test("transcriptVitals agy: missing token fields count 0, other record types are skipped", () => {
  const out = transcriptVitals("agy", [
    { type: "PLANNER_RESPONSE", model: "claude-opus-5-5-medium", input_tokens: 5, cache_creation_tokens: 7, cache_read_tokens: "x" },
    { type: "USER_INPUT", model: "ignored", input_tokens: 9999 },
  ]);
  assert.equal(out.used, 12);
  assert.equal(out.model, "claude-opus-5-5");
  assert.equal(out.effort, "medium");
  assert.equal(out.window, 1000000);
});

test("transcriptVitals: unknown tool, non-array, no usable record, non-object records", () => {
  assert.deepEqual(transcriptVitals("bash", [{ type: "assistant", message: { usage: { input_tokens: 1 } } }]), NONE);
  assert.deepEqual(transcriptVitals(null, []), NONE);
  for (const bad of [null, undefined, "x", {}, 5]) assert.deepEqual(transcriptVitals("omp", bad), NONE);
  assert.deepEqual(transcriptVitals("omp", []), NONE);
  assert.deepEqual(transcriptVitals("claude", [null, 5, "x", [], {}]), NONE);
  const ok = { type: "assistant", message: { model: "claude-opus-5", usage: { input_tokens: 1000000 } } };
  assert.equal(transcriptVitals("claude", [null, 5, ok, "x"]).contextPct, 100);
});

test("transcriptVitals: an unknown model gives used but no percent", () => {
  const out = transcriptVitals("claude", [{ type: "assistant", message: { model: "mystery-9", usage: { input_tokens: 100 } } }]);
  assert.deepEqual(out, { contextPct: null, model: "mystery-9", effort: null, used: 100, window: null });
});

// ---- merge

test("merge: the label wins field by field", () => {
  assert.deepEqual(
    merge({ contextPct: 40, model: null, effort: null }, { contextPct: 12, model: "claude-opus-5-5", effort: "medium" }),
    { contextPct: 40, model: "claude-opus-5-5", effort: "medium", source: "label" },
  );
  assert.deepEqual(
    merge({ contextPct: 40, model: "m-label", effort: "low" }, { contextPct: 12, model: "m-tr", effort: "high" }),
    { contextPct: 40, model: "m-label", effort: "low", source: "label" },
  );
});

test("merge: the transcript fills in when the label has nothing", () => {
  assert.deepEqual(
    merge({ contextPct: null, model: null, effort: null }, { contextPct: 12, model: "m", effort: "e" }),
    { contextPct: 12, model: "m", effort: "e", source: "transcript" },
  );
  assert.deepEqual(merge(null, { contextPct: 12, model: "m", effort: null }), { contextPct: 12, model: "m", effort: null, source: "transcript" });
});

test("merge: source is only set by a context percent", () => {
  assert.equal(merge(null, null).source, null);
  assert.deepEqual(merge(null, null), { contextPct: null, model: null, effort: null, source: null });
  assert.deepEqual(merge({ contextPct: null, model: "x", effort: null }, null), { contextPct: null, model: "x", effort: null, source: null });
  assert.equal(merge({ contextPct: null, model: "x", effort: null }, { contextPct: null, model: "y", effort: null }).model, "x");
  assert.equal(merge({ contextPct: 0, model: null, effort: null }, { contextPct: 9, model: null, effort: null }).contextPct, 0);
  assert.equal(merge({ contextPct: 0, model: null, effort: null }, null).source, "label");
});

test("merge: accepts the full transcriptVitals and fromLabels results", () => {
  const out = merge(fromLabels({ "agent.model": "opus" }), transcriptVitals("claude", [{ type: "assistant", message: { model: "claude-opus-5", usage: { input_tokens: 500000 } } }]));
  assert.deepEqual(out, { contextPct: 50, model: "opus", effort: null, source: "transcript" });
});

// ---- publishable

test("publishable: contract example and its follow-ups", () => {
  const by = { t3: { contextPct: 40, model: "opus", effort: null } };
  const p = publishable(by, null, 1000);
  assert.deepEqual(p, { v: 1, at: 1000, by: { t3: { contextPct: 40, model: "opus", effort: null, at: 1000 } } });
  assert.equal(publishable(by, p, 30000), null);
  assert.equal(publishable(by, p, 1000 + HEARTBEAT_MS - 1), null);
  assert.deepEqual(publishable(by, p, 61000), { v: 1, at: 61000, by: { t3: { contextPct: 40, model: "opus", effort: null, at: 61000 } } });
  const changed = publishable({ t3: { contextPct: 41, model: "opus", effort: null } }, p, 2000);
  assert.deepEqual(changed, { v: 1, at: 2000, by: { t3: { contextPct: 41, model: "opus", effort: null, at: 2000 } } });
});

test("publishable: a model or effort change, an added or removed address writes", () => {
  const by = { a: { contextPct: 1, model: "m", effort: null } };
  const p = publishable(by, null, 10);
  assert.notEqual(publishable({ a: { contextPct: 1, model: "m2", effort: null } }, p, 11), null);
  assert.notEqual(publishable({ a: { contextPct: 1, model: "m", effort: "high" } }, p, 11), null);
  const added = publishable({ ...by, b: { contextPct: 2, model: null, effort: null } }, p, 11);
  assert.deepEqual(Object.keys(added.by).sort(), ["a", "b"]);
  assert.deepEqual(publishable({}, p, 11), { v: 1, at: 11, by: {} });
});

test("publishable: entries whose three fields are all null are left out", () => {
  const p = publishable({ a: { contextPct: 1, model: null, effort: null }, b: { contextPct: null, model: null, effort: null } }, null, 5);
  assert.deepEqual(Object.keys(p.by), ["a"]);
  assert.equal(publishable({ b: { contextPct: null, model: null, effort: null } }, null, 5), null);
  // a null entry that stays null is not a change
  assert.equal(publishable({ a: { contextPct: 1, model: null, effort: null }, b: { contextPct: null, model: null, effort: null } }, p, 6), null);
});

test("publishable: nothing to say, nothing to write", () => {
  assert.equal(publishable({}, null, 1), null);
  assert.equal(publishable({}, { v: 1, at: 1, by: {} }, 999999), null); // heartbeat needs an entry
});

test("publishable: the heartbeat re-writes an unchanged value only after HEARTBEAT_MS", () => {
  const by = { a: { contextPct: 1, model: "m", effort: null } };
  const p = publishable(by, null, 0);
  assert.equal(publishable(by, p, HEARTBEAT_MS - 1), null);
  assert.notEqual(publishable(by, p, HEARTBEAT_MS), null);
});

// ---- parseVitals

test("parseVitals: contract example, entries expire after 5 minutes", () => {
  const p = publishable({ t3: { contextPct: 40, model: "opus", effort: null } }, null, 1000);
  assert.equal(parseVitals({ ...p, v: 2 }, 2000), null);
  assert.deepEqual(parseVitals(p, 301000), { t3: { contextPct: 40, model: "opus", effort: null, at: 1000 } });
  assert.deepEqual(parseVitals(p, 301001), {});
  assert.deepEqual(parseVitals(p, 2000), { t3: { contextPct: 40, model: "opus", effort: null, at: 1000 } });
});

test("parseVitals: null for another version or a malformed shape", () => {
  const ok = { v: 1, at: 1, by: {} };
  assert.deepEqual(parseVitals(ok, 5), {});
  for (const bad of [null, undefined, 5, "x", [], { ...ok, v: 2 }, { ...ok, v: "1" }, { at: 1, by: {} }, { ...ok, at: NaN }, { ...ok, at: "1" }, { v: 1, by: {} }, { v: 1, at: 1 }, { ...ok, by: "x" }, { ...ok, by: null }]) {
    assert.equal(parseVitals(bad, 5), null, JSON.stringify(bad));
  }
});

test("parseVitals: entries are validated one by one", () => {
  const out = parseVitals(
    {
      v: 1,
      at: 1,
      by: {
        good: { contextPct: 10, model: "m", effort: "e", at: 100 },
        noAt: { contextPct: 10, model: "m", effort: null },
        badAt: { contextPct: 10, model: "m", effort: null, at: "100" },
        allNull: { contextPct: null, model: null, effort: null, at: 100 },
        emptyStrings: { contextPct: null, model: "", effort: "", at: 100 },
        nonObject: 5,
        nul: null,
        lax: { contextPct: "x", model: 5, effort: "e2", at: 100 },
        "": { contextPct: 10, model: "m", effort: null, at: 100 },
      },
    },
    200,
  );
  assert.deepEqual(out, {
    good: { contextPct: 10, model: "m", effort: "e", at: 100 },
    lax: { contextPct: null, model: null, effort: "e2", at: 100 },
  });
});

test("parseVitals: an entry exactly 5 minutes old is kept, older is ignored", () => {
  const by = { a: { contextPct: 1, model: null, effort: null, at: 1000 } };
  assert.ok(parseVitals({ v: 1, at: 1000, by }, 1000 + ENTRY_MAX_AGE_MS).a);
  assert.deepEqual(parseVitals({ v: 1, at: 1000, by }, 1000 + ENTRY_MAX_AGE_MS + 1), {});
});

// ---- roleOf

test("roleOf: trimmed role of a pane", () => {
  assert.equal(roleOf({ v: 1, by: { p1: { role: " reviewer " } } }, "p1"), "reviewer");
  assert.equal(roleOf({ v: 2, by: { p1: { role: "x" } } }, "p1"), null);
});

test("roleOf: cut to 40 characters; blank, missing and malformed are null", () => {
  assert.equal(roleOf({ v: 1, by: { p1: { role: "x".repeat(60) } } }, "p1"), "x".repeat(40));
  assert.equal(roleOf({ v: 1, by: { p1: { role: "   " } } }, "p1"), null);
  assert.equal(roleOf({ v: 1, by: { p1: { role: 5 } } }, "p1"), null);
  assert.equal(roleOf({ v: 1, by: { p1: {} } }, "p1"), null);
  assert.equal(roleOf({ v: 1, by: { p1: { role: "r" } } }, "p2"), null);
  assert.equal(roleOf({ v: 1, by: "x" }, "p1"), null);
  assert.equal(roleOf({ v: 1 }, "p1"), null);
  assert.equal(roleOf({ v: 1, by: { p1: null } }, "p1"), null);
  for (const bad of [null, undefined, 5, "x", []]) assert.equal(roleOf(bad, "p1"), null);
});
