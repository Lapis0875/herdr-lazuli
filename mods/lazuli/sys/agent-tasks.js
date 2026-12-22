// Live agent task lists and attention seen-state upkeep (CONTRACTS "Collectors (sys/)").
//
// Polls `scan.mjs tasks` every 5 s for local omp, claude and codex agents when the window is visible, the
// `agentTasks` feature is enabled, and the nav sidebar block is shown. Publishes normalized task lists to
// `STORE.tasks` (without snapshotting) only when the result changes.
//
// Independently of `features.agentTasks` and the nav block, keeps `KEY.seen` current whenever the window is visible
// and active, marking the focused agent as seen and pruning gone addresses on this computer or on present, ready
// remote machines. Started by the `status` copy.

import { agents, terminals, machines, shared, setShared, checking, window as appWindow } from "herdr";
import * as store from "./store.js";
import { STORE, KEY } from "./state.js";
import { current } from "./fleet.js";
import { runScan, SESSION_RECORD } from "./scan.js";
import { blockShown } from "../views/panels/common.js";
import { markSeen } from "../core/attention.js";
import { toolOf } from "../core/agent-tasks.js";

const POLL_MS = 5000;
const SCAN_TIMEOUT_MS = 30000;
const TASK_TOOLS = new Set(["omp", "claude", "codex"]);

const isLocal = (address) => typeof address === "string" && !address.includes("/");
const str = (v) => (typeof v === "string" && v ? v : null);
/** Whether the window exists and is not hidden. */
const windowShows = () => {
  const w = appWindow();
  return w != null && w.visible !== false;
};

const state = {
  started: false,
  timer: null,
  running: false,
  epoch: 0,
  digest: null,
  clearedOff: false,
};

function publish(by) {
  const digest = JSON.stringify(by);
  if (digest === state.digest) return;
  state.digest = digest;
  store.set(STORE.tasks, { v: 1, at: Date.now(), by }, { snapshot: false });
}

function tick(cx) {
  if (!windowShows()) return;

  const reported = agents();
  const allAgents = reported ?? [];
  if (appWindow()?.active === true) {
    const seen = shared(KEY.seen);
    let live = null;
    if (Array.isArray(reported) && reported.length > 0) {
      live = reported.map((a) => a.address);
      if (seen && typeof seen === "object" && !Array.isArray(seen)) {
        const ready = new Set((machines() ?? []).filter((m) => m?.layout === "ready" && typeof m.name === "string").map((m) => m.name));
        // A machine that is gone or not ready keeps its agents' marks until it is back.
        for (const address of Object.keys(seen)) if (address.includes("/") && !ready.has(address.slice(0, address.indexOf("/")))) live.push(address);
      }
    }
    const next = markSeen(seen, current(), Date.now(), live);
    if (next) setShared(KEY.seen, next);
  }

  if (store.settings().features.agentTasks === false) {
    if (!state.clearedOff) {
      state.clearedOff = true;
      const by = {};
      state.digest = JSON.stringify(by);
      store.set(STORE.tasks, { v: 1, at: Date.now(), by }, { snapshot: false });
    }
    return;
  }
  state.clearedOff = false;

  if (!blockShown("nav")) return;
  if (state.running) return;

  const termByAddr = new Map((terminals() ?? []).map((t) => [t.address, t]));
  const input = [];
  for (const a of allAgents) {
    if (!isLocal(a.address)) continue;
    const tool = toolOf(a);
    if (!TASK_TOOLS.has(tool)) continue;
    const term = termByAddr.get(a.address);
    input.push({
      key: a.address,
      tool,
      session: tool === "omp" ? str(term?.records?.[SESSION_RECORD]?.msg) : null,
      pid: term?.foreground?.pid ?? null,
      cwd: term?.foreground?.cwd ?? term?.cwd ?? null,
    });
  }

  if (!input.length) {
    publish({});
    return;
  }

  state.running = true;
  const g = state.epoch;
  cx.spawn(async () => {
    let out;
    let ok = false;
    try {
      out = await runScan(["tasks", JSON.stringify({ agents: input })], SCAN_TIMEOUT_MS);
      ok = true;
    } catch {}
    if (g !== state.epoch) return;
    state.running = false;
    if (!ok) return;
    if (store.settings().features.agentTasks === false) return;
    const by = {};
    const raw = out?.agents && typeof out.agents === "object" ? out.agents : {};
    for (const [key, entry] of Object.entries(raw)) {
      if (!entry || typeof entry !== "object") continue;
      by[key] = {
        tool: entry.tool ?? null,
        tasks: Array.isArray(entry.tasks) ? entry.tasks : null,
      };
    }
    publish(by);
  });
}

/** The last scanned task list for an agent address, or null when absent. Safe in render(). */
export function tasksOf(address) {
  return store.get(STORE.tasks)?.by?.[address]?.tasks ?? null;
}

/** Starts the agent-tasks collector and seen-state upkeep in the `status` copy. Does nothing when already started
 *  or under `herdr-app check`. */
export function start(cx) {
  if (state.started || checking()) return;
  state.started = true;
  state.timer = cx.timer.every(POLL_MS, (cx) => tick(cx));
  tick(cx);
}

/** Stops the collector, cancels its timer, bumps the epoch and clears the in-flight flag. Safe when not started. */
export function stop() {
  state.timer?.cancel();
  state.timer = null;
  state.started = false;
  state.epoch += 1;
  state.running = false;
}
