// The services the layout's `status` copy runs (ARCHITECTURE §2): it is always shown and exists once per layout, so
// it starts every background service in init and stops the ones that can stop in close. Each service guards itself
// against `herdr-app check`; a `preview: true` copy never calls this (views/status.js).
//
// Order: the migration first (the to-do and queue services wait for it before their first read), then the data
// services (with the agent tasks, vitals, limits and machine stats collectors), then the Assistant (it reconnects to
// its running bridges, sys/assistant.js), then what acts on them (notifications), then the file tabs and the PDF
// sidecar, then herdr-caffeinate's host when that mod is installed (sys/caffeinate.js; absent, it does nothing), then
// the herdr-relay status reads and the `relay:<verb>` command (sys/relay.js; off the Mac they do nothing). The
// `palette`, `space-mark` and `go:usage` commands are handled here too (`go:usage` opens the Usage screen through
// views/usage/open.js, so sys/bus.js imports no view).

import { notify as toast, spaces } from "herdr";
import { handle } from "../../sys/bus.js";
import * as migrate from "../../sys/migrate.js";
import * as gh from "../../sys/gh.js";
import * as fleet from "../../sys/fleet.js";
import * as todo from "../../sys/todo.js";
import * as queue from "../../sys/queue.js";
import * as scan from "../../sys/scan.js";
import * as agentTasks from "../../sys/agent-tasks.js";
import * as vitals from "../../sys/vitals.js";
import * as limits from "../../sys/limits.js";
import * as machineStats from "../../sys/machine-stats.js";
import * as routines from "../../sys/routines.js";
import * as resume from "../../sys/resume.js";
import * as assistant from "../../sys/assistant.js";
import * as notify from "../../sys/notify.js";
import { startFileTabs } from "../../sys/filetabs.js";
import { startSidecars, stopSidecars } from "../../sys/sidecars.js";
import * as caffeinate from "../../sys/caffeinate.js";
import * as relay from "../../sys/relay.js";
import { openPicker } from "../../sys/space-marks.js";
import { t } from "../../core/i18n.js";
import { togglePalette } from "./actions.js";
import { openUsage } from "../usage/open.js";

const log = (msg) => console.log(`[lazuli/status] ${msg}`);
const errText = (e) => e?.message ?? String(e);

let running = null;
// The last stop's pending work (fleet.stop writes the ledger's last stretches), kept referenced and logged when a
// restart does not wait for it.
let stopping = null;

/** `space-mark` (the palette, `herdr-app do lazuli.space-mark`): the color and icon picker for the active space, as a
 *  dialog; a toast when no space is open. */
function openSpaceMark() {
  const id = (spaces() ?? []).find((s) => s.active)?.id;
  if (id) openPicker(id, { dialog: true });
  else toast({ title: t("shell.spaceMark.none"), level: "info", timeout: 4000 });
}

function step(name, fn) {
  try {
    return fn();
  } catch (e) {
    log(`${name} did not start: ${errText(e)}`);
    return null;
  }
}

/** Starts every service and the `palette`, `space-mark` and `go:usage` commands (the status copy's init). Safe to
 *  call again: a running set is stopped first, without waiting for what its stop still writes (that finishes on its
 *  own, failures logged). */
export function startServices(cx) {
  stopServices();
  const s = { stops: [] };
  running = s;
  s.stops.push(handle("palette", () => togglePalette()));
  s.stops.push(handle("space-mark", () => openSpaceMark()));
  s.stops.push(handle("go:usage", (cx) => openUsage(cx)));
  step("migrate", () => migrate.start(cx));
  step("gh", () => gh.start(cx));
  step("fleet", () => fleet.start(cx));
  step("todo", () => todo.start(cx));
  step("queue", () => queue.start(cx));
  step("scan", () => scan.start(cx));
  step("agent-tasks", () => agentTasks.start(cx));
  step("vitals", () => vitals.start(cx));
  step("limits", () => limits.start(cx));
  step("machine-stats", () => machineStats.start(cx));
  step("routines", () => routines.start(cx));
  step("resume", () => resume.start(cx));
  step("assistant", () => assistant.start(cx));
  step("notify", () => notify.start(cx));
  const sweep = step("filetabs", () => startFileTabs(cx));
  if (sweep) s.stops.push(() => sweep.cancel());
  step("sidecars", () => startSidecars(cx));
  step("caffeinate", () => caffeinate.start(cx));
  step("relay", () => relay.start(cx));
  s.stops.push(handle("relay", (cx, { arg }) => relay.command(cx, arg)));
  s.stops.push(
    () => relay.stop(),
    () => caffeinate.stop(),
    () => stopSidecars(),
    () => notify.stop(),
    () => assistant.stop(),
    () => resume.stop(),
    () => routines.stopService(),
    () => machineStats.stop(),
    () => limits.stop(),
    () => vitals.stop(),
    () => agentTasks.stop(),
    () => scan.stop(),
    () => queue.stop(),
    () => todo.stop(),
    () => fleet.stop(),
    () => gh.stop(),
    () => migrate.stop(),
  );
}

/** Stops every service (the status copy's close), so the next status copy (after a layout switch back) can start
 *  them again with its own cx. Detached work (routine runs, the PDF daemon, builds) keeps going. Every stop runs at
 *  once; the returned promise settles when the ones that return a promise (fleet.stop: the ledger's last write) have
 *  settled. close() awaits it, so the write gets Herdr's close budget (250 ms, H/AGENTS.md) before it is cut off;
 *  a failure is logged, never thrown. */
export function stopServices() {
  const s = running;
  if (!s) return stopping ?? Promise.resolve();
  running = null;
  const pending = [];
  for (const fn of s.stops) {
    try {
      const r = fn();
      if (r && typeof r.then === "function") pending.push(Promise.resolve(r).catch((e) => log(`stop failed: ${errText(e)}`)));
    } catch (e) {
      log(`stop failed: ${errText(e)}`);
    }
  }
  const done = Promise.all(pending).then(() => {
    if (stopping === done) stopping = null;
  });
  stopping = done;
  return done;
}
