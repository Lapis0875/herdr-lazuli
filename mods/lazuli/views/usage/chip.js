// The status bar's usage chip (views/status.js places it): the single most urgent subscription limit of the tools
// turned on (core/limits.js `urgent`, then the highest level and projection): the tool's mark, the window when the bar
// is wide, the used percent in the level's color, dim when the reading is old. A click opens the Usage screen. Absent
// while Agent Usage is off or no limit is known.

import { h_flex } from "gpui-base";
import * as store from "../../sys/store.js";
import * as limits from "../../sys/limits.js";
import { t } from "../../core/i18n.js";
import { tokens } from "../../ui/tokens.js";
import { Text, Icon, withTooltip } from "../../ui/kit.js";
import { mostUrgent } from "./model.js";
import { ToolMark, windowLabel, pct, levelColor, limitSentence } from "./parts.js";
import { openUsage } from "./open.js";

const stop = (_e, cx) => cx.stop_propagation();

/** The limit the chip shows now, or null: for a caller that wants to know whether it draws (or its level). */
export function chipLimit(now = Date.now()) {
  return mostUrgent(limits.limits(), store.settings(), now);
}

/**
 * The chip, or null when there is nothing to show. `wide`: the status bar has room for the window's name. `preview`:
 * a copy that only draws (a click does nothing). The element has the status bar's item shape (24 px, the hover fill)
 * and id `st-usage`.
 */
export function UsageChip({ wide = true, preview = false, now = Date.now() } = {}) {
  const v = chipLimit(now);
  if (!v) return null;
  const k = tokens();
  const color = levelColor(v.level, k);
  const tip = `${limitSentence(v, now)} · ${t("usage.chip.open")}`;
  const el = h_flex()
    .id("st-usage")
    .flex_none()
    .h(24)
    .px(6)
    .gap(5)
    .items_center()
    .rounded(k.radius.md)
    .whitespace_nowrap()
    .text_color(k.text.secondary)
    .when(v.stale, (e) => e.opacity(0.55))
    .cursor_pointer()
    .on_mouse_down("left", stop)
    .hover((s) => s.bg(k.bg.hover).text_color(k.text.primary))
    .on_click((_e, cx) => {
      if (!preview) openUsage(cx);
    })
    .accessibility_label(limitSentence(v, now))
    .child(ToolMark(v.tool, { size: 13 }))
    .when(wide, (e) => e.child(Text(windowLabel(v.window, true), { size: "sm", tone: "secondary", nowrap: true })))
    .child(Text(`${pct(v.usedPct)}%`, { size: "sm", mono: true, weight: "medium", color, nowrap: true }))
    .when(v.level === "over" || v.level === "dry", (e) => e.child(Icon("triangle-alert", { size: 12, color })));
  return withTooltip(el, tip);
}
