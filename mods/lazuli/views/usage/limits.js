// The Usage screen's limits: one card per tool with a bar per window (used, the projection to the reset, the even-pace
// mark), the forecast in words, the reset time and the reading's age (old readings dim), and the pace chart of the
// tool's most urgent window. With none: which local sources were looked at; never a sign-in.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { shared } from "herdr";
import { t } from "../../core/i18n.js";
import { KEY } from "../../sys/state.js";
import { tokens, withAlpha } from "../../ui/tokens.js";
import { Text, Badge, Card, SectionHeader, Spacer, Spinner, Empty, Icon } from "../../ui/kit.js";
import { ago } from "../apps/fmt.js";
import { limitGroups } from "./model.js";
import { ToolMark, toolLabel, windowLabel, pct, levelColor, levelText, resetText, LimitBar, PaceChart, Legend } from "./parts.js";

const LEVEL_TONE = Object.freeze({ tight: "warning", over: "error", dry: "error" });
const SOURCES = Object.freeze(["codex", "claude", "quotas"]);
const SOURCE_TONE = Object.freeze({ ok: "success", absent: "tertiary", unreadable: "warning" });

/** One window of a tool: its name and used percent, the bar, then the forecast, the reset and an old reading's age. */
function windowRow(id, v, now, k) {
  const color = levelColor(v.level, k);
  const tone = v.level === "ok" ? "secondary" : LEVEL_TONE[v.level];
  const reset = resetText(v, now);
  return v_flex()
    .id(id)
    .gap(5)
    .min_w(0)
    .when(v.stale, (e) => e.opacity(0.55))
    .child(
      h_flex()
        .gap(8)
        .items_end()
        .min_w(0)
        .child(Text(windowLabel(v.window), { size: "sm", weight: "medium", nowrap: true }))
        .when(v.stale, (e) => e.child(Badge(t("usage.stale"), { tone: "tertiary", variant: "text", icon: "clock" })))
        .child(Spacer())
        .child(Text(`${pct(v.usedPct)}%`, { size: "lg", mono: true, weight: "semibold", color, nowrap: true })),
    )
    .child(LimitBar(v, { height: 6, now, k }))
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .min_w(0)
        .child(Text(levelText(v, now), { size: "xs", tone, truncate: true }).flex_1())
        .when(Boolean(reset), (e) => e.child(Text(reset, { size: "xs", tone: "tertiary", nowrap: true }))),
    )
    .when(v.stale, (e) => e.child(Text(t("usage.read", { time: ago(v.at, now) }), { size: "xs", tone: "tertiary" })));
}

/** A tool's card: mark, name, plan, its state when not on pace; its windows; the pace chart of its most urgent one. */
function toolCard(g, now, k) {
  const top = g.top;
  const chart = PaceChart(`usage-pace-${g.tool}`, top, { height: 64, now, k });
  return Card({
    id: `usage-limit-${g.tool}`,
    gap: 12,
    pad: 14,
    children: [
      h_flex()
        .gap(8)
        .items_center()
        .min_w(0)
        .child(ToolMark(g.tool, { size: 16 }))
        .child(Text(toolLabel(g.tool), { weight: "semibold", nowrap: true }))
        .when(Boolean(g.plan), (e) => e.child(Badge(t("usage.plan", { plan: g.plan }), { tone: "tertiary" })))
        .child(Spacer())
        .when(top.level !== "ok", (e) => e.child(Badge(t(`usage.levelShort.${top.level}`), { tone: LEVEL_TONE[top.level] }))),
      ...g.limits.map((v) => windowRow(`usage-limit-${g.tool}-${v.window}`, v, now, k)),
      ...(chart
        ? [
            v_flex()
              .gap(4)
              .pt(2)
              .border_t(1)
              .border_color(k.line.soft)
              .child(h_flex().pt(8).child(Text(t("usage.pace.title", { window: windowLabel(top.window) }), { size: "xs", tone: "tertiary", nowrap: true })))
              .child(chart),
          ]
        : []),
    ],
  })
    .flex_1()
    .min_w(260)
    .when(top.stale && g.limits.every((l) => l.stale), (e) => e.border_dashed());
}

