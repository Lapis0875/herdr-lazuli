// Agent task-list parsing, windowing, summary, and drawn status (CONTRACTS agent-tasks.js). Pure.
// Parsing rules follow herdr-powertools `mark-agents-unread` task-data.js (2b4ec19, Copyright 2026 Stefano Ginella,
// Apache License 2.0); rewritten for lazuli.

/** Canonical task statuses in normalized task objects. */
export const TASK_STATUSES = Object.freeze(["done", "active", "pending", "blocked"]);

/** Substring needles used to pre-filter transcript lines per supported coding agent. */
export const NEEDLES = Object.freeze({
  omp: Object.freeze(["\"toolName\":\"todo\"", "\"customType\":\"user_todo_edit\""]),
  claude: Object.freeze(["\"name\":\"TodoWrite\"", "\"name\":\"TaskUpdate\"", "\"task\":{\"id\""]),
  codex: Object.freeze(["\"name\":\"update_plan\"", "tools.update_plan"]),
});

const STATUS_MAP = new Map([
  ["completed", "done"],
  ["done", "done"],
  ["complete", "done"],
  ["in_progress", "active"],
  ["active", "active"],
  ["in-progress", "active"],
  ["pending", "pending"],
  ["todo", "pending"],
  ["not_started", "pending"],
  ["blocked", "blocked"],
]);

const SIMPLE_ESCAPES = new Map([
  ["n", "\n"],
  ["r", "\r"],
  ["t", "\t"],
  ["b", "\b"],
  ["f", "\f"],
  ["v", "\v"],
]);

const EXEC_PREFIX = /^\s*(?:\/\/ @exec:[^\n]*\n\s*)?(text\s*\(\s*)?await\s+tools\.update_plan\s*\(\s*/;
const EXEC_TOKEN =
  /\s*("(?:\\(?:\r\n|[\s\S])|[^"\\\n\r])*"|'(?:\\(?:\r\n|[\s\S])|[^'\\\n\r])*'|[A-Za-z_]\w*(?=\s*:)|[{}\[\],:])/y;

function isObject(x) {
  return x !== null && typeof x === "object";
}

function parseJson(line) {
  if (typeof line !== "string") return null;
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

function normalizeTask(text, status) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (!trimmed) return null;
  const raw = status === undefined || status === null ? "pending" : String(status).toLowerCase();
  const mapped = STATUS_MAP.get(raw);
  return mapped ? { text: trimmed, status: mapped } : null;
}

function sortById(items, getId) {
  return items
    .map((item, index) => ({ item, num: Number(getId(item)), index }))
    .sort((a, b) => {
      const aNan = Number.isNaN(a.num);
      const bNan = Number.isNaN(b.num);
      if (aNan !== bNan) return aNan ? 1 : -1;
      if (!aNan && a.num !== b.num) return a.num - b.num;
      return a.index - b.index;
    })
    .map((e) => e.item);
}

function isHex(str) {
  return /^[0-9a-fA-F]+$/.test(str);
}

function decodeJsString(literal) {
  const body = literal.slice(1, -1);
  let out = "";
  let i = 0;

  while (i < body.length) {
    const ch = body[i];
    if (ch !== "\\") {
      out += ch;
      i += 1;
      continue;
    }
    i += 1;
    if (i >= body.length) return null;
    const esc = body[i];

    if (esc === "\r") {
      i += body[i + 1] === "\n" ? 2 : 1;
      continue;
    }
    if (esc === "\n" || esc === "\u2028" || esc === "\u2029") {
      i += 1;
      continue;
    }
    if (esc === "x") {
      const hex = body.slice(i + 1, i + 3);
      if (hex.length !== 2 || !isHex(hex)) return null;
      out += String.fromCharCode(parseInt(hex, 16));
      i += 3;
      continue;
    }
    if (esc === "u") {
      if (body[i + 1] === "{") {
        const close = body.indexOf("}", i + 2);
        if (close < 0) return null;
        const hex = body.slice(i + 2, close);
        if (hex.length < 1 || hex.length > 6 || !isHex(hex)) return null;
        const cp = parseInt(hex, 16);
        if (cp > 0x10ffff) return null;
        out += String.fromCodePoint(cp);
        i = close + 1;
        continue;
      }
      const hex = body.slice(i + 1, i + 5);
      if (hex.length !== 4 || !isHex(hex)) return null;
      out += String.fromCharCode(parseInt(hex, 16));
      i += 5;
      continue;
    }
    if (esc === "0") {
      const next = body[i + 1];
      if (next >= "0" && next <= "9") return null;
      out += "\0";
      i += 1;
      continue;
    }
    if (esc >= "1" && esc <= "9") return null;

    out += SIMPLE_ESCAPES.get(esc) ?? esc;
    i += 1;
  }

  return out;
}

function execPlan(input) {
  if (typeof input !== "string") return null;
  const prefix = EXEC_PREFIX.exec(input);
  if (!prefix) return null;

  let pos = prefix[0].length;
  const tokens = [];

  for (;;) {
    EXEC_TOKEN.lastIndex = pos;
    const match = EXEC_TOKEN.exec(input);
    if (!match) break;
    pos = EXEC_TOKEN.lastIndex;
    const tok = match[1];

    if ((tok === "}" || tok === "]") && tokens.length > 0 && tokens[tokens.length - 1] === ",") {
      tokens.pop();
    }
    if (tok[0] === "\"" || tok[0] === "'") {
      const decoded = decodeJsString(tok);
      if (decoded === null) return null;
      tokens.push(JSON.stringify(decoded));
    } else if (/^[A-Za-z_]/.test(tok)) {
      tokens.push(JSON.stringify(tok));
    } else {
      tokens.push(tok);
    }
  }

  const suffix = prefix[1] ? /^\s*\)\s*\)\s*;?\s*$/ : /^\s*\)\s*;?\s*$/;
  if (!suffix.test(input.slice(pos))) return null;
  return parseJson(tokens.join(""));
}

