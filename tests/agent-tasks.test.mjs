import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TASK_STATUSES, NEEDLES, toolOf, parseOmp, parseClaude, parseCodex, windowed, summary, drawnStatus,
} from "../mods/lazuli/core/agent-tasks.js";

const J = (o) => JSON.stringify(o);
const T = (n, a) =>
  Array.from({ length: n }, (_, i) => ({ text: `t${i}`, status: i < a ? "done" : i === a ? "active" : "pending" }));

// ---- constants, toolOf

test("constants", () => {
  assert.deepEqual([...TASK_STATUSES], ["done", "active", "pending", "blocked"]);
  assert.deepEqual([...NEEDLES.omp], ['"toolName":"todo"', '"customType":"user_todo_edit"']);
  assert.deepEqual([...NEEDLES.claude], ['"name":"TodoWrite"', '"name":"TaskUpdate"', '"task":{"id"']);
  assert.deepEqual([...NEEDLES.codex], ['"name":"update_plan"', "tools.update_plan"]);
});

test("toolOf: app names", () => {
  assert.equal(toolOf("omp"), "omp");
  assert.equal(toolOf("OMP"), "omp");
  assert.equal(toolOf("oh-my-pi"), "omp");
  assert.equal(toolOf("claude"), "claude");
  assert.equal(toolOf("Claude-Code"), "claude");
  assert.equal(toolOf("codex"), "codex");
  assert.equal(toolOf("agy"), "agy");
  assert.equal(toolOf("antigravity-cli"), "agy");
  assert.equal(toolOf("bash"), null);
  assert.equal(toolOf(""), null);
  assert.equal(toolOf(null), null);
  assert.equal(toolOf(undefined), null);
});

// ---- parseOmp

const ompLine = (phases) => J({ type: "message", message: { role: "toolResult", toolName: "todo", details: { phases } } });

test("parseOmp: contract example (abandoned task dropped, bad line skipped)", () => {
  const out = parseOmp([
    '{"type":"message","message":{"role":"toolResult","toolName":"todo","details":{"phases":[{"name":"P1","tasks":[{"content":"a","status":"completed"},{"content":"b","status":"in_progress"},{"content":"c","status":"abandoned"}]}]}}}',
    "{bad",
  ]);
  assert.deepEqual(out, [{ text: "a", status: "done" }, { text: "b", status: "active" }]);
});

test("parseOmp: phases are flattened, the last list wins, user_todo_edit counts", () => {
  const first = ompLine([{ name: "P", tasks: [{ content: "old", status: "pending" }] }]);
  const second = ompLine([
    { name: "P1", tasks: [{ content: "a", status: "pending" }] },
    { name: "P2", tasks: [{ content: "b", status: "blocked" }, { content: "c", status: "done" }] },
  ]);
  assert.deepEqual(parseOmp([first, second]), [
    { text: "a", status: "pending" }, { text: "b", status: "blocked" }, { text: "c", status: "done" },
  ]);
  const edit = J({ type: "custom", customType: "user_todo_edit", data: { phases: [{ name: "X", tasks: [{ content: "edited", status: "todo" }] }] } });
  assert.deepEqual(parseOmp([second, edit]), [{ text: "edited", status: "pending" }]);
  assert.deepEqual(parseOmp([edit, second]).map((t) => t.text), ["a", "b", "c"]);
});

test("parseOmp: cleared list gives [] and null when no list exists", () => {
  assert.deepEqual(parseOmp([ompLine([{ name: "P", tasks: [{ content: "a", status: "done" }] }]), ompLine([])]), []);
  assert.equal(parseOmp([]), null);
  assert.equal(parseOmp(["{}", "[]", "null", '"x"', "5", "not json", ""]), null);
  assert.equal(parseOmp(null), null);
  assert.equal(parseOmp("x"), null);
  assert.equal(parseOmp({}), null);
});

test("parseOmp: lines of the wrong shape are skipped, the previous list survives", () => {
  const good = ompLine([{ name: "P", tasks: [{ content: "a", status: "done" }] }]);
  const wrongTool = J({ type: "message", message: { role: "toolResult", toolName: "bash", details: { phases: [] } } });
  const wrongRole = J({ type: "message", message: { role: "assistant", toolName: "todo", details: { phases: [] } } });
  const phasesNotArray = J({ type: "message", message: { role: "toolResult", toolName: "todo", details: { phases: "x" } } });
  assert.deepEqual(parseOmp([good, wrongTool, wrongRole, phasesNotArray, "{bad"]), [{ text: "a", status: "done" }]);
});

