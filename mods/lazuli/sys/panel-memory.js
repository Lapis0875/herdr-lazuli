// The side panel each space had open (DESIGN F4), run from the tab row's render (views/tabs.js): on a switch to
// another space the panel that space showed last comes back (or the panel closes), otherwise what the panel shows is
// saved for the space in shared `lazuli.panels`, and the entries of spaces that are gone are dropped once their
// machine's layout is ready. The rules are core/panel-memory.js; this module reads the shown layout and the active
// space, keeps the step's state (one per window: every copy shares this module) and runs what the step returns. An
// explicit open (sys/bus.js openPanel and togglePanel call intend) wins over the restore of a space switch in the same
// moment, so opening an agent's call tree on another space keeps the tree. The center stays where it is, as
// sys/bus.js hideInCenter keeps it: a restore shows the panel and puts the center back if showing that node inside
// `work` moved the center stack, and a close goes through hideInCenter (a plain `layout.hide` would move the center
// stack). A switch of space while Home shows never pulls the person to the work view. Nothing here runs under
// `herdr-app check`. Once per load the first sync also takes lazuli's old entries out of Herdr's `workspace.panels`.
// Ported from Herdr's shipped `sheet-tabs` mod (`showPanel`, `syncPanel`), Herdr app 0.1.20, under the Apache License
// 2.0, and changed by lazuli: the map is shared instead of the mod's localStorage, a restore or a close keeps the
// center put, an explicit open wins over a restore, and entries of spaces that are gone are dropped.

import { checking, layout, machines, run, setShared, shared, spaces } from "herdr";
import { KEY, NODE, PANELS } from "./state.js";
import { activeChild, findNode, hideInCenter, showCenter } from "./bus.js";
import { herdrPanels, intendPanel, prunePanels, stepPanelMemory } from "../core/panel-memory.js";
import { panelChildIds } from "../core/panel-ext.js";

const log = (msg) => console.log(`[lazuli/panel-memory] ${msg}`);
const errText = (e) => e?.message ?? String(e);

// The step's state: the space seen last, the restore waited for and an explicit open in force (core/panel-memory.js).
let state = { space: null, pending: null, intent: null };

// Herdr's shared list of the panels its layouts may restore (its `sheet-tabs` mod reads it). An older lazuli added its
// own panels there and took them out again in views/activity.js close(); that code is gone, so the entries it left
// would stay for good and let Herdr's layouts select a child they have no node for. The entries cleaned are the
// built-in panels and every other child of the shown `panel-body` stack (a tab another mod adds to the layout,
// core/panel-ext.js); Files and Changes are Herdr's own panels and stay. Cleaned once per load, on the first sync
// outside `herdr-app check`.
const HERDR_PANELS = "workspace.panels";
let herdrCleaned = false;

/** Records that the panel is being opened on `child` on purpose (core intendPanel, for 1000 ms from now), so a space
 *  switch the next sync sees keeps it instead of restoring that space's saved panel. Nothing under `herdr-app check`. */
export function intend(child) {
  if (checking()) return;
  state = intendPanel(state, child, Date.now());
}

/** One step at time `now` (ms). Returns {pending}: true while a restore waits for the panel to show what it asked for,
 *  so the caller renders again a second later to settle it. The panel's children are those of the shown `panel-body`
 *  stack, the built-ins and any another mod adds to the layout. Without a `panel` node in the shown layout, or under
 *  `herdr-app check`, it does nothing. */
export function sync(now) {
  if (checking()) return { pending: false };
  const root = layout();
  const body = findNode(root, NODE.panelBody);
  const children = panelChildIds(body);
  if (!herdrCleaned) {
    herdrCleaned = true;
    try {
      const own = [...new Set([...PANELS, ...children])].filter((p) => p !== "files" && p !== "changes");
      const next = herdrPanels(shared(HERDR_PANELS), own);
      if (next) setShared(HERDR_PANELS, next);
    } catch (e) {
      log(`cleaning ${HERDR_PANELS} failed: ${errText(e)}`);
    }
  }
  const panel = findNode(root, NODE.panel);
  if (!panel) return { pending: false };
  const list = spaces() ?? [];
  const stored = shared(KEY.panels);
  const step = stepPanelMemory(state, {
    space: list.find((s) => s.active)?.id ?? null,
    shown: panel.hidden ? null : body?.active ?? null,
    stored,
    children,
    now,
  });
  state = step.state;
  try {
    if (step.command?.kind === "show") {
      const center = activeChild(NODE.center);
      run("layout.select", { stack: NODE.panelBody, child: step.command.child });
      run("layout.show", { id: NODE.panel });
      if (center && activeChild(NODE.center) !== center) showCenter(center);
    } else if (step.command?.kind === "hide") {
      hideInCenter(NODE.panel);
    }
    if (step.save) {
      setShared(KEY.panels, step.save);
    } else if (state.pending === null) {
      // A space that is gone: its entry goes once its machine's layout is ready (null: this computer; a machine
      // missing from machines() is not ready), the rule sys/space-marks.js ensure uses. machines() is read only when
      // an entry is stale.
      let slots = null;
      const ready = (machine) => {
        slots ??= new Map((machines() ?? []).map((m) => [m.name ?? null, m.layout]));
        return slots.get(machine) === "ready";
      };
      const pruned = prunePanels(stored, list.map((s) => s.id), ready);
      if (pruned.changed) setShared(KEY.panels, pruned.map);
    }
  } catch (e) {
    log(`sync failed: ${errText(e)}`);
  }
  return { pending: state.pending !== null };
}
