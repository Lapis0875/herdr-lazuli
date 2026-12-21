// The tab row over the work sheet (layout `tabs` block in the top bar; props {view: "tabs", inset, preview?}; DESIGN
// F1, F3): the active space's tabs, scrolled so the active one shows, then `+` for Herdr's new-tab menu. While the
// center shows the work view, the active tab joins the sheet under it: the sheet's fill (or, in the panes view, the
// background a full-screen program paints when its pane fills the tab) and two concave feet that round it into the
// sheet's top edge. From Home, Inbox, To-do, Routines or Assistant no tab joins, and a click on any tab goes back to
// the work view.
// - A click selects the tab; a double click renames it; a right click opens lazuli's tab menu (views/shell/menus.js
//   tabItems); × closes the joined tab; the wheel or a swipe steps through the tabs.
// - Drag: a left press on a tab arms a drag, which starts once the pointer moves DRAG_PX with the button down. While
//   it runs the tab's own slot is not drawn: the other tabs make room for it live, with an empty gap where it would
//   land, and the tab itself (panels/tab-ghost.js, its own retained view, moved by props) slides along the tab line,
//   opaque and ringed in the accent, the point it was grabbed at kept under the pointer. Any release drops it at the
//   gap (nothing moves when that is where it was, and nothing is selected); a release outside the window and the
//   tab leaving the space cancel it. core/tab-drag.js places the tab and the gap.
// - Labels: a lazuli file tab shows its file name with its unsaved ring or preview eye (sys/filetabs.js), any other
//   tab its name or its program's (core/tab-label.js) after the program's icon; then working, needs-you or done, and
//   the zoom mark.
// - Each render steps the side panel each space had (sys/panel-memory.js). `preview: true` only draws.
// Ported from Herdr's shipped `sheet-tabs` mod (main.js: the row, the tabs and their feet, the scroll to the active
// tab, the wheel and swipe steps), Herdr app 0.1.20, under the Apache License 2.0, and changed by lazuli: no sidebar
// sizing and no `sheet-left-margin`, no panel or window buttons, the panel memory in sys/panel-memory.js instead of
// localStorage, lazuli's tab menu, file-tab marks, a joined tab only on the work view, the left inset from the layout's
// sheet corners, translated strings and lazuli's tokens.

import { div, svg } from "gpui-kit";
import { h_flex, Scrollbar, ScrollHandle } from "gpui-base";
import { agents, layout, openOverlay, panes, props, run, spaces, window as appWindow } from "herdr";
import { MOD, NODE } from "../sys/state.js";
import { findNode, showCenter } from "../sys/bus.js";
import { sync as syncPanels } from "../sys/panel-memory.js";
import * as fleet from "../sys/fleet.js";
import { registry, isDirty } from "../sys/filetabs.js";
import { programInk } from "../core/ink.js";
import { dragOrder, ghostPlace, grabOf, insertionIndex, moveIndex, startsDrag } from "../core/tab-drag.js";
import { tabLabel } from "../core/tab-label.js";
import { t } from "../core/i18n.js";
import { tokens } from "../ui/tokens.js";
import { ViewRoot, IconButton } from "../ui/kit.js";
import { LIGHTS_CLEAR, openMenu, sidebarWidth, zoom } from "./shell/actions.js";
import { tabItems } from "./shell/menus.js";
import { plainTabName, shortPath } from "./shell/format.js";
import TabGhost, { TabGlyph, TabLabel, TabMarks } from "./panels/tab-ghost.js";

/** A tab's height, px: it sits on the bottom of the 46 px top bar (layouts/lazuli.json `topbar`), on the sheet. */
const TAB_HEIGHT = 35;
/** The feet's size (ui/tab-foot-*.svg) and the room the joined tab keeps for them on each side. */
const FOOT = 9;
/** The room `+` takes after the tabs: a 26 px button and the gap before it. */
const NEW_ROOM = 30;
/** Below this much room for tabs the joined tab drops its feet; below SQUEEZE it also drops its marks and ×. */
const COMPACT = 90;
const SQUEEZE = 145;
/** Herdr's new-tab menu, as its own tab bar opens it. */
const NEW_MENU = Object.freeze({ mod: "new-menu", kind: "popup", width: 250, height: 512 });

