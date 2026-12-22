import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// `node scan.mjs limits` end to end: temp roots and a temp HOME only, never the developer's files.
const SCAN = fileURLToPath(new URL("../mods/lazuli/bin/scan.mjs", import.meta.url));
const ZSTD = ["zstd", "/opt/homebrew/bin/zstd", "/usr/local/bin/zstd"].find((bin) => {
  const r = spawnSync(bin, ["-V"], { encoding: "utf8" });
  return !r.error && r.status === 0;
});

const NOW = Date.parse("2026-12-21T12:00:00Z");
const MIN = 60000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const iso = (ms) => new Date(ms).toISOString();
const jl = (...recs) => recs.map((r) => JSON.stringify(r)).join("\n") + "\n";

function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "lazuli-scan-limits-"));
  const paths = { codex: join(dir, "codex"), claudeCache: join(dir, "statusline", ".usage-cache.json"), quotas: join(dir, "quotas") };
  mkdirSync(paths.codex, { recursive: true });
  mkdirSync(join(dir, "statusline"), { recursive: true });
  mkdirSync(paths.quotas, { recursive: true });
  return { dir, ...paths, done: () => rmSync(dir, { recursive: true, force: true }) };
}

function run(sb, input = {}) {
  const arg = { now: NOW, roots: { codex: sb.codex, claudeCache: sb.claudeCache, quotas: sb.quotas }, ...input };
  const r = spawnSync(process.execPath, [SCAN, "limits", JSON.stringify(arg)], { encoding: "utf8", env: { ...process.env, HOME: sb.dir } });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return JSON.parse(r.stdout);
}

function raw(args) {
  return spawnSync(process.execPath, [SCAN, ...args], { encoding: "utf8", env: { ...process.env, HOME: tmpdir() } });
}

function touch(file, mtimeMs) {
  utimesSync(file, mtimeMs / 1000, mtimeMs / 1000);
}

/** A Codex `token_count` record holding the account limits. */
function rate({ at = NOW - MIN, five = 42, week = 10, resets5 = NOW + HOUR, resetsW = NOW + 3 * DAY, plan = "plus", over = {} } = {}) {
  return {
    timestamp: iso(at),
    type: "event_msg",
    payload: {
      type: "token_count",
      info: null,
      rate_limits: {
        limit_id: "codex",
        limit_name: null,
        primary: { used_percent: five, window_minutes: 300, resets_at: resets5 / 1000 },
        secondary: { used_percent: week, window_minutes: 10080, resets_at: resetsW / 1000 },
        plan_type: plan,
        ...over,
      },
    },
  };
}

function rollout(sb, name, text, { day = "2026/12/20", mtime = NOW - 1000 * 1000 } = {}) {
  const dir = join(sb.codex, ...day.split("/"));
  mkdirSync(dir, { recursive: true });
  const file = join(dir, name);
  writeFileSync(file, text);
  touch(file, mtime);
  return file;
}

function zst(file, text, mtime = NOW - 1000 * 1000) {
  const tmp = `${file}.plain`;
  writeFileSync(tmp, text);
  const r = spawnSync(ZSTD, ["-q", "-f", "-o", file, tmp]);
  rmSync(tmp);
  assert.equal(r.status, 0, "zstd failed to compress the fixture");
  touch(file, mtime);
}

function quota(provider, over = {}) {
  return {
    v: 1,
    provider,
    source: "herdr-usage",
    at: NOW - MIN,
    fiveHour: { pct: 20, resets: NOW + HOUR },
    week: { pct: 5, resets: NOW + 3 * DAY },
    ...over,
  };
}

// ---- argument handling and frame

test("a non-object argument and an unknown subcommand exit 2", () => {
  for (const arg of ["[]", '"x"', "1", "null", "{x"]) assert.equal(raw(["limits", arg]).status, 2, arg);
  assert.equal(raw(["limit"]).status, 2);
});

test("nothing on disk: no limits, every source absent, at is now", () => {
  const sb = sandbox();
  try {
    const out = run(sb, { roots: { codex: join(sb.dir, "nope"), claudeCache: join(sb.dir, "nope.json"), quotas: join(sb.dir, "nope-q") } });
    assert.deepEqual(out, { version: 1, at: NOW, limits: [], sources: { codex: "absent", claude: "absent", quotas: "absent" } });
  } finally {
    sb.done();
  }
});

