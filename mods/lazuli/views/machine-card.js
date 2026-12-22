// The machine detail card (CONTRACTS "Views at contract level", Machine Stats): everything one machine's last read
// holds, opened by a click on its stats row in the space tree (views/shell/machine-stats.js), in a Popover beside it.
// CPU (its name, load, per-core boxes, clock), GPU (when read), RAM and swap, the disks, power and temperature when
// the machine tells them, uptime, and how long ago it was read. A failed read keeps the last figures, dimmed, and says
// so. Also exports the figure, color and bar helpers the stats row draws with.
// Behaviour after herdr-powertools `machine-stats` stats-row.js card (2b4ec19, Apache-2.0), reimplemented in lazuli's
// kit: tokens(), Pretendard for words, D2Coding for every figure and path, Lucide icons.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { level } from "../core/machine-stats.js";
import { t } from "../core/i18n.js";
import { tokens } from "../ui/tokens.js";
import { Icon } from "../ui/kit.js";
import { dur } from "./shell/format.js";

const num = (v) => typeof v === "number" && Number.isFinite(v);
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const clamp = (v) => Math.min(100, Math.max(0, v));

/** The card's width, px. */
export const CARD_W = 300;

/** A percentage as drawn: "23%", or "–" without a figure. */
export const pct = (v) => (num(v) ? `${Math.round(clamp(v))}%` : "–");

/** A figure's text and bar colors: the level's state color (core/machine-stats.js `level`: a load from 70 % and 85 %,
 *  a disk from 85 % and 95 %) when high, else the accent (a load) or a neutral fill (a disk); all tertiary when the
 *  read failed. */
export function inkOf(k, v, kind = "load", failed = false) {
  if (failed) return { text: k.text.tertiary, fill: k.text.tertiary };
  const lv = level(v, kind);
  const hot = lv ? k.state[lv] : null;
  return { text: hot ?? k.text.secondary, fill: hot ?? (kind === "disk" ? k.text.tertiary : k.accent) };
}

/** A load bar `h` px tall: a track on the soft line color filled by the figure. */
export function Bar(k, v, fill, h = 2) {
  const n = num(v) ? Math.round(clamp(v)) : 0;
  return div()
    .flex_none()
    .w_full()
    .h(h)
    .rounded(h / 2)
    .bg(k.line.soft)
    .overflow_hidden()
    .when(n > 0, (e) => e.child(div().h_full().w(`${n}%`).rounded(h / 2).bg(fill)));
}

// Sizes: GB below 1000 GB, TB from there; both figures of a pair in the total's unit.
const GiB = 2 ** 30;
const TiB = 2 ** 40;
function sized(total) {
  const tb = num(total) && total >= 1000 * GiB;
  const gb = (b) => {
    const g = b / GiB;
    return g >= 100 ? `${Math.round(g)}` : g.toFixed(1);
  };
  return { unit: tb ? "TB" : "GB", f: (b) => (tb ? (b / TiB).toFixed(2) : gb(b)) };
}
const sizeOf = (b, total = b) => {
  const { unit, f } = sized(total);
  return `${f(b)} ${unit}`;
};
const usedOf = (used, total) => {
  const { unit, f } = sized(total);
  return `${f(used)} / ${f(total)} ${unit}`;
};
const clock = (mhz) => (mhz >= 1000 ? `${(mhz / 1000).toFixed(2)} GHz` : `${Math.round(mhz)} MHz`);

