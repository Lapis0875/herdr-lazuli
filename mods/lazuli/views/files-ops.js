// The Files panel's reads and file operations (port of
// lstack-herdr's lh-files-ops.js (removed; git history ee5201a) and the tree reads of
// lh-files.js, after Herdr's shipped `files` mod, Apache-2.0). Herdr has no call for these, so each runs as a
// program through exec, here or on the space's machine (`on`), every path passed as an argument: no name is ever
// written into a shell string. None of them overwrites anything:
//   new file:    created under noclobber (`set -C`, O_EXCL): a name taken after the check still fails.
//   new folder:  mkdir, which fails on a name already there.
//   rename:      a file's new name is linked before the old one is unlinked (link and symlink fail on a taken
//                name); where the volume has no hard links (FAT, exFAT, some network shares) the new name is first
//                made as an empty file (noclobber, O_EXCL) and the file is renamed onto it in one rename(2). A
//                folder's new name is first made as an empty folder, then the folder is renamed onto it in one
//                rename(2) (GNU mv -T, else perl). A change of letter case alone on a case-insensitive volume renames
//                in place.
//   move:        into another folder, keeping its name, by the rename steps above (the name there is taken first:
//                the link, or the empty file or folder renamed onto), so nothing already there is ever replaced; a
//                taken name says so. A folder into itself or anything inside it is refused (compared by physical
//                path, so a link leading inside counts too), and so is anything but a link onto another file system
//                (rename(2) and link cannot cross one, and GNU mv would copy a folder instead); a link moves as a
//                link, its target text unchanged. Open file tabs follow, as after a rename.
//   copy:        a drop from outside the app: into a folder, keeping its name, never touching what was dropped. It
//                is copied whole (cp -pPR: modes and times kept, links copied as links; a link dropped itself is made
//                again with its target text) into a fresh holding folder inside that folder, then put under its name
//                by the rename steps above (a file by link, or where the volume has no hard links by an empty
//                placeholder renamed over), so nothing already there is ever replaced and no half copy ever has its
//                name. A name already taken there is refused before anything is copied; a folder into itself or
//                anything inside it is refused, as for a move. Nothing follows: no tab moves, nothing opens.
//   delete:      macOS's /usr/bin/trash (the Trash keeps it), else rm (gone for good). The confirm is bound to what
//                the entry was when it opened (lstat: kind, device and inode, a link's target), checked again
//                right before. Trash takes it from its own place (Put Back works). rm first moves it (`mv -n`) into
//                a fresh holding folder beside it, checks that what arrived there is that same entry, and only then
//                removes it; anything else goes back to its name. A folder goes with everything in it; a link (to a
//                folder too) goes alone.
// Listing also tells, for each folder, which of the FOLDER_MARKERS of core/file-icons.js sit directly inside it (a
// repository, a package manifest), so the tree can mark project folders. On macOS it never looks inside a folder the
// system guards behind a permission prompt (Desktop, Documents, Downloads, Pictures, Movies, Music and Library in the
// home folder, anything in ~/Library, the volumes in /Volumes): those are listed as folders without markers, so the
// tree raises no prompt it did not raise before.
// Remote spaces are read-only (DESIGN B10): only listing runs there.

import { randomUUID } from "crypto";
import { exec, window as appWindow } from "herdr";
import { FOLDER_MARKERS } from "../core/file-icons.js";
import { basename } from "../core/paths.js";
import { sourceName } from "../core/files-drop.js";
import * as filetabs from "../sys/filetabs.js";

/** Entries listed per folder, and in all. */
export const PER_FOLDER = 500;
export const TOTAL = 5000;

