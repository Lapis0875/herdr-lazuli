// The tab row over the work sheet (layout `tabs` block in the top bar; props {view: "tabs", inset, preview?}; DESIGN
// F1, F3): the active space's tabs, scrolled so the active one shows, then `+` for Herdr's new-tab menu. While the
// center shows the work view, the active tab joins the sheet under it: the sheet's fill (or, in the panes view, the
// background a full-screen program paints when its pane fills the tab) and two concave feet that round it into the
// sheet's top edge. From Home, Inbox, To-do, Routines or Assistant no tab joins, and a click on any tab goes back to
// the work view.
// - A click selects the tab; a press dragged onto another tab moves it there; a double click renames it; a right click
//   opens lazuli's tab menu (views/shell/menus.js tabItems); × closes the joined tab; the wheel or a swipe steps
//   through the tabs.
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
import { tabLabel } from "../core/tab-label.js";
import { t } from "../core/i18n.js";
import { tokens } from "../ui/tokens.js";
import { ViewRoot, Icon, IconButton, ProgramIcon, Spinner } from "../ui/kit.js";
import { LIGHTS_CLEAR, openMenu, sidebarWidth, zoom } from "./shell/actions.js";
import { tabItems } from "./shell/menus.js";
import { plainTabName, shortPath } from "./shell/format.js";

/** A tab's height, px: it sits on the bottom of the 46 px top bar (layouts/lazuli.json `topbar`), on the sheet. */
const TAB_HEIGHT = 35;
/** The feet's size (ui/tab-foot-*.svg) and the room the joined tab keeps for them on each side. */
const FOOT = 9;
/** The room `+` takes after the tabs: a 26 px button and the gap before it. */
const NEW_ROOM = 30;
/** Below this much room for tabs the joined tab drops its feet; below SQUEEZE it also drops its marks and ×. */
const COMPACT = 90;
const SQUEEZE = 145;
/** The longest a tab's label grows before it truncates, px. */
const LABEL_MAX = 170;
/** Herdr's new-tab menu, as its own tab bar opens it. */
const NEW_MENU = Object.freeze({ mod: "new-menu", kind: "popup", width: 250, height: 512 });

const STATES = new Set(["working", "blocked", "done"]);
const num = (v) => typeof v === "number" && Number.isFinite(v);
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const footPath = (side) => `mods/${MOD}/ui/tab-foot-${side}.svg`;

export default class Tabs {
  constructor(name) {
    this.name = name;
  }

  init(p, _cx) {
    this.props = props() ?? p ?? {};
    this.preview = this.props.preview === true;
    this.scroll = ScrollHandle.new();
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
    // The tab a left press started on, while it is held (a drag onto another tab moves it).
    this.pressed = null;
    this.selected = undefined;
    this.selectedIndex = -1;
    this.rowWidth = Infinity;
    this.settling = false;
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
    if (selected !== this.selected || active !== this.selectedIndex) {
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
      const label = file ? plainTabName(tab.name) : tabLabel(tab, lead, t("shell.pane.terminal"));
      const dirty = file ? isDirty(file.fid) : false;
      const peek = file?.e.preview === true;
      const status = STATES.has(tab.status) ? tab.status : null;
      const onSheet = joined && ink;
      const color = onSheet ? ink.primary : tab.active && !peek ? k.text.primary : k.text.secondary;
      const mark = onSheet ? ink.primary : null;

      const glyph = file
        ? Icon(peek ? "eye" : "file-text", { size: 14, color })
        : lead?.terminal
          ? ProgramIcon(lead.program, { size: 14, color })
          : Icon(lead?.mod && lead.mod !== MOD ? "layers" : "terminal", { size: 14, color });
      const marks = squeeze
        ? []
        : [
            dirty && div().flex_none().size(7).rounded(k.radius.full).border(1.5).border_color(mark ?? k.state.blocked),
            tab.zoomed && Icon("maximize-2", { size: 12, color: mark ?? k.accent }),
            status === "working" && Spinner({ size: 12, color: mark ?? undefined }),
            (status === "blocked" || status === "done") && div().flex_none().size(6).rounded(k.radius.full).bg(mark ?? k.state[status]),
          ].filter(Boolean);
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
        .tooltip(where)
        .when(tab.active, (e) => e.font_weight(k.weight.medium))
        .when(joined, (e) => e.bg(sheetFill))
        .when(joined && Number.isFinite(tabRoom), (e) => e.max_w(Math.max(0, tabRoom - (compact ? 0 : 2 * FOOT))))
        .when(!joined, (e) => e.cursor_pointer().hover((s) => s.bg(k.bg.hover).text_color(k.text.primary)))
        .on_mouse_down("left", (e, cx) => {
          // Keeps the press from dragging the window (the block is `window_drag`).
          cx.stop_propagation();
          if (preview) return;
          this.pressed = tab.id;
          if (e?.click_count === 2) run("tab.rename", { id: tab.id });
        })
        .on_mouse_up("left", () => {
          const from = this.pressed;
          this.pressed = null;
          if (preview) return;
          // A press that started off the tabs (a terminal selection dragged up here) neither moves nor selects.
          if (from && from !== tab.id && shown.some((x) => x.id === from)) run("tab.move", { id: from, index: i + 1 });
          else if (from === tab.id) this.select(tab, view, onWork);
        })
        .on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation();
          if (!preview && space) this.menu(space, { ...tab, name: label });
        })
        .child(glyph)
        .child(div().min_w(0).max_w(LABEL_MAX).truncate().child(label))
        .children(marks)
        .when(Boolean(close), (e) => e.child(close));

      return h_flex()
        .id(`tab-slot-${tab.id}`)
        .relative()
        .h(TAB_HEIGHT)
        .items_start()
        .flex_none()
        .when(joined && !compact, (e) => e.px(FOOT))
        // A rename or a status mark on this or an earlier tab can push the active one out.
        .when(i <= active, (e) =>
          e.on_size_change((_size, cx) => {
            this.scroll.scroll_to_item(active);
            cx.notify();
          }),
        )
        .child(el)
        .when(joined && !compact, (e) => e.child(foot("left").left(0)).child(foot("right").right(0)));
    };

    return ViewRoot("lz-tabs", { bg: k.bg.app })
      .flex_row()
      .relative()
      .min_w(0)
      .pl(left)
      .pr(right)
      .on_size_change(({ width }, cx) => {
        if (width === this.rowWidth) return;
        this.rowWidth = width;
        cx.notify();
      })
      .on_window_mouse_move((e) => {
        if (e.pressed_button !== "left") this.pressed = null;
      })
      .on_mouse_up("left", () => {
        this.pressed = null;
      })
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
                if (active < 0) return;
                this.scroll.scroll_to_item(active);
                cx.notify();
              })
              .children(shown.map(item)),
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
      .child(div().flex_1());
  }
}
