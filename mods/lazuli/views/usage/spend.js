// The Usage screen's spend: the range's total (today or this week) in USD and tokens with the unpriced tokens marked,
// the week's days as bars with the running total as a line, then the week by tool and by model. The report holds the
// week holding today (Monday to Sunday) only, so the lists are always this week's totals and say so.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { t } from "../../core/i18n.js";
import { tokens } from "../../ui/tokens.js";
import { Text, Badge, Button, SectionHeader, Segmented, Spinner, Empty, Icon } from "../../ui/kit.js";
import { PaneHeading } from "../apps/ui.js";
import { ago, money, tokensText } from "../apps/fmt.js";
import { RANGES } from "./model.js";
import { ToolMark, toolLabel, SpendChart, DayLabels, Legend } from "./parts.js";

const MODELS_SHOWN = 8;

const tokensWord = (n) => t("usage.spend.tokens", { n: tokensText(n) });
/** A sum as one figure: its USD, else its tokens (unpriced use), else $0.00. */
const amount = (x) => (x.usd > 0 ? money(x.usd) : x.tokens > 0 ? tokensWord(x.tokens) : money(0));

/** A USD figure, or "unpriced" for tokens without one. */
function usdCell(s, k) {
  return s.unpriced ? Badge(t("usage.spend.unpricedTag"), { tone: "tertiary", variant: "text" }) : Text(money(s.usd), { size: "sm", mono: true, weight: "medium", nowrap: true });
}

/** The range's total, with its tokens, the other range's total and the unpriced tokens under it. */
function headline(v, s, k) {
  const cur = v.range === "today" ? s.today : s.week;
  const sub = [];
  if (cur.usd > 0 && cur.tokens > 0) sub.push(tokensWord(cur.tokens));
  sub.push(v.range === "today" ? t("usage.spend.weekIs", { amount: amount(s.week) }) : t("usage.spend.todayIs", { amount: amount(s.today) }));
  if (s.unpricedTokens > 0) sub.push(t("usage.spend.unpriced", { n: tokensText(s.unpricedTokens) }));
  const unpricedNames = s.unpricedModels.map((m) => m ?? t("usage.spend.unknownModel")).join(", ");
  return h_flex()
    .id("usage-spend-total")
    .gap(12)
    .items_end()
    .min_w(0)
    .child(Text(amount(cur), { size: "xxl", weight: "semibold", nowrap: true }))
    .child(Text(sub.join(" · "), { size: "sm", tone: "tertiary", truncate: true }).pb(3).flex_1())
    .when(s.unpricedTokens > 0, (e) => e.tooltip(t("usage.spend.unpricedModels", { models: unpricedNames })))
    .when(v.range === "today" && !(cur.tokens > 0) && !(cur.usd > 0), (e) => e.child(Text(t("usage.spend.emptyToday"), { size: "sm", tone: "secondary", nowrap: true }).pb(3)));
}

/** The week by tool: mark, name, a share bar, the amount. Tools turned off are named under the list. */
function byTool(s, k) {
  const rows = s.tools.map((x) =>
    h_flex()
      .id(`usage-tool-${x.tool}`)
      .h(k.row.md)
      .gap(8)
      .items_center()
      .min_w(0)
      .child(ToolMark(x.tool, { size: 14 }))
      .child(Text(toolLabel(x.tool), { size: "sm", nowrap: true }).w(64).flex_none())
      .child(div().flex_1().min_w(40).h(4).rounded(2).bg(k.bg.hover).child(div().h_full().rounded(2).bg(k.accent).w(`${Math.round(x.share * 1000) / 10}%`)))
      .child(Text(tokensText(x.tokens), { size: "xs", mono: true, tone: "tertiary", nowrap: true }).w(52).text_right().flex_none())
      .child(div().w(72).flex_none().flex().justify_end().child(usdCell(x, k))),
  );
  const body = rows.length ? rows : [Text(t("usage.spend.noTools"), { size: "sm", tone: "tertiary" })];
  return v_flex()
    .id("usage-by-tool")
    .flex_1()
    .min_w(260)
    .gap(2)
    .child(PaneHeading(t("usage.spend.byTool"), { icon: "layers", trailing: [Text(t("usage.spend.weekTotals"), { size: "xs", tone: "tertiary", nowrap: true })] }))
    .children(body)
    .when(s.off.length > 0, (e) => e.child(Text(t("usage.spend.hidden", { tools: s.off.map(toolLabel).join(", ") }), { size: "xs", tone: "tertiary" }).pt(4)));
}

