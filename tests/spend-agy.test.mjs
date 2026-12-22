import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { agyModel, agyUsage, price, summarize, ompUsage, claudeUsage } from "../mods/lazuli/core/spend.js";

const R = { "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5, cacheWrite1h: 8 } };
const SCAN = fileURLToPath(new URL("../mods/lazuli/bin/scan.mjs", import.meta.url));
const NOW = Date.parse("2026-12-18T20:00:00Z"); // a Friday; the entries below are the same day in every time zone
const rec = (o = {}) => ({
  type: "PLANNER_RESPONSE", step_index: 4, created_at: "2026-12-18T16:34:17Z", model: "gemini-4-neon-high",
  input_tokens: 1200, cache_read_tokens: 30000, output_tokens: 80, thinking: "…", ...o,
});

// ---- agyModel

test("agyModel: a trailing effort word is split off", () => {
  assert.deepEqual(agyModel("gemini-4-neon-high"), { model: "gemini-4-neon", effort: "high" });
  assert.deepEqual(agyModel("claude-opus-5-5-medium"), { model: "claude-opus-5-5", effort: "medium" });
  for (const e of ["minimal", "low", "medium", "high", "xhigh", "max"]) assert.deepEqual(agyModel(`m-${e}`), { model: "m", effort: e });
  assert.deepEqual(agyModel("gemini-4-neon-HIGH"), { model: "gemini-4-neon", effort: "HIGH" });
});

test("agyModel: no suffix keeps the id; only the trailing word counts", () => {
  assert.deepEqual(agyModel("gemini-4-neon"), { model: "gemini-4-neon", effort: null });
  assert.deepEqual(agyModel("high-model"), { model: "high-model", effort: null });
  assert.deepEqual(agyModel("model-highest"), { model: "model-highest", effort: null });
  assert.deepEqual(agyModel("model-high-x"), { model: "model-high-x", effort: null });
  assert.deepEqual(agyModel("lowmodel"), { model: "lowmodel", effort: null });
});

test("agyModel: non-string or empty id gives both null", () => {
  for (const bad of ["", null, undefined, 5, {}, []]) assert.deepEqual(agyModel(bad), { model: null, effort: null }, String(bad));
});

// ---- agyUsage

test("agyUsage: contract example", () => {
  assert.deepEqual(agyUsage(rec()), {
    tool: "agy", model: "gemini-4-neon", at: Date.parse("2026-12-18T16:34:17Z"),
    tokens: { input: 1200, output: 80, cacheRead: 30000, cacheWrite: 0, cacheWrite1h: 0 }, usd: null, key: "4",
  });
});

test("agyUsage: thinking tokens count as output, cache creation as cache write", () => {
  const e = agyUsage(rec({ thinking_tokens: 50, cache_creation_tokens: 7 }));
  assert.deepEqual(e.tokens, { input: 1200, output: 130, cacheRead: 30000, cacheWrite: 7, cacheWrite1h: 0 });
});

test("agyUsage: a missing or non-finite token field counts 0", () => {
  const e = agyUsage({ type: "PLANNER_RESPONSE", model: "m", input_tokens: "x", output_tokens: NaN, cache_read_tokens: Infinity });
  assert.deepEqual(e.tokens, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cacheWrite1h: 0 });
  assert.equal(e.usd, null);
});

test("agyUsage: key is step_index only when it is an integer", () => {
  assert.equal(agyUsage(rec({ step_index: 0 })).key, "0");
  assert.equal(agyUsage(rec({ step_index: 12 })).key, "12");
  for (const bad of [1.5, "4", null, undefined, NaN]) assert.equal(agyUsage(rec({ step_index: bad })).key, null, String(bad));
});

test("agyUsage: at is null for a missing or unparsable created_at", () => {
  assert.equal(agyUsage(rec({ created_at: "never" })).at, null);
  assert.equal(agyUsage(rec({ created_at: undefined })).at, null);
});

test("agyUsage: other records give null", () => {
  assert.equal(agyUsage({ type: "USER_INPUT", created_at: "2026-12-18T16:34:17Z" }), null);
  assert.equal(agyUsage({ type: "planner_response" }), null);
  for (const bad of [null, undefined, 5, "x", [], {}]) assert.equal(agyUsage(bad), null);
});

// ---- pricing through price()

test("price: Gemini via agy is unpriced and reported in unpriced", () => {
  const e = price(agyUsage(rec()), {});
  assert.equal(e.usd, null);
  assert.equal(price(agyUsage(rec())).usd, null); // the shipped RATES have no Gemini 4 row
  assert.deepEqual(summarize([e], NOW).unpriced, [{ model: "gemini-4-neon", tokens: 31280 }]);
});

