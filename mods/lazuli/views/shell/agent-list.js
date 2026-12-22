// The Agent Sidebar (CONTRACTS "Views at contract level"): the sidebar's two sorts and the parts every agent row
// shares. `"space"` is the space tree (views/shell/spaces.js); `"priority"` is one list ranked by core/attention.js
// under a header per section (Needs you, Done, Working, Idle), each row the tree's agent row plus its space's mark and
// name. Both sorts draw, under an agent's row, its tasks (sys/agent-tasks.js tasksOf, when `features.agentTasks`), its
// context % (sys/vitals.js vitalsOf) and the sub-agents it started.
// The sort lives in shared `lazuli.agents.sort`; the `agents.sort` command (the palette) and the header's toggle switch
// it. Ordering idea from herdr-powertools `mark-agents-unread` (2b4ec19, Apache-2.0), reimplemented.

import { div } from "gpui-kit";
import { h_flex, Button as BaseButton } from "gpui-base";
import { run, setShared, shared, spaces, terminals } from "herdr";
import { AGENT_SORTS, KEY, NODE } from "../../sys/state.js";
import * as store from "../../sys/store.js";
import * as fleet from "../../sys/fleet.js";
import { activeChild, handle } from "../../sys/bus.js";
import { markOf } from "../../sys/space-marks.js";
import { tasksOf } from "../../sys/agent-tasks.js";
import { vitalsOf } from "../../sys/vitals.js";
import { SECTIONS, rank } from "../../core/attention.js";
import { drawnStatus, summary, windowed } from "../../core/agent-tasks.js";
import { t } from "../../core/i18n.js";
import { Icon, ProgramIcon, Row, StatusDot, Text, withTooltip } from "../../ui/kit.js";
import { SpaceMark } from "../../ui/space-mark.js";
import { openMenu } from "./actions.js";
import { agentItems } from "./menus.js";
import { agentName, dur } from "./format.js";

const TRANSPARENT = "#00000000";
const SUBS_SHOWN = 4;
const STATES = new Set(["working", "blocked", "done", "idle"]);
const num = (v) => typeof v === "number" && Number.isFinite(v);
const stop = (_e, cx) => cx.stop_propagation();

// ---------------------------------------------------------------------------------------------------------------------
// The sort.

/** The sidebar's sort now: `shared(KEY.agentsSort)` when it is one of AGENT_SORTS, else the first ("space"). */
export function agentSort() {
  const v = shared(KEY.agentsSort);
  return AGENT_SORTS.includes(v) ? v : AGENT_SORTS[0];
}

/** Sets the sidebar's sort to `sort` (one of AGENT_SORTS; anything else changes nothing). Returns the sort now. */
export function setAgentSort(sort) {
  if (!AGENT_SORTS.includes(sort)) return agentSort();
  if (shared(KEY.agentsSort) !== sort) setShared(KEY.agentsSort, sort);
  return sort;
}

/** Switches to the other sort: what the `agents.sort` command does. Returns the sort now. */
export function toggleAgentSort() {
  const current = agentSort();
  return setAgentSort(AGENT_SORTS.find((s) => s !== current) ?? current);
}

// `lazuli.agents.sort` (palette): reaches this once sys/state.js COMMANDS names `agents.sort` (owner: status).
handle("agents.sort", () => {
  toggleAgentSort();
});

// ---------------------------------------------------------------------------------------------------------------------
// Parts of an agent row, shared by both sorts.

// Task lists unfolded by a click on their count, by agent address. Module scope (shared by every copy, F3), so they
// stay open until the mod reloads.
const unfolded = new Set();

/** Whether task rows are on (`settings().features.agentTasks`). */
export function tasksEnabled() {
  return store.settings()?.features?.agentTasks === true;
}

/** The agent's context use (sys/vitals.js) in the code font, `state.warning` from 80 % and `state.error` from 95 %;
 *  null while it is not known. */
export function contextBadge(k, address) {
  const pct = vitalsOf(address)?.contextPct;
  if (!num(pct)) return null;
  const n = Math.round(Math.min(100, Math.max(0, pct)));
  const color = n >= 95 ? k.state.error : n >= 80 ? k.state.warning : k.text.tertiary;
  const label = t("agents.row.context", { pct: n });
  return withTooltip(
    div()
      .id(`ctx-${address}`)
      .flex_none()
      .font_family(k.fonts.mono)
      .text_size(k.fontSize.xs)
      .line_height(`${k.lineHeight.xs}px`)
      .whitespace_nowrap()
      .text_color(color)
      .accessibility_label(label)
      .child(`${n}%`),
    label,
  );
}