/** The local sources the limits collector reads, with what it found in each (`STORE.limits.sources`). */
function sourceList(sources, k) {
  const facts = SOURCES.map((s) => {
    const state = sources?.[s];
    const tone = SOURCE_TONE[state] ?? "tertiary";
    return h_flex()
      .gap(6)
      .items_center()
      .child(Icon(state === "ok" ? "circle-check" : state === "unreadable" ? "triangle-alert" : "circle-dashed", { size: 12, color: tone === "tertiary" ? k.text.tertiary : k.state[tone] }))
      .child(Text(t(`usage.source.${s}`), { size: "xs", tone: "secondary", nowrap: true }))
      .when(typeof state === "string", (e) => e.child(Text(t(`usage.source.${state}`), { size: "xs", tone: "tertiary", nowrap: true })));
  });
  facts.push(
    h_flex()
      .gap(6)
      .items_center()
      .child(Icon("ticket", { size: 12, color: k.text.tertiary }))
      .child(Text(t("usage.source.label"), { size: "xs", tone: "secondary", nowrap: true })),
  );
  return h_flex().flex_wrap().justify_center().gap(14).children(facts);
}

/** When limits were last read: `shared(KEY.limits).at` (sys/limits.js publishes it after every read), else the store's
 *  `at` (the store is written only when what it holds changes, so its time can be older than the last read). */
function lastRead(value) {
  const pub = shared(KEY.limits);
  if (pub && typeof pub === "object" && pub.v === 1 && Number.isFinite(pub.at)) return pub.at;
  return Number.isFinite(value?.at) ? value.at : null;
}

/** The limits section: heading with the last read, an error line when it failed, the cards or why there are none. */
export function limitsSection({ value, views, now }) {
  const k = tokens();
  const groups = limitGroups(views);
  const readAt = lastRead(value);
  const head = SectionHeader({
    id: "usage-limits-head",
    icon: "gauge",
    title: t("usage.limits.title"),
    trailing: readAt !== null ? [Text(t("usage.updated", { time: ago(readAt, now) }), { size: "xs", tone: "tertiary", nowrap: true })] : [],
  });
  const error = typeof value?.error === "string" && value.error ? value.error : null;
  const parts = [head];
  if (error) parts.push(h_flex().gap(6).items_center().child(Icon("triangle-alert", { size: 12, color: k.state.warning })).child(Text(t("usage.limits.failed", { error }), { size: "xs", tone: "warning", truncate: true }).flex_1()));
  if (!value) {
    parts.push(h_flex().gap(8).items_center().py(8).child(Spinner({ size: 13, color: k.text.tertiary })).child(Text(t("usage.limits.loading"), { size: "sm", tone: "tertiary" })));
  } else if (!groups.length) {
    parts.push(
      v_flex()
        .id("usage-limits-empty")
        .rounded(k.radius.lg)
        .border_1()
        .border_dashed()
        .border_color(k.line.soft)
        .pb(16)
        .child(Empty({ icon: "gauge", title: t("usage.limits.empty"), body: t("usage.limits.emptyBody") }))
        .child(sourceList(value.sources, k)),
    );
  } else {
    parts.push(h_flex().gap(12).flex_wrap().items_start().children(groups.map((g) => toolCard(g, now, k))));
    parts.push(
      h_flex()
        .gap(14)
        .flex_wrap()
        .child(Legend(t("usage.legend.used"), k.accent))
        .child(Legend(t("usage.legend.projected"), withAlpha(k.accent, 0.35)))
        .child(Legend(t("usage.legend.pace"), k.text.secondary, { line: true }))
        .child(div().flex_1()),
    );
  }
  return v_flex().id("usage-limits").gap(10).min_w(0).children(parts);
}
