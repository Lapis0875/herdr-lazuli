// Move by drag in the Files panel (views/files-tree.js draws it with views/panels/files-rows.js): the decisions,
// apart from the pointer events and the drawing, so they can be tested. Paths are relative to the tree's folder
// ("a/b.txt"; "" its top level), as core/paths.js moveRefusal takes them.
// Pure: no herdr imports, no clock.
//
//   press        a left press on a row arms a drag; it starts once the pointer is DRAG_PX or more from where it was
//                pressed, with the button still down (startsDrag), so a click, a double click and the keys stay
//                what they were.
//   drop places  a row, the root row, the space below the rows: `{kind: "row", path, dir, open}`, `{kind: "root"}`,
//                `{kind: "end"}` (placeKey names each, for tracking which one the pointer is on). A folder's row
//                takes the drag into that folder, a file's row into the file's folder, the root row and the space
//                below to the top level; the dragged entry's own row takes it nowhere (dropInto).
//   spring       a closed folder's row the pointer stays on for SPRING_MS opens, unless it is the dragged folder or
//                below it (springFolder).
//   verdict      what a release does there (dropVerdict): moveRefusal's why for that folder; droppable when there
//                is none, refused (the no-drop cursor; nothing moves) for inside and taken, neither for same (it is
//                already there: nothing moves, nothing is said).
//   drawing      the dragged entry and everything under it are lifted (lifted); a droppable folder is tinted, its
//                rows less (rowTint); the top level tints the tree and the root row (topTint). The entry's ghost
//                follows the pointer GHOST_OFFSET away, given a new place only when it moves a whole pixel (ghostAt).
//   result       where it went (movedTo, from parentOf), and why moveEntry refused it, as a catalog key
//                (moveFailure).

import { moveRefusal } from "./paths.js";

/** How far (px) the pointer moves from a press, the button held, before the press is a drag. */
export const DRAG_PX = 4;

/** How long (ms) the pointer stays on a closed folder's row, dragging, before the folder opens. */
export const SPRING_MS = 700;

/** How far (px) right and down of the pointer the dragged entry's ghost sits, so it is never under the hotspot. */
export const GHOST_OFFSET = Object.freeze({ x: 14, y: 10 });

/** Where the ghost goes for the pointer at `point` ({x, y}, against the tree's root): GHOST_OFFSET from it, on whole
 *  pixels. Null when `point` is missing or not finite, or when that place is `last`'s ({x, y}: it moved less than a
 *  pixel), so the ghost is given a new place only when it moves. */
export function ghostAt(point, last = null) {
  if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return null;
  const x = Math.round(point.x) + GHOST_OFFSET.x;
  const y = Math.round(point.y) + GHOST_OFFSET.y;
  return last && last.x === x && last.y === y ? null : { x, y };
}

/** Whether the pointer at `point` ({x, y}) is far enough from the press at `press` ({x, y}) to start a drag: at
 *  least `threshold` px in a straight line. False when either is missing. */
export function startsDrag(press, point, threshold = DRAG_PX) {
  if (!press || !point) return false;
  const dx = point.x - press.x;
  const dy = point.y - press.y;
  return dx * dx + dy * dy >= threshold * threshold;
}

/** A drop place's name: `row:<path>` for a row, `:root` for the root row, `:end` for the space below the rows. */
export function placeKey(place) {
  return place?.kind === "row" ? `row:${place.path}` : `:${place?.kind}`;
}

/** The folder holding `path` ("" for an entry at the top level). */
export function parentOf(path) {
  const at = path.lastIndexOf("/");
  return at < 0 ? "" : path.slice(0, at);
}

/** The folder `place` takes the drag of `dragPath` into: a folder's row that folder, a file's row its folder, the
 *  root row and the space below "" (the top level); null for the dragged entry's own row and for no place. */
export function dropInto(dragPath, place) {
  if (place?.kind === "root" || place?.kind === "end") return "";
  if (place?.kind !== "row" || place.path === dragPath) return null;
  return place.dir ? place.path : parentOf(place.path);
}

/** The folder that opens when the drag of `dragPath` stays SPRING_MS on `place`: a closed folder's row, unless it is
 *  the dragged folder or below it; else null. */
export function springFolder(dragPath, place) {
  if (place?.kind !== "row" || !place.dir || place.open) return null;
  return moveRefusal(dragPath, place.path) === "inside" ? null : place.path;
}

/** What a release does with the drag of `dragPath` where it goes into `into` (dropInto; null: no drop place): null,
 *  or `{into, why, droppable, refused}`. `why`: moveRefusal(dragPath, into, names), `names` being what `into` lists
 *  (null when it is not read); `droppable` when why is null; `refused` when why is inside or taken; same is
 *  neither. */
export function dropVerdict(dragPath, into, names = null) {
  if (into === null || into === undefined) return null;
  const why = moveRefusal(dragPath, into, names);
  return { into, why, droppable: why === null, refused: why === "inside" || why === "taken" };
}

/** Whether the row of `path` is lifted while `liftPath` (the dragged entry, or the one being moved; null: none) is:
 *  it is that entry or below it. */
export function lifted(path, liftPath) {
  return typeof liftPath === "string" && (path === liftPath || path.startsWith(`${liftPath}/`));
}

/** A row's tint under `verdict` (dropVerdict): "into" for the droppable folder's own row, "under" for the rows below
 *  it, else null; null for every row when the folder is the top level (topTint draws that). */
export function rowTint(path, verdict) {
  if (!verdict?.droppable || verdict.into === "") return null;
  return path === verdict.into ? "into" : path.startsWith(`${verdict.into}/`) ? "under" : null;
}

/** Whether `verdict` (dropVerdict) tints the top level, the tree and its root row: droppable into "". */
export function topTint(verdict) {
  return Boolean(verdict?.droppable) && verdict.into === "";
}

/** The path of the entry at `path` once moved into `into` ("" the top level), its name kept. */
export function movedTo(path, into) {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return into ? `${into}/${name}` : name;
}

/** Why views/files-ops.js moveEntry's answer `r` did not move it, for files.failed.move's {why}: `{key}`, a catalog
 *  key (taken files.name.taken, missing files.failed.missing, inside files.move.inside: a folder into itself or below
 *  it, device files.failed.device: another disk), or `{text}`, the system's own reason (`failed`); with none of
 *  these, files.failed.missing. */
export function moveFailure(r) {
  if (r?.taken) return { key: "files.name.taken" };
  if (r?.missing) return { key: "files.failed.missing" };
  if (r?.inside) return { key: "files.move.inside" };
  if (r?.device) return { key: "files.failed.device" };
  if (typeof r?.failed === "string" && r.failed !== "") return { text: r.failed };
  return { key: "files.failed.missing" };
}