test("parseOmp: status words, missing status and text trimming", () => {
  const out = parseOmp([
    ompLine([
      {
        name: "P",
        tasks: [
          { content: "  padded  ", status: "COMPLETED" },
          { content: "c2", status: "Complete" },
          { content: "c3", status: "DONE" },
          { content: "c4", status: "in-progress" },
          { content: "c5", status: "Active" },
          { content: "c6", status: "not_started" },
          { content: "c7" },
          { content: "c8", status: "BLOCKED" },
          { content: "gone1", status: "cancelled" },
          { content: "gone2", status: "skipped" },
          { content: "gone3", status: "deleted" },
          { content: "   ", status: "done" },
          { content: "", status: "done" },
          { content: 5, status: "done" },
          { status: "done" },
        ],
      },
    ]),
  ]);
  assert.deepEqual(out, [
    { text: "padded", status: "done" },
    { text: "c2", status: "done" },
    { text: "c3", status: "done" },
    { text: "c4", status: "active" },
    { text: "c5", status: "active" },
    { text: "c6", status: "pending" },
    { text: "c7", status: "pending" },
    { text: "c8", status: "blocked" },
  ]);
});

// ---- parseClaude

const create = (id, subject) => J({ toolUseResult: { task: { id, subject } } });
const toolUse = (...uses) => J({ type: "assistant", message: { content: uses.map((u) => ({ type: "tool_use", ...u })) } });
const update = (taskId, extra) => toolUse({ name: "TaskUpdate", input: { taskId, ...extra } });

test("parseClaude: contract example (TaskCreate + TaskUpdate)", () => {
  const out = parseClaude([
    '{"toolUseResult":{"task":{"id":"1","subject":"a"}}}',
    '{"toolUseResult":{"task":{"id":"2","subject":"b"}}}',
    '{"type":"assistant","message":{"content":[{"type":"tool_use","name":"TaskUpdate","input":{"taskId":"1","status":"completed"}}]}}',
  ]);
  assert.deepEqual(out, [{ text: "a", status: "done" }, { text: "b", status: "pending" }]);
});

test("parseClaude: TodoWrite sets the list, the last one wins", () => {
  const w1 = toolUse({ name: "TodoWrite", input: { todos: [{ content: "x", status: "pending" }] } });
  const w2 = toolUse({ name: "TodoWrite", input: { todos: [{ content: "y", status: "in_progress" }, { content: "z", status: "completed" }, { content: "q", status: "deleted" }] } });
  assert.deepEqual(parseClaude([w1, w2]), [{ text: "y", status: "active" }, { text: "z", status: "done" }]);
  assert.deepEqual(parseClaude([w1]), [{ text: "x", status: "pending" }]);
  const empty = toolUse({ name: "TodoWrite", input: { todos: [] } });
  assert.deepEqual(parseClaude([w1, empty]), []);
});

test("parseClaude: TodoWrite with todos that is not an array is ignored", () => {
  const bad = toolUse({ name: "TodoWrite", input: { todos: "x" } });
  assert.equal(parseClaude([bad]), null);
});

test("parseClaude: TaskUpdate changes status or subject, deleted removes, unknown id ignored", () => {
  const out = parseClaude([
    create("1", "a"),
    create("2", "b"),
    create("3", "c"),
    update("1", { status: "in_progress" }),
    update("2", { subject: "b2" }),
    update("3", { status: "deleted" }),
    update("99", { status: "completed" }),
  ]);
  assert.deepEqual(out, [{ text: "a", status: "active" }, { text: "b2", status: "pending" }]);
});

test("parseClaude: a numeric taskId matches (String(input.taskId))", () => {
  const out = parseClaude([create("7", "a"), update(7, { status: "completed" })]);
  assert.deepEqual(out, [{ text: "a", status: "done" }]);
});

test("parseClaude: known tasks are ordered by Number(id)", () => {
  const out = parseClaude([create("10", "ten"), create("2", "two"), create("1", "one")]);
  assert.deepEqual(out.map((t) => t.text), ["one", "two", "ten"]);
});

test("parseClaude: an id seen before is not added again, a deleted one neither", () => {
  assert.deepEqual(parseClaude([create("1", "a"), create("1", "a-again")]), [{ text: "a", status: "pending" }]);
  assert.deepEqual(
    parseClaude([create("1", "a"), create("2", "b"), update("1", { status: "deleted" }), create("1", "a-back")]),
    [{ text: "b", status: "pending" }],
  );
});

