// The pieces the Usage screen, Home's spend strip and the status bar chip share: a tool's mark and name, a limit's
// words and color, the limit bar (used, the projection to the reset and the even-pace mark), the pace chart and the
// spend chart (Home's day bars plus a running-total line drawn with PathBuilder). Colors from tokens(), Lucide only.

import { div, PathBuilder } from "gpui-kit";
import { h_flex } from "gpui-base";
import { t } from "../../core/i18n.js";
import { tokens, withAlpha } from "../../ui/tokens.js";
import { Text, AgentMark, ProgramIcon } from "../../ui/kit.js";
import { when, ago, until, money, tokensText, weekdayOf } from "../apps/fmt.js";
import { paceLine } from "./model.js";

/** Herdr ships Antigravity's mark in its app home (icons/, notices in icons/LICENSES.md), referenced, not copied. */
const AGY_MARK = Object.freeze({ icon: "icons/antigravity.svg", tint: false });

/** A tool's mark: Herdr's agent marks; agy gets Antigravity's. */
export function ToolMark(tool, { size = 14 } = {}) {
  return tool === "agy" ? ProgramIcon(AGY_MARK, { size }) : AgentMark(tool, { size });
}

/** A tool's name: product names, the same in both languages. */
export const toolLabel = (tool) => t(`usage.tool.${tool}`);

/** A window's name: "5-hour", "Weekly"; `short`: "5h", "wk". */
export const windowLabel = (window, short = false) => t(`usage.window${short ? "Short" : ""}.${window}`);

/** A percent as drawn: a whole number. */
export const pct = (n) => String(Math.round(Number(n) || 0));

/** A level's color: on pace the accent, tight the warning tone, running out and used up the error tone. */
export function levelColor(level, k = tokens()) {
  return level === "tight" ? k.state.warning : level === "over" || level === "dry" ? k.state.error : k.accent;
}

/** What a limit's forecast says: on pace (heading for N %), tight, runs out at a time, used up; no reset time known. */
export function levelText(v, now) {
  const f = v.forecast;
  if (v.level === "dry") return t("usage.level.dry");
  if (!f) return t("usage.level.noReset");
  if (v.level === "over") return t("usage.level.over", { time: when(f.runsOutAt, now) });
  if (v.level === "tight") return t("usage.level.tight", { pct: pct(f.projected) });
  return t("usage.level.ok", { pct: pct(f.projected) });
}

/** When a limit starts again: "Resets Tomorrow 09:00 (in 14h)"; "" without a reset time. */
export function resetText(v, now) {
  return typeof v.resetsAt === "number" ? t("usage.resets", { time: when(v.resetsAt, now), left: until(v.resetsAt, now) }) : "";
}

/** One sentence for a limit (tooltips, screen readers): tool, window, used, forecast, reset, age. */
export function limitSentence(v, now) {
  const parts = [t("usage.limitUsed", { tool: toolLabel(v.tool), window: windowLabel(v.window), pct: pct(v.usedPct) }), levelText(v, now), resetText(v, now)];
  if (v.stale) parts.push(t("usage.read", { time: ago(v.at, now) }));
  return parts.filter(Boolean).join(" · ");
}

/** The limit bar: used in the level's color, the projection to the reset faint after it, the even-pace mark across
 *  it (where the use would be at an even pace). `height` in px. */
export function LimitBar(v, { height = 6, now, k = tokens() } = {}) {
  const color = levelColor(v.level, k);
  const used = Math.max(0, Math.min(100, v.usedPct));
  const ahead = v.forecast ? Math.max(0, Math.min(100, v.forecast.projected) - used) : 0;
  return div()
    .relative()
    .w_full()
    .h(height)
    .flex_none()
    .rounded(height / 2)
    .bg(k.bg.hover)
    .role("meter")
    .accessibility_label(limitSentence(v, now ?? Date.now()))
    .when(ahead > 0, (e) => e.child(div().absolute().top(0).h_full().left(`${used}%`).w(`${ahead}%`).rounded(height / 2).bg(withAlpha(color, 0.28))))
    .child(div().absolute().top(0).left(0).h_full().w(`${used}%`).rounded(height / 2).bg(color))
    .when(v.pace !== null && v.pace !== undefined, (e) =>
      e.child(div().absolute().top(-2).h(height + 4).w(2).ml(-1).left(`${Math.round(v.pace * 1000) / 10}%`).rounded(1).bg(k.text.secondary)),
    );
}