/** Identify the task-list tool code from an app string or agent object (`app || program?.key`). */
export function toolOf(app) {
  const raw = isObject(app) ? app.app || app.program?.key : app;
  if (typeof raw !== "string") return null;
  const lower = raw.toLowerCase();
  if (lower === "omp" || lower.includes("oh-my-pi")) return "omp";
  if (lower.includes("claude")) return "claude";
  if (lower.includes("codex")) return "codex";
  if (lower === "agy" || lower.includes("antigravity")) return "agy";
  return null;
}

/** Parse the latest OMP todo list from transcript lines in log order, or null when none matches. */
export function parseOmp(lines) {
  if (!Array.isArray(lines)) return null;

  for (let i = lines.length - 1; i >= 0; i--) {
    const entry = parseJson(lines[i]);
    if (!isObject(entry)) continue;

    let phases = null;
    if (
      entry.type === "message" &&
      isObject(entry.message) &&
      entry.message.role === "toolResult" &&
      entry.message.toolName === "todo" &&
      Array.isArray(entry.message.details?.phases)
    ) {
      phases = entry.message.details.phases;
    } else if (
      entry.type === "custom" &&
      entry.customType === "user_todo_edit" &&
      Array.isArray(entry.data?.phases)
    ) {
      phases = entry.data.phases;
    }

    if (!phases) continue;
    const out = [];
    for (const phase of phases) {
      if (!Array.isArray(phase?.tasks)) continue;
      for (const item of phase.tasks) {
        const t = normalizeTask(item?.content, item?.status);
        if (t) out.push(t);
      }
    }
    return out;
  }

  return null;
}

