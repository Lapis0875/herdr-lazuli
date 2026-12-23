// Machine Stats in the space tree (CONTRACTS "Views at contract level"): one row under each machine header with a
// fresh sample (sys/machine-stats.js sampleOf): CPU, GPU (only when read), RAM and disk, each a Lucide icon, its figure
// in D2Coding and a 2 px bar colored by core/machine-stats.js `level` (a load from 70 % and 85 %, the disk from 85 %
// and 95 %: state.warning, then state.error); a failed read's last figures dim. Power and temperature go on the
// machine's header line (StatsSide). A click on the row opens views/machine-card.js in a Popover; a click outside it or
// Escape closes it. The folded rail draws neither.
// Behaviour after herdr-powertools `machine-stats` stats-row.js (2b4ec19, Apache-2.0), reimplemented.

import { div } from "gpui-kit";
import { h_flex, v_flex, Button as BaseButton, Popover } from "gpui-base";
import { t } from "../../core/i18n.js";
import { Icon } from "../../ui/kit.js";
import { Bar, MachineCard, inkOf, pct } from "../machine-card.js";

const num = (v) => typeof v === "number" && Number.isFinite(v);
const TRANSPARENT = "#00000000";

// With a GPU the row is two pairs (CPU with GPU, RAM with the disk); the second goes under the first once both no
// longer fit side by side. A pair is never narrower than this: two figures of "100%".
const PAIR_W = 84;
const GAP = 8;

/** One figure: its icon and value over its bar; the name is its tooltip and spoken label. */
function col(k, id, icon, name, v, kind, failed) {
  const ink = inkOf(k, v, kind, failed);
  const label = `${name} ${pct(v)}`;
  return v_flex()
    .id(id)
    .flex_1()
    .min_w(0)
    .gap(3)
    .accessibility_label(label)
    .tooltip(label)
    .child(
      h_flex()
        .gap(4)
        .items_center()
        .child(Icon(icon, { size: 12, color: k.text.tertiary }))
        .child(div().min_w(0).truncate().font_family(k.fonts.mono).text_size(k.fontSize.xs).line_height(`${k.lineHeight.xs}px`).text_color(ink.text).child(pct(v))),
    )
    .child(Bar(k, v, ink.fill, 2));
}

/** A machine's power (`flame`) and temperature (`thermometer`) for the right end of its header line, or null when the
 *  sample tells neither. */
export function StatsSide(k, sample) {
  if (!sample || (!num(sample.watts) && !num(sample.temp))) return null;
  const color = sample.failed === true ? k.text.tertiary : k.text.secondary;
  const item = (icon, text, label) =>
    h_flex()
      .flex_none()
      .gap(2)
      .items_center()
      .accessibility_label(label)
      .child(Icon(icon, { size: 11, color: k.text.tertiary }))
      .child(div().font_family(k.fonts.mono).text_color(color).whitespace_nowrap().child(text));
  const watts = num(sample.watts) ? `${Math.round(sample.watts)}W` : null;
  const temp = num(sample.temp) ? `${Math.round(sample.temp)}°` : null;
  return h_flex()
    .flex_none()
    .gap(6)
    .items_center()
    .when(Boolean(watts), (e) => e.child(item("flame", watts, t("stats.powerNow", { value: `${Math.round(sample.watts)} W` }))))
    .when(Boolean(temp), (e) => e.child(item("thermometer", temp, t("stats.tempNow", { value: `${Math.round(sample.temp)}°C` }))));
}

/**
 * The row under a machine header, wrapped in the Popover that shows its card. `o`: {id (unique per machine), title
 * (the machine as the sidebar names it), local (this computer), open (the card shows), onOpen(open) (told of every
 * change the Popover makes; the caller keeps `open`), now}.
 */
export function StatsRow(k, sample, { id = "local", title = "", local = true, open = false, onOpen, now = Date.now() } = {}) {
  const failed = sample?.failed === true;
  const cpu = col(k, `stats-${id}-cpu`, "cpu", t("stats.cpu"), sample.cpu, "load", failed);
  const ram = col(k, `stats-${id}-ram`, "memory-stick", t("stats.ram"), sample.ram, "load", failed);
  const disk = col(k, `stats-${id}-disk`, "hard-drive", t("stats.disk"), sample.disk, "disk", failed);
  const gpu = num(sample.gpu) ? col(k, `stats-${id}-gpu`, "layout-grid", t("stats.gpu"), sample.gpu, "load", failed) : null;
  const pair = (a, b) => h_flex().flex_1().min_w(PAIR_W).gap(GAP).items_start().child(a).child(b);
  // A button for focus and the keyboard (Enter or Space opens and closes the card). No press listener of its own: the
  // Popover opens from a mouse-down around its trigger (views/assistant/menu.js).
  const row = BaseButton.new(`stats-${id}`)
    .h_flex()
    .tab_index(0)
    .flex_none()
    .w_full()
    .px(8)
    .pt(3)
    .pb(5)
    .gap_x(GAP)
    .gap_y(6)
    .items_start()
    .rounded(k.radius.sm)
    .border_1()
    .border_color(TRANSPARENT)
    .bg(open ? k.bg.selected : TRANSPARENT)
    .cursor_pointer()
    .accessibility_label(t("stats.open", { machine: title }))
    .hover((s) => s.bg(open ? k.bg.selected : k.bg.hover))
    .focus((s) => s.border_color(k.accent))
    .on_key_down((e, cx) => {
      if (e?.keystroke !== "enter" && e?.keystroke !== "space") return;
      onOpen?.(!open);
      cx.notify();
    })
    .when(Boolean(gpu), (e) => e.flex_wrap().child(pair(cpu, gpu)).child(pair(ram, disk)))
    .when(!gpu, (e) => e.child(cpu).child(ram).child(disk));
  const el = Popover.new(`stats-card-${id}`)
    .anchor("top_left")
    .flex_none()
    .trigger(row)
    .open(open)
    .on_open_change((value, cx) => {
      onOpen?.(value);
      cx.notify();
    });
  return open ? el.content(MachineCard(sample, { title, local, now })) : el;
}