test("parseClaude: all tasks deleted gives []", () => {
  assert.deepEqual(parseClaude([create("1", "a"), update("1", { status: "deleted" })]), []);
});

test("parseClaude: a TaskCreate after every task completed starts a new list", () => {
  const out = parseClaude([create("1", "a"), update("1", { status: "completed" }), create("2", "b")]);
  assert.deepEqual(out, [{ text: "b", status: "pending" }]);
  // not cleared while one is still open
  const open = parseClaude([create("1", "a"), create("2", "b"), update("1", { status: "completed" }), create("3", "c")]);
  assert.deepEqual(open, [{ text: "a", status: "done" }, { text: "b", status: "pending" }, { text: "c", status: "pending" }]);
});

test("parseClaude: the result follows whichever kind came last", () => {
  const write = toolUse({ name: "TodoWrite", input: { todos: [{ content: "w", status: "pending" }] } });
  assert.deepEqual(parseClaude([write, create("1", "a")]), [{ text: "a", status: "pending" }]);
  assert.deepEqual(parseClaude([create("1", "a"), write]), [{ text: "w", status: "pending" }]);
  assert.deepEqual(parseClaude([create("1", "a"), write, update("1", { status: "completed" })]), [{ text: "a", status: "done" }]);
});

test("parseClaude: a task file array line (first non-blank char is `[`)", () => {
  const files = J([
    { id: "10", subject: "ten", status: "pending" },
    { id: "2", subject: "two", status: "completed" },
    { id: "3", subject: "three", status: "in_progress" },
    { id: "4", subject: "four", status: "deleted" },
  ]);
  assert.deepEqual(parseClaude([files]), [
    { text: "two", status: "done" }, { text: "three", status: "active" }, { text: "ten", status: "pending" },
  ]);
  assert.deepEqual(parseClaude(["   " + files]), [
    { text: "two", status: "done" }, { text: "three", status: "active" }, { text: "ten", status: "pending" },
  ]);
  assert.deepEqual(parseClaude(["[]"]), []);
});

test("parseClaude: a malformed or non-array `[` line is null, never a throw", () => {
  assert.equal(parseClaude(["[bad"]), null);
});

test("parseClaude: nothing found, bad input", () => {
  assert.equal(parseClaude([]), null);
  assert.equal(parseClaude(["{bad", "null", "5", J({ type: "user" })]), null);
  assert.equal(parseClaude(null), null);
  assert.equal(parseClaude("x"), null);
  assert.equal(parseClaude({}), null);
  // task result without a string subject or id is not a TaskCreate
  assert.equal(parseClaude([J({ toolUseResult: { task: { id: null, subject: "a" } } }), J({ toolUseResult: { task: { id: "1" } } })]), null);
});

test("parseClaude: broken lines between records never throw", () => {
  const out = parseClaude(["{", create("1", "a"), "oops", "", create("2", "b")]);
  assert.deepEqual(out.map((t) => t.text), ["a", "b"]);
});

// ---- parseCodex

const codexCall = (plan, as = "string") =>
  J({ type: "response_item", payload: { type: "function_call", name: "update_plan", arguments: as === "string" ? J({ plan }) : { plan } } });
const codexExec = (input, status) =>
  J({ type: "response_item", payload: { type: "custom_tool_call", name: "exec", ...(status === undefined ? {} : { status }), input } });

test("parseCodex: contract example (arguments is a JSON string)", () => {
  const out = parseCodex([
    '{"type":"response_item","payload":{"type":"function_call","name":"update_plan","arguments":"{\\"plan\\":[{\\"step\\":\\"read\\",\\"status\\":\\"completed\\"},{\\"step\\":\\"write\\",\\"status\\":\\"in_progress\\"}]}"}}',
  ]);
  assert.deepEqual(out, [{ text: "read", status: "done" }, { text: "write", status: "active" }]);
});

test("parseCodex: arguments may be an object; the last call wins; [] clears", () => {
  const a = codexCall([{ step: "one", status: "pending" }], "object");
  const b = codexCall([{ step: "two", status: "pending" }, { step: "three", status: "blocked" }, { step: "x", status: "cancelled" }]);
  assert.deepEqual(parseCodex([a]), [{ text: "one", status: "pending" }]);
  assert.deepEqual(parseCodex([a, b]), [{ text: "two", status: "pending" }, { text: "three", status: "blocked" }]);
  assert.deepEqual(parseCodex([a, codexCall([])]), []);
});