/** The week by model, most expensive first: the first eight, the rest behind "N more". */
function byModel(v, s, k) {
  const shown = v.modelsOpen ? s.models : s.models.slice(0, MODELS_SHOWN);
  const rest = s.models.length - MODELS_SHOWN;
  const rows = shown.map((m, i) =>
    h_flex()
      .id(`usage-model-${i}`)
      .h(k.row.md)
      .gap(8)
      .items_center()
      .min_w(0)
      .tooltip(m.model ?? t("usage.spend.unknownModel"))
      .child(Text(m.model ?? t("usage.spend.unknownModel"), { size: "sm", mono: Boolean(m.model), tone: m.model ? "primary" : "tertiary", truncate: true }).flex_1())
      .child(Text(tokensText(m.tokens), { size: "xs", mono: true, tone: "tertiary", nowrap: true }).w(52).text_right().flex_none())
      .child(div().w(72).flex_none().flex().justify_end().child(usdCell(m, k))),
  );
  return v_flex()
    .id("usage-by-model")
    .flex_1()
    .min_w(300)
    .gap(2)
    .child(PaneHeading(t("usage.spend.byModel"), { icon: "brain", count: s.models.length, trailing: [Text(t("usage.spend.weekTotals"), { size: "xs", tone: "tertiary", nowrap: true })] }))
    .children(rows.length ? rows : [Text(t("usage.spend.noModels"), { size: "sm", tone: "tertiary" })])
    .when(rest > 0, (e) =>
      e.child(
        h_flex()
          .pt(2)
          .child(
            Button("usage-models-more", v.modelsOpen ? t("usage.spend.less") : t("usage.spend.more", { n: rest }), {
              variant: "ghost",
              size: "sm",
              icon: v.modelsOpen ? "chevron-up" : "chevron-down",
              onClick: (_e, cx) => v.toggleModels(cx),
            }),
          ),
      ),
    );
}

/** The spend section: heading with the range switch and the last read, then the total, the chart and the lists, or
 *  why there is nothing to show. */
export function spendSection(v, s, now) {
  const k = tokens();
  const items = RANGES.map((key) => ({ key, label: t(`usage.range.${key}`) }));
  const head = SectionHeader({
    id: "usage-spend-head",
    icon: "chart-column",
    title: t("usage.spend.title"),
    trailing: [
      typeof s.at === "number" ? Text(t("usage.updated", { time: ago(s.at, now) }), { size: "xs", tone: "tertiary", nowrap: true }) : null,
      s.state === "ok" ? Segmented("usage-range", items, v.range, (key, cx) => v.setRange(cx, key), { label: t("usage.range.label") }) : null,
    ].filter(Boolean),
  });
  const parts = [head];
  if (s.error && s.state !== "failed") parts.push(h_flex().gap(6).items_center().child(Icon("triangle-alert", { size: 12, color: k.state.warning })).child(Text(t("usage.spend.failedKept", { error: s.error }), { size: "xs", tone: "warning", truncate: true }).flex_1()));
  if (s.state === "loading") {
    parts.push(h_flex().gap(8).items_center().py(8).child(Spinner({ size: 13, color: k.text.tertiary })).child(Text(t("usage.spend.loading"), { size: "sm", tone: "tertiary" })));
  } else if (s.state === "failed") {
    parts.push(Empty({ id: "usage-spend-failed", icon: "triangle-alert", title: t("usage.spend.failed"), body: s.error }));
  } else if (s.state === "empty") {
    parts.push(Empty({ id: "usage-spend-empty", icon: "chart-column", title: t("usage.spend.empty"), body: t("usage.spend.emptyBody") }));
  } else {
    parts.push(
      headline(v, s, k),
      v_flex()
        .gap(4)
        .child(SpendChart("usage-chart", s, { range: v.range, height: 104, k }))
        .child(DayLabels(s)),
      h_flex()
        .gap(14)
        .flex_wrap()
        .child(Legend(s.priced ? t("usage.legend.dailyUsd") : t("usage.legend.dailyTokens"), k.accent))
        .when(v.range === "week", (e) => e.child(Legend(t("usage.legend.running"), k.accent2, { line: true }))),
      h_flex().gap(28).flex_wrap().items_start().pt(6).child(byTool(s, k)).child(byModel(v, s, k)),
    );
  }
  return v_flex().id("usage-spend").gap(10).min_w(0).children(parts);
}
