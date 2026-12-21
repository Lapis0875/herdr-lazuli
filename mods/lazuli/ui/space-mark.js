// A space's mark as a tile (DESIGN F5): a rounded square in the space's strong fill with its glyph in the tile's
// ink (the chosen icon, or the name's first letter in bold), or the name's leading emoji on a faint wash of the fill.
// The mark itself ({fill, ink, glyph, label}) comes from sys/space-marks.js markOf (core/space-mark.js has the rules).
// Drawn in the space tree, the folded rail, the palette, the picker and the gallery.
// Ported from Herdr's shipped `sheet-side` mod (`spaces.js` letterMark: 5 px corners and 10.5 px bold text on an
// 18 px tile), Herdr app 0.1.20, under the Apache License 2.0, and changed by lazuli: corners, glyph and text scale
// with the tile, a chosen icon from lazuli's catalog, and the emoji on a wash of the fill instead of the full fill.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { tokens, withAlpha } from "./tokens.js";
import { Icon } from "./kit.js";

// Herdr's proportions at 18 px: 5 px corners, 10.5 px letters.
const CORNER = 5 / 18;
const LETTER = 10.5 / 18;
const ICON = 0.68;
const EMOJI = 0.72;
const WASH = 0.18;

/** A space's tile, `size` px square. `mark` is {fill, ink, glyph} as markOf returns it; the glyph's kind picks what is
 *  drawn: `icon` (a ui/icons/ name, in the ink), `letter` (bold, in the ink) or `emoji` (on the fill at 18 %). The
 *  tile is decorative: the row or button around it carries the name. */
export function SpaceMark(mark, { size = 16 } = {}) {
  const k = tokens();
  const glyph = mark?.glyph ?? { kind: "letter", text: "?" };
  const fill = mark?.fill;
  const ink = mark?.ink ?? "#ffffff";
  const tile = h_flex()
    .flex_none()
    .size(size)
    .items_center()
    .justify_center()
    .overflow_hidden()
    .rounded(Math.max(3, Math.round(size * CORNER)));
  if (glyph.kind === "emoji") {
    const px = Math.round(size * EMOJI);
    return tile.bg(withAlpha(fill, WASH)).child(div().flex_none().text_size(px).line_height(`${size}px`).child(glyph.text));
  }
  if (glyph.kind === "icon") return tile.bg(fill).child(Icon(glyph.icon, { size: Math.max(10, Math.round(size * ICON)), color: ink }));
  return tile
    .bg(fill)
    .text_color(ink)
    .child(
      div()
        .flex_none()
        .font_family(k.fonts.ui)
        .font_weight(k.weight.bold)
        .text_size(Math.round(size * LETTER * 2) / 2)
        .line_height(`${size}px`)
        .child(String(glyph.text ?? "?")),
    );
}