test("a null root skips that source (absent) even when it exists", () => {
  const sb = sandbox();
  try {
    rollout(sb, "rollout-a.jsonl", jl(rate()));
    writeFileSync(sb.claudeCache, JSON.stringify({ fiveHour: 10, fiveHourResets: iso(NOW + HOUR) }));
    writeFileSync(join(sb.quotas, "claude.json"), JSON.stringify(quota("anthropic")));
    const out = run(sb, { roots: { codex: null, claudeCache: null, quotas: null } });
    assert.deepEqual(out.limits, []);
    assert.deepEqual(out.sources, { codex: "absent", claude: "absent", quotas: "absent" });
  } finally {
    sb.done();
  }
});

// ---- codex

test("codex: 5h and week of the newest record per window; other limit ids, names and windows are ignored", () => {
  const sb = sandbox();
  try {
    const older = rate({ at: NOW - 30 * MIN, five: 11, week: 12 });
    const newer = rate({ at: NOW - 2 * MIN, five: 42, week: 10, plan: "pro" });
    const spark = rate({ at: NOW - MIN, five: 99, week: 99, over: { limit_name: "gpt-6-spark" } });
    const other = rate({ at: NOW - MIN, five: 98, week: 98, over: { limit_id: "other" } });
    const odd = rate({ at: NOW - MIN });
    odd.payload.rate_limits.primary.window_minutes = 60;
    odd.payload.rate_limits.secondary.window_minutes = 43200;
    rollout(sb, "rollout-2026-12-20T10-00-00-aaa.jsonl", jl(older, { type: "event_msg", payload: { type: "agent_message" } }, newer, spark, other, odd));
    const out = run(sb);
    assert.equal(out.sources.codex, "ok");
    assert.deepEqual(out.limits, [
      { tool: "codex", window: "5h", usedPct: 42, resetsAt: NOW + HOUR, at: NOW - 2 * MIN, source: "codex-session", plan: "pro" },
      { tool: "codex", window: "week", usedPct: 10, resetsAt: NOW + 3 * DAY, at: NOW - 2 * MIN, source: "codex-session", plan: "pro" },
    ]);
  } finally {
    sb.done();
  }
});

test("codex: only the 3 newest rollouts of the last 8 days in day folders of the last 9 days are read", () => {
  const sb = sandbox();
  try {
    // four fresh files: the one with the oldest mtime carries the newest record, so reading it would win
    rollout(sb, "rollout-a.jsonl", jl(rate({ at: NOW - 3 * HOUR, five: 31 })), { mtime: NOW - 3 * HOUR });
    rollout(sb, "rollout-b.jsonl", jl(rate({ at: NOW - 2 * HOUR, five: 32 })), { mtime: NOW - 2 * HOUR });
    rollout(sb, "rollout-c.jsonl", jl(rate({ at: NOW - HOUR, five: 33 })), { mtime: NOW - HOUR });
    rollout(sb, "rollout-d.jsonl", jl(rate({ at: NOW - 30 * MIN, five: 99 })), { mtime: NOW - 4 * HOUR });
    // too old: a day folder beyond 9 days, and a file not modified for 8+ days
    rollout(sb, "rollout-old.jsonl", jl(rate({ at: NOW - 20 * MIN, five: 97 })), { day: "2026/11/01", mtime: NOW - MIN });
    rollout(sb, "rollout-stale.jsonl", jl(rate({ at: NOW - 10 * MIN, five: 96 })), { mtime: NOW - 8 * DAY - HOUR });
    // not rollouts
    rollout(sb, "notes.jsonl", jl(rate({ at: NOW - MIN, five: 95 })));
    const out = run(sb);
    const five = out.limits.find((l) => l.window === "5h");
    assert.equal(five.usedPct, 33, "the newest record among the 3 newest files");
  } finally {
    sb.done();
  }
});

test("codex: only each file's last 512 KiB is read; sources.codex is ok when files were read", () => {
  const sb = sandbox();
  try {
    const filler = jl({ type: "custom", customType: "noise", data: "x".repeat(1000) }).repeat(700); // ≈ 700 KB
    rollout(sb, "rollout-a.jsonl", jl(rate({ five: 77 })) + filler);
    const out = run(sb);
    assert.deepEqual(out.limits, []);
    assert.equal(out.sources.codex, "ok");
  } finally {
    sb.done();
  }
});

test("codex: a window whose reset has passed reads 0% with no reset time", () => {
  const sb = sandbox();
  try {
    rollout(sb, "rollout-a.jsonl", jl(rate({ at: NOW - 6 * HOUR, five: 90, resets5: NOW - HOUR })));
    const five = run(sb).limits.find((l) => l.window === "5h");
    assert.equal(five.usedPct, 0);
    assert.equal(five.resetsAt, null);
  } finally {
    sb.done();
  }
});

