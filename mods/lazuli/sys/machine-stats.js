// Machine stats collector for lazuli (CONTRACTS "Collectors (sys/)", "core/machine-stats.js"):
// polls CPU, GPU, RAM, disk, temperature, power and machine details for this computer and, when
// `settings().stats.remote` is on, every connected remote machine whose layout is ready.
//
// Started by the `status` copy's services (`views/shell/services.js`: `start(cx)` in init,
// `stop()` on close). Does nothing under `herdr-app check`. Reads are gated on
// `settings().features.machineStats`, a window that shows (`window()?.visible`; no window, as
// under `herdr-app check`, or a hidden one: no exec at all) and the `"nav"` layout block being
// shown. The window need not be the active one (Herdr reports `active: false` even in front), but
// while it is not, each machine is read at most every `max(60 s, interval)`. This computer is
// skipped on Windows; remote machines are read only when `stats.remote` is true and their layout
// is `"ready"`.
//
// Cadence: a timer fires every `settings().stats.interval` seconds and re-arms itself if the
// setting changes. Each machine is probed once with `uname -s` (`osOf`), then sampled with
// `sh -c <script> sh [full]`: `full` until its first good read, which brings the CPU name and disk
// kinds; later reads reuse them.
//
// Backoff: a failed read (non-zero exit, throw, or timeout) keeps the machine's last sample with
// `failed: true` (or nothing if it has none) and waits `min(300000, interval * 2^fails)` ms before
// retrying. An unrecognized OS from `uname -s` is asked again on the next interval.
//
// Publishing: `KEY.stats` (`{ v: 1, machines }`) is written when a machine arrives or leaves, when
// `same()` is false for a sample, or when `HEARTBEAT_MS` has elapsed since the last write while
// reading. Turning `features.machineStats` off clears `KEY.stats` to `null` once. `stop()` never
// clears `KEY.stats`: samples go stale on their own (`at` is the time of the last good read).

import { checking, exec, machines, setShared, shared, window as appWindow } from "herdr";
import { HEARTBEAT_MS, fresh, osOf, parse, same, scriptFor } from "../core/machine-stats.js";
import { blockShown } from "../views/panels/common.js";
import { KEY } from "./state.js";
import { debugLog, settings } from "./store.js";

const EXEC_TIMEOUT_MS = 15000;
const MAX_BACKOFF_MS = 300000;
/** While the window shows but is not the active one, each machine is read at most this often (or every interval,
 *  when that is longer), as sys/gh.js slows down. */
const INACTIVE_MS = 60000;
const NAV = "nav";
const LOCAL = "";

// The running service; null while stopped.
// Shape: { timer, every, data, machines, writtenAt, cleared }
// - data: {[key]: Sample} last decided sample per machine ("" = this computer)
// - machines: Map<key, { os, fixed, busy, next, fails, warned, startedAt }> per-machine read state
let svc = null;

const intervalMs = () => settings().stats.interval * 1000;
const enabled = () => settings().features.machineStats === true;
const label = (key) => key || "this computer";
const errText = (e) => e?.message ?? String(e);
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

const log = (msg) => {
  console.log(`[lazuli/machine-stats] ${msg}`);
  debugLog("machine-stats", msg);
};

/** Whether reads may run: a window that shows (none, as under `herdr-app check`, or hidden: no reads) and the nav
 *  block shown. The window need not be the active one: Herdr reports `active: false` even in front. */
function canRead() {
  const w = appWindow();
  return w != null && w.visible !== false && blockShown(NAV);
}

/** The least time between two reads of one machine: none while the window is active (the timer sets the pace),
 *  else `max(INACTIVE_MS, interval)`. */
function gapMs() {
  return appWindow()?.active === true ? 0 : Math.max(INACTIVE_MS, intervalMs());
}

/** The set of machine keys eligible to be polled right now ("" for local, plus ready remotes). */
function liveKeys() {
  const keys = new Set();
  if (appWindow()?.platform !== "windows") keys.add(LOCAL);
  if (settings().stats.remote) {
    for (const m of machines() ?? []) {
      if (typeof m?.name === "string" && m.name !== "" && m.layout === "ready") keys.add(m.name);
    }
  }
  return keys;
}

/** Writes `KEY.stats` when data changed or `HEARTBEAT_MS` passed since the last write. */
function publish(s, changed, now) {
  if (!changed && now - s.writtenAt < HEARTBEAT_MS) return;
  s.writtenAt = now;
  setShared(KEY.stats, { v: 1, machines: { ...s.data } });
}

/**
 * Stores fixed hardware fields (CPU name and disk kinds) from a machine's first `full` read and
 * fills them back into later, lighter reads.
 */
function withFixed(st, stat) {
  if (!st.fixed) {
    st.fixed = {
      cpuName: stat.more.cpuName,
      diskKind: stat.more.diskKind,
      kinds: new Map((stat.more.disks ?? []).map((d) => [d.mount, d.kind])),
    };
    return stat;
  }
  stat.more.cpuName ??= st.fixed.cpuName;
  stat.more.diskKind ??= st.fixed.diskKind;
  for (const d of stat.more.disks ?? []) {
    d.kind ??= st.fixed.kinds.get(d.mount) ?? null;
  }
  return stat;
}

/** Replaces the service's repeating timer with one firing every `every` ms. */
function arm(cx, s, every) {
  s.timer?.cancel();
  s.every = every;
  s.timer = cx.timer.every(every, (tcx) => tick(tcx, s));
}

