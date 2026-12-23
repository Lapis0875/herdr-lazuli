// Copy by a drop from outside in the Files panel (views/files-tree.js runs it with views/files-ops.js copyEntries):
// the decisions, apart from the drop events and the drawing, so they can be tested. A drop place is
// core/files-drag.js's (a row, the root row, the space below the rows); folders are relative to the tree's folder
// ("" its top level), the dropped sources absolute paths.
// Pure: no herdr imports, no clock.
//
//   where      a folder's row takes the drop into that folder, a file's row into the file's folder, the root row and
//              the space below the rows to the top level (dropFolder, as a drag of nothing).
//   what       the dropped paths, each once, in their order (dropSources), each copied under its last part, which
//              must be a real name of an absolute path (sourceName).
//   when       a preview copy or no folder takes nothing, silently; a remote space or Windows is read-only; while a
//              name field, a delete confirm or an operation is open it is not now (dropRefusal; files-tree.js says
//              nothing over a delete confirm).
//   result     why copyEntry refused an item (copyFailure), what to say once the drop is done (copyNotice), and the
//              tint of the folder a copy goes into while it runs, drawn as a drag's droppable verdict (copyTint).
//   command    `files:copy:<JSON [paths, into]>`'s argument, read as a drop of those absolute paths (copyArgs).
// No function throws for JSON-like input: anything else gives the documented null, "none", [] or [null, null].

import { dropInto, moveFailure } from "./files-drag.js";
import { basename } from "./paths.js";

/** The folder a drop on `place` goes into: a folder's row that folder, a file's row its folder, the root row and the
 *  space below the rows "" (the top level); null for no place, and for a row without a string `path`.
 *  core/files-drag.js dropInto with nothing dragged. */
export function dropFolder(place) {
  if (place?.kind === "row" && typeof place.path !== "string") return null;
  return dropInto(null, place);
}

/** A drop's `event.paths` as the sources to copy: strings only, trailing "/" removed ("/" and "//" stay "/"), each
 *  path once (the first kept), in their order; [] for anything but an array. */
export function dropSources(paths) {
  if (!Array.isArray(paths)) return [];
  const strings = paths.filter((p) => typeof p === "string");
  return [...new Set(strings.map((p) => p.replace(/\/+$/, "") || (p ? "/" : "")))];
}

/** The name `path` is copied under: its last part; null unless `path` is absolute and that part is a name (not "",
 *  "." or ".."). */
export function sourceName(path) {
  if (typeof path !== "string" || !path.startsWith("/")) return null;
  const name = basename(path);
  return name === "" || name === "." || name === ".." ? null : name;
}

/** Why a drop is not taken, the first that applies: "none" (no `folder` in view, or a preview copy: nothing is
 *  said), "readOnly" (not `operable`: a remote space, Windows), "notNow" (not `free`: a name field, a delete confirm
 *  or an operation is open); null when it is. "none" for anything but an object. */
export function dropRefusal(o) {
  const { folder, operable, free } = o !== null && typeof o === "object" ? o : {};
  if (!folder) return "none";
  if (!operable) return "readOnly";
  if (!free) return "notNow";
  return null;
}

/** Why views/files-ops.js copyEntry's answer `r` did not copy, for files.failed.copy's {why}: `{key}`, a catalog key
 *  (invalid files.copy.invalid: no name to copy under; inside files.copy.inside: a folder into itself or below it),
 *  else core/files-drag.js moveFailure's (taken, missing, `{text}` the system's own reason; with none of these,
 *  files.failed.missing). */
export function copyFailure(r) {
  if (r?.invalid) return { key: "files.copy.invalid" };
  if (r?.inside) return { key: "files.copy.inside" };
  return moveFailure(r);
}

/** An item's name in a notice: the last part of its `from`; "/" (no last part) as it is. */
function itemName(r) {
  const from = typeof r?.from === "string" ? r.from : "";
  return basename(from) || from;
}

/** What to say once a drop's copies are done, from copyEntries' `results` (`[{from, ok | …}]`): null when every item
 *  was copied as it was (or there was none); else `{key, vars: {name, done, total, more}, why}`, `done` counting the
 *  copied items. With a failure, `name` and `why` (copyFailure) are the first failure's, in the given order, and
 *  `more` the other failures; the key: files.failed.copy for a single item, files.failed.copySome for one failure of
 *  several, files.failed.copyMore for more than one. With none, but an item copied whose read-only folder stayed
 *  writable (a string `writable`): files.copy.writable (files.copy.writableMore with more than one such item), `name`
 *  the first such item's, `why` `{text}` its `writable`, `more` the other such items. */
export function copyNotice(results) {
  if (!Array.isArray(results)) return null;
  const total = results.length;
  const failures = results.filter((r) => !r?.ok);
  const done = total - failures.length;
  if (failures.length) {
    const first = failures[0];
    const key = total === 1 ? "files.failed.copy" : failures.length === 1 ? "files.failed.copySome" : "files.failed.copyMore";
    return { key, vars: { name: itemName(first), done, total, more: failures.length - 1 }, why: copyFailure(first) };
  }
  const writable = results.filter((r) => typeof r?.writable === "string");
  if (!writable.length) return null;
  const more = writable.length - 1;
  return { key: more ? "files.copy.writableMore" : "files.copy.writable", vars: { name: itemName(writable[0]), done, total, more }, why: { text: writable[0].writable } };
}

/** The tint while a copy into the folder `into` ("" the top level) runs, as a droppable core/files-drag.js
 *  dropVerdict, so rowTint and topTint draw it: `{into, why: null, droppable: true, refused: false}`; null unless
 *  `into` is a string. */
export function copyTint(into) {
  return typeof into === "string" ? { into, why: null, droppable: true, refused: false } : null;
}

/** `files:copy:`'s argument `text`, the JSON `[paths, into]`: `[paths, into]` when `paths` is a non-empty array of
 *  absolute paths (strings starting with "/") and `into` a string (a folder from the tree's folder, "" its top
 *  level); else `[null, null]`, which copies nothing (malformed JSON, a relative path, anything but a string too). */
export function copyArgs(text) {
  if (typeof text !== "string") return [null, null];
  let a;
  try {
    a = JSON.parse(text);
  } catch {
    return [null, null];
  }
  const paths = Array.isArray(a) && a.length === 2 ? a[0] : null;
  if (!Array.isArray(paths) || !paths.length || !paths.every((p) => typeof p === "string" && p.startsWith("/")) || typeof a[1] !== "string") return [null, null];
  return [paths, a[1]];
}
