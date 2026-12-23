// Per-agent context usage, model, effort and role from terminal labels and transcripts
// (CONTRACTS "Agent Sidebar, Machine Stats, Agent Usage and lazuli-office"). Pure.

import { agyModel } from "./spend.js";

// Source: OMP catalog `~/.omp/agent/models.db`, `model_cache.models[].contextWindow`, read 2026-12-21;
// no Gemini row: no local source.
/** @type {{[modelPrefix: string]: number}} */
export const WINDOWS = Object.freeze({
  "claude-opus-5": 1000000,
  "claude-opus-4-8": 1000000,
  "claude-opus-4-7": 1000000,
  "claude-opus-4-6": 1000000,
  "claude-sonnet-5": 1000000,
  "claude-sonnet-4-6": 1000000,
  "claude-haiku-5-5": 1000000,
  "claude-fable-5": 1000000,
  "claude-mythos-5": 1000000,
  "claude-opus-4-5": 200000,
  "claude-sonnet-4-5": 200000,
  "claude-haiku-4-5": 200000,
  "codex-mini-latest": 200000,
  "gpt-6": 1050000,
  "gpt-5.6": 1050000,
  "gpt-5.5": 1050000,
  "gpt-5.4-pro": 1050000,
  "gpt-5.4": 1000000,
  "gpt-5.4-mini": 400000,
  "gpt-5.4-nano": 400000,
});

export const ENTRY_MAX_AGE_MS = 300000;
export const HEARTBEAT_MS = 60000;

const PCT_RE = /^\s*-?\d+(\.\d+)?\s*%?\s*$/;
const CONTEXT_KEYS = ["agent.context", "claude.context", "agy.context"];
const MODEL_KEYS = ["agent.model", "claude.model", "agy.model"];
const EFFORT_KEYS = ["agent.effort", "claude.effort", "agy.effort"];
const QUOTA_KEYS = ["agent.quota", "claude.quota", "agy.quota"];
const TRANSCRIPT_TOOLS = new Set(["omp", "claude", "codex", "agy"]);

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isFiniteNum = (v) => typeof v === "number" && Number.isFinite(v);
const num = (v) => (isFiniteNum(v) ? v : 0);
const str = (v) => (typeof v === "string" && v ? v : null);

function stripProvider(v) {
  if (typeof v !== "string" || !v) return null;
  const i = v.indexOf("/");
  return i >= 0 ? v.slice(i + 1) || null : v;
}

/** Parses a percent from a finite number or a numeric string (optional trailing `%`), rounded to an integer
 *  and clamped to 0..100; null for anything else. */
export function percentOf(value) {
  let x;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    x = value;
  } else if (typeof value === "string" && PCT_RE.test(value)) {
    x = parseFloat(value);
  } else {
    return null;
  }
  const r = Math.min(100, Math.max(0, Math.round(x)));
  return r === 0 ? 0 : r;
}

function firstPct(labels, keys) {
  for (const k of keys) {
    if (!own(labels, k)) continue;
    const p = percentOf(labels[k]);
    if (p !== null) return p;
  }
  return null;
}

function firstStr(labels, keys) {
  for (const k of keys) {
    if (!own(labels, k) || typeof labels[k] !== "string") continue;
    const s = labels[k].trim();
    if (s) return s;
  }
  return null;
}

/** Reads contextPct, model, effort and quotaLeft from a terminal's labels map. */
export function fromLabels(labels) {
  if (!isObj(labels)) return { contextPct: null, model: null, effort: null, quotaLeft: null };
  return {
    contextPct: firstPct(labels, CONTEXT_KEYS),
    model: firstStr(labels, MODEL_KEYS),
    effort: firstStr(labels, EFFORT_KEYS),
    quotaLeft: firstPct(labels, QUOTA_KEYS),
  };
}

/** Context window in tokens for a model id, lower-cased: exact own key, else longest prefix key; null when none. */
export function windowFor(model, windows = WINDOWS) {
  if (typeof model !== "string" || !model || !isObj(windows)) return null;
  const id = model.toLowerCase();
  if (own(windows, id)) return windows[id];
  let best = null;
  for (const key of Object.keys(windows)) {
    if (id.startsWith(key) && (best === null || key.length > best.length)) best = key;
  }
  return best === null ? null : windows[best];
}

/** Rounded percentage of `used / window`, clamped to 0..100; null unless `used >= 0` and `window > 0` are finite. */
export function contextPct(used, window) {
  if (!isFiniteNum(used) || used < 0 || !isFiniteNum(window) || window <= 0) return null;
  const r = Math.min(100, Math.max(0, Math.round((100 * used) / window)));
  return r === 0 ? 0 : r;
}