/** Parse a Claude Code task array or replay transcript lines to recover the newest task list. */
export function parseClaude(lines) {
  if (!Array.isArray(lines)) return null;

  if (lines.length === 1 && typeof lines[0] === "string" && lines[0].trimStart().startsWith("[")) {
    const arr = parseJson(lines[0]);
    if (!Array.isArray(arr)) return null;
    const out = [];
    for (const item of sortById(arr, (x) => x?.id)) {
      const t = normalizeTask(item?.subject, item?.status);
      if (t) out.push(t);
    }
    return out;
  }

  const known = new Map();
  const created = new Set();
  let last = null;
  let todoList = null;

  for (const line of lines) {
    const entry = parseJson(line);
    if (!isObject(entry)) continue;

    const made = entry.toolUseResult?.task;
    if (isObject(made) && made.id !== undefined && made.id !== null && typeof made.subject === "string") {
      const id = String(made.id);
      if (!created.has(id)) {
        created.add(id);
        let allCompleted = true;
        for (const t of known.values()) {
          if (t.status !== "completed") {
            allCompleted = false;
            break;
          }
        }
        if (allCompleted) known.clear();
        known.set(id, { subject: made.subject, status: "pending" });
      }
      last = "tasks";
      continue;
    }

    const content = entry.message?.content;
    if (!Array.isArray(content)) continue;
    for (const block of content) {
      if (!isObject(block) || block.type !== "tool_use") continue;
      if (block.name === "TodoWrite" && Array.isArray(block.input?.todos)) {
        todoList = block.input.todos;
        last = "todo";
      } else if (block.name === "TaskUpdate" && isObject(block.input)) {
        const id = String(block.input.taskId);
        if (known.has(id)) {
          if (block.input.status === "deleted") {
            known.delete(id);
          } else {
            const cur = known.get(id);
            if (typeof block.input.status === "string") cur.status = block.input.status;
            if (typeof block.input.subject === "string") cur.subject = block.input.subject;
          }
          last = "tasks";
        }
      }
    }
  }

  if (last === "todo") {
    const out = [];
    for (const item of todoList) {
      const t = normalizeTask(item?.content, item?.status);
      if (t) out.push(t);
    }
    return out;
  }
  if (last === "tasks") {
    const out = [];
    for (const [, item] of sortById([...known.entries()], (e) => e[0])) {
      const t = normalizeTask(item.subject, item.status);
      if (t) out.push(t);
    }
    return out;
  }
  return null;
}

/** Parse the latest Codex `update_plan` (direct or code-mode `exec`) from transcript lines, or null. */
export function parseCodex(lines) {
  if (!Array.isArray(lines)) return null;

  for (let i = lines.length - 1; i >= 0; i--) {
    const entry = parseJson(lines[i]);
    const payload = entry?.payload;
    if (!isObject(payload)) continue;

    let args = null;
    if (payload.name === "update_plan") {
      if (typeof payload.arguments === "string") args = parseJson(payload.arguments);
      else if (isObject(payload.arguments)) args = payload.arguments;
    } else if (
      payload.type === "custom_tool_call" &&
      payload.name === "exec" &&
      (payload.status === undefined || payload.status === "completed")
    ) {
      args = execPlan(payload.input);
    }

    if (!isObject(args) || !Array.isArray(args.plan)) continue;
    const out = [];
    for (const item of args.plan) {
      const t = normalizeTask(item?.step, item?.status);
      if (t) out.push(t);
    }
    return out;
  }

  return null;
}

/** Slice a task list into a display window of at most `max` lines (including earlier/more markers). */
export function windowed(tasks, o = {}) {
  if (!Array.isArray(tasks)) return { earlier: 0, shown: [], more: 0 };
  const opts = isObject(o) ? o : {};
  const max = Number.isInteger(opts.max) && opts.max >= 3 ? opts.max : 8;
  const all = opts.all === true;
  const n = tasks.length;

  if (all || n <= max) return { earlier: 0, shown: tasks.slice(), more: 0 };

  let here = tasks.findIndex((t) => t?.status === "active" || t?.status === "blocked");
  if (here < 0) here = tasks.findIndex((t) => t?.status !== "done");
  if (here < 0) here = n;

  if (here + 3 <= max - 1) {
    return { earlier: 0, shown: tasks.slice(0, max - 1), more: n - (max - 1) };
  }

  const to = Math.min(n, here + 3);
  const from = to - (max - 1 - (to < n ? 1 : 0));
  return { earlier: from, shown: tasks.slice(from, to), more: n - to };
}

/** Summarize task counts and locate the current task (first active/blocked, else first pending). */
export function summary(tasks) {
  if (!Array.isArray(tasks)) return { total: 0, done: 0, open: 0, current: null, index: -1 };
  const total = tasks.length;
  let done = 0;
  let firstActiveOrBlocked = -1;
  let firstPending = -1;

  for (let i = 0; i < total; i++) {
    const s = tasks[i]?.status;
    if (s === "done") done += 1;
    if (firstActiveOrBlocked < 0 && (s === "active" || s === "blocked")) firstActiveOrBlocked = i;
    if (firstPending < 0 && s === "pending") firstPending = i;
  }

  const index = firstActiveOrBlocked >= 0 ? firstActiveOrBlocked : firstPending;
  const current = index >= 0 ? tasks[index] : null;
  return { total, done, open: total - done, current, index };
}

/** Map a task's status to its drawn status given the agent's live status. */
export function drawnStatus(status, agentStatus) {
  if (status !== "active" || agentStatus === "working") return status;
  return agentStatus === "blocked" ? "blocked" : "stopped";
}