// A task's glyph and colors, by its drawn status (core/agent-tasks.js drawnStatus).
const TASK_LOOK = Object.freeze({
  done: { icon: "circle-check", glyph: "tertiary", text: "tertiary" },
  active: { icon: "circle-dot", glyph: "working", text: "primary" },
  pending: { icon: "circle", glyph: "tertiary", text: "secondary" },
  blocked: { icon: "hand", glyph: "blocked", text: "primary" },
  stopped: { icon: "circle-pause", glyph: "tertiary", text: "secondary" },
});

const ink = (k, tone) => (tone === "primary" ? k.text.primary : tone === "secondary" ? k.text.secondary : tone === "tertiary" ? k.text.tertiary : k.state[tone] ?? k.text.tertiary);

/** One task under its agent: a glyph for its drawn status and its text; a click brings the agent in front. */
function taskLine(k, id, task, agentStatus, pl, address, preview) {
  const drawn = drawnStatus(task?.status, agentStatus);
  const look = TASK_LOOK[drawn] ?? TASK_LOOK.pending;
  const text = String(task?.text ?? "");
  return h_flex()
    .id(id)
    .flex_none()
    .w_full()
    .min_w(0)
    .h(20)
    .pl(pl)
    .pr(8)
    .gap(6)
    .items_center()
    .rounded(k.radius.sm)
    .font_family(k.fonts.ui)
    .text_size(k.fontSize.xs)
    .line_height(`${k.lineHeight.xs}px`)
    .role("list_item")
    .accessibility_label(`${t(`agents.task.${drawn}`)}: ${text}`)
    .cursor_pointer()
    .hover((s) => s.bg(k.bg.hover))
    .on_click(() => !preview && fleet.goTo(address))
    .child(Icon(look.icon, { size: 12, color: ink(k, look.glyph) }))
    .child(div().flex_1().min_w(0).truncate().text_color(ink(k, look.text)).child(text));
}

/** "3 earlier" / "2 more" under a task window, lined up with the tasks' text. */
function noteLine(k, id, text, pl) {
  return h_flex()
    .id(id)
    .flex_none()
    .w_full()
    .min_w(0)
    .h(18)
    .pl(pl + 18)
    .pr(8)
    .items_center()
    .child(Text(text, { size: "xs", tone: "tertiary", truncate: true }));
}

/** The done/total count on a row whose list is not shown whole; a click unfolds the whole list (and folds it again)
 *  until the mod reloads. */
function countToggle(k, address, s, open, preview) {
  const label = `${t("agents.tasks.count", { done: s.done, total: s.total })} · ${t(open ? "agents.tasks.hide" : "agents.tasks.show")}`;
  return BaseButton.new(`tasks-n-${address}`)
    .h_flex()
    .tab_index(0)
    .flex_none()
    .h(18)
    .px(4)
    .gap(3)
    .items_center()
    .rounded(k.radius.sm)
    .border_1()
    .border_color(TRANSPARENT)
    .bg(open ? k.bg.selected : TRANSPARENT)
    .font_family(k.fonts.mono)
    .text_size(k.fontSize.xs)
    .line_height(`${k.lineHeight.xs}px`)
    .text_color(open ? k.text.primary : k.text.tertiary)
    .whitespace_nowrap()
    .accessibility_label(label)
    .tooltip(label)
    .cursor_pointer()
    .hover((st) => st.bg(k.bg.hover).text_color(k.text.primary))
    .focus((st) => st.border_color(k.accent))
    // Keeps the press from the row around it, whose click would bring the agent in front.
    .on_mouse_down("left", stop)
    .on_click((_e, cx) => {
      if (preview) return;
      if (open) unfolded.delete(address);
      else unfolded.add(address);
      cx.notify();
    })
    .child(Icon("list-todo", { size: 11 }))
    .child(`${s.done}/${s.total}`);
}

/**
 * An agent's tasks as its row draws them: `{trailing, rows}`. The agent the person looks at (`o.lookAt`) and one in
 * `needs` show core/agent-tasks.js `windowed` with its "N earlier" / "N more" lines; another working agent shows its
 * current task alone; done and idle agents show none. Every agent whose list that leaves out tasks carries the
 * done/total count in `trailing`; a click on it unfolds the whole list (`windowed` with `all`) and another folds it.
 * Nothing with tasks off (`o.on`), without a list or with an empty one.
 * `o`: {on, section (core/attention.js), lookAt, pl (the tasks' left padding, px), preview}.
 */