const P = (x, y) => [`${Math.round(x * 100) / 100}%`, `${Math.round((100 - y) * 100) / 100}%`];

/**
 * The pace chart of a limit with a forecast (null without one): the window from its start to its reset across, 0 to
 * 100 % up; the even pace as a faint diagonal, the use so far (an average line from the start to the reading, filled
 * under), the projection dashed to the reset (or to where it runs out, marked), and the reading's time.
 */
export function PaceChart(id, v, { height = 72, now, k = tokens() } = {}) {
  const line = paceLine(v);
  if (!line) return null;
  const color = levelColor(v.level, k);
  const grid = (y) => div().absolute().left(0).right(0).top(`${100 - y}%`).h(1).bg(withAlpha(k.line.soft, 0.7));
  const even = PathBuilder.stroke(1).dash_array([3, 3]).move_to(...P(0, 0)).line_to(...P(100, 100)).build();
  const area = PathBuilder.fill().move_to(...P(0, 0)).line_to(...P(line.x, line.used)).line_to(...P(line.x, 0)).close().build();
  const sofar = PathBuilder.stroke(1.5).move_to(...P(0, 0)).line_to(...P(line.x, line.used)).build();
  const ahead = line.endX > line.x ? PathBuilder.stroke(1.5).dash_array([4, 3]).move_to(...P(line.x, line.used)).line_to(...P(line.endX, line.endY)).build() : null;
  const dot = (x, y, c) => div().absolute().left(`${x}%`).top(`${100 - y}%`).size(7).ml(-3.5).mt(-3.5).rounded_full().bg(c).border_1().border_color(k.bg.card);
  return div()
    .id(id)
    .relative()
    .w_full()
    .h(height)
    .flex_none()
    .role("figure")
    .accessibility_label(limitSentence(v, now ?? Date.now()))
    .child(grid(100))
    .child(grid(50))
    .child(grid(0))
    .child(window.paint_path(area, withAlpha(color, 0.14)).absolute().inset_0())
    .child(window.paint_path(even, withAlpha(k.text.tertiary, 0.8)).absolute().inset_0())
    .child(window.paint_path(sofar, color).absolute().inset_0())
    .when(Boolean(ahead), (e) => e.child(window.paint_path(ahead, withAlpha(color, 0.75)).absolute().inset_0()))
    .child(div().absolute().top(0).bottom(0).left(`${line.x}%`).w(1).bg(k.line.strong))
    .child(dot(line.x, line.used, color))
    .when(line.out, (e) => e.child(dot(line.endX, 100, k.state.error)));
}

/** "$12.40 · 3.1M tokens", or the tokens alone when there is no USD. */
export function amountText(s) {
  const tokensPart = t("usage.spend.tokens", { n: tokensText(s.tokens) });
  return s.usd > 0 ? `${money(s.usd)} · ${tokensPart}` : tokensPart;
}

/**
 * The week's days as bars (Home's spend bars, taller), today in the faint accent, days to come as stubs; `range`
 * "today" dims the other days. In the week range a line over them is the running total (its own scale: the week's
 * total at the top), ending in a dot. Bars measure USD when any day has one, else tokens.
 */