const TRASH = "/usr/bin/trash";
// The scripts' exit codes for "that name is taken", "that is gone" and "it changed since the confirm opened".
const TAKEN = 17;
const MISSING = 19;
const CHANGED = 20;
// The delete could not make its holding folder; a moved entry could not go back to its taken name.
const NO_HOLD = 22;
const STRANDED = 23;
// A move refused: a folder into itself or anything inside it; anything but a link onto another file system.
const INSIDE = 24;
const DEVICE = 25;
// Counting what a folder holds stops here: past it the confirm says "more than".
const COUNT_LIMIT = 10000;
// A whole tree can take a while to remove; exec allows at most 10 minutes.
const DELETE_TIMEOUT = 600000;
// A copy reads and writes a whole tree; exec allows at most 10 minutes.
const COPY_TIMEOUT = 600000;
const COUNT_TIMEOUT = 60000;

const CREATE = 'set -C; true > "$1" && exit 0; if [ -e "$1" ] || [ -L "$1" ]; then exit 17; fi; exit 1';
const CREATE_FOLDER = 'mkdir -- "$1" && exit 0; if [ -e "$1" ] || [ -L "$1" ]; then exit 17; fi; exit 1';
// `mklink <target> <path>` makes the link at exactly `path`, never inside a folder that is there (as `ln -s` would),
// and fails when anything is there: GNU `ln -sT`, else perl's symlink(2), which fails on any name taken.
const MKLINK = `mklink() { if ln --version >/dev/null 2>&1; then ln -sT -- "$1" "$2"; else perl -e 'symlink($ARGV[0], $ARGV[1]) or die "$!\\n"' -- "$1" "$2"; fi; }`;
// The rename steps: $1 the entry, $2 its new path, $3 "case" for a change of letter case alone. A name taken at $2 is
// TAKEN, never replaced. A folder: $2 made as an empty folder (mkdir fails on a taken name), then the folder renamed
// onto it in one rename(2), which fails onto anything but an empty folder. A link: made again at $2 (mklink), then
// the old one removed. A file: linked at $2 (link fails on a taken name), then the old name removed; where link
// fails with nothing at $2 (a volume without hard links), $2 is made as an empty file under noclobber (O_EXCL), and
// the file is renamed onto it in one rename(2) while it is still that empty regular file; a failed rename removes it
// again while it still is. (Unlike a folder's, a file's rename replaces any file: one put at $2 by someone else in the
// moment between that check and the rename would be replaced; nothing short of renameat2 or renamex_np closes it.)
const RENAME = [
  MKLINK,
  `move() { if mv --version >/dev/null 2>&1; then mv -T -- "$1" "$2"; else perl -e 'rename($ARGV[0], $ARGV[1]) or die "$!\\n"' -- "$1" "$2"; fi; }`,
  'if [ -d "$1" ] && [ ! -L "$1" ]; then',
  '  if [ "$3" = case ] && [ "$1" -ef "$2" ]; then move "$1" "$2" && exit 0; exit 1; fi',
  '  mkdir -- "$2" 2>/dev/null || { if [ -e "$2" ] || [ -L "$2" ]; then exit 17; fi; mkdir -- "$2"; exit 1; }',
  '  move "$1" "$2" && exit 0',
  '  rmdir -- "$2" 2>/dev/null; exit 1',
  "fi",
  'if [ -e "$2" ] || [ -L "$2" ]; then if [ "$3" = case ] && [ "$1" -ef "$2" ]; then exec mv -- "$1" "$2"; fi; exit 17; fi',
  'if [ -L "$1" ]; then t=$(readlink -n -- "$1" && printf x) && t=${t%x} && mklink "$t" "$2" || { if [ -e "$2" ] || [ -L "$2" ]; then exit 17; fi; exit 1; }',
  'elif ! link -- "$1" "$2" 2>/dev/null; then',
  '  if [ -e "$2" ] || [ -L "$2" ]; then exit 17; fi',
  '  ( set -C; : > "$2" ) || { if [ -e "$2" ] || [ -L "$2" ]; then exit 17; fi; exit 1; }',
  '  [ -f "$2" ] && [ ! -L "$2" ] && [ ! -s "$2" ] || exit 17',
  '  move "$1" "$2" && exit 0',
  '  if [ -f "$2" ] && [ ! -L "$2" ] && [ ! -s "$2" ]; then rm -f -- "$2"; fi; exit 1',
  "fi",
  'rm -- "$1" && exit 0; if [ "$1" -ef "$2" ]; then rm -- "$2"; fi; exit 1',
].join("\n");
// $1 the entry, $2 its new path (its name inside $4), $3 "" (never a change of case alone), $4 the folder it goes
// into. The entry or that folder gone (or not a folder) is MISSING. A real folder going into itself or anything
// inside it, by physical path (`cd -P`, `pwd -P`; an `x` after pwd's own newline keeps a name's trailing newlines),
// is INSIDE. Anything but a link going onto another file system is DEVICE: rename(2) and link cannot cross one, and
// GNU mv would quietly copy a folder instead. A device that cannot be read, or that stat gives as anything but one
// number (GNU stat -f is file-system mode), is unknown and left to the rename steps to fail on. Then the rename steps
// put it there: a file by link, or where links are unsupported by an exclusive empty placeholder renamed over in one
// step (the same pattern folders use).
const MOVE = [
  `{ [ -e "$1" ] || [ -L "$1" ]; } && [ -d "$4" ] || exit ${MISSING}`,
  'dev() { v=$(stat -c %d -- "$1" 2>/dev/null || stat -f %d -- "$1" 2>/dev/null); case "$v" in ""|*[!0-9]*) v=;; esac; printf %s "$v"; }',
  'if [ -d "$1" ] && [ ! -L "$1" ]; then',
  '  src=$(cd -P -- "$1" && pwd -P && printf x) && src=${src%?x} && dst=$(cd -P -- "$4" && pwd -P && printf x) && dst=${dst%?x} || exit 1',
  `  case "$dst/" in "\${src%/}"/*) exit ${INSIDE};; esac`,
  "fi",
  `if [ ! -L "$1" ]; then a=$(dev "$1"); b=$(dev "$4/."); [ -z "$a" ] || [ -z "$b" ] || [ "$a" = "$b" ] || exit ${DEVICE}; fi`,
  RENAME,
].join("\n");
// $1 the entry to copy, $2 the folder it goes into, $3 its name there, $4 a fresh holding folder inside $2. The entry
// or that folder gone (or not a folder) is MISSING. A real folder going into itself or anything inside it, by physical
// path (newline-safe, as in MOVE), is INSIDE. A name taken in $2 is TAKEN before anything is copied. The holding
// folder is made, then entered (`cd -P`): the shell's own folder stays that very folder even if its path is swapped
// later, and every holding step, the cleanup too, works on `./$3` from it, never on the holding folder's path. The
// entry is copied whole there: cp -pPR (POSIX for GNU and BSD cp: modes and times kept, a link never followed), or a
// link remade with its target text, byte for byte (`readlink -n` prints the target alone, no newline added; an `x`
// after it keeps the target's own trailing newlines from `$(…)`, then goes; `mklink` makes it at exactly that path).
// A locked flag (macOS uchg, which `cp -p` keeps) is cleared on the copy so it can be linked and removed, and a
// read-only folder is made writable for its rename and read-only again after it. Then the rename steps, in a subshell
// (their exits end only it; it runs in the holding folder too), put `./$3` under its name (a file by link, or where
// links are unsupported by an exclusive empty placeholder renamed over in one step), which is still TAKEN when
// something got there during the copy. On every exit what is left of `./$3` goes (a link alone, never what it points
// to: chflags and chmod only for what is not a link), then the holding folder by path with rmdir alone, so a folder
// someone put there in its place is never emptied (a timeout's kill may leave the holding folder). A copied folder
// that cannot be made read-only again stays copied: stdout then says `writable` and, on the next line, chmod's reason.
const COPY = [
  "S=$1; D=$2; N=$3; H=$4",
  `{ [ -e "$S" ] || [ -L "$S" ]; } && [ -d "$D" ] || exit ${MISSING}`,
  'if [ -d "$S" ] && [ ! -L "$S" ]; then',
  '  src=$(cd -P -- "$S" && pwd -P && printf x) && src=${src%?x} && dst=$(cd -P -- "$D" && pwd -P && printf x) && dst=${dst%?x} || exit 1',
  `  case "$dst/" in "\${src%/}"/*) exit ${INSIDE};; esac`,
  "fi",
  `if [ -e "$D/$N" ] || [ -L "$D/$N" ]; then exit ${TAKEN}; fi`,
  'mkdir -m 700 -- "$H" || exit 1',
  'cd -P -- "$H" || { rmdir -- "$H" 2>/dev/null; exit 1; }',
  'clean() { if [ ! -L "./$N" ]; then chflags -R -- nouchg "./$N" 2>/dev/null; chmod -R -- u+w "./$N" 2>/dev/null; fi; rm -rf -- "./$N" 2>/dev/null; cd / && rmdir -- "$H" 2>/dev/null; }',
  "trap clean EXIT",
  "trap 'exit 1' HUP INT TERM",
  MKLINK,
  'if [ -L "$S" ]; then t=$(readlink -n -- "$S" && printf x) && t=${t%x} && mklink "$t" "./$N"',
  'else cp -pPR -- "$S" "./$N" && { chflags -R -- nouchg "./$N" 2>/dev/null; :; }; fi || exit 1',
  'ro=; if [ -d "./$N" ] && [ ! -L "./$N" ] && [ ! -w "./$N" ]; then chmod -- u+w "./$N" || exit 1; ro=1; fi',
  '( set -- "./$N" "$D/$N" ""',
  RENAME,
  "); c=$?",
  `if [ "$c" -eq 0 ] && [ -n "$ro" ]; then if ! e=$(chmod -- u-w "$D/$N" 2>&1); then printf 'writable\\n%s' "$e"; fi; fi`,
  'exit "$c"',
].join("\n");
// `ident <path>` sets k (link | dir | file), i (device:inode, never following a link) and t (a link's target), or
// fails when the path is gone. GNU stat first (`-c`); BSD stat reads `-f` (on GNU `-f` means the file system).
const IDENT = [
  "ident() {",
  '  if [ -L "$1" ]; then k=link; t=$(readlink -- "$1") || return 1',
  '  elif [ -d "$1" ]; then k=dir; t=',
  '  elif [ -e "$1" ]; then k=file; t=',
  "  else return 1; fi",
  `  i=$(stat -c '%d:%i' -- "$1" 2>/dev/null || stat -f '%d:%i' -- "$1" 2>/dev/null) || return 1`,
  '  [ -n "$i" ]',
  "}",
].join("\n");
const IDENTIFY = `${IDENT}\nident "$1" || exit ${MISSING}; printf '%s\\0%s\\0%s' "$k" "$i" "$t"`;
// $1 path, $2 trash | rm, $3-$5 the kind, identity and link target the confirm showed, $6 a fresh holding folder
// beside it. Trash: the identity is checked again and the entry goes to the Trash from its own place, so "Put Back"
// knows where it came from (a Trash move can be undone, so the tiny window left is acceptable). rm: the entry is
// first moved (never over anything) into that private folder, keeping its name, and only what arrived there is
// checked against the confirmed identity and then removed, so a replacement made in between is never deleted. A move
// that fails reports its own error. On a mismatch or a failed removal, whatever was moved goes back to its name when
// that name is free (`mv -n`); otherwise it stays in the holding folder, whose path is printed.
const DELETE = [
  IDENT,
  'P=$1; HOW=$2; K=$3; I=$4; T=$5; HOLD=$6; MOVED="$6/${1##*/}"',
  'same() { ident "$1" && [ "$k" = "$K" ] && [ "$i" = "$I" ] && [ "$t" = "$T" ]; }',
  'here() { [ -e "$1" ] || [ -L "$1" ]; }',
  `back() { if here "$MOVED"; then here "$P" || mv -n -- "$MOVED" "$P"; if here "$MOVED"; then printf '%s' "$MOVED"; exit ${STRANDED}; fi; fi; rmdir -- "$HOLD" 2>/dev/null; }`,
  `same "$P" || exit ${CHANGED}`,
  `if [ "$HOW" = trash ]; then out=$(${TRASH} -s "$P" 2>&1) && exit 0; printf '%s\\n' "$out" >&2; exit 1; fi`,
  `mkdir -m 700 -- "$HOLD" || exit ${NO_HOLD}`,
  'if ! mv -n -- "$P" "$MOVED"; then back; exit 1; fi',
  `here "$MOVED" || { rmdir -- "$HOLD" 2>/dev/null; echo "mv: $P was not moved" >&2; exit 1; }`,
  `same "$MOVED" || { back; exit ${CHANGED}; }`,
  'case "$k" in dir) out=$(rm -rf -- "$MOVED" 2>&1);; *) out=$(rm -f -- "$MOVED" 2>&1);; esac; s=$?',
  `if [ "$s" -ne 0 ]; then printf '%s\\n' "$out" >&2; back; exit 1; fi`,
  'rmdir -- "$HOLD" 2>/dev/null; exit 0',
].join("\n");
// What a folder holds, every depth, hidden entries too. Any entry find could not read makes it "fail" (the confirm
// then says it could not count); past the limit it stops at "more".
const COUNT = [
  `[ -d "$1" ] && [ ! -L "$1" ] || exit ${MISSING}`,
  `{ find "$1" -mindepth 1 2>/dev/null; echo "status:$?"; } | awk -v max=${COUNT_LIMIT} '/^status:/ { s = substr($0, 8); next } { n++; if (n > max) { print "more"; exit } } END { if (n > max) exit; if (s != "0") print "fail"; else print n + 0 }'`,
].join("\n");
// $1 the folder, then the marker names. Each entry prints two NUL-ended fields: its kind, "d" for a folder (a link
// to one too) or "f" for anything else, a folder's followed by "/" and each marker present directly inside it, in
// the order given (`d/.git/package.json`; "/" is never part of a name); then its name. `.git` itself is left out,
// it stops past PER_FOLDER entries, and the exit says whether $1 is a folder. On macOS (by `uname` on whichever
// machine lists) a child the system guards behind a permission prompt is listed as a folder without looking inside
// it: Desktop, Documents, Downloads, Pictures, Movies, Music and Library when $1 is the home folder, every child when
// $1 is ~/Library or below it, or /Volumes. $1 and $HOME are compared by physical path (`cd -P`, `pwd -P`; a
// trailing "/" or a link to either still counts); without $HOME there is no home rule.
const LIST = [
  "d=$1; shift; n=0; guard=",
  'if [ "$(uname 2>/dev/null)" = Darwin ]; then',
  '  pd=$(cd -P -- "$d" 2>/dev/null && pwd -P); ph=',
  '  [ -n "${HOME:-}" ] && ph=$(cd -P -- "$HOME" 2>/dev/null && pwd -P)',
  '  if [ "$pd" = /Volumes ]; then guard=all',
  '  elif [ -n "$pd" ] && [ -n "$ph" ]; then',
  '    case "$pd/" in "$ph/Library/"*) guard=all;; esac',
  '    [ "$pd" = "$ph" ] && guard=home',
  "  fi",
  "fi",
  'for p in "$d"/* "$d"/.[!.]* "$d"/..?*; do',
  '  [ -e "$p" ] || [ -L "$p" ] || continue',
  '  name=${p##*/}; [ "$name" = .git ] && continue',
  '  if [ -d "$p" ]; then kind=d',
  '    case "$guard:$name" in all:*|home:Desktop|home:Documents|home:Downloads|home:Pictures|home:Movies|home:Music|home:Library) ;;',
  '    *) for m in "$@"; do if [ -e "$p/$m" ] || [ -L "$p/$m" ]; then kind="$kind/$m"; fi; done;; esac',
  "  else kind=f; fi",
  "  printf '%s\\0%s\\0' \"$kind\" \"$name\"",
  `  n=$((n+1)); [ "$n" -gt ${PER_FOLDER} ] && break`,
  "done",
  'test -d "$d"',
].join("\n");

