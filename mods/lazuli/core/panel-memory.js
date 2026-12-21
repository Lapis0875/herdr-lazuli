// Which side panel each space had open (DESIGN F4): on a switch to another space, the panel that space showed last
// comes back (or the panel closes); otherwise what the panel shows is remembered for the space. A panel opened on
// purpose just before a switch (an agent's call tree opened on another space) is an intent: that switch keeps it
// instead of restoring. The map lives in shared `lazuli.panels` ({[spaceId]: child | null}); entries of spaces that are
// gone are forgotten once their machine's layout is ready. Herdr's own list of restorable panels loses the entries
// lazuli once added to it. Pure: no herdr imports; the time comes in as `now`.
// Ported from Herdr's shipped `sheet-tabs` mod (`syncPanel`, the one-second wait of `showPanel`, `savePanel`), Herdr
// app 0.1.20, under the Apache License 2.0, and changed by lazuli: one pure step that returns the command to run and
// the map to save instead of running them, with the wait kept in its state instead of a timer, an explicit open that
// wins over the restore of a switch in the same moment, and the cleanup of spaces that are gone.

import { machineOfSpaceId } from "./space-mark.js";

/** How long a restore waits for the panel to show what it asked for, and how long an intent lasts, in ms. */
const WAIT = 1000;

const isMap = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// An intent still in force at `now`, else null.
const activeIntent = (intent, now) => (isMap(intent) && Number.isFinite(intent.until) && now < intent.until ? intent : null);

/** Herdr's list of panels its layouts may restore (shared `workspace.panels`, read by its `sheet-tabs` mod) without
 *  the entries in `own` (lazuli's panel names, which an older lazuli added), order and every other entry kept. Null
 *  when there is nothing to write: `list` is not an array, or none of its entries is in `own` (`own` that is not an
 *  array removes nothing). The inputs are not changed. */
export function herdrPanels(list, own) {
  if (!Array.isArray(list)) return null;
  const drop = new Set(Array.isArray(own) ? own : []);
  const kept = list.filter((p) => !drop.has(p));
  return kept.length === list.length ? null : kept;
}

/** The state after an explicit open of the panel on `child` at time `now` (ms): an intent {want: child, until: now +
 *  1000} that the next space switch honors instead of restoring that space's saved panel. Space and pending are kept
 *  from `state` (anything that is not an object reads as {space: null, pending: null}). `state` is not changed. */
export function intendPanel(state, child, now) {
  const prev = isMap(state) ? state : {};
  return { space: prev.space ?? null, pending: prev.pending ?? null, intent: { want: child, until: now + WAIT } };
}

/** One step of the panel memory, run on each render of the tab row.
 *  `state` {space, pending, intent}: the space id seen last (null before the first), the restore waited for ({want,
 *  until}, or null) and an explicit open still in force ({want, until}, or null; intendPanel); anything else reads as
 *  {space: null, pending: null, intent: null}.
 *  `input` {space, shown, stored, children, now}: the shown space's id (null: none), the child the panel shows (null:
 *  the panel is hidden), the saved map {[spaceId]: child | null}, the panel's children, and the time in ms.
 *  Rules: without a space nothing changes. An intent is in force while `now` is before its `until`; a switch to
 *  another space (the first space seen included) consumes one in force: no command, and the step waits for the panel
 *  to show the intent's child until the intent's `until`. Without an intent in force, the first space seen gives no
 *  command (the layout's own saved panel stands), and a switch to another space restores its saved child when it is
 *  one of `children`, else closes the panel, then waits 1000 ms for the panel to show that. A wait ends early once
 *  `shown` matches; nothing is saved meanwhile. Without a switch an intent in force is kept and an expired one dropped.
 *  Otherwise `shown` is saved when it differs from the space's saved value, except that a hidden panel does not
 *  overwrite a saved child missing from `children` (kept for a layout that has it).
 *  Returns {state, command, save}: the next state (always with `intent`), the command to run ({kind: "show", child} |
 *  {kind: "hide"} | null) and the whole map to write ({...stored, [space]: shown}) or null. The inputs are not
 *  changed. */
export function stepPanelMemory(state, input) {
  const prev = isMap(state) ? state : {};
  const last = typeof prev.space === "string" ? prev.space : null;
  const waiting = prev.pending;
  let pending = isMap(waiting) && Number.isFinite(waiting.until) ? waiting : null;
  const now = Number.isFinite(input?.now) ? input.now : 0;
  let intent = activeIntent(prev.intent, now);
  const space = typeof input?.space === "string" && input.space ? input.space : null;
  if (space === null) return { state: { space: last, pending, intent }, command: null, save: null };

  const shown = typeof input.shown === "string" ? input.shown : null;
  const stored = isMap(input.stored) ? input.stored : {};
  const children = Array.isArray(input.children) ? input.children : [];
  const saved = Object.prototype.hasOwnProperty.call(stored, space) ? stored[space] : undefined;

  if (space !== last) {
    pending = null;
    if (intent) {
      pending = { want: intent.want, until: intent.until };
      intent = null;
    } else {
      const want = typeof saved === "string" && children.includes(saved) ? saved : null;
      if (last !== null && want !== shown) {
        return {
          state: { space, pending: { want, until: now + WAIT }, intent: null },
          command: want === null ? { kind: "hide" } : { kind: "show", child: want },
          save: null,
        };
      }
    }
  }

  if (pending && pending.want !== shown && now < pending.until) {
    return { state: { space, pending, intent }, command: null, save: null };
  }
  const next = { space, pending: null, intent };
  const kept = shown === null && typeof saved === "string" && !children.includes(saved);
  if (kept || saved === shown) return { state: next, command: null, save: null };
  return { state: next, command: null, save: { ...stored, [space]: shown } };
}

/** The saved map without the entries of spaces that are gone (DESIGN F4): an id not in `spaceIds` is removed only
 *  while `spaceIds` holds at least one id (a non-empty string) and ready(machineOfSpaceId(id)) is true (null: this
 *  computer; asked at most once per machine), since a space can be on a machine whose layout is still loading. Every
 *  other entry is kept. `stored` that is not an object gives {map: {}, changed: false}. Returns {map, changed}: map is
 *  a new object, changed is true only when an entry was removed. `stored` is not changed; running it again on its map
 *  changes nothing. */
export function prunePanels(stored, spaceIds, ready) {
  if (!isMap(stored)) return { map: {}, changed: false };
  const map = { ...stored };
  const ids = new Set((Array.isArray(spaceIds) ? spaceIds : []).filter((id) => typeof id === "string" && id !== ""));
  if (!ids.size) return { map, changed: false };
  const ask = typeof ready === "function" ? ready : () => false;
  const loaded = new Map();
  let changed = false;
  for (const id of Object.keys(map)) {
    if (ids.has(id)) continue;
    const machine = machineOfSpaceId(id);
    if (!loaded.has(machine)) loaded.set(machine, ask(machine) === true);
    if (!loaded.get(machine)) continue;
    delete map[id];
    changed = true;
  }
  return { map, changed };
}