/** Extracts contextPct, model, effort, used tokens and context window from parsed transcript records in log order. */
export function transcriptVitals(tool, records, windows = WINDOWS) {
  if (!TRANSCRIPT_TOOLS.has(tool) || !Array.isArray(records)) {
    return { contextPct: null, model: null, effort: null, used: null, window: null };
  }
  let used = null;
  let model = null;
  let effort = null;
  let codexWindow = null;

  for (const r of records) {
    if (!isObj(r)) continue;
    if (tool === "omp") {
      if (r.type === "message" && isObj(r.message) && r.message.role === "assistant") {
        const m = r.message;
        const pt = m.contextSnapshot?.promptTokens;
        if (isFiniteNum(pt)) {
          used = pt;
        } else if (isObj(m.usage)) {
          used = num(m.usage.input) + num(m.usage.cacheRead) + num(m.usage.cacheWrite);
        }
        const mod = stripProvider(m.model);
        if (mod !== null) model = mod;
      } else if (r.type === "model_change") {
        const mod = stripProvider(r.model);
        if (mod !== null) model = mod;
      } else if (r.type === "thinking_level_change") {
        const eff = str(r.thinkingLevel);
        if (eff !== null) effort = eff;
      }
    } else if (tool === "claude") {
      if (r.type === "assistant" && r.isSidechain !== true && isObj(r.message) && r.message.model !== "<synthetic>" && isObj(r.message.usage)) {
        const u = r.message.usage;
        used = num(u.input_tokens) + num(u.cache_read_input_tokens) + num(u.cache_creation_input_tokens);
        const mod = str(r.message.model);
        if (mod !== null) model = mod;
      } else if (r.type === "api-request") {
        const eff = str(r.params?.output_config?.effort);
        if (eff !== null) effort = eff;
      }
    } else if (tool === "codex") {
      if (r.type === "turn_context" && isObj(r.payload)) {
        const mod = str(r.payload.model);
        if (mod !== null) model = mod;
        const eff = str(r.payload.effort);
        if (eff !== null) effort = eff;
      } else if (r.type === "event_msg" && isObj(r.payload) && r.payload.type === "token_count" && isObj(r.payload.info)) {
        const info = r.payload.info;
        if (isObj(info.last_token_usage)) {
          const ltu = info.last_token_usage;
          used = isFiniteNum(ltu.total_tokens) ? ltu.total_tokens : num(ltu.input_tokens) + num(ltu.output_tokens);
        }
        if (isFiniteNum(info.model_context_window) && info.model_context_window > 0) {
          codexWindow = info.model_context_window;
        }
      }
    } else if (tool === "agy") {
      if (r.type === "PLANNER_RESPONSE") {
        used = num(r.input_tokens) + num(r.cache_read_tokens) + num(r.cache_creation_tokens);
        const a = agyModel(r.model);
        if (a.model !== null) model = a.model;
        if (a.effort !== null) effort = a.effort;
      }
    }
  }

  const window = codexWindow ?? windowFor(model, windows);
  return { contextPct: contextPct(used, window), model, effort, used, window };
}

/** Merges label vitals over transcript vitals; `source` tracks which side supplied `contextPct`. */
export function merge(label, transcript) {
  const l = isObj(label) ? label : null;
  const t = isObj(transcript) ? transcript : null;
  const lPct = l?.contextPct ?? null;
  const tPct = t?.contextPct ?? null;
  const pct = lPct !== null ? lPct : tPct;
  const model = (l?.model ?? null) !== null ? l.model : (t?.model ?? null);
  const effort = (l?.effort ?? null) !== null ? l.effort : (t?.effort ?? null);
  const source = lPct !== null ? "label" : tPct !== null ? "transcript" : null;
  return { contextPct: pct, model, effort, source };
}

/** Builds a v1 publishable vitals snapshot when entries changed or a heartbeat is due; else null. */
export function publishable(by, prev, now) {
  const src = isObj(by) ? by : {};
  const next = {};
  const nextKeys = [];
  for (const addr of Object.keys(src)) {
    const v = src[addr];
    if (!isObj(v)) continue;
    const cp = v.contextPct ?? null;
    const model = v.model ?? null;
    const effort = v.effort ?? null;
    if (cp === null && model === null && effort === null) continue;
    next[addr] = { contextPct: cp, model, effort, at: now };
    nextKeys.push(addr);
  }

  const hasPrev = isObj(prev) && isObj(prev.by);
  const prevBy = hasPrev ? prev.by : {};
  const prevKeys = Object.keys(prevBy);

  let changed = nextKeys.length !== prevKeys.length;
  if (!changed) {
    for (const addr of nextKeys) {
      if (!own(prevBy, addr) || !isObj(prevBy[addr])) {
        changed = true;
        break;
      }
      const p = prevBy[addr];
      const n = next[addr];
      if ((p.contextPct ?? null) !== n.contextPct || (p.model ?? null) !== n.model || (p.effort ?? null) !== n.effort) {
        changed = true;
        break;
      }
    }
  }

  const heartbeat = nextKeys.length > 0 && hasPrev && isFiniteNum(prev.at) && now - prev.at >= HEARTBEAT_MS;
  return changed || heartbeat ? { v: 1, at: now, by: next } : null;
}

/** Validates a v1 vitals snapshot and returns fresh entries keyed by address; null for an invalid envelope. */
export function parseVitals(value, now) {
  if (!isObj(value) || value.v !== 1 || !isFiniteNum(value.at) || !isObj(value.by)) return null;
  const out = {};
  for (const key of Object.keys(value.by)) {
    if (!key) continue;
    const e = value.by[key];
    if (!isObj(e) || !isFiniteNum(e.at)) continue;
    if (!(now - e.at <= ENTRY_MAX_AGE_MS)) continue;
    const cp = isFiniteNum(e.contextPct) && e.contextPct >= 0 && e.contextPct <= 100 ? e.contextPct : null;
    const model = str(e.model);
    const effort = str(e.effort);
    if (cp === null && model === null && effort === null) continue;
    out[key] = { contextPct: cp, model, effort, at: e.at };
  }
  return out;
}

/** Reads a pane's trimmed role (max 40 code points) from a v1 roles snapshot; null when absent or invalid. */
export function roleOf(value, pane) {
  if (!isObj(value) || value.v !== 1 || !isObj(value.by)) return null;
  if (typeof pane !== "string" || !own(value.by, pane)) return null;
  const entry = value.by[pane];
  if (!isObj(entry) || typeof entry.role !== "string") return null;
  const trimmed = entry.role.trim();
  return trimmed ? Array.from(trimmed).slice(0, 40).join("") : null;
}
