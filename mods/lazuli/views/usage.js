// Agent Usage (CONTRACTS "Agent Sidebar, Machine Stats, Agent Usage and lazuli-office", "Views at contract level"):
// the spend of OMP, Claude Code, Codex and agy from their transcripts on this Mac (`STORE.scan` usage, sys/scan.js),
// today or this week, by tool and by model with tokens and USD (unpriced marked); and the subscription limits from
// local files and terminal labels (`STORE.limits`, sys/limits.js), one bar per window with the forecast's pace, the
// reset time, old readings dimmed. Tools turned off in `usage.sources` are left out; with Agent Usage off the screen
// says so. Local files only: nothing is looked up online and nothing asks to sign in.
//
// No timer of its own: whatever opens it (views/usage/open.js `openUsage`: ⌥⌘5, the palette, Home, the status bar
// chip, the sidebar pin) asks for data at most a minute old, and the collectors read on their own every 5 minutes;
// the stores' changes redraw it. A preview copy (`props().preview`) only draws.
//
// Keys while it has the keyboard: R read again · T today · W this week.

import { h_flex, v_flex } from "gpui-base";
import { props } from "herdr";
import { t } from "../core/i18n.js";
import * as store from "../sys/store.js";
import * as limits from "../sys/limits.js";
import { STORE, NODE } from "../sys/state.js";
import { activeChild } from "../sys/bus.js";
import { tokens } from "../ui/tokens.js";
import { ViewRoot, Text, Button, IconButton, Empty, Kbd, Spacer } from "../ui/kit.js";
import { pressFocus } from "./apps/ui.js";
import { openSettings } from "./shell/actions.js";
import { usageOn, toolsOn, limitViews, spendView, RANGES } from "./usage/model.js";
import { refreshUsage } from "./usage/open.js";
import { spendSection } from "./usage/spend.js";
import { limitsSection } from "./usage/limits.js";

export default class Usage {
  constructor(name) {
    this.name = name;
  }

  init(_p, cx) {
    this.preview = props()?.preview === true;
    this.range = "week";
    this.modelsOpen = false;
    this.handle = cx.focus_handle();
    // A layout that comes back with Usage in front reads fresh data once; any later opening goes through openUsage.
    if (!this.preview && activeChild(NODE.center) === "usage") refreshUsage(cx);
  }

  focus(_cx) {
    this.handle.focus();
  }

  // Actions.

  setRange(cx, range) {
    if (!RANGES.includes(range) || range === this.range) return;
    this.range = range;
    cx.notify();
  }

  toggleModels(cx) {
    this.modelsOpen = !this.modelsOpen;
    cx.notify();
  }

  refresh(cx) {
    if (!this.preview) refreshUsage(cx, { force: true });
    cx.notify();
  }

  settings(cx) {
    if (!this.preview) openSettings();
    cx.notify();
  }

  key(e, cx) {
    const k = e.keystroke;
    if (k === "r") this.refresh(cx);
    else if (k === "t") this.setRange(cx, "today");
    else if (k === "w") this.setRange(cx, "week");
    else return false;
    return true;
  }

  // Drawing.

  header() {
    const k = tokens();
    return h_flex()
      .flex_none()
      .gap(12)
      .items_center()
      .min_w(0)
      .child(Text(t("usage.title"), { size: "xl", weight: "semibold", nowrap: true }))
      .child(Text(t("usage.subtitle"), { tone: "secondary", truncate: true }))
      .child(Spacer())
      .child(IconButton("usage-refresh", "refresh-cw", t("usage.refresh"), { onClick: (_e, cx) => this.refresh(cx), disabled: this.preview }))
      .child(IconButton("usage-settings", "settings", t("usage.settings"), { onClick: (_e, cx) => this.settings(cx), disabled: this.preview }))
      .child(Kbd("⌥⌘5").ml(k.space.xs));
  }

  /** The screen while Agent Usage is off, or every tool is turned off. */
  off(kind) {
    return Empty({
      id: `usage-${kind}`,
      icon: "gauge",
      title: t(`usage.${kind}.title`),
      body: t(`usage.${kind}.body`),
      action: Button("usage-open-settings", t("usage.openSettings"), { icon: "settings", onClick: (_e, cx) => this.settings(cx), disabled: this.preview }),
    }).flex_1();
  }

  keyHints() {
    const k = tokens();
    const hint = (keys, label) => h_flex().gap(4).items_center().child(Kbd(keys)).child(Text(label, { size: "xs", tone: "tertiary", nowrap: true }));
    return h_flex()
      .flex_none()
      .flex_wrap()
      .gap(14)
      .pt(4)
      .border_t(1)
      .border_color(k.line.soft)
      .child(hint("R", t("usage.refresh")))
      .child(hint("T", t("usage.range.today")))
      .child(hint("W", t("usage.range.week")));
  }

  body(now) {
    const settings = store.settings();
    if (!usageOn(settings)) return [this.off("off")];
    if (!toolsOn(settings).length) return [this.off("none")];
    const value = limits.limits();
    const spend = spendView(store.get(STORE.scan)?.usage ?? null, settings, now);
    return [spendSection(this, spend, now), limitsSection({ value, views: limitViews(value, settings, now), now }), this.keyHints()];
  }

  render(_cx) {
    const k = tokens();
    const now = Date.now();
    return ViewRoot("lz-usage", { bg: k.bg.card })
      .track_focus(this.handle)
      .on_mouse_down("left", pressFocus(this))
      .on_key_down((e, cx) => {
        if (this.key(e, cx)) {
          cx.stop_propagation();
          cx.notify();
        }
      })
      .child(
        v_flex()
          .id("usage-scroll")
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .child(v_flex().px(22).pt(16).pb(18).gap(22).min_h_full().child(this.header()).children(this.body(now))),
      );
  }
}