const said = (e) => String(e?.message ?? e).replace(/^`herdr\.\w+`:\s*/, "");

/** What a failed program said, in one line: trash's NSError description, else its first line without the program. */
export function reason(r) {
  const text = String(r.stderr || r.stdout || "").trim();
  const ns = text.match(/Code=\d+ "([^"]+)"/);
  if (ns) return ns[1];
  const line = text.split("\n").map((s) => s.trim()).find(Boolean);
  return line ? line.replace(/^(lazuli-files|ln|link|rm|mv|mkdir|rmdir|readlink|cp|chmod)(: line \d+)?:\s*/, "") : `exit ${r.code}`;
}

/** {ok, stdout} | {taken} | {missing} | {changed} | {inside} | {device} | {failed: why} from one script run. */
async function run(script, args, on, timeout) {
  let r;
  try {
    r = await exec("sh", ["-c", script, "lazuli-files", ...args], timeout ? { on, timeout } : { on });
  } catch (e) {
    return { failed: said(e) };
  }
  if (r.code === 0) return { ok: true, stdout: r.stdout };
  if (r.code === TAKEN) return { taken: true };
  if (r.code === MISSING) return { missing: true };
  if (r.code === CHANGED) return { changed: true };
  if (r.code === INSIDE) return { inside: true };
  if (r.code === DEVICE) return { device: true };
  if (r.code === STRANDED) return { stranded: r.stdout.trim() };
  return { failed: reason(r) };
}