test("codex .jsonl.zst rollouts are read through zstd -dc; unreadable ones make the source unreadable", async (t) => {
  if (!ZSTD) return t.skip("no zstd binary");
  const sb = sandbox();
  try {
    const dir = join(sb.codex, "2026", "12", "20");
    mkdirSync(dir, { recursive: true });
    zst(join(dir, "rollout-z.jsonl.zst"), jl(rate({ at: NOW - 5 * MIN, five: 61, week: 62 })), NOW - HOUR);
    const ok = run(sb);
    assert.equal(ok.sources.codex, "ok");
    assert.deepEqual(ok.limits.map((l) => [l.window, l.usedPct, l.source]), [["5h", 61, "codex-session"], ["week", 62, "codex-session"]]);
  } finally {
    sb.done();
  }
  const sb2 = sandbox();
  try {
    const dir = join(sb2.codex, "2026", "12", "20");
    mkdirSync(dir, { recursive: true });
    const bad = join(dir, "rollout-bad.jsonl.zst");
    writeFileSync(bad, "not compressed\n");
    touch(bad, NOW - HOUR);
    const out = run(sb2);
    assert.deepEqual(out.limits, []);
    assert.equal(out.sources.codex, "unreadable");
  } finally {
    sb2.done();
  }
});

// ---- claude statusline cache

test("claude: the statusline cache with its mtime as the reading time; week takes the highest of peak and samples of the same window", () => {
  const sb = sandbox();
  try {
    const resets5 = NOW + 2 * HOUR;
    const resetsW = NOW + 4 * DAY;
    writeFileSync(
      sb.claudeCache,
      JSON.stringify({
        fiveHour: 30,
        fiveHourResets: iso(resets5),
        sevenDay: 50,
        sevenDayResets: iso(resetsW),
        week: { resets: iso(resetsW), peak: 70, samples: [[1, 80], [2, 60]] },
      }),
    );
    touch(sb.claudeCache, NOW - 60 * 1000);
    const out = run(sb);
    assert.equal(out.sources.claude, "ok");
    assert.deepEqual(out.limits, [
      { tool: "claude", window: "5h", usedPct: 30, resetsAt: resets5, at: NOW - 60000, source: "claude-statusline", plan: null },
      { tool: "claude", window: "week", usedPct: 80, resetsAt: resetsW, at: NOW - 60000, source: "claude-statusline", plan: null },
    ]);
  } finally {
    sb.done();
  }
});

test("claude: a passed reset reads 0%; invalid JSON and an oversized file are unreadable; a missing one is absent", () => {
  const sb = sandbox();
  try {
    writeFileSync(sb.claudeCache, JSON.stringify({ fiveHour: 90, fiveHourResets: iso(NOW - HOUR) }));
    touch(sb.claudeCache, NOW - 6 * HOUR);
    const out = run(sb);
    assert.deepEqual(out.limits.map((l) => [l.window, l.usedPct, l.resetsAt]), [["5h", 0, null]]);

    writeFileSync(sb.claudeCache, "{not json");
    assert.deepEqual(run(sb), { version: 1, at: NOW, limits: [], sources: { codex: "absent", claude: "unreadable", quotas: "absent" } });

    writeFileSync(sb.claudeCache, JSON.stringify({ fiveHour: 10, pad: "x".repeat(70 * 1024) }));
    const big = run(sb);
    assert.equal(big.sources.claude, "unreadable");
    assert.deepEqual(big.limits, []);

    rmSync(sb.claudeCache);
    assert.equal(run(sb).sources.claude, "absent");
  } finally {
    sb.done();
  }
});

// ---- quota files

test("quotas: *.json files in name order, each validated; they join the other sources and the newest reading wins", () => {
  const sb = sandbox();
  try {
    writeFileSync(sb.claudeCache, JSON.stringify({ fiveHour: 55, fiveHourResets: iso(NOW + HOUR), sevenDay: 56, sevenDayResets: iso(NOW + 3 * DAY) }));
    touch(sb.claudeCache, NOW - 5 * MIN);
    writeFileSync(join(sb.quotas, "a-claude.json"), JSON.stringify(quota("anthropic"))); // at NOW - 1 min: newer than the cache
    writeFileSync(join(sb.quotas, "b-codex.json"), JSON.stringify(quota("openai", { fiveHour: { pct: 7, resets: NOW + 2 * HOUR }, week: undefined })));
    writeFileSync(join(sb.quotas, "c-gemini.json"), JSON.stringify(quota("google", { account: "work" })));
    writeFileSync(join(sb.quotas, "readme.txt"), "not json");
    const out = run(sb);
    assert.equal(out.sources.quotas, "ok");
    const key = (l) => `${l.tool}/${l.window}`;
    assert.deepEqual(out.limits.map((l) => [key(l), l.usedPct, l.source]), [
      ["claude/5h", 20, "quota-file"],
      ["claude/week", 5, "quota-file"],
      ["codex/5h", 7, "quota-file"],
      ["agy/5h", 20, "quota-file"],
      ["agy/week", 5, "quota-file"],
    ]);
  } finally {
    sb.done();
  }
});

