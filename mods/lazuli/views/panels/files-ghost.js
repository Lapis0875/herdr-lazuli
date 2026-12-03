// The ghost of a dragged row in the Files panel (views/files-tree.js, "Move"): the entry's kind icon and name in a
// small chip that follows the pointer. A retained nested view of its own (`cx.new` in FilesTree.init), so following
// the pointer only hands it new props: `set_props` runs `update` and rebuilds only this view (gpui-kit.d.ts
// `Context.new`, `Entity`), never the tree. FilesTree mounts it, while a drag runs, at its root's top left corner,
// so `x` and `y` count from there.
// Props: `{shown, x, y, icon, tone, name}`: `x`/`y` from core/files-drag.js ghostAt, `icon`/`tone` from
// core/file-icons.js as the entry's row has them. It takes no pointer hits (no id, no handlers), so the rows under
// it still see the pointer, and it is drawn over them.

import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { tokens } from "../../ui/tokens.js";
import { Text } from "../../ui/kit.js";
import { KindIcon } from "./files-parts.js";

// The chip's widest (px): a long name is cut with an ellipsis.
const MAX_W = 220;

export default class FilesGhost extends View {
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
    return h_flex()
      .absolute()
      .left(p.x)
      .top(p.y)
      .max_w(MAX_W)
      .h(k.row.sm)
      .pl(6)
      .pr(8)
      .gap(6)
      .items_center()
      .rounded(k.radius.md)
      .border_1()
      .border_color(k.line.soft)
      .bg(k.bg.popover)
      .shadow_sm()
      .opacity(0.92)
      .child(KindIcon({ icon: p.icon, tone: p.tone }, k))
      .child(Text(p.name ?? "", { size: "sm", truncate: true }));
  }
}