/** Creates the empty file `abs`, never over one already there. */
export const createFile = (abs, on) => run(CREATE, [abs], on);

/** Creates the empty folder `abs`, never over anything already there. */
export const createFolder = (abs, on) => run(CREATE_FOLDER, [abs], on);

/** Renames the file or folder `from` to `to` (in the same folder), never over anything already there. */
export async function renameEntry(from, to, on) {
  const a = from.split("/").pop();
  const b = to.split("/").pop();
  const r = await run(RENAME, [from, to, a !== b && a.toLowerCase() === b.toLowerCase() ? "case" : ""], on);
  if (r.ok) follow("rename", from, to, on);
  return r;
}

/** Moves the file or folder `from` into the folder `intoDir`, keeping its name, never over anything already there:
 *  `{ok, to}` (its new path), or, with nothing moved, `{taken}`, `{missing}` (it is gone, or `intoDir` is gone or no
 *  folder), `{inside}` (a folder into itself or anything inside it), `{device}` (anything but a link onto another
 *  file system), or `{failed}`. */
export async function moveEntry(from, intoDir, on) {
  const to = `${intoDir.replace(/\/+$/, "")}/${basename(from)}`;
  const r = await run(MOVE, [from, to, "", intoDir], on);
  if (!r.ok) return r;
  follow("move", from, to, on);
  return { ok: true, to };
}