test("quotas: invalid observations contribute nothing; the source is still ok when files were present", () => {
  const sb = sandbox();
  try {
    const bad = {
      "future.json": quota("anthropic", { at: NOW + HOUR }),
      "range.json": quota("anthropic", { fiveHour: { pct: 120, resets: NOW + HOUR } }),
      "reset-far.json": quota("anthropic", { fiveHour: { pct: 10, resets: NOW + 6 * HOUR } }),
      "provider.json": quota("nobody"),
      "version.json": { ...quota("anthropic"), v: 2 },
      "account.json": quota("anthropic", { account: "Bad Name" }),
    };
    for (const [name, body] of Object.entries(bad)) writeFileSync(join(sb.quotas, name), JSON.stringify(body));
    writeFileSync(join(sb.quotas, "garbage.json"), "{{{");
    writeFileSync(join(sb.quotas, "big.json"), JSON.stringify({ ...quota("anthropic"), pad: "x".repeat(9000) }));
    const out = run(sb);
    assert.deepEqual(out.limits, []);
    assert.equal(out.sources.quotas, "ok");
  } finally {
    sb.done();
  }
});

test("quotas: at most 32 files in name order are read; a symlink is not followed", () => {
  const sb = sandbox();
  try {
    for (let i = 0; i < 32; i++) writeFileSync(join(sb.quotas, `a${String(i).padStart(2, "0")}.json`), "{}");
    writeFileSync(join(sb.quotas, "z-claude.json"), JSON.stringify(quota("anthropic"))); // the 33rd name
    const outside = join(sb.dir, "outside.json");
    writeFileSync(outside, JSON.stringify(quota("openai")));
    symlinkSync(outside, join(sb.quotas, "0-link.json")); // sorts first, so it is within the 32
    const out = run(sb);
    assert.deepEqual(out.limits, []);
  } finally {
    sb.done();
  }
});

// ---- tools filter, skipped sources

test("tools: other tools' entries are dropped and a tool that is off reports its source absent", () => {
  const sb = sandbox();
  try {
    rollout(sb, "rollout-a.jsonl", jl(rate()));
    writeFileSync(sb.claudeCache, JSON.stringify({ fiveHour: 10, fiveHourResets: iso(NOW + HOUR) }));
    const onlyClaude = run(sb, { tools: ["claude"] });
    assert.deepEqual(onlyClaude.limits.map((l) => l.tool), ["claude"]);
    assert.equal(onlyClaude.sources.codex, "absent");
    assert.equal(onlyClaude.sources.claude, "ok");
    const onlyCodex = run(sb, { tools: ["codex"] });
    assert.deepEqual([...new Set(onlyCodex.limits.map((l) => l.tool))], ["codex"]);
    assert.equal(onlyCodex.sources.claude, "absent");
    assert.equal(onlyCodex.sources.codex, "ok");
    const none = run(sb, { tools: ["bogus"] });
    assert.deepEqual(none.limits, []);
    assert.equal(none.sources.codex, "absent");
    assert.equal(none.sources.claude, "absent");
  } finally {
    sb.done();
  }
});

// ---- guard

test("token-file guard: sentinel files named *token*, auth.json, .credentials.json are never read", () => {
  const sb = sandbox();
  try {
    // the Claude cache path itself is named like a token file
    const tokenCache = join(sb.dir, "statusline", "token-usage-cache.json");
    writeFileSync(tokenCache, JSON.stringify({ fiveHour: 99, fiveHourResets: iso(NOW + HOUR) }));
    // a Codex rollout whose name says token
    rollout(sb, "rollout-token-a.jsonl", jl(rate({ five: 99 })));
    // quota files with guarded names: valid content, never read
    for (const name of ["token.json", "my-token.json", "auth.json", ".credentials.json"]) {
      writeFileSync(join(sb.quotas, name), JSON.stringify(quota("anthropic", { fiveHour: { pct: 99, resets: NOW + HOUR } })));
    }
    writeFileSync(join(sb.quotas, "x.key"), JSON.stringify(quota("anthropic")));
    const out = run(sb, { roots: { codex: sb.codex, claudeCache: tokenCache, quotas: sb.quotas } });
    assert.deepEqual(out.limits, []);
    assert.deepEqual(out.sources, { codex: "absent", claude: "absent", quotas: "absent" });
  } finally {
    sb.done();
  }
});
