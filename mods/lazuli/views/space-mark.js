// The color and icon picker of a space (DESIGN F5): a popup at the pointer from the space's menu ("Color and icon…"),
// or a dialog from the palette command `lazuli.space-mark`; sys/space-marks.js openPicker() opens it at PICKER's size
// with props {space, overlay}. It shows the space's mark and name, the six colors, then "No icon" and the 36 icons
// (six rows of six, their columns under the colors'). A choice applies at once through sys/space-marks.js setColor
// and setIcon, and the picker stays open, so a color and an icon can be picked in a row; Esc or a click beside it
// closes it, and it closes itself when the space is gone.
// Keys: ←/→ move, ↑/↓ move by a row (colors, then "No icon", then the icons), Tab and ⇧Tab switch between the colors
// and the icons, Home/End go to the section's ends, Enter or Space picks. The keyboard ring appears once a key is
// used. key() also takes the `lazuli.key:<keystroke>` test hook. `preview: true` only draws (the space in its props,
// else the active one).

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, props, spaces } from "herdr";
import * as marks from "../sys/space-marks.js";
import { DEFAULT_SPACE_COLOR, SPACE_COLORS, SPACE_ICONS, STRONG, markGlyph, markInk } from "../core/space-mark.js";
import { t } from "../core/i18n.js";
import { tokens } from "../ui/tokens.js";
import { Icon, Spacer, Text, ViewRoot } from "../ui/kit.js";
import { SpaceMark } from "../ui/space-mark.js";

const TRANSPARENT = "#00000000";
const COLS = 6;
const CELL = 28;
const GAP = 2;
/** The icon cursor on "No icon", the row above the icons. */
const NONE = -1;
const LAST = SPACE_ICONS.length - 1;

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

/** A small tertiary paragraph that breaks only between words: GPUI breaks Hangul between any two syllables, so each
 *  space-separated word (어절) is one run that does not wrap. */
function wordWrapped(k, text) {
  return h_flex()
    .flex_none()
    .w_full()
    .flex_wrap()
    .text_size(k.fontSize.xs)
    .line_height(`${k.lineHeight.xs}px`)
    .text_color(k.text.tertiary)
    .role("paragraph")
    .accessibility_label(text)
    .children(String(text).split(/\s+/).filter(Boolean).map((word) => div().flex_none().mr(3).whitespace_nowrap().child(word)));
}

export default class SpaceMarkPicker {
  constructor(name) {
    this.name = name;
  }

  init(p, cx) {
    this.props = props() ?? p ?? {};
    this.preview = this.props.preview === true;
    this.closed = false;
    // The keyboard ring shows only after a key (a click hides it again), as :focus-visible would.
    this.keyed = false;
    const s = this.space();
    const chosen = this.chosen(s);
    this.section = "color";
    this.colorAt = Math.max(0, chosen.color);
    this.iconAt = chosen.icon;
    this.col = chosen.icon >= 0 ? chosen.icon % COLS : this.colorAt;
    this.handle = cx.focus_handle();
    this.handle.focus();
    // A dialog takes the keyboard a moment after it opens; ask again then.
    cx.timer.after(300, () => {
      if (!this.closed) this.handle.focus();
    });
  }

  close() {
    this.closed = true;
  }

  /** Herdr gave this copy the keyboard: keep it on the picker's own handle, where its keys arrive. */
  focus(_cx) {
    this.handle?.focus();
  }

  /** The space the picker is for; a preview copy without one draws the active space (or the first). */
  space() {
    const id = props()?.space ?? this.props.space;
    const list = spaces() ?? [];
    const s = list.find((x) => x.id === id) ?? null;
    if (s || !this.preview) return s;
    return list.find((x) => x.active) ?? list[0] ?? null;
  }

  /** The chosen color's index in SPACE_COLORS (no color yet: the default the tile shows; a "#rrggbb" from Herdr's own
   *  picker: -1, none of the six) and the chosen icon's index in SPACE_ICONS (NONE without one). */
  chosen(s) {
    if (!s) return { color: -1, icon: NONE };
    const value = marks.colors()[s.id];
    const color = SPACE_COLORS.indexOf(value === undefined || value === null || value === "" ? DEFAULT_SPACE_COLOR : value);
    const glyph = marks.markOf(s).glyph;
    return { color, icon: glyph.kind === "icon" ? SPACE_ICONS.indexOf(glyph.icon) : NONE };
  }