test("parseCodex: wrong shapes are skipped", () => {
  const good = codexCall([{ step: "one", status: "done" }]);
  const other = J({ type: "response_item", payload: { type: "function_call", name: "shell", arguments: J({ plan: [{ step: "no", status: "done" }] }) } });
  const noPlan = J({ type: "response_item", payload: { type: "function_call", name: "update_plan", arguments: J({ explanation: "x" }) } });
  const badArgs = J({ type: "response_item", payload: { type: "function_call", name: "update_plan", arguments: "{not json" } });
  assert.deepEqual(parseCodex([good, other, noPlan, badArgs, "{bad", "[]"]), [{ text: "one", status: "done" }]);
  assert.equal(parseCodex([other, noPlan, badArgs]), null);
  assert.equal(parseCodex([]), null);
  assert.equal(parseCodex(null), null);
  assert.equal(parseCodex("x"), null);
});

test("parseCodex: code-mode exec call with one tools.update_plan literal", () => {
  const input = 'await tools.update_plan({plan: [{step: "read", status: "completed"}, {step: "write", status: "in_progress"},], });';
  assert.deepEqual(parseCodex([codexExec(input, "completed")]), [
    { text: "read", status: "done" }, { text: "write", status: "active" },
  ]);
  // status absent is accepted, a trailing `;` is optional, a quoted-key form is plain JSON
  assert.deepEqual(parseCodex([codexExec('await tools.update_plan({"plan":[{"step":"a","status":"pending"}]})')]), [{ text: "a", status: "pending" }]);
});

test("parseCodex: code-mode input after one `// @exec:` comment line", () => {
  const input = '// @exec: {"yield_time_ms": 10}\nawait tools.update_plan({plan: [{step: "a", status: "pending"}]});';
  assert.deepEqual(parseCodex([codexExec(input, "completed")]), [{ text: "a", status: "pending" }]);
});

test("parseCodex: string literals are decoded with JavaScript escapes", () => {
  const input = 'await tools.update_plan({plan: [{step: "say \\"hi\\"\\nnow \\u0041", status: "pending"}]})';
  assert.deepEqual(parseCodex([codexExec(input)]), [{ text: 'say "hi"\nnow A', status: "pending" }]);
});

test("parseCodex: an escape JavaScript does not define voids the call (never evaluated)", () => {
  const input = 'await tools.update_plan({plan: [{step: "a\\xZZb", status: "pending"}]})';
  assert.equal(parseCodex([codexExec(input)]), null);
  const good = codexCall([{ step: "keep", status: "pending" }]);
  assert.deepEqual(parseCodex([good, codexExec(input)]), [{ text: "keep", status: "pending" }]);
});

test("parseCodex: anything else in the input voids it, and a failed call does not count", () => {
  const stmt = 'await tools.update_plan({plan: [{step: "a", status: "pending"}]}); await tools.shell({cmd: "rm -rf /"});';
  const evalish = 'await tools.update_plan({plan: [{step: ("a" + "b"), status: "pending"}]})';
  const twice = 'await tools.update_plan({plan: []}); await tools.update_plan({plan: []})';
  assert.equal(parseCodex([codexExec(stmt, "completed")]), null);
  assert.equal(parseCodex([codexExec(evalish)]), null);
  assert.equal(parseCodex([codexExec(twice)]), null);
  assert.equal(parseCodex([codexExec('await tools.update_plan({plan: [{step: "a", status: "pending"}]})', "failed")]), null);
});

test("parseCodex: exec calls and function calls compete by log order", () => {
  const fn = codexCall([{ step: "fn", status: "pending" }]);
  const ex = codexExec('await tools.update_plan({plan: [{step: "ex", status: "done"}]})');
  assert.deepEqual(parseCodex([fn, ex]), [{ text: "ex", status: "done" }]);
  assert.deepEqual(parseCodex([ex, fn]), [{ text: "fn", status: "pending" }]);
});

// ---- windowed

test("windowed: contract examples", () => {
  assert.deepEqual(windowed(T(12, 9)), { earlier: 5, shown: T(12, 9).slice(5, 12), more: 0 });
  assert.deepEqual(windowed(T(12, 2)), { earlier: 0, shown: T(12, 2).slice(0, 7), more: 5 });
  assert.deepEqual(windowed(T(12, 5)), { earlier: 2, shown: T(12, 5).slice(2, 8), more: 4 });
  assert.deepEqual(windowed(T(12, 12)), { earlier: 5, shown: T(12, 12).slice(5, 12), more: 0 });
  assert.equal(windowed(T(9, 4), { all: true }).shown.length, 9);
});

