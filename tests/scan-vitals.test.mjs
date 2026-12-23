import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// `node scan.mjs vitals` end to end: temp roots and a temp HOME only, never the developer's files.
const SCAN = fileURLToPath(new URL("../mods/lazuli/bin/scan.mjs", import.meta.url));
const ZSTD = ["zstd", "/opt/homebrew/bin/zstd", "/usr/local/bin/zstd"].find((bin) => {
  const r = spawnSync(bin, ["-V"], { encoding: "utf8" });
  return !r.error && r.status === 0;
});

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const jl = (...recs) => recs.map((r) => JSON.stringify(r)).join("\n") + "\n";
const EMPTY = { contextPct: null, model: null, effort: null, used: null, window: null };

function sandbox() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "lazuli-scan-vitals-")));
  const home = join(dir, "claude-home");
  const gemini = join(dir, "agy");
  const roots = { omp: join(dir, "omp"), claude: join(home, "projects"), codex: join(dir, "codex"), agy: join(gemini, "brain") };
  for (const r of Object.values(roots)) mkdirSync(r, { recursive: true });
  return { dir, home, gemini, roots, done: () => rmSync(dir, { recursive: true, force: true }) };
}

function run(sb, agents) {
  const r = spawnSync(process.execPath, [SCAN, "vitals", JSON.stringify({ agents, roots: sb.roots, cache: join(sb.dir, "vitals-cache.json") })], {
    encoding: "utf8",
    env: { ...process.env, HOME: sb.dir },
  });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return JSON.parse(r.stdout);
}

function raw(args) {
  return spawnSync(process.execPath, [SCAN, ...args], { encoding: "utf8", env: { ...process.env, HOME: tmpdir() } });
}