  dismiss() {
    this.closed = true;
    const id = props()?.overlay ?? this.props.overlay;
    if (id) closeOverlay(id);
  }

  pickColor(i) {
    this.section = "color";
    this.colorAt = i;
    this.col = i;
    const s = this.space();
    if (s && !this.preview) marks.setColor(s.id, SPACE_COLORS[i]);
  }

  pickIcon(i) {
    this.section = "icon";
    this.iconAt = i;
    if (i >= 0) this.col = i % COLS;
    const s = this.space();
    if (s && !this.preview) marks.setIcon(s.id, i === NONE ? null : SPACE_ICONS[i]);
  }

  /** ←/→: the next swatch or icon; "No icon" sits before the first icon. */
  step(d) {
    if (this.section === "color") this.colorAt = this.col = clamp(this.colorAt + d, 0, COLS - 1);
    else {
      this.iconAt = clamp(this.iconAt + d, NONE, LAST);
      if (this.iconAt >= 0) this.col = this.iconAt % COLS;
    }
  }

  /** ↑/↓: a row up or down through the colors, "No icon" and the six rows of icons, keeping the column. */
  row(d) {
    if (this.section === "color") {
      if (d > 0) {
        this.section = "icon";
        this.iconAt = NONE;
      }
    } else if (this.iconAt === NONE) {
      if (d < 0) {
        this.section = "color";
        this.colorAt = this.col;
      } else this.iconAt = this.col;
    } else {
      const next = this.iconAt + d * COLS;
      if (next < 0) this.iconAt = NONE;
      else if (next <= LAST) this.iconAt = next;
    }
  }

  /** A key from the window or the `lazuli.key:` test hook: true when the picker used it. */
  key(e, _cx) {
    const m = e?.modifiers ?? {};
    if (m.platform || m.control || m.alt) return false;
    const icons = this.section === "icon";
    switch (e?.key) {
      case "escape":
        this.dismiss();
        return true;
      case "tab":
        this.section = icons ? "color" : "icon";
        break;
      case "left":
        this.step(-1);
        break;
      case "right":
        this.step(1);
        break;
      case "up":
        this.row(-1);
        break;
      case "down":
        this.row(1);
        break;
      case "home":
        if (icons) this.iconAt = NONE;
        else this.colorAt = this.col = 0;
        break;
      case "end":
        if (icons) {
          this.iconAt = LAST;
          this.col = LAST % COLS;
        } else this.colorAt = this.col = COLS - 1;
        break;
      case "enter":
      case "space":
        if (icons) this.pickIcon(this.iconAt);
        else this.pickColor(this.colorAt);
        break;
      default:
        return false;
    }
    this.keyed = true;
    return true;
  }

  /** A click picks; the keyboard stays on the picker and its ring goes away. */
  clicked(pick, cx) {
    this.keyed = false;
    pick();
    this.handle.focus();
    cx.notify();
  }

  /** The style a cell shares: rest, hover, chosen (selected fill) and the keyboard ring. */
  cell(k, id, { on, cursor, label, tooltip }) {
    return h_flex()
      .id(id)
      .flex_1()
      .h(CELL)
      .items_center()
      .justify_center()
      .rounded(k.radius.md)
      .border_1()
      .border_color(cursor && this.keyed ? k.accent : TRANSPARENT)
      .bg(on ? k.bg.selected : TRANSPARENT)
      .text_color(on ? k.text.primary : k.text.secondary)
      .cursor_pointer()
      .hover((s) => s.bg(on ? k.bg.selected : k.bg.hover).text_color(k.text.primary))
      .role("list_box_option")
      .aria_selected(on)
      .accessibility_label(label)
      .when(cursor, (e) => e.aria_active_descendant())
      .when(Boolean(tooltip), (e) => e.tooltip(tooltip));
  }

  colors(k, chosen) {
    return v_flex()
      .flex_none()
      .gap(6)
      .child(Text(t("shell.spaceMark.color"), { size: "xs", tone: "tertiary", weight: "medium" }))
      .child(
        h_flex()
          .id("sm-colors")
          .flex_none()
          .gap(GAP)
          .role("list_box")
          .accessibility_label(t("shell.spaceMark.color"))
          .children(
            SPACE_COLORS.map((token, i) => {
              const on = i === chosen;
              const name = t(`shell.spaceMark.color.${token}`);
              return this.cell(k, `sm-color-${token}`, { on, cursor: this.section === "color" && i === this.colorAt, label: name, tooltip: name })
                .set_position(i + 1, SPACE_COLORS.length)
                .on_click((_e, cx) => this.clicked(() => this.pickColor(i), cx))
                .child(
                  h_flex()
                    .flex_none()
                    .size(18)
                    .items_center()
                    .justify_center()
                    .rounded(k.radius.sm)
                    .bg(STRONG[token])
                    .when(on, (e) => e.child(Icon("check", { size: 12, color: markInk(STRONG[token]) }))),
                );
            }),
          ),
      );
  }

