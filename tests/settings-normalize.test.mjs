import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeSettings, STATS_INTERVALS, USAGE_SOURCES } from "../mods/lazuli/sys/state.js";

test("empty or non-object input gives the defaults", () => {
  for (const raw of [undefined, null, 5, "x", [], {}]) {
    const s = normalizeSettings(raw);
    assert.deepEqual(s.features, { agentTasks: true, machineStats: true, usage: true }, String(raw));
    assert.deepEqual(s.stats, { interval: 10, remote: false });
    assert.deepEqual(s.usage, { sources: { omp: true, claude: true, codex: true, agy: true } });
  }
  assert.deepEqual([...STATS_INTERVALS], [10, 30, 60]);
  assert.deepEqual([...USAGE_SOURCES], ["omp", "claude", "codex", "agy"]);
});

test("features: booleans kept, other types fall back to true, unknown fields kept", () => {
  const s = normalizeSettings({ features: { agentTasks: false, machineStats: "no", usage: 0, extra: 1 } });
  assert.deepEqual(s.features, { agentTasks: false, machineStats: true, usage: true, extra: 1 });
  assert.equal(normalizeSettings({ features: { usage: false } }).features.usage, false);
});

test("a non-object features, stats, usage or usage.sources reads as {}", () => {
  for (const bad of ["x", 5, null, [], true]) {
    const s = normalizeSettings({ features: bad, stats: bad, usage: bad });
    assert.deepEqual(s.features, { agentTasks: true, machineStats: true, usage: true });
    assert.deepEqual(s.stats, { interval: 10, remote: false });
    assert.equal(s.usage.sources.agy, true);
    assert.deepEqual(normalizeSettings({ usage: { sources: bad } }).usage.sources, { omp: true, claude: true, codex: true, agy: true });
  }
});

test("stats.interval only from STATS_INTERVALS", () => {
  for (const ok of [10, 30, 60]) assert.equal(normalizeSettings({ stats: { interval: ok } }).stats.interval, ok);
  for (const bad of [5, 15, 0, -10, 30.5, "30", null, NaN, undefined, {}]) assert.equal(normalizeSettings({ stats: { interval: bad } }).stats.interval, 10, String(bad));
});

test("stats.remote is true only for boolean true", () => {
  assert.equal(normalizeSettings({ stats: { remote: true } }).stats.remote, true);
  assert.equal(normalizeSettings({ stats: { remote: false } }).stats.remote, false);
  for (const bad of ["true", 1, null, {}]) assert.equal(normalizeSettings({ stats: { remote: bad } }).stats.remote, false, String(bad));
});

test("usage.sources: each tool a boolean, wrong types fall back to true, unknown tools kept", () => {
  const s = normalizeSettings({ usage: { sources: { omp: false, claude: "off", codex: 0, agy: false, gemini: false }, keep: 1 } });
  assert.deepEqual(s.usage.sources, { omp: false, claude: true, codex: true, agy: false, gemini: false });
  assert.equal(s.usage.keep, 1);
});

test("a settings file without the new fields reads them as defaults and keeps other fields", () => {
  const s = normalizeSettings({ language: "en", custom: { a: 1 } });
  assert.equal(s.custom.a, 1);
  assert.equal(s.stats.interval, 10);
  assert.equal(s.features.usage, true);
});

test("unknown fields inside stats are kept; input is not mutated", () => {
  const raw = { stats: { interval: 99, note: "x" }, usage: { sources: { omp: false } } };
  const copy = JSON.parse(JSON.stringify(raw));
  const s = normalizeSettings(raw);
  assert.equal(s.stats.note, "x");
  assert.equal(s.stats.interval, 10);
  assert.deepEqual(raw, copy);
});