export function taskParts(k, row, o) {
  const none = { trailing: [], rows: [] };
  const address = row?.address;
  if (!o?.on || typeof address !== "string" || !address) return none;
  const tasks = tasksOf(address);
  if (!Array.isArray(tasks) || tasks.length === 0) return none;
  const s = summary(tasks);
  const forced = address === o.lookAt || o.section === "needs";
  const line = (task, i) => taskLine(k, `task-${address}-${i}`, task, row.status, o.pl, address, o.preview);
  const windowRows = (w) => [
    ...(w.earlier > 0 ? [noteLine(k, `task-earlier-${address}`, t("agents.tasks.earlier", { count: w.earlier }), o.pl)] : []),
    ...w.shown.map((task, i) => line(task, w.earlier + i)),
    ...(w.more > 0 ? [noteLine(k, `task-more-${address}`, t("agents.tasks.more", { count: w.more }), o.pl)] : []),
  ];
  // Folded, the row shows the window, the current task alone, or nothing; a count when that leaves out tasks.
  const w = forced ? windowed(tasks) : null;
  const oneLine = !w && o.section === "working" && Boolean(s.current);
  const whole = w ? w.shown.length === tasks.length : oneLine && tasks.length === 1;
  const open = !whole && unfolded.has(address);
  const rows = open ? windowRows(windowed(tasks, { all: true })) : w ? windowRows(w) : oneLine ? [line(s.current, s.index)] : [];
  return { trailing: whole ? [] : [countToggle(k, address, s, open, o.preview)], rows };
}

