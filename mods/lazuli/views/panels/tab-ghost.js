// The dragged tab in the tab row (views/tabs.js): while a tab is dragged its slot is not drawn (the other tabs make
// room for it with a gap), and this view draws the tab itself, opaque and lifted (raised fill, accent ring, large
// shadow) so it reads as the one being moved, sliding along the tab line under the pointer. A retained nested view of
// its own (`cx.new` in Tabs.init), so following the pointer only hands it new props: `set_props` runs `update` and
// rebuilds only this view (gpui-kit.d.ts `Context.new`, `Entity`), never the row. Tabs mounts it, while a drag runs,
// at its root's top left corner, so `x` and `y` count from there.
// Props: `{shown, x, y, w, h, label, glyph, marks, close, tight}`: `x`/`y` from core/tab-drag.js ghostPlace, `w` the
// tab's width (core/tab-drag.js grabOf), `h` its height; `glyph` and `marks` as data (TabGlyph, TabMarks below),
// `close` when the tab shows ×, `tight` when the row draws it with its small padding. It takes no pointer hits (no
// id, no handlers), so the row under it still sees the release, and it is drawn over the row.
// It also holds the parts of a tab's face that the row draws the same way: TabGlyph, TabLabel and TabMarks.

import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { tokens } from "../../ui/tokens.js";
import { Icon, ProgramIcon, Spinner } from "../../ui/kit.js";

/** The longest a tab's label grows before it truncates, px. */
const LABEL_MAX = 170;
/** The accent ring that marks the tab being moved, px. */
const RING = 2;

/** A tab's glyph from its data: `{icon}`, a Lucide icon by name, or `{program}`, a terminal's program icon
 *  (ProgramIcon: the terminal glyph without one). */
export function TabGlyph(glyph, { size, color } = {}) {
  return typeof glyph?.icon === "string" && glyph.icon ? Icon(glyph.icon, { size, color }) : ProgramIcon(glyph?.program ?? null, { size, color });
}

/** A tab's label, cut with an ellipsis past LABEL_MAX; it takes the surrounding text style. */
export function TabLabel(label) {
  return div().min_w(0).max_w(LABEL_MAX).truncate().child(label ?? "");
}

/** A tab's marks after its label from `marks` ({dirty, zoomed, status}; null: none): the unsaved ring, the zoom mark,
 *  then working, needs-you or done. `ink`: one color for all of them (a tab on a program's background), else each
 *  its own. */
export function TabMarks(marks, k, ink = null) {
  if (!marks) return [];
  const status = marks.status;
  return [
    marks.dirty && div().flex_none().size(7).rounded(k.radius.full).border(1.5).border_color(ink ?? k.state.blocked),
    marks.zoomed && Icon("maximize-2", { size: 12, color: ink ?? k.accent }),
    status === "working" && Spinner({ size: 12, color: ink ?? undefined }),
    (status === "blocked" || status === "done") && div().flex_none().size(6).rounded(k.radius.full).bg(ink ?? k.state[status]),
  ].filter(Boolean);
}

export default class TabGhost extends View {
  init(props) {
    this.props = props ?? {};
  }

  update(props) {
    this.props = props ?? {};
  }

  render() {
    const p = this.props ?? {};
    if (!p.shown) return div();
    const k = tokens();
    const tight = p.tight === true;
    return h_flex()
      .absolute()
      .left(p.x)
      .top(p.y)
      .w(p.w)
      .h(p.h)
      // Inside the ring, so the face sits where the row draws it.
      .px((tight ? k.space.xs : k.space.lg) - RING)
      .gap(tight ? k.space.xs : k.space.md)
      .items_center()
      .overflow_hidden()
      .rounded(k.radius.lg)
      .border(RING)
      .border_color(k.accent)
      .bg(k.bg.raised)
      .shadow_lg()
      .font_family(k.fonts.ui)
      .text_size(k.fontSize.md)
      .line_height(`${k.lineHeight.md}px`)
      .font_weight(k.weight.medium)
      .text_color(k.text.primary)
      .child(TabGlyph(p.glyph, { size: 14, color: k.text.primary }))
      .child(TabLabel(p.label))
      .children(TabMarks(p.marks, k))
      // × as the tab shows it, drawn only: the ghost takes no pointer hits.
      .when(p.close === true, (e) =>
        e.child(h_flex().size(20).flex_none().items_center().justify_center().child(Icon("x", { size: 12, color: k.text.tertiary }))),
      );
  }
}