const STATES = new Set(["working", "blocked", "done"]);
const num = (v) => typeof v === "number" && Number.isFinite(v);
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const footPath = (side) => `mods/${MOD}/ui/tab-foot-${side}.svg`;
/** A window px point over `zoom`, logical px; null without finite numbers. */
const logical = (at, zoom) => (num(at?.x) && num(at?.y) ? { x: at.x / zoom, y: at.y / zoom } : null);

/** What the row and the dragged tab's ghost (panels/tab-ghost.js) both show of `tab`: its `label`, and its `glyph` as
 *  data for TabGlyph (`{icon}`, or `{program}` for a terminal's program), given its file tab `file` ({fid, e} from
 *  sys/filetabs.js; null for any other tab) and `lead`, the pane its label and glyph follow. `peek`: the file tab is
 *  a preview. */
function tabLook(tab, file, lead) {
  const peek = file?.e.preview === true;
  const label = file ? plainTabName(tab.name) : tabLabel(tab, lead, t("shell.pane.terminal"));
  const glyph = file
    ? { icon: peek ? "eye" : "file-text" }
    : lead?.terminal
      ? { program: lead.program ?? null }
      : { icon: lead?.mod && lead.mod !== MOD ? "layers" : "terminal" };
  return { label, glyph, peek };
}

export default class Tabs {
  constructor(name) {
    this.name = name;
  }

  init(p, cx) {
    this.props = props() ?? p ?? {};
    this.preview = this.props.preview === true;
    this.scroll = ScrollHandle.new();
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
    // A left press on a tab that may become a drag, while it is held: {id, at, grab, look, zoom} (press()).
    this.pressed = null;
    // The drag it became: {id, grab, look, zoom, k, gap, widths}: `k` the gap's index among the other tabs, `gap` its
    // width (the tab's slot), `widths` the others' slot widths in order (null: read them again). The dragged tab (its
    // own retained view, moved by props: panels/tab-ghost.js) and its last props.
    this.drag = null;
    this.ghost = this.preview ? null : cx.new(TabGhost, { shown: false });
    this.ghostProps = null;
    // Each shown tab's slot width (logical px), and the tabs and the row's left padding as last drawn: a drag reads them.
    this.widths = new Map();
    this.shown = [];
    this.left = 0;
    this.selected = undefined;
    this.selectedIndex = -1;
    // A drag ended: the next render without one scrolls the active tab into view (the drag skipped those scrolls).
    this.reveal = false;
    this.rowWidth = Infinity;
    this.rowHeight = Infinity;
    this.settling = false;
  }

  close() {
    this.ghost?.release();
  }

  /** The side panel each space had (sys/panel-memory.js), one step per render; while a restore waits for the panel,
   *  one more render a second later settles it. */
  panels(cx) {
    if (!syncPanels(Date.now()).pending || this.settling) return;
    this.settling = true;
    cx.timer.after(1000, (cx) => {
      this.settling = false;
      cx.notify();
    });
  }

