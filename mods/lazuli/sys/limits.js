// Agent subscription quota limits collector (CONTRACTS "Collectors (sys/)", "Cross-mod contract").
//
// Reads local quota sources via `scan.mjs limits` (Codex rollouts, Claude statusline cache, herdr-usage quota files)
// and merges `labelLimit` readings from all agents' terminal labels (local and remote). Stores normalized results in
// `STORE.limits` (with snapshot) when changed, and publishes the cross-mod shape to `KEY.limits` after every read.
//
// Started by the `status` copy (warm-loaded from snapshot, first read after 10 s, then every 5 min); any view copy
// may also trigger `refresh(cx)` on open. A timer read ending after `stop()` is dropped, while a view's `refresh()`
// still lands. Settings changes apply at once through `store.onSettingsChange` (feature off → `lazuli.limits` null;
// a source off → its entries removed from `STORE.limits` and `lazuli.limits` without a read; feature or source on →
// one read soon).

import { agents, terminals, setShared, checking, window as appWindow } from "herdr";
import * as store from "./store.js";
import { STORE, KEY, USAGE_SOURCES } from "./state.js";
import { runScan } from "./scan.js";
import { toolOf } from "../core/agent-tasks.js";
import { TOOLS, labelLimit, normalize, publishable } from "../core/limits.js";

const INITIAL_DELAY_MS = 10000;
const POLL_MS = 300000;
const SCAN_TIMEOUT_MS = 120000;
const IN_FLIGHT_STALE_MS = 130000;

const errText = (e) => String(e?.message ?? e).slice(0, 300);
const toolsOf = (s) => USAGE_SOURCES.filter((t) => TOOLS.includes(t) && s.usage.sources[t] !== false);
const plain = (body) => {
  body().catch(() => {});
};
/** Whether the window exists and is not hidden. */
const windowShows = () => {
  const w = appWindow();
  return w != null && w.visible !== false;
};

const state = {
  started: false,
  timers: [],
  offSettings: null,
  runningAt: 0,
  lastRead: 0,
  sig: null,
  epoch: 0,
  clearedOff: false,
  again: false,
};

function turnOff() {
  if (!state.clearedOff) {
    state.clearedOff = true;
    setShared(KEY.limits, null);
  }
  state.lastRead = 0;
}

function publishWithout(after) {
  const prev = store.get(STORE.limits);
  const now = Date.now();
  const list = (Array.isArray(prev?.list) ? prev.list : []).filter((l) => after.includes(l?.tool));
  let sources = prev?.sources ?? null;
  if (sources && typeof sources === "object" && !Array.isArray(sources)) {
    sources = { ...sources };
    if (!after.includes("codex")) sources.codex = "absent";
    if (!after.includes("claude")) sources.claude = "absent";
  }
  if (prev && JSON.stringify([prev.list, prev.sources]) !== JSON.stringify([list, sources])) {
    store.set(STORE.limits, { ...prev, list, sources });
  }
  setShared(KEY.limits, publishable(list, now));
}

function onSettings(next, prev) {
  if (!state.started) return;
  const isOn = next.features.usage !== false;
  const wasOn = prev.features.usage !== false;
  if (!isOn) {
    turnOff();
    return;
  }
  const before = wasOn ? toolsOf(prev) : [];
  const after = toolsOf(next);
  const removed = before.filter((t) => !after.includes(t));
  if (removed.length) publishWithout(after);
  if (!wasOn || after.some((t) => !before.includes(t))) {
    state.clearedOff = false;
    read({ maxAgeMs: 0, own: true, launch: plain, fromSettings: true });
  }
}

function collectLabelLimits(tools, now) {
  const toolSet = new Set(tools);
  const termByAddr = new Map((terminals() ?? []).map((t) => [t.address, t]));
  const out = [];
  for (const a of agents() ?? []) {
    const tool = toolOf(a);
    if (!toolSet.has(tool)) continue;
    const term = termByAddr.get(a.address);
    const lim = labelLimit(term?.labels, tool, now);
    if (lim) out.push(lim);
  }
  return out;
}