/** "Intel(R) Core(TM) i7-10700 CPU @ 2.90GHz" → "Intel Core i7-10700": the marks, "CPU" and the base clock go. */
export function cpuLabel(name) {
  if (typeof name !== "string") return "";
  const out = name
    .replace(/\((R|TM|C)\)/gi, "")
    .replace(/@.*$/, "")
    .replace(/\s+\d+-Core Processor\s*$/i, "")
    .replace(/\b(CPU|Processor)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return out || name.trim();
}

const OS = Object.freeze({ mac: "macOS", linux: "Linux" });
const SOURCES = Object.freeze({ system: "stats.source.system", chip: "stats.source.chip" });

/**
 * The card for one machine's Sample (core/machine-stats.js `Stat & {at, failed}`). `o`: {title (the machine as the
 * sidebar names it), local (this computer), now}.
 */
export function MachineCard(sample, { title = "", local = true, now = Date.now() } = {}) {
  const k = tokens();
  const s = isObj(sample) ? sample : {};
  const m = isObj(s.more) ? s.more : {};
  const failed = s.failed === true;
  const soft = failed ? k.text.tertiary : k.text.secondary;
  const strong = failed ? k.text.tertiary : k.text.primary;
  const load = (v) => inkOf(k, v, "load", failed);
  const full = (v) => inkOf(k, v, "disk", failed);

  const xs = (el) => el.text_size(k.fontSize.xs).line_height(`${k.lineHeight.xs}px`);
  const word = (text, color = k.text.tertiary) => xs(div().min_w(0).truncate().text_color(color).child(text));
  const fig = (text, color = soft) => xs(div().flex_none().whitespace_nowrap().font_family(k.fonts.mono).text_color(color).child(text));
  // What a line is, then its figure flush right.
  const pair = (label, value) => h_flex().gap(8).items_center().child(div().flex_1().min_w(0).child(word(label))).child(fig(value));
  // A section's first line: icon, name, what it is, and its figure flush right.
  const heading = (icon, name, { detail, value, color } = {}) =>
    h_flex()
      .gap(6)
      .items_center()
      .child(Icon(icon, { size: 13, color: k.text.tertiary }))
      .child(div().flex_none().whitespace_nowrap().font_weight(k.weight.semibold).text_color(strong).child(name))
      .child(h_flex().flex_1().min_w(0).items_center().when(Boolean(detail), (e) => e.child(word(detail))))
      .when(value !== undefined && value !== null, (e) => e.child(fig(value, color ?? strong).font_weight(k.weight.semibold)));
  const section = (...lines) => v_flex().gap(6).children(lines.filter(Boolean));
  const rule = () => div().flex_none().w_full().h(1).bg(k.line.soft);

  // Per-core boxes, each filled from the bottom by its load, so an idle core is still a visible empty box.
  const coreBoxes = (loads) =>
    h_flex()
      .flex_wrap()
      .gap(2)
      .children(
        loads.filter(num).map((v) => {
          const h = Math.round((clamp(v) / 100) * 12);
          return v_flex().flex_none().w(4).h(12).justify_end().rounded(1).bg(k.line.soft).when(h > 0, (e) => e.child(div().w_full().h(h).rounded(1).bg(load(v).fill)));
        }),
      );
  const cores = (label, loads, mhz) =>
    h_flex()
      .gap(8)
      .items_center()
      .child(div().flex_none().w(52).child(word(label)))
      .child(div().flex_1().min_w(0).child(coreBoxes(loads)))
      .when(num(mhz), (e) => e.child(fig(clock(mhz))));

  const head = h_flex()
    .gap(6)
    .items_center()
    .child(Icon(local ? "laptop" : "server", { size: 13, color: k.text.tertiary }))
    .child(div().flex_1().min_w(0).truncate().font_weight(k.weight.semibold).text_color(k.text.primary).child(title))
    .child(word([OS[s.os] ?? null, num(m.uptime) && m.uptime >= 60 ? t("stats.uptime", { time: dur(m.uptime * 1000) }) : null].filter(Boolean).join(" · ")).flex_none());

  const clusters = Array.isArray(m.clusters) ? m.clusters.filter((c) => isObj(c) && Array.isArray(c.cores) && c.cores.length) : [];
  const coreLoads = Array.isArray(m.cores) ? m.cores.filter(num) : [];
  const cpu = section(
    heading("cpu", t("stats.cpu"), { detail: m.cpuName ? cpuLabel(m.cpuName) : null, value: pct(s.cpu), color: load(s.cpu).text }),
    Bar(k, s.cpu, load(s.cpu).fill, 4),
    ...clusters.map((c) => cores(t("stats.cluster", { label: String(c.label ?? "") }), c.cores, c.mhz)),
    !clusters.length && coreLoads.length ? cores(t("stats.cores"), coreLoads, m.cpuMHz) : null,
    !clusters.length && !coreLoads.length && num(m.cpuMHz) ? pair(t("stats.clock"), clock(m.cpuMHz)) : null,
  );

  const gpuName = m.gpuName ?? (s.os === "mac" && /^Apple/.test(m.cpuName ?? "") ? `${cpuLabel(m.cpuName)} GPU` : null);
  const gpu =
    num(s.gpu) || gpuName
      ? section(
          heading("layout-grid", t("stats.gpu"), { detail: gpuName, value: num(s.gpu) ? pct(s.gpu) : null, color: load(s.gpu).text }),
          num(s.gpu) ? Bar(k, s.gpu, load(s.gpu).fill, 4) : null,
          num(m.vramTotal) && num(m.vramUsed) && m.vramTotal > 0 ? pair(t("stats.vram"), usedOf(m.vramUsed, m.vramTotal)) : null,
          num(m.gpuMem) ? pair(t("stats.unified"), sizeOf(m.gpuMem)) : null,
          num(m.gpuMHz) ? pair(t("stats.clock"), clock(m.gpuMHz)) : null,
        )
      : null;

  const ramSizes = num(m.ramTotal) && num(m.ramUsed) && m.ramTotal > 0;
  const ram = section(
    heading("memory-stick", t("stats.ram"), { detail: ramSizes ? sizeOf(m.ramTotal) : null, value: pct(s.ram), color: load(s.ram).text }),
    Bar(k, s.ram, load(s.ram).fill, 4),
    ramSizes ? pair(t("stats.used"), sizeOf(m.ramUsed, m.ramTotal)) : null,
    ramSizes ? pair(t("stats.free"), sizeOf(Math.max(0, m.ramTotal - m.ramUsed), m.ramTotal)) : null,
    num(m.swapTotal) && m.swapTotal > 0 && num(m.swapUsed) ? pair(t("stats.swap"), usedOf(m.swapUsed, m.swapTotal)) : null,
  );

  // Every volume the machine listed (the system one first), else the system disk alone.
  const disks = Array.isArray(m.disks) ? m.disks.filter((d) => isObj(d) && num(d.total) && d.total > 0 && num(d.free)) : [];
  const diskLine = (d, i) => {
    const p = d.system && num(s.disk) ? s.disk : (100 * (d.total - d.free)) / d.total;
    return v_flex()
      .id(`disk-${i}`)
      .gap(4)
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .child(xs(div().min_w(0).truncate().font_family(k.fonts.mono).text_color(strong).child(String(d.mount ?? ""))))
          .when(Boolean(d.kind), (e) => e.child(word(d.kind).flex_none()))
          .child(div().flex_1())
          .child(fig(t("stats.diskFree", { free: sizeOf(d.free, d.total), size: sizeOf(d.total) })))
          .child(h_flex().flex_none().w(34).justify_end().child(fig(pct(p), full(p).text).font_weight(k.weight.semibold))),
      )
      .child(Bar(k, p, full(p).fill, 3));
  };
  const disk = disks.length
    ? section(heading("hard-drive", t("stats.disks")), ...disks.map(diskLine))
    : section(
        heading("hard-drive", t("stats.disk"), { detail: m.diskKind ?? null, value: pct(s.disk), color: full(s.disk).text }),
        Bar(k, s.disk, full(s.disk).fill, 4),
        num(m.diskTotal) && num(m.diskFree) && m.diskTotal > 0 ? pair(t("stats.free"), sizeOf(m.diskFree, m.diskTotal)) : null,
        num(m.diskTotal) && m.diskTotal > 0 ? pair(t("stats.size"), sizeOf(m.diskTotal)) : null,
      );

  // Where the power and the temperature are read from, and the power's split.
  const split = [
    ["CPU", s.cpuW],
    ["GPU", s.gpuW],
  ]
    .filter(([, w]) => num(w))
    .map(([n, w]) => `${n} ${Math.round(w)} W`);
  // "whole system" or "chip" when macmon read the power; a CPU/GPU source is already named by the split.
  const from = SOURCES[s.wattsFrom] ? t(SOURCES[s.wattsFrom]) : split.length ? null : s.wattsFrom ?? null;
  const power = num(s.watts) ? heading("flame", t("stats.power"), { detail: [from, ...split].filter(Boolean).join(" · ") || null, value: `${Math.round(s.watts)} W` }) : null;
  const temp = num(s.temp) ? heading("thermometer", t("stats.temp"), { detail: s.tempFrom ?? null, value: `${Math.round(s.temp)}°C` }) : null;
  const vitals = power || temp ? section(power, temp) : null;

  // How old the figures are; a failed read says so first.
  const age = num(s.at) ? Math.max(0, now - s.at) : null;
  const read = age === null ? null : age < 60000 ? t("stats.readJustNow") : t("stats.readAt", { when: dur(age) });
  const foot = h_flex()
    .gap(6)
    .items_center()
    .when(failed, (e) => e.child(Icon("triangle-alert", { size: 12, color: k.state.warning })).child(word(t("stats.failed"), k.text.secondary).flex_none()))
    .when(!failed, (e) => e.child(Icon("clock", { size: 12, color: k.text.tertiary })))
    .when(Boolean(read), (e) => e.child(word(read)));

  const parts = [cpu, gpu, ram, disk, vitals, foot].filter(Boolean).flatMap((part) => [rule(), part]);
  return v_flex()
    .id("machine-card")
    .w(CARD_W)
    .p(12)
    .gap(10)
    .font_family(k.fonts.ui)
    .text_size(k.fontSize.xs)
    .line_height(`${k.lineHeight.xs}px`)
    .text_color(k.text.primary)
    .bg(k.bg.popover)
    .border_1()
    .border_color(k.line.soft)
    .rounded(k.radius.lg)
    .shadow_md()
    .role("dialog")
    .accessibility_label(t("stats.card", { machine: title }))
    .children([head, ...parts]);
}