/** Starts periodic machine stats collection (the status copy's init). Replaces a running service. */
export function start(cx) {
  stop();
  if (checking()) return;
  const s = { timer: null, every: 0, data: {}, machines: new Map(), writtenAt: 0, cleared: false };
  // Keep the fresh samples a previous run left (a reload or a layout switch back), so rows do not
  // blink; their `at` is honest, so stale ones are not revived.
  const old = shared(KEY.stats);
  const now = Date.now();
  if (isObj(old) && old.v === 1 && isObj(old.machines)) {
    for (const [k, v] of Object.entries(old.machines)) {
      if (fresh(v, now)) s.data[k] = v;
    }
  }
  svc = s;
  arm(cx, s, intervalMs());
  tick(cx, s);
}

/**
 * Stops periodic collection (the status copy's close). Leaves `KEY.stats` untouched so samples go
 * stale on their own; in-flight reads see `svc !== s` and drop their result.
 */
export function stop() {
  const s = svc;
  if (!s) return;
  svc = null;
  s.timer?.cancel();
  s.timer = null;
}

/** Runs on each timer tick: handles setting changes, prunes gone machines, and starts due reads. */
function tick(cx, s) {
  if (svc !== s) return;
  const every = intervalMs();
  if (every !== s.every) arm(cx, s, every);
  if (!enabled()) {
    // Contract: no reads; KEY.stats set to null once.
    if (!s.cleared) {
      s.cleared = true;
      s.machines.clear();
      s.data = {};
      s.writtenAt = 0;
      if (shared(KEY.stats) != null) setShared(KEY.stats, null);
    }
    return;
  }
  s.cleared = false;
  const now = Date.now();
  const live = liveKeys();
  // Gone (or not ready, or remote turned off): the machine loses its sample at once, even while
  // reading is paused.
  for (const k of [...s.machines.keys()]) {
    if (!live.has(k)) s.machines.delete(k);
  }
  let gone = false;
  for (const k of Object.keys(s.data)) {
    if (!live.has(k)) {
      delete s.data[k];
      gone = true;
    }
  }
  if (gone) publish(s, true, now);
  // No exec while there is no window, it is hidden, or nav is not shown.
  if (!canRead()) return;
  const gap = gapMs();
  for (const key of live) {
    let st = s.machines.get(key);
    if (!st) {
      st = { os: null, fixed: null, busy: false, next: 0, fails: 0, warned: false, startedAt: -Infinity };
      s.machines.set(key, st);
    }
    if (st.busy || now < st.next || now - st.startedAt < gap) continue;
    read(cx, s, key, st, now);
  }
}

/** Probes OS if needed, runs the stats script for one machine, and publishes on change/heartbeat. */
function read(cx, s, key, st, startedAt) {
  st.busy = true;
  st.startedAt = startedAt;
  // A result counts only while this service runs and this machine's state is still the one the
  // read began with (it left, or the feature went off and on, otherwise).
  const current = () => svc === s && s.machines.get(key) === st;
  const may = () => current() && enabled() && canRead();
  const on = key === LOCAL ? null : key;
  cx.spawn(async () => {
    let stat = null;
    let error = null;
    let unknown = false;
    try {
      if (!st.os) {
        const r = await exec("uname", ["-s"], { on, timeout: EXEC_TIMEOUT_MS });
        if (r.code !== 0) throw new Error(`uname exited ${r.code}`);
        st.os = osOf(r.stdout);
        if (!st.os) unknown = true;
      }
      if (!unknown && may()) {
        const args = ["-c", scriptFor(st.os), "sh", ...(st.fixed ? [] : ["full"])];
        const r = await exec("sh", args, { on, timeout: EXEC_TIMEOUT_MS });
        if (r.code !== 0) throw new Error(`stats script exited ${r.code}`);
        stat = withFixed(st, parse(r.stdout));
      }
    } catch (e) {
      error = e;
    } finally {
      st.busy = false;
    }
    if (!current()) return;
    const now = Date.now();
    const prev = s.data[key];
    if (unknown) {
      // An OS not known is asked again the next interval; nothing changes.
      st.fails = 0;
      if (!st.warned) {
        st.warned = true;
        log(`${label(key)}: uname gave no known OS; asking again next interval`);
      }
      return;
    }
    if (error) {
      st.fails += 1;
      st.next = startedAt + Math.min(MAX_BACKOFF_MS, intervalMs() * 2 ** st.fails);
      if (st.fails === 1) log(`${label(key)}: read failed: ${errText(error)}`);
      if (!prev) return;
      const next = { ...prev, failed: true };
      s.data[key] = next;
      publish(s, !same(prev, next), now);
      return;
    }
    if (!stat) return;
    if (st.fails) log(`${label(key)}: read again after ${st.fails} failed`);
    st.fails = 0;
    st.next = 0;
    const next = { ...stat, at: now, failed: false };
    s.data[key] = next;
    publish(s, !same(prev, next), now);
  });
}

/**
 * The fresh Sample of a machine (null or "" for this computer) from `shared(KEY.stats)`, or null
 * (feature off, a remote machine with `stats.remote` off or not ready, no sample, or stale).
 * Safe in render().
 */
export function sampleOf(machine, now = Date.now()) {
  if (!enabled()) return null;
  const key = machine ?? LOCAL;
  if (
    key !== LOCAL
    && (!settings().stats.remote || !(machines() ?? []).some((m) => m?.name === key && m.layout === "ready"))
  ) {
    return null;
  }
  const value = shared(KEY.stats);
  if (!isObj(value) || value.v !== 1 || !isObj(value.machines) || !Object.hasOwn(value.machines, key)) {
    return null;
  }
  const sample = value.machines[key];
  return fresh(sample, now) ? sample : null;
}