function read({ maxAgeMs, own, launch, fromSettings = false }) {
  if (checking()) return;

  const settings = store.settings();
  if (settings.features.usage === false) {
    turnOff();
    return;
  }
  state.clearedOff = false;

  if (!windowShows()) return;

  const tools = toolsOf(settings);
  const sig = JSON.stringify(tools);
  const startedAt = Date.now();
  if (state.runningAt && startedAt - state.runningAt < IN_FLIGHT_STALE_MS) {
    if (fromSettings) state.again = true;
    return;
  }
  if (sig === state.sig && startedAt - state.lastRead < maxAgeMs) return;

  state.runningAt = startedAt;
  const g = state.epoch;
  launch(async () => {
    let out = null;
    let error = null;
    try {
      out = await runScan(["limits", JSON.stringify({ tools })], SCAN_TIMEOUT_MS);
    } catch (e) {
      error = errText(e);
    }

    if (own && g !== state.epoch) return;

    if (store.settings().features.usage === false) {
      if (g === state.epoch) {
        state.runningAt = 0;
        state.again = false;
      }
      return;
    }

    const now = Date.now();
    const current = toolsOf(store.settings());
    const labelLimits = collectLabelLimits(current, now);
    let list;
    let sources;
    if (error === null) {
      const fileLimits = (Array.isArray(out?.limits) ? out.limits : []).filter((l) => current.includes(l?.tool));
      list = normalize([...fileLimits, ...labelLimits], now);
      sources = out?.sources ?? null;
    } else {
      const prev = store.get(STORE.limits);
      const kept = Array.isArray(prev?.list) ? prev.list.filter((l) => current.includes(l?.tool)) : [];
      list = normalize([...kept, ...labelLimits], now);
      sources = prev?.sources ?? null;
    }

    const value = { v: 1, at: now, list, sources, error };
    const prev = store.get(STORE.limits);
    if (
      !prev ||
      JSON.stringify([prev.list, prev.sources, prev.error]) !== JSON.stringify([list, sources, error])
    ) {
      store.set(STORE.limits, value);
    }
    setShared(KEY.limits, publishable(list, now));
    state.lastRead = Date.now();
    state.sig = sig;
    if (g === state.epoch) {
      state.runningAt = 0;
      if (state.again) {
        state.again = false;
        read({ maxAgeMs: 0, own: true, launch: plain });
      }
    }
  });
}

/** Refreshes subscription quota limits from local files and terminal labels unless a read is in flight or younger
 *  than `maxAgeMs` with the same enabled tool set. Safe to call from any copy with its `cx`. */
export function refresh(cx, { maxAgeMs = 60000 } = {}) {
  read({ maxAgeMs, own: false, launch: (body) => cx.spawn(body) });
}

/** The current `STORE.limits` value (`{v, at, list, sources, error}`), or null before load/read. Safe in render(). */
export function limits() {
  return store.get(STORE.limits) ?? null;
}

/** Starts the limits collector in the `status` copy: warm-loads `STORE.limits`, schedules the first read in 10 s and
 *  periodic reads every 5 min. Does nothing when already started or under `herdr-app check`. */
export function start(cx) {
  if (state.started || checking()) return;
  state.started = true;
  store.load(STORE.limits);
  state.offSettings = store.onSettingsChange((next, prev) => onSettings(next, prev));
  if (store.settings().features.usage === false) turnOff();
  state.timers = [
    cx.timer.after(INITIAL_DELAY_MS, (cx) => read({ maxAgeMs: 0, own: true, launch: (body) => cx.spawn(body) })),
    cx.timer.every(POLL_MS, (cx) => read({ maxAgeMs: 0, own: true, launch: (body) => cx.spawn(body) })),
  ];
}

/** Stops the collector, cancels its timers, bumps the epoch and clears the in-flight flag. Safe when not started. */
export function stop() {
  for (const timer of state.timers) timer.cancel();
  state.timers = [];
  state.offSettings?.();
  state.offSettings = null;
  state.started = false;
  state.epoch += 1;
  state.runningAt = 0;
  state.again = false;
}