  // One tab per wheel notch. A touchpad or smooth-scrolling mouse sends many small events per gesture: a short swipe
  // or one smoothed notch (about 25 px) switches one tab, a longer swipe keeps going a tab per 60 px, at most one
  // every 100 ms so each shows.
  wheel(e) {
    if (this.preview) return;
    if (e.delta_lines) {
      if (e.delta_lines.y) run(e.delta_lines.y > 0 ? "tab.prev" : "tab.next");
      return;
    }
    const s = this.swipe;
    const now = Date.now();
    const dy = e.delta?.y ?? 0;
    // Phases often arrive only as moves (a macOS touchpad included): a pause or a turn starts a new gesture.
    if (e.touch_phase === "started" || now - s.at > 250 || dy * s.acc < 0) Object.assign(s, { acc: 0, steps: 0 });
    s.at = now;
    s.acc += dy;
    const need = s.steps ? 60 : 20;
    if (Math.abs(s.acc) < need || now - s.last < 100) return;
    s.acc -= Math.sign(s.acc) * need;
    s.steps++;
    s.last = now;
    run(dy > 0 ? "tab.prev" : "tab.next");
  }

  /** Shows the tab in the work view. The work view's agent child keeps the focused agent's pane (and so its tab)
   *  focused, so a tab without an agent shows its panes instead (as views/shell/spaces.js tabRows does). */
  select(tab, view, onWork) {
    if (view === "agent" && !(agents() ?? []).some((a) => a.tab === tab.id)) run("layout.select", { stack: NODE.view, child: "main" });
    if (!tab.active) run("tab.select", { id: tab.id });
    if (!onWork) showCenter("work");
  }