test("price: a Claude model used through agy prices at the Claude row of the model agyModel gives", () => {
  const e = price(agyUsage(rec({ model: "claude-opus-5-5-medium", input_tokens: 1000, output_tokens: 100, thinking_tokens: 50, cache_read_tokens: 10000 })), R);
  assert.equal(e.model, "claude-opus-5-5");
  // 1000 * 4 + 150 * 20 + 10000 * 0.2 = 9000 per million
  assert.ok(Math.abs(e.usd - 0.009) < 1e-12, String(e.usd));
  assert.deepEqual(summarize([e], NOW).unpriced, []);
});

// ---- summarize

test("summarize: agy entries land in byTool.agy, byTool always has agy", () => {
  const empty = summarize([], NOW);
  assert.deepEqual(empty.byTool.agy, { usd: 0, tokens: 0 });
  assert.deepEqual(Object.keys(empty.byTool).sort(), ["agy", "claude", "codex", "omp"]);
  const s = summarize([price(agyUsage(rec()), {})], NOW);
  assert.deepEqual(s.byTool.agy, { usd: 0, tokens: 31280 });
  assert.equal(s.week.tokens, 31280);
  assert.equal(s.today.tokens, 31280);
  assert.deepEqual(s.byTool.omp, { usd: 0, tokens: 0 });
  assert.deepEqual(s.byTool.claude, { usd: 0, tokens: 0 });
  assert.deepEqual(s.byTool.codex, { usd: 0, tokens: 0 });
});

test("summarize: omp, claude and codex totals are unchanged by agy entries", () => {
  const omp = ompUsage({ type: "model_usage", timestamp: "2026-12-18T10:00:00.000Z", model: "claude-opus-5-5", usage: { input: 100, output: 10, cacheRead: 1000, cacheWrite: 0, cost: { total: 0.5 } } });
  const claude = price(
    claudeUsage({ type: "assistant", timestamp: "2026-12-18T11:00:00.000Z", message: { id: "m1", model: "claude-opus-5-5", usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 30, cache_creation_input_tokens: 0 } } }),
    R,
  );
  const codex = { tool: "codex", model: "gpt-x", at: Date.parse("2026-12-18T12:00:00.000Z"), tokens: { input: 5, output: 6, cacheRead: 7, cacheWrite: 0, cacheWrite1h: 0 }, usd: 0.25, key: null };
  const base = summarize([omp, claude, codex], NOW);
  const withAgy = summarize([omp, claude, codex, price(agyUsage(rec()), {})], NOW);
  for (const t of ["omp", "claude", "codex"]) assert.deepEqual(withAgy.byTool[t], base.byTool[t], t);
  assert.deepEqual(base.byTool.omp, { usd: 0.5, tokens: 1110 });
  assert.equal(base.byTool.claude.tokens, 60);
  assert.deepEqual(base.byTool.codex, { usd: 0.25, tokens: 18 });
  assert.deepEqual(base.byTool.agy, { usd: 0, tokens: 0 });
  assert.equal(withAgy.week.tokens, base.week.tokens + 31280);
  assert.equal(withAgy.week.usd, base.week.usd);
});

// ---- scan.mjs usage with an agy root

async function runUsage(options) {
  const run = spawnSync(process.execPath, [SCAN, "usage", JSON.stringify(options)], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout);
}

test("scan usage: agy transcript.jsonl counts under byTool.agy, once per step_index, full transcript ignored", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lazuli-agy-"));
  try {
    const root = join(dir, "brain");
    const logs = join(root, "conv-1", ".system_generated", "logs");
    await mkdir(logs, { recursive: true });
    const lines = [
      rec({ step_index: 1 }),
      rec({ step_index: 1 }), // the same step again: counted once per file
      rec({ step_index: 2, input_tokens: 10, cache_read_tokens: 0, output_tokens: 5, thinking_tokens: 5 }),
      { type: "USER_INPUT", created_at: "2026-12-18T16:00:00Z" },
    ].map((r) => JSON.stringify(r));
    await writeFile(join(logs, "transcript.jsonl"), lines.join("\n") + "\nnot json\n");
    await writeFile(join(logs, "transcript_full.jsonl"), lines.join("\n") + "\n"); // repeats the same steps
    const report = await runUsage({ now: NOW, roots: { omp: null, claude: null, codex: null, agy: root }, cache: join(dir, "cache.json"), rates: {} });
    assert.equal(report.byTool.agy.tokens, 31280 + 20);
    assert.equal(report.byTool.agy.usd, 0);
    assert.equal(report.byTool.claude.tokens, 0);
    assert.equal(report.byTool.omp.tokens, 0);
    assert.equal(report.byTool.codex.tokens, 0);
    assert.deepEqual(report.unpriced, [{ model: "gemini-4-neon", tokens: 31300 }]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("scan usage: roots.agy null reads nothing; byTool.agy still exists", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lazuli-agy-"));
  try {
    const report = await runUsage({ now: NOW, roots: { omp: null, claude: null, codex: null, agy: null }, cache: join(dir, "cache.json"), rates: {} });
    assert.deepEqual(report.byTool.agy, { usd: 0, tokens: 0 });
    assert.equal(report.week.tokens, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