function claudeSession(sb, id, lines, project = "proj-a") {
  const dir = join(sb.roots.claude, project);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${id}.jsonl`);
  writeFileSync(file, lines);
  return file;
}

function codexDay(sb, day = "2026/12/20") {
  const dir = join(sb.roots.codex, ...day.split("/"));
  mkdirSync(dir, { recursive: true });
  return dir;
}

function agyFile(sb, id, lines) {
  const logs = join(sb.roots.agy, id, ".system_generated", "logs");
  mkdirSync(logs, { recursive: true });
  const file = join(logs, "transcript.jsonl");
  writeFileSync(file, lines);
  return file;
}

function zst(file, text) {
  const tmp = `${file}.plain`;
  writeFileSync(tmp, text);
  const r = spawnSync(ZSTD, ["-q", "-f", "-o", file, tmp]);
  rmSync(tmp);
  assert.equal(r.status, 0, "zstd failed to compress the fixture");
}

const ompReply = (model, extra) => ({ type: "message", message: { role: "assistant", model, ...extra } });
const claudeReply = (model, usage, extra = {}) => ({ type: "assistant", message: { model, usage }, ...extra });
const codexTurn = (model, effort) => ({ type: "turn_context", payload: { model, effort } });
const codexCount = (total, window) => ({ type: "event_msg", payload: { type: "token_count", info: { last_token_usage: { total_tokens: total }, model_context_window: window } } });

// ---- argument handling

test("a non-object argument exits 2; no agents is an empty answer", () => {
  for (const arg of ["[1]", '"x"', "3", "null", "{bad"]) assert.equal(raw(["vitals", arg]).status, 2, arg);
  const sb = sandbox();
  try {
    const out = run(sb, []);
    assert.equal(out.version, 1);
    assert.equal(typeof out.at, "number");
    assert.deepEqual(out.agents, {});
  } finally {
    sb.done();
  }
});

// ---- omp

test("omp: context from the last reply, model without provider, effort from the last level change", () => {
  const sb = sandbox();
  try {
    const file = join(sb.dir, "omp.jsonl");
    writeFileSync(
      file,
      jl(
        { type: "model_change", model: "anthropic/claude-opus-5-5" },
        { type: "thinking_level_change", thinkingLevel: "low" },
        { type: "thinking_level_change", thinkingLevel: "high" },
        ompReply("anthropic/claude-opus-5-5", { contextSnapshot: { promptTokens: 250000 } }),
      ),
    );
    const out = run(sb, [{ key: "a", tool: "omp", session: file }]);
    assert.deepEqual(out.agents.a, { tool: "omp", file, contextPct: 25, model: "claude-opus-5-5", effort: "high", used: 250000, window: 1000000 });
  } finally {
    sb.done();
  }
});

test("omp: without a snapshot the reply's usage counts input and cache; an unknown model has no window or percent", () => {
  const sb = sandbox();
  try {
    const known = join(sb.dir, "known.jsonl");
    writeFileSync(known, jl(ompReply("anthropic/claude-sonnet-4-5", { usage: { input: 100000, cacheRead: 50000, cacheWrite: 10000, output: 99999 } })));
    const unknown = join(sb.dir, "unknown.jsonl");
    writeFileSync(unknown, jl(ompReply("acme/mystery-1", { usage: { input: 1000, cacheRead: 500 } })));
    const out = run(sb, [
      { key: "k", tool: "omp", session: known },
      { key: "u", tool: "omp", session: unknown },
    ]);
    assert.equal(out.agents.k.used, 160000);
    assert.equal(out.agents.k.window, 200000);
    assert.equal(out.agents.k.contextPct, 80);
    assert.equal(out.agents.u.used, 1500);
    assert.equal(out.agents.u.window, null);
    assert.equal(out.agents.u.contextPct, null);
    assert.equal(out.agents.u.model, "mystery-1");
  } finally {
    sb.done();
  }
});

test("omp: when the last 256 KiB hold no usage record the last 2 MiB are read", () => {
  const sb = sandbox();
  try {
    const file = join(sb.dir, "big.jsonl");
    const filler = jl({ type: "custom", customType: "noise", data: "x".repeat(1000) }).repeat(400); // ≈ 400 KB after the reply
    writeFileSync(file, jl(ompReply("anthropic/claude-opus-5-5", { contextSnapshot: { promptTokens: 100000 } })) + filler);
    const out = run(sb, [{ key: "a", tool: "omp", session: file }]);
    assert.equal(out.agents.a.used, 100000);
    assert.equal(out.agents.a.contextPct, 10);
    // beyond 2 MiB nothing is found
    const far = join(sb.dir, "far.jsonl");
    writeFileSync(far, jl(ompReply("anthropic/claude-opus-5-5", { contextSnapshot: { promptTokens: 100000 } })) + filler.repeat(6));
    assert.deepEqual({ ...run(sb, [{ key: "a", tool: "omp", session: far }]).agents.a, file: null }, { tool: "omp", file: null, ...EMPTY });
  } finally {
    sb.done();
  }
});

test("a session with no usage records, or none at all, gives the empty vitals", () => {
  const sb = sandbox();
  try {
    const empty = join(sb.dir, "empty.jsonl");
    writeFileSync(empty, "");
    const out = run(sb, [
      { key: "e", tool: "omp", session: empty },
      { key: "n", tool: "omp" },
      { key: "z", tool: "zzz" },
    ]);
    assert.deepEqual(out.agents.e, { tool: "omp", file: empty, ...EMPTY });
    assert.deepEqual(out.agents.n, { tool: "omp", file: null, ...EMPTY });
    assert.deepEqual(out.agents.z, { tool: "zzz", file: null, ...EMPTY });
  } finally {
    sb.done();
  }
});

// ---- claude

test("claude: by pid through sessions/<pid>.json; used = input + cache read + cache creation; synthetic and sidechain records change nothing", () => {
  const sb = sandbox();
  try {
    const file = claudeSession(
      sb,
      U1,
      jl(
        claudeReply("claude-sonnet-4-5", { input_tokens: 1000, cache_read_input_tokens: 40000, cache_creation_input_tokens: 9000, output_tokens: 777 }),
        { type: "api-request", params: { output_config: { effort: "medium" } } },
        claudeReply("<synthetic>", { input_tokens: 1, cache_read_input_tokens: 1, cache_creation_input_tokens: 1 }),
        claudeReply("claude-opus-5-5", { input_tokens: 900000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, { isSidechain: true }),
      ),
    );
    mkdirSync(join(sb.home, "sessions"), { recursive: true });
    writeFileSync(join(sb.home, "sessions", "4242.json"), JSON.stringify({ sessionId: U1 }));
    const out = run(sb, [{ key: "c", tool: "claude", pid: 4242 }]);
    assert.deepEqual(out.agents.c, { tool: "claude", file, contextPct: 25, model: "claude-sonnet-4-5", effort: "medium", used: 50000, window: 200000 });
  } finally {
    sb.done();
  }
});

test("claude: a transcript of only <synthetic> replies has no vitals", () => {
  const sb = sandbox();
  try {
    const file = claudeSession(sb, U1, jl(claudeReply("<synthetic>", { input_tokens: 5000 })));
    const out = run(sb, [{ key: "c", tool: "claude", session: U1 }]);
    assert.deepEqual(out.agents.c, { tool: "claude", file, ...EMPTY });
  } finally {
    sb.done();
  }
});

test("claude: the cwd rule needs exactly one agent in the folder", () => {
  const sb = sandbox();
  try {
    const cwd = "/work/proj";
    const file = claudeSession(sb, U2, jl(claudeReply("claude-haiku-4-5", { input_tokens: 20000 })), "-work-proj");
    const one = run(sb, [{ key: "c", tool: "claude", cwd }]);
    assert.equal(one.agents.c.file, file);
    assert.equal(one.agents.c.contextPct, 10);
    const two = run(sb, [{ key: "a", tool: "claude", cwd }, { key: "b", tool: "claude", cwd }]);
    assert.deepEqual(two.agents.a, { tool: "claude", file: null, ...EMPTY });
    assert.deepEqual(two.agents.b, { tool: "claude", file: null, ...EMPTY });
  } finally {
    sb.done();
  }
});

// ---- codex

test("codex: a plain rollout; the window comes from the token_count record", () => {
  const sb = sandbox();
  try {
    const file = join(codexDay(sb), `rollout-2026-12-20T10-00-00-${U1}.jsonl`);
    writeFileSync(
      file,
      jl(
        codexTurn("gpt-6", "medium"),
        codexCount(10000, 210000),
        codexTurn("gpt-6", "high"),
        codexCount(105000, 210000),
        { type: "event_msg", payload: { type: "agent_message", message: "hi" } },
      ),
    );
    const out = run(sb, [{ key: "x", tool: "codex", session: U1 }]);
    assert.deepEqual(out.agents.x, { tool: "codex", file, contextPct: 50, model: "gpt-6", effort: "high", used: 105000, window: 210000 });
  } finally {
    sb.done();
  }
});

test("codex: the cwd rule uses session_meta", () => {
  const sb = sandbox();
  try {
    const file = join(codexDay(sb), `rollout-2026-12-20T10-00-00-${U1}.jsonl`);
    writeFileSync(file, jl({ type: "session_meta", payload: { cwd: "/w/x" } }, codexTurn("gpt-6", "low"), codexCount(21000, 210000)));
    const out = run(sb, [{ key: "x", tool: "codex", cwd: "/w/x" }]);
    assert.equal(out.agents.x.file, file);
    assert.equal(out.agents.x.contextPct, 10);
  } finally {
    sb.done();
  }
});

test("codex .jsonl.zst: read through zstd -dc, last turn and last token count win", async (t) => {
  if (!ZSTD) return t.skip("no zstd binary");
  const sb = sandbox();
  try {
    const z = join(codexDay(sb), `rollout-2026-12-20T10-00-00-${U1}.jsonl.zst`);
    zst(z, jl(codexTurn("gpt-5.5", "low"), codexCount(1000, 1050000), codexTurn("gpt-6", "high"), codexCount(210000, 1050000)));
    const out = run(sb, [{ key: "x", tool: "codex", session: U1 }]);
    assert.deepEqual(out.agents.x, { tool: "codex", file: z, contextPct: 20, model: "gpt-6", effort: "high", used: 210000, window: 1050000 });
  } finally {
    sb.done();
  }
});

test("codex .jsonl.zst that is not zstd data gives the empty vitals", async (t) => {
  if (!ZSTD) return t.skip("no zstd binary");
  const sb = sandbox();
  try {
    const z = join(codexDay(sb), `rollout-2026-12-20T10-00-00-${U1}.jsonl.zst`);
    writeFileSync(z, "not compressed\n");
    const out = run(sb, [{ key: "x", tool: "codex", session: U1 }]);
    assert.deepEqual(out.agents.x, { tool: "codex", file: z, ...EMPTY });
  } finally {
    sb.done();
  }
});

// ---- agy

const planner = (model, usage) => ({ type: "PLANNER_RESPONSE", model, ...usage });

test("agy: by session id; the model's trailing effort word is split off and used counts input and cache tokens", () => {
  const sb = sandbox();
  try {
    const file = agyFile(
      sb,
      U1,
      jl(
        planner("claude-opus-5-5-medium", { input_tokens: 1, cache_read_tokens: 1, cache_creation_tokens: 1 }),
        { type: "USER_INPUT", created_at: "2026-12-18T16:00:00Z" },
        planner("claude-opus-5-5-high", { input_tokens: 100000, cache_read_tokens: 100000, cache_creation_tokens: 50000, output_tokens: 8 }),
      ),
    );
    const out = run(sb, [{ key: "g", tool: "agy", session: U1 }]);
    assert.deepEqual(out.agents.g, { tool: "agy", file, contextPct: 25, model: "claude-opus-5-5", effort: "high", used: 250000, window: 1000000 });
  } finally {
    sb.done();
  }
});

test("agy: a model with no known window has no percent; a session with no transcript, or only a cwd, is empty", () => {
  const sb = sandbox();
  try {
    const file = agyFile(sb, U1, jl(planner("gemini-4-neon", { input_tokens: 5000 })));
    const out = run(sb, [
      { key: "g", tool: "agy", session: U1 },
      { key: "m", tool: "agy", session: U2 },
      { key: "c", tool: "agy", cwd: "/w" },
    ]);
    assert.deepEqual(out.agents.g, { tool: "agy", file, contextPct: null, model: "gemini-4-neon", effort: null, used: 5000, window: null });
    assert.deepEqual(out.agents.m, { tool: "agy", file: null, ...EMPTY });
    assert.deepEqual(out.agents.c, { tool: "agy", file: null, ...EMPTY });
  } finally {
    sb.done();
  }
});

test("agy: by pid through the presence lock the process holds (<agy home>/presence/<uuid>.lock)", async (t) => {
  const probe = spawnSync("lsof", ["-v"], { encoding: "utf8" });
  if (probe.error) return t.skip("no lsof");
  const sb = sandbox();
  let child = null;
  try {
    const file = agyFile(sb, U1, jl(planner("claude-opus-5-5", { input_tokens: 100000 })));
    mkdirSync(join(sb.gemini, "presence"), { recursive: true });
    const lock = join(sb.gemini, "presence", `${U1}.lock`);
    writeFileSync(lock, "");
    child = spawn(process.execPath, ["-e", "require('fs').openSync(process.argv[1], 'r'); process.stdout.write('ready\\n'); setInterval(() => {}, 1000);", lock], { stdio: ["ignore", "pipe", "ignore"] });
    await new Promise((resolve, reject) => {
      child.stdout.once("data", resolve);
      child.once("error", reject);
      child.once("exit", () => reject(new Error("lock holder exited")));
    });
    const out = run(sb, [{ key: "g", tool: "agy", pid: child.pid }]);
    assert.equal(out.agents.g.file, file);
    assert.equal(out.agents.g.used, 100000);
    assert.equal(out.agents.g.contextPct, 10);
  } finally {
    child?.kill();
    sb.done();
  }
});

// ---- guard

test("token-file guard: sentinel transcripts whose names say token are never read", () => {
  const sb = sandbox();
  try {
    const omp = join(sb.dir, "token-session.jsonl");
    writeFileSync(omp, jl(ompReply("anthropic/claude-opus-5-5", { contextSnapshot: { promptTokens: 999999 } })));
    const rollout = join(codexDay(sb), `rollout-token-${U1}.jsonl`);
    writeFileSync(rollout, jl(codexTurn("gpt-6", "high"), codexCount(1000000, 1050000)));
    const out = run(sb, [
      { key: "o", tool: "omp", session: omp },
      { key: "x", tool: "codex", session: U1 },
    ]);
    assert.deepEqual(out.agents.o, { tool: "omp", file: null, ...EMPTY });
    assert.deepEqual(out.agents.x, { tool: "codex", file: null, ...EMPTY });
  } finally {
    sb.done();
  }
});

// ---- model and effort set before the tail window

test("omp: an effort changed before >2 MiB of padding is found; a newer change added later wins", () => {
  const sb = sandbox();
  try {
    const file = join(sb.dir, "long.jsonl");
    const pad = jl({ type: "custom", customType: "noise", data: "x".repeat(1000) }).repeat(2300); // ≈ 2.3 MB
    writeFileSync(file, jl({ type: "thinking_level_change", thinkingLevel: "low" }) + pad + jl(ompReply("anthropic/claude-opus-5-5", { contextSnapshot: { promptTokens: 100000 } })));
    const agent = [{ key: "a", tool: "omp", session: file }];
    const first = run(sb, agent).agents.a;
    assert.equal(first.effort, "low");
    assert.equal(first.model, "claude-opus-5-5");
    assert.equal(first.used, 100000);
    appendFileSync(file, jl({ type: "thinking_level_change", thinkingLevel: "high" }));
    assert.equal(run(sb, agent).agents.a.effort, "high", "the newer change wins over the cached earlier one");
    assert.ok(existsSync(join(sb.dir, "vitals-cache.json")), "the cache went to the given path");
  } finally {
    sb.done();
  }
});