  /** The tab's menu at the pointer, with its agent's actions when it runs one agent. */
  menu(space, tab) {
    const now = Date.now();
    const mine = (agents() ?? []).filter((a) => a.tab === tab.id);
    const agent = mine.length === 1 ? fleet.rows(now).find((r) => r.address === mine[0].address) ?? { ...mine[0] } : null;
    openMenu(tabItems(space, tab, agent, now), { width: 250 });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Move by drag. A press on a tab only arms a drag; it starts once the pointer has moved DRAG_PX with the button
  // still down. Then the tab's slot is not drawn: the other tabs make room with a gap where it would land (`k`, the
  // row drawn again only when it changes), and the tab itself, the ghost, follows the pointer by its own props. Any
  // left release drops it at the gap; a move with the button up (released outside the window) and the tab leaving
  // the active space cancel it. What each of those decides is core/tab-drag.js's; this side keeps the state and runs
  // the move. Event positions, event bounds and on_size_change sizes are window px, over zoom() logical px; layout
  // lengths and the scroll handle's offset and viewport are logical px.

  /** A left press on `tab` (`look`: what the ghost draws of it): arms a drag of it, keeping where the press took it. A
   *  drag left over from a release nothing reported ends first, moving nothing. */
  press(tab, e, look, cx) {
    this.endDrag(cx);
    const z = zoom();
    this.pressed = { id: tab.id, at: logical(e?.position, z), grab: grabOf(e, z), look, zoom: z };
  }

  /** Any pointer move in the window: past DRAG_PX the armed press becomes a drag, its gap first where the tab was;
   *  during a drag the ghost follows the pointer by its own props and the row is drawn again only when the gap moves;
   *  a move with the button up (it was released outside the window) cancels both. */
  pointer(e, cx) {
    const p = this.pressed;
    if (!p && !this.drag) return;
    if (e?.pressed_button !== "left") return this.endDrag(cx);
    if (this.drag) return this.follow(e, cx);
    // Without where the press took the tab (a tab not painted yet) the press stays a press.
    if (!p.grab || !startsDrag(p.at, logical(e.position, p.zoom))) return;
    this.pressed = null;
    const from = this.shown.findIndex((x) => x.id === p.id);
    if (from < 0) return;
    const gap = this.widths.get(p.id);
    this.drag = { id: p.id, grab: p.grab, look: p.look, zoom: p.zoom, k: from, gap: num(gap) ? gap : p.grab.w, widths: null };
    this.ghostProps = null;
    // The ghost may still hold the props of a drag that ended while drawing: without a place now it shows nothing.
    if (!this.placeGhost(e)) this.ghost?.set_props({ shown: false });
    this.drag.k = this.insertAt(e) ?? from;
    cx.notify();
  }

  /** A move during the drag: the ghost's new place, and the gap's when the ghost's center crossed a tab's middle. */
  follow(e, cx) {
    this.placeGhost(e);
    const k = this.insertAt(e);
    if (k === null || k === this.drag.k) return;
    this.drag.k = k;
    cx.notify();
  }

  /** The ghost follows the pointer move `e` (its `local_position` against the row): new props only when it moves a
   *  whole pixel (core/tab-drag.js ghostPlace), which rebuild the ghost's view alone; it stays inside the tab list's
   *  visible span (the row's left padding, then the list's viewport), on the tab line. True when it was given some. */
  placeGhost(e) {
    const d = this.drag;
    if (!this.ghost || !d) return false;
    const view = this.scroll.viewport_size()?.width;
    const box = { left: this.left, right: this.left + (num(view) ? view : 0), height: this.size(e).height / d.zoom, ghost: TAB_HEIGHT };
    const at = ghostPlace(e?.local_position, d.grab, box, d.zoom, this.ghostProps);
    if (!at) return false;
    this.ghostProps = this.ghostProps ? { ...this.ghostProps, ...at } : { shown: true, w: d.grab.w, h: TAB_HEIGHT, ...d.look, ...at };
    this.ghost.set_props(this.ghostProps);
    return true;
  }

  /** The gap's index among the other tabs for the pointer move `e` (core/tab-drag.js insertionIndex), from the
   *  ghost's center in the tab list's content, logical px: the pointer over zoom, less the grab, plus half the tab,
   *  less the row's left padding (where the list starts), plus how far the list is scrolled. Null while a slot's
   *  width is not known yet. */
  insertAt(e) {
    const d = this.drag;
    const x = e?.local_position?.x;
    if (!num(x)) return null;
    const scrolled = this.scroll.offset()?.x;
    const c = x / d.zoom - d.grab.dx + d.grab.w / 2 - this.left + (num(scrolled) ? scrolled : 0);
    if (!d.widths) d.widths = this.shown.filter((tab) => tab.id !== d.id).map((tab) => this.widths.get(tab.id));
    return insertionIndex(c, d.widths, d.gap);
  }

  /** The row's size in window px: the pointer event's `bounds` (the row's box, in the px of its `local_position`),
   *  else the last on_size_change. */
  size(e) {
    const b = e?.bounds;
    return { width: num(b?.width) ? b.width : this.rowWidth, height: num(b?.height) ? b.height : this.rowHeight };
  }

  /** A left release anywhere in the window: a drag drops at its gap. Without one, a press released over the row is
   *  the row's own (its tab's mouse_up selects that tab, the root's ends the press), and one released outside it
   *  ends here. */
  release(e, cx) {
    if (this.drag) return this.drop(cx);
    if (!this.pressed) return;
    const at = e?.local_position;
    const s = this.size(e);
    const over = num(at?.x) && num(at?.y) && at.x >= 0 && at.y >= 0 && at.x < s.width && at.y < s.height;
    if (!over) this.pressed = null;
  }

  /** A left release over the row: a drag drops at its gap; else the press ends. */
  up(cx) {
    if (this.drag) return this.drop(cx);
    this.pressed = null;
  }

  /** Drops the drag at its gap: one `tab.move` to that place, none when it is where the tab was (core/tab-drag.js
   *  moveIndex). The drag ends before the move runs, so whichever release handler comes first drops it and the others
   *  find no drag. */
  drop(cx) {
    const d = this.drag;
    this.endDrag(cx);
    const index = d ? moveIndex(d.id, d.k, this.shown) : null;
    if (index !== null) run("tab.move", { id: d.id, index });
  }

  /** Ends the press or the drag without moving anything, and hides the ghost; the row is drawn again only when a drag
   *  ends (the tab's slot comes back), and then scrolls the active tab into view, which the drag held back. */
  endDrag(cx) {
    this.pressed = null;
    if (!this.drag) return;
    this.drag = null;
    this.reveal = true;
    if (this.ghostProps) {
      this.ghostProps = null;
      this.ghost.set_props({ shown: false });
    }
    cx.notify();
  }

  render(cx) {
    const k = tokens();
    const preview = this.preview;
    if (!preview) this.panels(cx);

    const root = layout();
    const center = findNode(root, NODE.center)?.active ?? null;
    const view = findNode(root, NODE.view)?.active ?? null;
    const onWork = center === "work";
    // The first tab's left foot stands on the sheet's straight top edge: past the body's inset and the sheet's corner.
    const radii = findNode(root, NODE.work)?.corners?.radii;
    const radius = Array.isArray(radii) && num(radii[0]) ? radii[0] : 0;
    const inset = num(this.props.inset) ? this.props.inset : 0;
    // With the sidebar hidden or folded narrower than the macOS traffic lights, the row clears them instead.
    const w = appWindow();
    const z = zoom();
    const lights = w?.platform === "macos" && !w.fullscreen ? Math.ceil(LIGHTS_CLEAR / z) - (findNode(root, "sidebar")?.hidden ? 0 : sidebarWidth()) : 0;
    const left = Math.max(inset + radius, lights);
    const right = inset;

    const space = (spaces() ?? []).find((s) => s.active) ?? null;
    const shown = space?.tabs ?? [];
    const active = shown.findIndex((tab) => tab.active);
    const selected = active >= 0 ? shown[active].id : null;
    this.shown = shown;
    this.left = left;
    const ids = new Set(shown.map((x) => x.id));
    for (const id of this.widths.keys()) if (!ids.has(id)) this.widths.delete(id);
    // A press or a drag ends with its tab gone from the active space (closed, moved to another space, another space
    // shown), moving nothing: the ghost goes with the drag, unmounted below, not given props while drawing.
    if (this.pressed && !ids.has(this.pressed.id)) this.pressed = null;
    if (this.drag && !ids.has(this.drag.id)) {
      this.drag = null;
      this.ghostProps = null;
      this.reveal = true;
    }
    const d = this.drag;
    // The tabs may have changed: the others' widths are read again at the next move, and the gap stays within the
    // others (as dragOrder draws it), so the next move's comparison and the drop use the drawn place.
    if (d) {
      d.widths = null;
      d.k = Math.min(Math.max(0, d.k), shown.length - 1);
    }
    const dragId = d?.id ?? null;
    // The active tab scrolls into view when it changes, but not during a drag: the gap shifts the children, so its
    // index would name another one. Once a drag has ended it scrolls into view anyway, once: the drag held back the
    // scrolls a change, a rename or a resize asked for (scroll_to_item leaves a tab in view where it is).
    if (!d && (this.reveal || selected !== this.selected || active !== this.selectedIndex)) {
      this.reveal = false;
      this.selected = selected;
      this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    const ps = panes() ?? [];
    const files = new Map();
    for (const [fid, e] of Object.entries(registry())) if (isObj(e) && typeof e.file === "string" && e.tab) files.set(e.tab, { fid, e });

    // A full-screen program that paints its own background (black, say) fills the sheet under the joined tab: the tab
    // takes that color too, so it still reads as part of the sheet. The agent view's block has no program background.
    let sheetColor = null;
    if (onWork && view === "main" && selected) {
      const on = ps.filter((p) => p.tab === selected);
      const pane = on.find((p) => p.zoomed) ?? (on.length === 1 ? on[0] : null);
      sheetColor = typeof pane?.program_background === "string" && pane.program_background ? pane.program_background : null;
    }
    const ink = sheetColor ? programInk(sheetColor) : null;
    const sheetFill = sheetColor ?? k.bg.card;

    const tabRoom = this.rowWidth / z - left - right - NEW_ROOM;
    const compact = tabRoom < COMPACT;
    const narrow = tabRoom < SQUEEZE;
    const foot = (side) => svg(footPath(side)).size(FOOT).absolute().bottom(0).text_color(sheetFill);

    const item = (tab, i) => {
      const joined = tab.active && onWork;
      const squeeze = tab.active && narrow;
      const file = files.get(tab.id) ?? null;
      const mine = ps.filter((p) => p.tab === tab.id);
      const lead = mine.find((p) => p.program?.agent) ?? mine.find((p) => p.terminal) ?? mine[0] ?? null;
      const { label, glyph, peek } = tabLook(tab, file, lead);
      const dirty = file ? isDirty(file.fid) : false;
      const status = STATES.has(tab.status) ? tab.status : null;
      const onSheet = joined && ink;
      const color = onSheet ? ink.primary : tab.active && !peek ? k.text.primary : k.text.secondary;
      const mark = onSheet ? ink.primary : null;

      // What follows the label, as data: the row draws it here, and the dragged tab's ghost the same way.
      const marks = squeeze ? null : { dirty, zoomed: Boolean(tab.zoomed), status };
      // IconButton stops its own left press (ui/kit.js stopDrag), so a press on × never reaches the tab's press handler:
      // the second press of a fast double click on × can't rename the tab that slides under the pointer.
      const close =
        joined && !squeeze
          ? IconButton(`tab-close-${tab.id}`, "x", t("shell.tabs.close"), {
              iconSize: 12,
              ink: onSheet ? { rest: ink.tertiary, strong: ink.primary, hover: ink.hover } : undefined,
              onClick: (_e, cx) => {
                cx.stop_propagation();
                if (!preview) run("tab.close", { id: tab.id });
              },
            })
              .size(20)
              .rounded(k.radius.sm)
          : null;
      const says = [
        label,
        dirty && t("shell.sidebar.unsaved"),
        peek && t("shell.sidebar.preview"),
        status && t(`shell.agent.status.${status}`),
        tab.zoomed && t("shell.tabs.zoomed"),
      ]
        .filter(Boolean)
        .join(", ");
      const where = file ? (file.e.on ? `${file.e.on}:${file.e.file}` : shortPath(file.e.file)) : label;

      const el = h_flex()
        .id(`tab-${tab.id}`)
        .h(TAB_HEIGHT)
        .px(squeeze ? k.space.xs : k.space.lg)
        .gap(squeeze ? k.space.xs : k.space.md)
        .items_center()
        .flex_none()
        .rounded_t(k.radius.lg)
        .text_color(color)
        .role("tab")
        .aria_selected(tab.active)
        .set_position(i + 1, shown.length)
        .accessibility_label(says)
        .when(!dragId, (e) => e.tooltip(where))
        .when(tab.active, (e) => e.font_weight(k.weight.medium))
        .when(joined, (e) => e.bg(sheetFill))
        .when(joined && Number.isFinite(tabRoom), (e) => e.max_w(Math.max(0, tabRoom - (compact ? 0 : 2 * FOOT))))
        // No hover while a drag runs: the tabs under the dragged one are only making room.
        .when(!joined && !dragId, (e) => e.cursor_pointer().hover((s) => s.bg(k.bg.hover).text_color(k.text.primary)))
        .when(Boolean(dragId), (e) => e.cursor_grabbing())
        .on_mouse_down("left", (e, cx) => {
          // Keeps the press from dragging the window (the block is `window_drag`).
          cx.stop_propagation();
          if (preview) return;
          this.press(tab, e, { label, glyph, marks, close: Boolean(close), tight: squeeze }, cx);
          if (e?.click_count === 2) run("tab.rename", { id: tab.id });
        })
        .on_mouse_up("left", (_e, cx) => {
          // A drag drops wherever it is released (drop()); without one, a press on this tab selects it, and one that
          // started elsewhere (another tab, or a terminal selection dragged up here) selects nothing.
          if (this.drag) return this.drop(cx);
          const from = this.pressed?.id ?? null;
          this.pressed = null;
          if (!preview && from === tab.id) this.select(tab, view, onWork);
        })
        .on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation();
          if (!preview && space) this.menu(space, { ...tab, name: label });
        })
        .child(TabGlyph(glyph, { size: 14, color }))
        .child(TabLabel(label))
        .children(TabMarks(marks, k, mark))
        .when(Boolean(close), (e) => e.child(close));

      return h_flex()
        .id(`tab-slot-${tab.id}`)
        .relative()
        .h(TAB_HEIGHT)
        .items_start()
        .flex_none()
        .when(joined && !compact, (e) => e.px(FOOT))
        // Its width (logical px) sizes the gap and places it while a tab is dragged (core/tab-drag.js insertionIndex).
        // A rename or a status mark on this or an earlier tab can push the active one out: it scrolls back, but not
        // during a drag (the gap shifts the children, so the index would name another one).
        .on_size_change((size, cx) => {
          this.widths.set(tab.id, size.width / zoom());
          if (this.drag) this.drag.widths = null;
          if (this.drag || i > active) return;
          this.scroll.scroll_to_item(active);
          cx.notify();
        })
        .child(el)
        .when(joined && !compact, (e) => e.child(foot("left").left(0)).child(foot("right").right(0)));
    };

    return ViewRoot("lz-tabs", { bg: k.bg.app })
      .flex_row()
      .relative()
      .min_w(0)
      .pl(left)
      .pr(right)
      .on_size_change(({ width, height }, cx) => {
        this.rowHeight = height;
        if (width === this.rowWidth) return;
        this.rowWidth = width;
        cx.notify();
      })
      // Move by drag: a press armed on a tab becomes a drag here and the tab follows the pointer; a left release
      // anywhere drops it (release(), up() and the tabs' mouse_up: whichever comes first).
      .on_window_mouse_move((e, cx) => this.pointer(e, cx))
      .on_window_mouse_up("left", (e, cx) => this.release(e, cx))
      .on_mouse_up("left", (_e, cx) => this.up(cx))
      .when(Boolean(dragId), (e) => e.cursor_grabbing())
      .on_scroll_wheel((e) => this.wheel(e))
      .child(
        div()
          .relative()
          .flex_initial()
          .min_w(0)
          .h_full()
          .child(
            h_flex()
              .id("tab-scroll")
              .h_full()
              .items_end()
              .overflow_x_scroll()
              .track_scroll(this.scroll)
              .role("tab_list")
              .accessibility_label(t("shell.tabs.label"))
              .on_size_change((_size, cx) => {
                if (active < 0 || this.drag) return;
                this.scroll.scroll_to_item(active);
                cx.notify();
              })
              // During a drag: the other tabs in order, the gap (null in dragOrder) where the dragged one would land.
              .children((d ? dragOrder(shown, d.id, d.k) : shown).map((tab) => (tab ? item(tab, shown.indexOf(tab)) : div().flex_none().w(d.gap).h(TAB_HEIGHT)))),
          )
          // The bar shows over the empty strip above the tabs while they scroll.
          .when(shown.length > 0, (e) => e.child(Scrollbar.horizontal("tab-scroll").viewport_from_layout().absolute().top(6).left(0).right(0).h(9))),
      )
      .child(
        h_flex()
          .h(TAB_HEIGHT)
          .self_end()
          .flex_none()
          .pl(k.space.xs)
          .items_center()
          .child(IconButton("tab-new", "plus", t("shell.tabs.new"), { iconSize: 15, onClick: () => !preview && openOverlay({ ...NEW_MENU }) })),
      )
      .child(div().flex_1())
      // The dragged tab's ghost, over the row, from the root's top left corner (its props place it from there);
      // mounted only while a drag runs, so a drag that ends while drawing takes it along.
      .when(Boolean(this.drag && this.ghost), (e) => e.child(div().absolute().top(0).left(0).child(this.ghost)));
  }
}
