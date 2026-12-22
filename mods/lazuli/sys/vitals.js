// Per-agent context usage, model and effort collector (CONTRACTS "Collectors (sys/)", "Cross-mod contract").
//
// Polls every 15 s while the window is visible. Reads terminal labels for every agent (local and remote); the scan
// runs only when a local agent's labels give no context %; agents that share a tool and folder with such an agent are
// passed too, so the scanner's cwd rule sees them all, and only the unlabeled agents' results are used. Merges label
// values over transcript values into a module-level map for render reads (`vitalsOf`), and publishes changes and
// heartbeats to `KEY.vitals` for cross-mod consumers such as lazuli-office.

import { agents, terminals, shared, setShared, checking, window as appWindow } from "herdr";
import { KEY } from "./state.js";
import { runScan, SESSION_RECORD } from "./scan.js";
import { toolOf } from "../core/agent-tasks.js";
import { fromLabels, merge, publishable, parseVitals } from "../core/vitals.js";

const POLL_MS = 15000;
const SCAN_TIMEOUT_MS = 30000;
const VITAL_TOOLS = new Set(["omp", "claude", "codex", "agy"]);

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
  last: null,
  map: new Map(),
};

function finish(captured, transcript, at) {
  const nextMap = new Map();
  const by = {};
  for (const { address, label } of captured) {
    const v = merge(label, transcript[address] ?? null);
    nextMap.set(address, v);
    by[address] = { contextPct: v.contextPct, model: v.model, effort: v.effort };
  }
  state.map = nextMap;
  const value = publishable(by, state.last, at);
  if (value) {
    setShared(KEY.vitals, value);
    state.last = value;
  }
}

function tick(cx) {
  if (!windowShows() || state.running) return;

  const now = Date.now();
  const allAgents = agents() ?? [];
  const termByAddr = new Map((terminals() ?? []).map((t) => [t.address, t]));
  const captured = [];
  const eligible = [];
  const wanted = new Set();
  const folders = new Set();

  for (const a of allAgents) {
    const term = termByAddr.get(a.address);
    const label = fromLabels(term?.labels);
    captured.push({ address: a.address, label });
    if (!isLocal(a.address)) continue;
    const tool = toolOf(a);
    if (!VITAL_TOOLS.has(tool)) continue;
    const entry = {
      key: a.address,
      tool,
      session: tool === "omp" ? str(term?.records?.[SESSION_RECORD]?.msg) : null,
      pid: term?.foreground?.pid ?? null,
      cwd: term?.foreground?.cwd ?? term?.cwd ?? null,
    };
    const labeled = label.contextPct !== null;
    eligible.push({ entry, labeled });
    if (!labeled) {
      wanted.add(entry.key);
      if (str(entry.cwd)) folders.add(`${tool}\0${entry.cwd}`);
    }
  }

  if (!wanted.size) {
    finish(captured, {}, now);
    return;
  }

  const list = eligible
    .filter(({ entry, labeled }) => !labeled || (Boolean(str(entry.cwd)) && folders.has(`${entry.tool}\0${entry.cwd}`)))
    .map(({ entry }) => entry);

  state.running = true;
  const g = state.epoch;
  cx.spawn(async () => {
    let transcript = {};
    try {
      const out = await runScan(["vitals", JSON.stringify({ agents: list })], SCAN_TIMEOUT_MS);
      if (out?.agents && typeof out.agents === "object") {
        transcript = Object.fromEntries(Object.entries(out.agents).filter(([k]) => wanted.has(k)));
      }
    } catch {
      // Labels still apply when the transcript scan fails.
    }
    if (g !== state.epoch) return;
    state.running = false;
    finish(captured, transcript, Date.now());
  });
}

/** The last merged vitals `{contextPct, model, effort, source}` for an agent address, or null. Safe in render(). */
export function vitalsOf(address) {
  return state.map.get(address) ?? null;
}

/** Starts the vitals collector in the `status` copy, seeding `last` from `KEY.vitals`. Does nothing when already
 *  started or under `herdr-app check`. */
export function start(cx) {
  if (state.started || checking()) return;
  state.started = true;
  const raw = shared(KEY.vitals);
  const parsed = parseVitals(raw, Date.now());
  state.last = parsed ? { v: 1, at: raw.at, by: parsed } : null;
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