/** Copies the file or folder `from` (absolute) into the folder `intoDir` (absolute), keeping its name, never over
 *  anything already there and never touching `from`: `{ok, to}` (the copy's path), `{ok, to, writable}` (copied, but
 *  a read-only folder's copy could not be made read-only again: `writable` is why), or, with nothing copied under
 *  that name, `{invalid}` (`from` has no name to copy under: not absolute, "/", ending in "." or ".."; nothing runs),
 *  `{taken}`, `{missing}` (it is gone, or `intoDir` is gone or no folder), `{inside}` (a folder into itself or
 *  anything inside it), or `{failed}` (the system's reason). */
export async function copyEntry(from, intoDir, on) {
  const src = typeof from === "string" ? from.replace(/\/+$/, "") : "";
  const name = sourceName(src);
  if (name === null) return { invalid: true };
  const dir = intoDir.replace(/\/+$/, "") || "/";
  const base = dir === "/" ? "" : dir;
  const hold = `${base}/.lazuli-copy-${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const r = await run(COPY, [src, dir, name, hold], on, COPY_TIMEOUT);
  if (!r.ok) return r;
  const to = `${base}/${name}`;
  const writable = writableWhy(r.stdout);
  return writable === null ? { ok: true, to } : { ok: true, to, writable };
}

/** Why COPY could not make a read-only folder's copy read-only again, from its `stdout` ("writable", then chmod's
 *  error): the first line of that error without the program, as reason() gives it, else that line as it is; null
 *  when stdout does not say so. */
function writableWhy(stdout) {
  if (!stdout.startsWith("writable\n")) return null;
  const line = stdout.slice("writable\n".length).split("\n").map((s) => s.trim()).find(Boolean) ?? "";
  return (line && reason({ stderr: line })) || line;
}

/** copyEntry for each of `sources` into `intoDir`, one after another in their order, going on past a failure:
 *  `[{from, ...its answer}]` in the same order. `each(item, index)` after every one, with that same item. Never
 *  throws. */
export async function copyEntries(sources, intoDir, on, each = null) {
  const out = [];
  for (const [index, from] of (Array.isArray(sources) ? sources : []).entries()) {
    let r;
    try {
      r = await copyEntry(from, intoDir, on);
    } catch (e) {
      r = { failed: said(e) };
    }
    const item = { from, ...r };
    out.push(item);
    try {
      each?.(item, index);
    } catch (e) {
      console.log(`[lazuli/files] copy report failed: ${e?.message ?? e}`);
    }
  }
  return out;
}

/** Open file tabs on the file (or anything under the folder) follow it from `from` to `to`. */
function follow(op, from, to, on) {
  try {
    const n = filetabs.renamed?.(from, to, { on: on ?? null });
    if (n) console.log(`[lazuli/files] ${op} moved ${n} file tab(s)`);
  } catch (e) {
    console.log(`[lazuli/files] tab ${op} failed: ${e?.message ?? e}`);
  }
}

/** What `abs` is now, without following a link: `{kind: "link" | "dir" | "file", id: "dev:ino", target}`, or
 *  `{missing}` / `{failed}`. */
export async function identify(abs, on) {
  const r = await run(IDENTIFY, [abs], on);
  if (!r.ok) return r;
  const [kind, id, target = ""] = r.stdout.split("\0");
  return kind && id ? { kind, id, target } : { failed: "stat" };
}

/** Deletes `abs` if it is still exactly what `ident` (from identify) says: to the Trash when `trash`, else for good.
 *  It is moved aside first into a fresh holding folder beside it, so only the confirmed entry can be removed.
 *  `{ok}`, `{changed}` (nothing deleted; put back), `{stranded: path}` (not deleted and its name was taken
 *  meanwhile, so it waits at `path`), or `{failed}`. */
export function deleteEntry(abs, on, trash, ident) {
  const dir = abs.slice(0, abs.lastIndexOf("/")) || "/";
  const hold = `${dir === "/" ? "" : dir}/.lazuli-del-${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  return run(DELETE, [abs, trash ? "trash" : "rm", ident.kind, ident.id, ident.target ?? "", hold], on, DELETE_TIMEOUT);
}

/** What deleting a folder takes along: `{count, more}`, or null when it could not be counted (an unreadable entry,
 *  a timeout, not a folder). */
export async function folderContents(abs, on) {
  const r = await run(COUNT, [abs], on, COUNT_TIMEOUT);
  if (!r.ok) return null;
  const out = r.stdout.trim();
  if (out === "more") return { count: COUNT_LIMIT, more: true };
  const n = /^\d+$/.test(out) ? Number(out) : NaN;
  return Number.isFinite(n) ? { count: n, more: false } : null;
}

/** Whether a delete goes to the Trash: only on this Mac, and only with /usr/bin/trash. */
export async function trashes(on) {
  if (on || appWindow()?.platform !== "macos") return false;
  return exec("test", ["-x", TRASH]).then((r) => r.code === 0, () => false);
}

/** Whether files can be made, renamed and deleted in a space on that machine: here only (B10), where sh is. */
export const canOperate = (on) => !on && appWindow()?.platform !== "windows";

async function windowsDirectory(path, on) {
  // PowerShell otherwise writes the console code page; links keep directory attributes even when dangling.
  const r = await exec(
    "powershell",
    ["-NoProfile", "-Command", `[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); & { param($p) @(Get-ChildItem -LiteralPath $p -Force -ErrorAction Stop | Where-Object Name -ne '.git' | Select-Object -First ${PER_FOLDER + 1} | ForEach-Object { @{ name=$_.Name; dir=($_.PSIsContainer -and (-not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -or -not $_.LinkType -or ($_.Target -and [IO.Directory]::Exists(([IO.Path]::Combine([IO.Path]::GetDirectoryName($_.FullName), $_.Target[0])))))) } }) | ConvertTo-Json -Compress } '${path.replace(/['‘’‚‛]/g, "$&$&")}'`],
    { on },
  );
  if (r.code !== 0) throw new Error(r.stderr || path);
  const out = JSON.parse(r.stdout || "[]");
  return (Array.isArray(out) ? out : [out]).map((e) => ({ ...e, markers: [] }));
}

/** A folder's entries `{name, dir, markers}` (at most PER_FOLDER + 1, `.git` left out), unsorted; `markers` are the
 *  FOLDER_MARKERS (core/file-icons.js) directly inside a folder, in that order (none for a file, nor on Windows).
 *  Throws when unreadable. */
export async function directory(path, on) {
  if (!on && appWindow()?.platform === "windows") return windowsDirectory(path, on);
  let r;
  try {
    r = await exec("sh", ["-c", LIST, "lazuli-files", path, ...FOLDER_MARKERS], { on });
  } catch (e) {
    if (on && String(e).includes("program not found")) return windowsDirectory(path, on);
    throw new Error(said(e));
  }
  if (r.code !== 0) throw new Error(r.stderr.trim() || path);
  const fields = r.stdout.split("\0");
  const out = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const [kind, ...markers] = fields[i].split("/");
    out.push({ name: fields[i + 1], dir: kind === "d", markers });
  }
  return out;
}

/** Git's marks under `cwd`, by absolute path: M modified, U untracked, A added, D deleted, C conflict; plus the
 *  branch. `{marks: {}, branch: null}` outside a repository. Writes nothing under .git (no index lock). */
export async function gitMarks(cwd, on) {
  const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null);
  if (top?.code !== 0) return { marks: {}, branch: null };
  const root = top.stdout.trim();
  const status = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.quotepath=false", "status", "--porcelain=v1", "-z", "--branch", "--no-renames", "--untracked-files=all"], { cwd, on }).catch(() => null);
  const marks = {};
  let branch = null;
  if (status?.code === 0) {
    for (const entry of status.stdout.split("\0").filter(Boolean).slice(0, TOTAL + 1)) {
      if (entry.startsWith("## ")) {
        branch = entry.slice(3).split("...")[0].replace(/^No commits yet on /, "").trim() || null;
        continue;
      }
      const xy = entry.slice(0, 2);
      const conflict = xy.includes("U") || xy === "AA" || xy === "DD";
      marks[`${root}/${entry.slice(3)}`] = conflict ? "C" : xy === "??" ? "U" : xy.includes("A") ? "A" : xy.includes("D") ? "D" : "M";
    }
  }
  return { marks, branch };
}