/** Live terminals an agent started (`hc run`, Herdr's `parent`), as tree lines under it; a click peeks. */
export function subRows(a, terms, indent, preview) {
  const kids = (terms ?? []).filter((x) => x.parent === a.address && x.state === "live");
  if (!kids.length) return [];
  const shown = kids.length > SUBS_SHOWN ? kids.slice(0, SUBS_SHOWN - 1) : kids;
  const out = shown.map((x, i) => {
    const st = STATES.has(x.status) ? x.status : "idle";
    return Row(`sub-${x.address}`, {
      size: "sm",
      leading: Text(i === shown.length - 1 && shown.length === kids.length ? "└" : "├", { size: "xs", tone: "tertiary" }),
      label: x.name || x.template || x.program?.name || x.address,
      trailing: [StatusDot(st, { size: 6, label: t(`shell.agent.status.${st}`) })],
      indent,
      onClick: () => !preview && run("terminal.peek", { terminal: x.address }),
      tooltip: t("shell.sidebar.peek"),
    });
  });
  if (kids.length > shown.length) out.push(Row(`sub-more-${a.address}`, { size: "sm", label: t("shell.sidebar.moreSubs", { count: kids.length - shown.length }), indent: indent + 14, tone: "tertiary" }));
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// The priority list.

/** Each section's glyph and color (the Home board's stage glyphs, views/apps/agents.js). */
const SECTION_LOOK = Object.freeze({
  needs: { icon: "hand", tone: "blocked" },
  done: { icon: "circle-check", tone: "done" },
  working: { icon: "loader", tone: "working" },
  idle: { icon: "circle", tone: "tertiary" },
});

// Where a priority row's tasks start: under its program icon (row padding 8 + dot 7 + gap 8, +1 to center 12 px on 14).
const TASK_PL = 24;
// A priority row's sub-agents, as the tree indents a tab's lead agent's (views/shell/spaces.js).
const SUB_INDENT = 18;

export class AgentList {
  constructor() {
    // Sections folded by a click on their header, until the view reloads.
    this.folded = new Set();
    this.preview = false;
  }

  /** Every row of the priority list and the agents in the order shown (for setAgentOrder): ranked by
   *  core/attention.js over sys/fleet.js rows with `lazuli.seen` and snooze; a folded section's agents are not shown.
   *  `o`: {k, preview, now}. */
  build(o) {
    const { k } = o;
    this.preview = o.preview === true;
    const now = o.now ?? Date.now();
    const all = fleet.rows(now);
    const ranked = rank(all, { seen: shared(KEY.seen), snooze: shared(KEY.snooze), now });
    const c = {
      now,
      center: activeChild(NODE.center),
      spaceOf: new Map((spaces() ?? []).map((s) => [s.id, s])),
      terms: terminals() ?? [],
      lookAt: fleet.current(all)?.address ?? null,
      tasksOn: tasksEnabled(),
    };
    const rows = [];
    const order = [];
    for (const section of SECTIONS) {
      const list = ranked.filter((r) => r.section === section);
      if (!list.length) continue;
      const folded = this.folded.has(section);
      rows.push(this.header(k, section, list.length, folded, rows.length > 0));
      if (folded) continue;
      for (const r of list) {
        order.push(r.address);
        rows.push(...this.agentRows(k, r, c));
      }
    }
    return { rows, order };
  }

  /** A section's header: glyph and name in its color, the count, and a chevron; a click folds it. */
  header(k, section, count, folded, spaced) {
    const look = SECTION_LOOK[section] ?? SECTION_LOOK.idle;
    const color = ink(k, look.tone);
    const title = t(`agents.section.${section}`);
    const label = t(folded ? "agents.section.unfold" : "agents.section.fold", { section: title });
    return BaseButton.new(`agents-sec-${section}`)
      .h_flex()
      .tab_index(0)
      .flex_none()
      .w_full()
      .h(24)
      .px(8)
      .gap(6)
      .items_center()
      .when(spaced, (e) => e.mt(6))
      .rounded(k.radius.sm)
      .border_1()
      .border_color(TRANSPARENT)
      .font_family(k.fonts.ui)
      .text_size(k.fontSize.xs)
      .line_height(`${k.lineHeight.xs}px`)
      .font_weight(k.weight.medium)
      .text_color(color)
      .accessibility_label(`${title} ${count} · ${label}`)
      .tooltip(label)
      .cursor_pointer()
      .hover((s) => s.bg(k.bg.hover))
      .focus((s) => s.border_color(k.accent))
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => {
        if (this.preview) return;
        if (folded) this.folded.delete(section);
        else this.folded.add(section);
        cx.notify();
      })
      .child(Icon(look.icon, { size: 12, color }))
      .child(div().flex_none().whitespace_nowrap().child(title))
      .child(div().flex_none().font_family(k.fonts.mono).text_color(k.text.tertiary).child(String(count)))
      .child(div().flex_1())
      .child(Icon(folded ? "chevron-right" : "chevron-down", { size: 12, color: k.text.tertiary }));
  }

  /** One ranked agent: the tree's agent row with its space's mark and name, then its tasks and sub-agents. */
  agentRows(k, r, c) {
    const preview = this.preview;
    const { now } = c;
    const st = STATES.has(r.status) ? r.status : "idle";
    const space = c.spaceOf.get(r.space) ?? null;
    const mark = space ? markOf(space) : null;
    const name = agentName(r);
    const asleep = num(r.snoozedUntil) && r.snoozedUntil > now;
    const tasks = taskParts(k, r, { on: c.tasksOn, section: r.section, lookAt: c.lookAt, pl: TASK_PL, preview });
    const label = h_flex()
      .w_full()
      .min_w(0)
      .gap(6)
      .items_center()
      .child(div().min_w(0).truncate().child(name))
      // The space gives way first, down to its mark; the agent's name keeps the room.
      .when(Boolean(mark), (e) =>
        e.child(
          h_flex()
            .flex_shrink(4)
            .min_w(12)
            .max_w(110)
            .gap(4)
            .items_center()
            .text_color(k.text.tertiary)
            .child(SpaceMark(mark, { size: 12 }))
            .child(div().min_w(0).truncate().child(mark.label)),
        ),
      );
    const snoozed = asleep
      ? withTooltip(h_flex().id(`snz-${r.address}`).flex_none().accessibility_label(t("agents.row.snoozed")).child(Icon("alarm-clock", { size: 12, color: k.text.tertiary })), t("agents.row.snoozed"))
      : null;
    return [
      Row(`pr-${r.address}`, {
        leading: h_flex()
          .flex_none()
          .gap(8)
          .items_center()
          .child(StatusDot(st, { label: t(`shell.agent.status.${st}`) }))
          .child(ProgramIcon(r.program, { size: 14 })),
        label,
        detail: num(r.since) ? dur(now - r.since) : "",
        detailTone: r.section === "needs" ? "blocked" : "tertiary",
        // Not looked at since it changed: full ink while it waits for the person.
        tone: !r.seen && (r.section === "needs" || r.section === "done") ? "primary" : "secondary",
        trailing: [contextBadge(k, r.address), snoozed, ...tasks.trailing].filter(Boolean),
        current: Boolean(r.focused) && c.center === "work",
        onClick: () => !preview && fleet.goTo(r.address),
        onSecondaryClick: (_e, cx) => {
          cx.stop_propagation();
          if (!preview) openMenu(agentItems(r, now), { width: 250 });
        },
        tooltip: space ? `${name} · ${space.name}` : name,
      }),
      ...tasks.rows,
      ...subRows(r, c.terms, SUB_INDENT, preview),
    ];
  }
}