  icons(k, s, mark, chosen) {
    const noneOn = chosen === NONE;
    const noneCursor = this.section === "icon" && this.iconAt === NONE;
    const fallback = { ...mark, glyph: markGlyph(s?.name, null) };
    const none = h_flex()
      .id("sm-icon-none")
      .flex_none()
      .h(24)
      .pl(4)
      .pr(8)
      .gap(6)
      .items_center()
      .rounded(k.radius.md)
      .border_1()
      .border_color(noneCursor && this.keyed ? k.accent : TRANSPARENT)
      .bg(noneOn ? k.bg.selected : TRANSPARENT)
      .text_size(k.fontSize.sm)
      .line_height(`${k.lineHeight.sm}px`)
      .text_color(noneOn ? k.text.primary : k.text.secondary)
      .cursor_pointer()
      .hover((st) => st.bg(noneOn ? k.bg.selected : k.bg.hover).text_color(k.text.primary))
      .role("list_box_option")
      .aria_selected(noneOn)
      .accessibility_label(t("shell.spaceMark.noIcon"))
      .when(noneCursor, (e) => e.aria_active_descendant())
      .set_position(1, SPACE_ICONS.length + 1)
      .on_click((_e, cx) => this.clicked(() => this.pickIcon(NONE), cx))
      .child(SpaceMark(fallback, { size: 16 }))
      .child(div().flex_none().whitespace_nowrap().child(t("shell.spaceMark.noIcon")));
    const rows = [];
    for (let r = 0; r < SPACE_ICONS.length / COLS; r++) {
      rows.push(
        h_flex()
          .flex_none()
          .gap(GAP)
          .children(
            SPACE_ICONS.slice(r * COLS, (r + 1) * COLS).map((icon, c) => {
              const i = r * COLS + c;
              const on = i === chosen;
              return this.cell(k, `sm-icon-${icon}`, { on, cursor: this.section === "icon" && i === this.iconAt, label: icon })
                .set_position(i + 2, SPACE_ICONS.length + 1)
                .on_click((_e, cx) => this.clicked(() => this.pickIcon(i), cx))
                .child(on ? SpaceMark({ ...mark, glyph: { kind: "icon", icon } }, { size: 22 }) : Icon(icon, { size: 16 }));
            }),
          ),
      );
    }
    return v_flex()
      .id("sm-icons")
      .flex_none()
      .gap(6)
      .role("list_box")
      .accessibility_label(t("shell.spaceMark.icon"))
      .child(h_flex().flex_none().h(24).gap(8).items_center().child(Text(t("shell.spaceMark.icon"), { size: "xs", tone: "tertiary", weight: "medium" })).child(Spacer()).child(none))
      .child(v_flex().flex_none().gap(GAP).children(rows));
  }

  render(_cx) {
    const k = tokens();
    const s = this.space();
    const root = ViewRoot("lz-space-mark", { bg: k.bg.popover })
      .rounded(k.radius.lg)
      .border_1()
      .border_color(k.line.soft)
      .shadow_md()
      .overflow_hidden();
    if (!s) {
      // The space closed while the picker was open.
      if (!this.preview && !this.closed) this.dismiss();
      return root;
    }
    const mark = marks.markOf(s);
    const chosen = this.chosen(s);
    const title = t("shell.spaceMark.label", { name: s.name });
    return root
      .p(12)
      .gap(10)
      .role("dialog")
      .accessibility_label(title)
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (!this.key(e, cx)) return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(
        h_flex()
          .id("sm-head")
          .flex_none()
          .h(28)
          .gap(10)
          .items_center()
          .tooltip(title)
          .child(SpaceMark(mark, { size: 28 }))
          .child(div().flex_1().min_w(0).truncate().font_weight(k.weight.semibold).child(mark.label)),
      )
      .child(this.colors(k, chosen.color))
      .child(this.icons(k, s, mark, chosen.icon))
      .child(wordWrapped(k, t("shell.spaceMark.noIconHint")));
  }
}