export function SpendChart(id, s, { range = "week", height = 96, k = tokens() } = {}) {
  const val = (d) => (s.priced ? d.usd : d.tokens);
  const max = Math.max(...s.days.map(val), 1e-9);
  const n = Math.max(1, s.days.length);
  const bars = h_flex()
    .absolute()
    .inset_0()
    .items_end()
    .children(
      s.days.map((d, i) => {
        const height_ = d.future ? 4 : Math.max(4, Math.round((val(d) / max) * 100));
        const dim = range === "today" && !d.isToday;
        const color = d.future ? k.line.soft : d.isToday ? withAlpha(k.accent, 0.55) : k.accent;
        const tip = d.future ? weekdayOf(d.date) : `${weekdayOf(d.date)} · ${amountText(d)}`;
        return div()
          .id(`${id}-day-${i}`)
          .flex_1()
          .h_full()
          .px(4)
          .flex()
          .items_end()
          .tooltip(tip)
          .accessibility_label(tip)
          .child(div().w_full().h(`${height_}%`).rounded_tl(3).rounded_tr(3).bg(dim ? withAlpha(color, 0.3) : color));
      }),
    );
  const total = s.running.length ? s.running[s.running.length - 1] : 0;
  const showLine = range === "week" && total > 0 && s.running.length > 0;
  let line = null;
  let end = null;
  if (showLine) {
    const pts = s.running.map((v, i) => [((i + 0.5) / n) * 100, (v / total) * 92]);
    let b = PathBuilder.stroke(1.5).move_to(...P(0, 0));
    for (const [x, y] of pts) b = b.line_to(...P(x, y));
    line = b.build();
    end = pts[pts.length - 1];
  }
  return div()
    .id(id)
    .relative()
    .w_full()
    .h(height)
    .flex_none()
    .role("figure")
    .accessibility_label(t("usage.spend.chartLabel"))
    .child(div().absolute().left(0).right(0).bottom(0).h(1).bg(k.line.soft))
    .child(bars)
    .when(Boolean(line), (e) =>
      e
        .child(window.paint_path(line, k.accent2).absolute().inset_0())
        .child(div().absolute().left(`${end[0]}%`).top(`${100 - end[1]}%`).size(7).ml(-3.5).mt(-3.5).rounded_full().bg(k.accent2).border_1().border_color(k.bg.card)),
    );
}

/** The day names under the chart, in the same columns as its bars. */
export function DayLabels(s) {
  return h_flex().children(s.days.map((d) => Text(weekdayOf(d.date), { size: "xs", tone: d.isToday ? "secondary" : "tertiary", weight: d.isToday ? "medium" : undefined }).flex_1().text_center()));
}

/** A legend entry: a swatch (a block, or a short line) and its words. */
export function Legend(label, color, { line = false } = {}) {
  return h_flex()
    .flex_none()
    .gap(5)
    .items_center()
    .child(line ? div().w(12).h(2).rounded(1).bg(color) : div().size(8).rounded(2).bg(color))
    .child(Text(label, { size: "xs", tone: "tertiary", nowrap: true }));
}

/** A compact limit: the tool's mark, a short bar and the used percent in the level's color, dim when old. */
export function MiniLimit(id, v, { now, onClick, barWidth = 32, k = tokens() } = {}) {
  const color = levelColor(v.level, k);
  const tip = limitSentence(v, now);
  return h_flex()
    .id(id)
    .flex_none()
    .h(20)
    .px(4)
    .gap(5)
    .items_center()
    .rounded(k.radius.sm)
    .when(v.stale, (e) => e.opacity(0.5))
    .when(Boolean(onClick), (e) => e.cursor_pointer().hover((s) => s.bg(k.bg.hover)).on_click(onClick))
    .tooltip(tip)
    .accessibility_label(tip)
    .child(ToolMark(v.tool, { size: 12 }))
    .child(div().w(barWidth).flex_none().child(LimitBar(v, { height: 3, now, k })))
    .child(Text(`${pct(v.usedPct)}%`, { size: "xs", mono: true, color, nowrap: true }));
}