test("windowed: at most max tasks are all shown", () => {
  assert.deepEqual(windowed(T(8, 3)), { earlier: 0, shown: T(8, 3), more: 0 });
  assert.deepEqual(windowed([]), { earlier: 0, shown: [], more: 0 });
  assert.deepEqual(windowed(T(5, 1), { max: 5 }), { earlier: 0, shown: T(5, 1), more: 0 });
});

test("windowed: the window keeps the active item and respects max with the two lines", () => {
  for (let n = 9; n <= 30; n++) {
    for (let a = 0; a <= n; a++) {
      const tasks = T(n, a);
      const w = windowed(tasks);
      const lines = w.shown.length + (w.earlier > 0 ? 1 : 0) + (w.more > 0 ? 1 : 0);
      assert.ok(lines <= 8, `n=${n} a=${a} lines=${lines}`);
      assert.equal(w.earlier + w.shown.length + w.more, n, `n=${n} a=${a}`);
      assert.deepEqual(w.shown, tasks.slice(w.earlier, w.earlier + w.shown.length));
      if (a < n) assert.ok(w.shown.some((t) => t.status === "active"), `active visible n=${n} a=${a}`);
    }
  }
});

test("windowed: here is the first active or blocked task, else the first not done", () => {
  const tasks = T(12, 12);
  tasks[1].status = "pending"; // first not done, no active: here = 1 → first 7 shown
  assert.deepEqual(windowed(tasks), { earlier: 0, shown: tasks.slice(0, 7), more: 5 });
  const blocked = T(12, 12);
  blocked[9].status = "blocked";
  assert.deepEqual(windowed(blocked), { earlier: 5, shown: blocked.slice(5, 12), more: 0 });
});

test("windowed: max defaults to 8 unless an integer >= 3", () => {
  const tasks = T(20, 0);
  for (const bad of [2, 1, 0, -4, 3.5, "5", NaN, null]) assert.equal(windowed(tasks, { max: bad }).shown.length, 7, `max=${String(bad)}`);
  const w3 = windowed(T(10, 5), { max: 3 });
  assert.ok(w3.shown.length + (w3.earlier ? 1 : 0) + (w3.more ? 1 : 0) <= 3);
  assert.equal(w3.earlier + w3.shown.length + w3.more, 10);
});

test("windowed: non-array tasks", () => {
  for (const bad of [null, undefined, "x", {}, 5]) assert.deepEqual(windowed(bad), { earlier: 0, shown: [], more: 0 });
});

// ---- summary, drawnStatus

test("summary: contract example", () => {
  assert.deepEqual(summary(T(5, 2)), { total: 5, done: 2, open: 3, current: { text: "t2", status: "active" }, index: 2 });
});

test("summary: current is the first active or blocked, else the first pending, else none", () => {
  const blocked = [{ text: "a", status: "pending" }, { text: "b", status: "blocked" }, { text: "c", status: "active" }];
  assert.deepEqual(summary(blocked), { total: 3, done: 0, open: 3, current: blocked[1], index: 1 });
  const pending = [{ text: "a", status: "done" }, { text: "b", status: "pending" }];
  assert.deepEqual(summary(pending), { total: 2, done: 1, open: 1, current: pending[1], index: 1 });
  assert.deepEqual(summary(T(3, 3)), { total: 3, done: 3, open: 0, current: null, index: -1 });
  assert.deepEqual(summary([]), { total: 0, done: 0, open: 0, current: null, index: -1 });
});

test("summary: non-array", () => {
  for (const bad of [null, undefined, "x", {}]) assert.deepEqual(summary(bad), { total: 0, done: 0, open: 0, current: null, index: -1 });
});

test("drawnStatus: active follows the agent, the others stay", () => {
  assert.equal(drawnStatus("active", "working"), "active");
  assert.equal(drawnStatus("active", "blocked"), "blocked");
  assert.equal(drawnStatus("active", "idle"), "stopped");
  assert.equal(drawnStatus("active", "done"), "stopped");
  assert.equal(drawnStatus("active", undefined), "stopped");
  for (const s of ["done", "pending", "blocked"]) for (const a of ["working", "blocked", "idle", "done"]) assert.equal(drawnStatus(s, a), s);
});
