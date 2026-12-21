// Move by drag in the tab row (views/tabs.js draws it, views/panels/tab-ghost.js the dragged tab): the decisions,
// apart from the pointer events and the drawing, so they can be tested. Sizes are logical px (window px over Herdr's
// zoom); the ghost's place counts from the tab row's top left corner, the insertion rule from the start of the tab
// list's content.
// Pure: no herdr imports, no clock.
//
//   press   a left press on a tab arms a drag; it starts once the pointer is DRAG_PX or more from where it was
//           pressed, with the button still down (startsDrag, as the Files panel's), so a click, a double click and
//           the right click stay what they were. Where the press took the tab is kept (grabOf).
//   ghost   the dragged tab itself slides along the tab line with that point of it under the pointer, kept inside
//           the tab list's visible span, given a new place only when it moves a whole pixel (ghostPlace).
//   room    the other tabs make room for it: the row draws them in order with a gap at the insertion index
//           (dragOrder), which follows the ghost's center (insertionIndex), not each pixel.
//   drop    any release moves the tab to the gap's place (moveIndex); where it was, nothing moves.

export { DRAG_PX, startsDrag } from "./files-drag.js";

const num = (v) => typeof v === "number" && Number.isFinite(v);
const zoomOk = (z) => num(z) && z > 0;
const idAt = (tabs, id) => (typeof id === "string" && id ? tabs.findIndex((t) => t?.id === id) : -1);

/** Where a left press `event` (a MouseButtonEvent on the tab: `local_position` and `bounds`, window px) took the tab:
 *  `{dx, dy, w}`, the press from the tab's top left corner and the tab's width, logical px (over `zoom`). The width is
 *  `bounds.width` (the host's ElementBounds), or `bounds.size.width` when `bounds` has no `width`. Null when `zoom` is
 *  not a number above 0, a needed number is missing or not finite, or the width is not above 0. */
export function grabOf(event, zoom) {
  if (!zoomOk(zoom)) return null;
  const at = event?.local_position;
  const bounds = event?.bounds;
  const width = bounds?.width !== undefined ? bounds.width : bounds?.size?.width;
  if (!num(at?.x) || !num(at?.y) || !num(width) || width <= 0) return null;
  return { dx: at.x / zoom, dy: at.y / zoom, w: width / zoom };
}

/** Where the dragged tab goes, `{x, y}` in whole logical px from the row's top left corner, for the pointer at
 *  `point` (window px against the row: its `local_position`; only `x` is read), the press `grab` (grabOf) and `box`
 *  ({left, right}: the span the tab may cover, the tab list's visible part; `height`: the row's; `ghost`: the tab's
 *  height; logical px): the grabbed point stays under the pointer, the tab stays inside [left, right] (at `left` when
 *  the span is narrower than it), and it sits on the tab line, the row's bottom. Null when a needed number is missing
 *  or not finite, `zoom` is not a number above 0, or the place is `last`'s ({x, y}: it moved less than a pixel). */
export function ghostPlace(point, grab, box, zoom, last = null) {
  if (!zoomOk(zoom) || !num(point?.x) || !num(grab?.dx) || !num(grab?.w)) return null;
  if (!num(box?.left) || !num(box?.right) || !num(box?.height) || !num(box?.ghost)) return null;
  const x = Math.min(Math.max(box.left, box.right - grab.w), Math.max(box.left, Math.round(point.x / zoom - grab.dx)));
  const y = Math.max(0, Math.round(box.height - box.ghost));
  return last && last.x === x && last.y === y ? null : { x, y };
}

/** Where the dragged tab lands among the others, 0 to `widths.length`: the number of them whose middle is left of the
 *  dragged tab's left edge, the dragged tab being a slot `gap` wide centered on `center` (logical px from the start
 *  of the tab list's content) and `widths` the others' slot widths in order. With p_i the sum of the widths before
 *  i, the count of i with p_i + w_i / 2 < center − gap / 2; that grows with `center`, so it is also the first i for
 *  which it fails. Null when `center` or `gap` is not finite, `gap` is below 0, or `widths` is not an array of
 *  finite numbers ≥ 0. */
export function insertionIndex(center, widths, gap) {
  if (!num(center) || !num(gap) || gap < 0 || !Array.isArray(widths)) return null;
  const edge = center - gap / 2;
  let p = 0;
  let k = 0;
  for (let i = 0; i < widths.length; i++) {
    const w = widths[i];
    if (!num(w) || w < 0) return null;
    if (p + w / 2 < edge) k++;
    p += w;
  }
  return k;
}

/** The 1-based `index` for `tab.move` of the tab `fromId` dropped at insertion index `k` (insertionIndex among the
 *  others): k + 1, the place it ends at in `tabs` (the active space's tabs, objects with `id`), with `k` first kept
 *  from 0 to `tabs.length − 1` (the others' count), as dragOrder keeps the gap, so the drop goes where the gap is
 *  drawn even after another tab closed. Null when `tabs` is not an array, `fromId` is not a non-empty string that is
 *  an id in `tabs`, `k` is not an integer, or the kept `k` is where the tab already is (nothing moves). */
export function moveIndex(fromId, k, tabs) {
  if (!Array.isArray(tabs) || !Number.isInteger(k)) return null;
  const from = idAt(tabs, fromId);
  const at = Math.min(Math.max(0, k), tabs.length - 1);
  return from < 0 || from === at ? null : at + 1;
}

/** The row as drawn while the tab `fromId` is dragged: `tabs` without it, with `null` (the gap it would land in) at
 *  `k` (from 0 to the others' count). The tabs are `tabs`' own objects, in order. A copy of `tabs` when `fromId` is not
 *  a non-empty string that is an id in `tabs` or `k` is not an integer; [] when `tabs` is not an array. */
export function dragOrder(tabs, fromId, k) {
  if (!Array.isArray(tabs)) return [];
  const from = idAt(tabs, fromId);
  if (from < 0 || !Number.isInteger(k)) return tabs.slice();
  const order = [];
  for (let i = 0; i < tabs.length; i++) if (i !== from) order.push(tabs[i]);
  order.splice(Math.min(Math.max(0, k), order.length), 0, null);
  return order;
}
