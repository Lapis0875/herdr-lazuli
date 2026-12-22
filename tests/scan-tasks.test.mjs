import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// `node scan.mjs tasks` end to end: temp roots and a temp HOME only, never the developer's files.
const SCAN = fileURLToPath(new URL("../mods/lazuli/bin/scan.mjs", import.meta.url));
const ZSTD = ["zstd", "/opt/homebrew/bin/zstd", "/usr/local/bin/zstd"].find((bin) => {
  const r = spawnSync(bin, ["-V"], { encoding: "utf8" });
  return !r.error && r.status === 0;
});

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const jl = (...recs) => recs.map((r) => JSON.stringify(r)).join("\n") + "\n";

function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "lazuli-scan-tasks-"));
  const home = join(dir, "claude-home");
  const roots = { omp: join(dir, "omp"), claude: join(home, "projects"), codex: join(dir, "codex"), agy: join(dir, "agy", "brain") };
  for (const r of Object.values(roots)) mkdirSync(r, { recursive: true });
  return { dir, home, roots, cache: join(dir, "tasks-cache.json"), done: () => rmSync(dir, { recursive: true, force: true }) };
}

function run(sb, agents, extra = {}) {
  const r = spawnSync(process.execPath, [SCAN, "tasks", JSON.stringify({ agents, roots: sb.roots, cache: sb.cache, ...extra })], {
    encoding: "utf8",
    env: { ...process.env, HOME: sb.dir },
  });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return JSON.parse(r.stdout);
}

function raw(args) {
  return spawnSync(process.execPath, [SCAN, ...args], { encoding: "utf8", env: { ...process.env, HOME: tmpdir() } });
}

const ompTodo = (phases) => ({ type: "message", message: { role: "toolResult", toolName: "todo", details: { phases } } });
const codexPlan = (steps) => ({ type: "response_item", payload: { type: "function_call", name: "update_plan", arguments: JSON.stringify({ plan: steps }) } });
const todoWrite = (todos) => ({ type: "assistant", message: { content: [{ type: "tool_use", name: "TodoWrite", input: { todos } }] } });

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

function zst(file, text) {
  const tmp = `${file}.plain`;
  writeFileSync(tmp, text);
  const r = spawnSync(ZSTD, ["-q", "-f", "-o", file, tmp]);
  rmSync(tmp);
  assert.equal(r.status, 0, "zstd failed to compress the fixture");
}

// ---- argument handling

test("unknown subcommand and a non-object argument exit 2", () => {
  assert.equal(raw(["nope"]).status, 2);
  assert.match(raw(["nope"]).stderr, /tasks/);
  assert.equal(raw([]).status, 2);
  for (const arg of ["[1]", '"x"', "7", "null", "not json"]) {
    const r = raw(["tasks", arg]);
    assert.equal(r.status, 2, arg);
    assert.equal(r.stdout, "", arg);
  }
});

test("no agents: an empty answer in the documented frame", () => {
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

test("omp: the newest todo list of the session file; statuses are normalized; later edits win", () => {
  const sb = sandbox();
  try {
    const file = join(sb.dir, "omp-session.jsonl");
    writeFileSync(
      file,
      jl(
        { type: "message", message: { role: "user", content: "hi" } },
        ompTodo([{ name: "P", tasks: [{ content: "Old", status: "pending" }] }]),
        ompTodo([
          { name: "A", tasks: [{ content: "Read", status: "completed" }, { content: "  Write  ", status: "in_progress" }, { content: "", status: "pending" }] },
          { name: "B", tasks: [{ content: "Test", status: "pending" }, { content: "Ship", status: "blocked" }] },
        ]),
        { type: "message", message: { role: "assistant", content: "noise" } },
      ),
    );
    const out = run(sb, [{ key: "a", tool: "omp", session: file }]);
    assert.deepEqual(out.agents.a, {
      tool: "omp",
      file,
      tasks: [
        { text: "Read", status: "done" },
        { text: "Write", status: "active" },
        { text: "Test", status: "pending" },
        { text: "Ship", status: "blocked" },
      ],
    });
    appendFileSync(file, jl({ type: "custom", customType: "user_todo_edit", data: { phases: [{ tasks: [{ content: "Edited", status: "done" }] }] } }));
    assert.deepEqual(run(sb, [{ key: "a", tool: "omp", session: file }]).agents.a.tasks, [{ text: "Edited", status: "done" }]);
  } finally {
    sb.done();
  }
});

test("omp: reading is incremental; a read that finds no list keeps the cached one; the cache file is versioned", () => {
  const sb = sandbox();
  try {
    const file = join(sb.dir, "s.jsonl");
    writeFileSync(file, jl(ompTodo([{ tasks: [{ content: "One", status: "pending" }] }])));
    const agent = [{ key: "a", tool: "omp", session: file }];
    assert.deepEqual(run(sb, agent).agents.a.tasks, [{ text: "One", status: "pending" }]);
    const cache = JSON.parse(readFileSync(sb.cache, "utf8"));
    assert.equal(cache.version, 1);
    assert.ok(Object.hasOwn(cache.files, file));
    appendFileSync(file, jl({ type: "message", message: { role: "assistant", content: "nothing about todos" } }));
    assert.deepEqual(run(sb, agent).agents.a.tasks, [{ text: "One", status: "pending" }]);
    appendFileSync(file, jl(ompTodo([{ tasks: [{ content: "Two", status: "active" }] }])));
    assert.deepEqual(run(sb, agent).agents.a.tasks, [{ text: "Two", status: "active" }]);
    // a smaller file (rewritten) is read again from its start
    writeFileSync(file, jl(ompTodo([{ tasks: [{ content: "R", status: "done" }] }])));
    assert.deepEqual(run(sb, agent).agents.a.tasks, [{ text: "R", status: "done" }]);
  } finally {
    sb.done();
  }
});

test("omp: no todo list is null; a missing, relative or non-jsonl session gives file null", () => {
  const sb = sandbox();
  try {
    const plain = join(sb.dir, "plain.jsonl");
    writeFileSync(plain, jl({ type: "message", message: { role: "user", content: "x" } }));
    const text = join(sb.dir, "notes.txt");
    writeFileSync(text, "x");
    const out = run(sb, [
      { key: "none", tool: "omp", session: plain },
      { key: "missing", tool: "omp", session: join(sb.dir, "gone.jsonl") },
      { key: "relative", tool: "omp", session: "plain.jsonl" },
      { key: "text", tool: "omp", session: text },
      { key: "nothing", tool: "omp" },
    ]);
    assert.deepEqual(out.agents.none, { tool: "omp", file: plain, tasks: null });
    for (const k of ["missing", "relative", "text", "nothing"]) assert.deepEqual(out.agents[k], { tool: "omp", file: null, tasks: null }, k);
  } finally {
    sb.done();
  }
});

// ---- claude

test("claude: by session UUID from the transcript; the newest TodoWrite wins", () => {
  const sb = sandbox();
  try {
    const file = claudeSession(
      sb,
      U1,
      jl(
        todoWrite([{ content: "Old", status: "pending" }]),
        { type: "user", message: { content: "x" } },
        todoWrite([{ content: "Plan", status: "completed" }, { content: "Build", status: "in_progress" }]),
      ),
    );
    const out = run(sb, [{ key: "c", tool: "claude", session: U1 }]);
    assert.deepEqual(out.agents.c, { tool: "claude", file, tasks: [{ text: "Plan", status: "done" }, { text: "Build", status: "active" }] });
  } finally {
    sb.done();
  }
});

test("claude: created tasks and TaskUpdate replay; appended updates are picked up", () => {
  const sb = sandbox();
  try {
    const create = (id, subject) => ({ type: "user", toolUseResult: { task: { id, subject } } });
    const update = (input) => ({ type: "assistant", message: { content: [{ type: "tool_use", name: "TaskUpdate", input }] } });
    const file = claudeSession(sb, U1, jl(create("1", "Write"), create("2", "Review"), update({ taskId: "1", status: "completed" })));
    const agent = [{ key: "c", tool: "claude", session: U1 }];
    assert.deepEqual(run(sb, agent).agents.c.tasks, [{ text: "Write", status: "done" }, { text: "Review", status: "pending" }]);
    appendFileSync(file, jl(update({ taskId: "2", status: "in_progress" }), update({ taskId: "1", status: "deleted" })));
    assert.deepEqual(run(sb, agent).agents.c.tasks, [{ text: "Review", status: "active" }]);
  } finally {
    sb.done();
  }
});

test("claude: pid → sessions/<pid>.json next to the projects root; tasks/<id>/*.json beat the transcript", () => {
  const sb = sandbox();
  try {
    const file = claudeSession(sb, U1, jl(todoWrite([{ content: "From transcript", status: "pending" }])));
    mkdirSync(join(sb.home, "sessions"), { recursive: true });
    writeFileSync(join(sb.home, "sessions", "4242.json"), JSON.stringify({ sessionId: U1 }));
    const tdir = join(sb.home, "tasks", U1);
    mkdirSync(tdir, { recursive: true });
    writeFileSync(join(tdir, "2.json"), JSON.stringify({ id: "2", subject: "Second", status: "pending" }));
    writeFileSync(join(tdir, "1.json"), JSON.stringify({ id: "1", subject: "First", status: "in_progress" }));
    // never read: sentinel content that would sort first and change the list
    for (const name of ["0-token.json", "auth.json", ".credentials.json", "token.json"]) {
      writeFileSync(join(tdir, name), JSON.stringify({ id: "0", subject: "LEAK", status: "pending" }));
    }
    writeFileSync(join(tdir, "0.key"), JSON.stringify({ id: "0", subject: "LEAK", status: "pending" }));
    const out = run(sb, [{ key: "c", tool: "claude", pid: 4242 }]);
    assert.equal(out.agents.c.file, file);
    assert.deepEqual(out.agents.c.tasks, [{ text: "First", status: "active" }, { text: "Second", status: "pending" }]);
  } finally {
    sb.done();
  }
});

test("claude: a tasks folder holding only guarded files falls back to the transcript", () => {
  const sb = sandbox();
  try {
    claudeSession(sb, U1, jl(todoWrite([{ content: "From transcript", status: "pending" }])));
    const tdir = join(sb.home, "tasks", U1);
    mkdirSync(tdir, { recursive: true });
    writeFileSync(join(tdir, "auth.json"), JSON.stringify({ id: "1", subject: "LEAK", status: "pending" }));
    writeFileSync(join(tdir, "a-token.json"), JSON.stringify({ id: "1", subject: "LEAK", status: "pending" }));
    const out = run(sb, [{ key: "c", tool: "claude", session: U1 }]);
    assert.deepEqual(out.agents.c.tasks, [{ text: "From transcript", status: "pending" }]);
  } finally {
    sb.done();
  }
});

test("claude: the cwd rule needs exactly one agent in that folder; agent-* files are skipped", () => {
  const sb = sandbox();
  try {
    const cwd = "/work/my.proj";
    const project = "-work-my-proj";
    const file = claudeSession(sb, U2, jl(todoWrite([{ content: "Mine", status: "active" }])), project);
    writeFileSync(join(sb.roots.claude, project, "agent-zzz.jsonl"), jl(todoWrite([{ content: "Sub", status: "pending" }])));
    const one = run(sb, [{ key: "c", tool: "claude", cwd }]);
    assert.deepEqual(one.agents.c, { tool: "claude", file, tasks: [{ text: "Mine", status: "active" }] });
    const two = run(sb, [{ key: "c1", tool: "claude", cwd }, { key: "c2", tool: "claude", cwd }]);
    assert.deepEqual(two.agents.c1, { tool: "claude", file: null, tasks: null });
    assert.deepEqual(two.agents.c2, { tool: "claude", file: null, tasks: null });
    // an agent of another tool in the same folder does not count against it
    const mixed = run(sb, [{ key: "c", tool: "claude", cwd }, { key: "x", tool: "omp", cwd }]);
    assert.equal(mixed.agents.c.file, file);
    // `started` after the file's mtime excludes it
    const late = run(sb, [{ key: "c", tool: "claude", cwd, started: Date.now() + 3600_000 }]);
    assert.equal(late.agents.c.file, null);
  } finally {
    sb.done();
  }
});

// ---- codex

test("codex: by session UUID from a plain rollout, the newest update_plan wins", () => {
  const sb = sandbox();
  try {
    const file = join(codexDay(sb), `rollout-2026-12-20T10-00-00-${U1}.jsonl`);
    writeFileSync(
      file,
      jl(
        { type: "session_meta", payload: { cwd: "/w" } },
        codexPlan([{ step: "Old", status: "pending" }]),
        codexPlan([{ step: "Design", status: "completed" }, { step: "Code", status: "in_progress" }, { step: "Ship", status: "pending" }]),
      ),
    );
    const out = run(sb, [{ key: "x", tool: "codex", session: U1 }]);
    assert.deepEqual(out.agents.x, {
      tool: "codex",
      file,
      tasks: [{ text: "Design", status: "done" }, { text: "Code", status: "active" }, { text: "Ship", status: "pending" }],
    });
  } finally {
    sb.done();
  }
});

test("codex: the cwd rule reads session_meta; two agents in one folder get nothing", () => {
  const sb = sandbox();
  try {
    const dir = codexDay(sb);
    const mine = join(dir, `rollout-2026-12-20T10-00-00-${U1}.jsonl`);
    const other = join(dir, `rollout-2026-12-20T11-00-00-${U2}.jsonl`);
    writeFileSync(mine, jl({ type: "session_meta", payload: { cwd: "/w/mine" } }, codexPlan([{ step: "Mine", status: "pending" }])));
    writeFileSync(other, jl({ type: "session_meta", payload: { cwd: "/w/other" } }, codexPlan([{ step: "Other", status: "pending" }])));
    const one = run(sb, [{ key: "x", tool: "codex", cwd: "/w/mine" }]);
    assert.deepEqual(one.agents.x, { tool: "codex", file: mine, tasks: [{ text: "Mine", status: "pending" }] });
    const two = run(sb, [{ key: "x", tool: "codex", cwd: "/w/mine" }, { key: "y", tool: "codex", cwd: "/w/mine" }]);
    assert.equal(two.agents.x.file, null);
    assert.equal(two.agents.y.file, null);
    assert.equal(two.agents.x.tasks, null);
  } finally {
    sb.done();
  }
});

test("codex: a code-mode exec update_plan is read too", () => {
  const sb = sandbox();
  try {
    const file = join(codexDay(sb), `rollout-2026-12-20T10-00-00-${U1}.jsonl`);
    const input = `await tools.update_plan({plan: [{step: "Via exec", status: "in_progress"}]})`;
    writeFileSync(file, jl({ type: "response_item", payload: { type: "custom_tool_call", name: "exec", status: "completed", input } }));
    const out = run(sb, [{ key: "x", tool: "codex", session: U1 }]);
    assert.deepEqual(out.agents.x.tasks, [{ text: "Via exec", status: "active" }]);
  } finally {
    sb.done();
  }
});

test("codex .jsonl.zst: finished rollouts are read through zstd -dc; a plain rollout of the same session wins", async (t) => {
  if (!ZSTD) return t.skip("no zstd binary");
  const sb = sandbox();
  try {
    const dir = codexDay(sb);
    const z = join(dir, `rollout-2026-12-20T10-00-00-${U1}.jsonl.zst`);
    zst(z, jl({ type: "session_meta", payload: { cwd: "/w" } }, codexPlan([{ step: "Old", status: "pending" }]), codexPlan([{ step: "Compressed", status: "completed" }])));
    const agent = [{ key: "x", tool: "codex", session: U1 }];
    const out = run(sb, agent);
    assert.deepEqual(out.agents.x, { tool: "codex", file: z, tasks: [{ text: "Compressed", status: "done" }] });
    // unchanged file: served again (from the cache), same answer
    assert.deepEqual(run(sb, agent).agents.x.tasks, [{ text: "Compressed", status: "done" }]);
    const cache = JSON.parse(readFileSync(sb.cache, "utf8"));
    assert.ok(Object.hasOwn(cache.files, z));
    // a zst rollout found by the unique cwd rule
    const byCwd = run(sb, [{ key: "x", tool: "codex", cwd: "/w" }]);
    assert.equal(byCwd.agents.x.file, z);
    assert.deepEqual(byCwd.agents.x.tasks, [{ text: "Compressed", status: "done" }]);
    // the plain rollout of the same session is preferred
    const plain = join(dir, `rollout-2026-12-20T10-00-00-${U1}.jsonl`);
    writeFileSync(plain, jl(codexPlan([{ step: "Plain", status: "pending" }])));
    const both = run(sb, agent);
    assert.equal(both.agents.x.file, plain);
    assert.deepEqual(both.agents.x.tasks, [{ text: "Plain", status: "pending" }]);
  } finally {
    sb.done();
  }
});

test("codex .jsonl.zst that is not zstd data gives tasks null, not a crash", async (t) => {
  if (!ZSTD) return t.skip("no zstd binary");
  const sb = sandbox();
  try {
    const z = join(codexDay(sb), `rollout-2026-12-20T10-00-00-${U1}.jsonl.zst`);
    writeFileSync(z, "this is not compressed data\n");
    const out = run(sb, [{ key: "x", tool: "codex", session: U1 }]);
    assert.equal(out.agents.x.file, z);
    assert.equal(out.agents.x.tasks, null);
  } finally {
    sb.done();
  }
});

// ---- guard and agent handling

test("token-file guard: files named *token*, auth.json, .credentials.json or *.key are never opened", () => {
  const sb = sandbox();
  try {
    // an omp session whose name says token: the valid list inside must not appear
    const omp = join(sb.dir, "token-session.jsonl");
    writeFileSync(omp, jl(ompTodo([{ tasks: [{ content: "LEAK", status: "pending" }] }])));
    // a codex rollout of the asked session whose name says token
    const rollout = join(codexDay(sb), `rollout-token-${U1}.jsonl`);
    writeFileSync(rollout, jl(codexPlan([{ step: "LEAK", status: "pending" }])));
    const out = run(sb, [
      { key: "o", tool: "omp", session: omp },
      { key: "x", tool: "codex", session: U1 },
    ]);
    assert.deepEqual(out.agents.o, { tool: "omp", file: null, tasks: null });
    assert.deepEqual(out.agents.x, { tool: "codex", file: null, tasks: null });
    assert.ok(!readFileSync(sb.cache, "utf8").includes("LEAK"));
  } finally {
    sb.done();
  }
});

test("agents of other tools, unknown tools, duplicate keys and keyless entries", () => {
  const sb = sandbox();
  try {
    const a = join(sb.dir, "a.jsonl");
    const b = join(sb.dir, "b.jsonl");
    writeFileSync(a, jl(ompTodo([{ tasks: [{ content: "A", status: "pending" }] }])));
    writeFileSync(b, jl(ompTodo([{ tasks: [{ content: "B", status: "pending" }] }])));
    const out = run(sb, [
      { key: "agy", tool: "agy", session: U1 },
      { key: "zzz", tool: "zzz" },
      { key: "dup", tool: "omp", session: a },
      { key: "dup", tool: "omp", session: b },
      { tool: "omp", session: a },
      { key: "", tool: "omp", session: a },
      "nonsense",
    ]);
    assert.deepEqual(out.agents.agy, { tool: "agy", file: null, tasks: null });
    assert.deepEqual(out.agents.zzz, { tool: "zzz", file: null, tasks: null });
    assert.deepEqual(out.agents.dup.tasks, [{ text: "A", status: "pending" }]);
    assert.deepEqual(Object.keys(out.agents).sort(), ["agy", "dup", "zzz"]);
  } finally {
    sb.done();
  }
});

test("a null root skips that tool: its agents resolve to nothing", () => {
  const sb = sandbox();
  try {
    claudeSession(sb, U1, jl(todoWrite([{ content: "X", status: "pending" }])));
    const out = run(sb, [{ key: "c", tool: "claude", session: U1 }], { roots: { ...sb.roots, claude: null } });
    assert.deepEqual(out.agents.c, { tool: "claude", file: null, tasks: null });
  } finally {
    sb.done();
  }
});
