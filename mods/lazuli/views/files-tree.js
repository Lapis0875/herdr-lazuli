// The Files panel (`view: "files"`, DESIGN A3, B1, B2, B10): the focused pane's folder as a lazy tree (port of
// lstack-herdr's lh-files.js (removed; git history ee5201a) tree, after Herdr's shipped `files` mod, Apache-2.0):
// folders load when opened, git
// marks (M U A D C) with a dot on folders holding changes, 500 entries a folder and 5,000 in all. A click opens the
// file in a center tab of the followed space as its preview tab; a double click opens it as a normal tab. The file
// of the focused file tab is highlighted; a file shown in the space's preview tab carries an eye.
//   Icons:   every row has a kind icon after its chevron (core/file-icons.js has the rules): a file's by its
//            well-known name or its extension, else a plain page; a folder's by what sits directly inside it (a
//            repository, a project's manifest: core/file-icons.js FOLDER_MARKERS, which files-ops.js looks for),
//            else by its well-known name (src, tests, docs, …), else open or closed. The root row's follows the
//            same rules; a project folder's icon names the project on hover.
//   Files:   new file and new folder in the header (the top level) and on a folder's row (inside it), rename and
//            delete on every row (shown while the pointer is on it). A name is typed where it will be (⏎ makes it,
//            esc cancels) and refused, with why, when empty, `.`/`..`, holding a /, or taken. A delete always stops
//            at a confirm whose default is Cancel (⏎ and esc cancel, only its own button deletes); on this Mac it
//            goes to the Trash, else it is gone for good, and for a folder the confirm counts what goes with it.
//   Move:    a row dragged (once the pointer moves DRAG_PX with the button down, so clicks and keys stay as they
//            were) onto a folder's row goes into that folder; onto a file's row, into that file's folder; onto
//            the root row or the space below the rows, to the top level. A folder that refuses it (the entry
//            itself or below it, or a name already taken there: core/paths.js moveRefusal) shows the no-drop
//            cursor and a release there does nothing, like a release on its own folder or outside the tree, or
//            esc. A closed folder held under the pointer for SPRING_MS opens. The line under the tree says where
//            a release puts it, or why not, and the entry's ghost (its kind icon and name, panels/files-ghost.js)
//            follows the pointer: a nested view of its own, given each new place as props, so the tree itself is
//            drawn again only when the drop place changes, never for a pointer move. These decisions, and
//            DRAG_PX and SPRING_MS, are core/files-drag.js's. files-ops.js moveEntry never moves over anything;
//            the folder it went into opens to show it. Not while a name field, a delete confirm or another
//            operation is open.
//   Copy:    files and folders dragged in from Finder or another app are copied, never moved, into the folder they
//            are dropped on: a folder's row into it; a file's row into the file's folder; the root row, the space
//            below the rows and the text there to the top level. Only those take a drop, none inside another, so a
//            drop copies once. What is dropped is only read: files-ops.js copyEntries copies each item whole, one
//            after another, never over a name already there (that item is refused, the others go on) and never
//            leaving a half copy under its name. While it runs the folder is tinted and the line under the tree
//            counts the copies (nothing tells where a drag from outside hovers, so nothing is tinted before the
//            drop); then the folder opens and a notice says what was not copied and why. With a name field or
//            another operation open a notice says to finish it first; under a delete confirm a drop does nothing.
//            These decisions are core/files-drop.js's.
//   Remote:  a space on another machine is listed read-only (B10): no new, rename, delete, move or copy (a drop
//            says so).
// A focus on a file tab keeps the folder in view when the file is inside it. A preview copy lists once and opens,
// changes and moves nothing.
//
// `scope: "assistant"` (the Assistant's side column, K8; `block` names its layout block): the folder is the Assistant's
// from the settings, whatever has focus, and shows once this window is known to be the Mac (on a relay device, with
// no folder set, or with the folder gone, a note says so). A click opens the file in the active space and shows the
// work view (no active space: a notice, nothing opens); a file row (not an image) has Attach, which runs
// `lazuli.assistant:attach:<path from the folder>`.
//
// Commands (palette, keys, `herdr-app do`, while the panel shows): `files:new[:<folder>]`, `files:mkdir[:<folder>]`,
// `files:rename:<path>`, `files:delete:<path>`, `files:move:<JSON [path, into]>` (a drop of `path` into the folder
// `into`, "" for the top level or a listed folder: `files:move:["src/a.txt","lib"]`; anything else, malformed JSON
// too, is ignored), `files:copy:<JSON [paths, into]>` (a drop of `paths`, every one absolute, into the folder `into`,
// as for `files:move`: `files:copy:[["/tmp/a.txt"],"lib"]`; anything else, a relative path among them too, copies
// nothing: core/files-drop.js copyArgs),
// `files:input:type:<name>`, `files:input:submit`, `files:input:cancel`, `files:confirm:delete`,
// `files:confirm:cancel`, `files:collapse`; paths from the folder.

import { div } from "gpui-kit";
import { h_flex, v_flex, InputState } from "gpui-base";
import { props, home, checking, watchFolder, focused, panes, terminals, spaces, run } from "herdr";
import { t } from "../core/i18n.js";
import { folderIcon, fileIcon, FOLDER_MARKERS } from "../core/file-icons.js";
import {
  SPRING_MS, startsDrag, placeKey, dropInto, springFolder, dropVerdict, topTint, parentOf, movedTo, moveFailure, ghostAt,
} from "../core/files-drag.js";
import { dropFolder, dropSources, dropRefusal, copyNotice, copyTint, copyArgs } from "../core/files-drop.js";
import { tokens, withAlpha } from "../ui/tokens.js";
import { ViewRoot, Text, Icon, IconButton, Spacer, trackFocus } from "../ui/kit.js";
import { context, open as openFile, registry } from "../sys/filetabs.js";
import { settings } from "../sys/store.js";
import { showCenter } from "../sys/bus.js";
import { invalidName, tilde, dirname, kindOf } from "../core/paths.js";
import {
  PER_FOLDER, TOTAL, directory, gitMarks, createFile, createFolder, renameEntry, moveEntry, copyEntries, identify, deleteEntry, folderContents,
  trashes, canOperate,
} from "./files-ops.js";
import { DeleteConfirm, FailedNotice, MoveStatus, CopyStatus, kindColor, projectLabel } from "./panels/files-parts.js";
import FilesGhost from "./panels/files-ghost.js";
import { treeRows, fieldLook } from "./panels/files-rows.js";
import { blockShown } from "./panels/common.js";
import { probeHost, hostLocal, snapshotMode } from "./apps/snapshot.js";

const REFRESH_MS = 10000;
const HOST_MS = 2000;
// The top level's two drop places (core/files-drag.js): the root row and the space below the rows.
const ROOT = Object.freeze({ kind: "root" });
const END = Object.freeze({ kind: "end" });

/** The space a click in the Assistant's tree opens in: the active one, or null. */
const activeSpace = () => (spaces() ?? []).find((s) => s.active)?.id ?? null;

/** `p` after `from` became `to`: unchanged when neither `from` nor under it; null when `to` is null (deleted). */
const moved = (p, from, to) => (p === from ? to : p.startsWith(`${from}/`) ? (to === null ? null : `${to}${p.slice(from.length)}`) : p);

/** `files:move:`'s argument, the JSON `[path, into]`; `[null, null]` (moves nothing) when it is anything else. */
function moveArgs(text) {
  try {
    const a = JSON.parse(text);
    if (Array.isArray(a) && a.length === 2 && typeof a[0] === "string" && typeof a[1] === "string") return a;
  } catch {
    // Malformed: ignored.
  }
  return [null, null];
}

export default class FilesTree {
  constructor(name) {
    this.name = name;
  }

  init(_props, cx) {
    this.p = props() ?? {};
    this.preview = this.p.preview === true;
    this.scoped = this.p.scope === "assistant";
    this.block = typeof this.p.block === "string" ? this.p.block : "files";
    this.gate = null; // the scoped tree's note instead of a folder: "relay" | "checking" | "none", else null
    this.saved = new Map(); // folder key → open folders, for when the focus comes back
    this.context = null; // {key, cwd, on, space}
    this.entries = new Map();
    this.folders = new Set();
    this.pending = new Set();
    this.marks = {};
    this.branch = null;
    this.error = null;
    this.limited = false;
    this.loading = false;
    this.stale = false;
    this.selected = null; // the focused file tab's file (absolute)
    this.space = null;
    this.edit = null; // {kind: "new" | "rename", dir, folder, path, name, error, busy, look}
    this.ask = null; // {path, abs, on, trash, dir, contents, busy}
    this.pressed = null; // a left press on a row that may become a drag: {path, x, y}
    this.drag = null; // {path, hover, into}: the dragged entry, the drop place under the pointer and its folder
    this.dragged = false; // the press became a drag: its row's click must not open or toggle it
    this.springTask = null;
    this.moving = null; // {path, into} while a move runs
    this.copying = null; // {into, total, done} while a drop's copy runs
    // The dragged entry's ghost: its own retained view, moved by props (panels/files-ghost.js); its last props.
    this.ghost = this.preview ? null : cx.new(FilesGhost, { shown: false });
    this.ghostProps = null;
    this.failed = null;
    this.hover = null;
    this.trashCheck = null;
    this.handle = cx.focus_handle();
    this.input = InputState.new({ placeholder: t("files.field.placeholder") });
    this.inputFocus = trackFocus(this.input);
    this.input.on("submit", (_e, cx) => this.submit(cx));
    this.input.on("change", (_e, cx) => {
      const e = this.edit;
      if (!e) return;
      // The field's icon follows the name as it is typed: redraw when it changes (or a refusal goes).
      const look = fieldLook(this);
      if (!e.error && e.look === `${look.icon} ${look.tone}`) return;
      e.error = null;
      cx.notify();
    });
    this.follow();
    this.refresh(cx);
    // While the panel is hidden the folder watch keeps it current; the timer reads only what someone sees.
    if (!this.preview && !checking()) cx.timer.every(REFRESH_MS, (cx) => blockShown(this.block) && this.refresh(cx));
    // The scoped folder waits for the host check (K4 relay gate), which another Assistant copy may have started.
    if (this.scoped && !this.preview && !checking()) {
      probeHost(cx);
      cx.timer.every(HOST_MS, (cx) => {
        if (this.gate !== "checking") return;
        probeHost(cx);
        const changed = this.follow();
        if (changed) this.refresh(cx);
        if (changed || this.gate !== "checking") cx.notify();
      });
    }
  }

  close() {
    this.closed = true;
    this.watch?.cancel();
    this.input.release();
    this.ghost?.release();
  }

  focus() {
    this.handle.focus();
  }

  current(ctx) {
    return this.context === ctx;
  }

  /** The place a lazuli HTML/Markdown viewer pane belongs to (its terminal runs in ~): its file tab's folder and
   *  file, by the label `lazuli.view=<fid>` or the title `lazuli-view:<fid8>`. `{}` for any other pane, including a
   *  shell that only kept a `lazuli.view` label of a tab that is gone; null for a pane whose title says it is a
   *  viewer but whose file tab is unknown (the tree then keeps what it shows). */
  viewerPlace(f) {
    if (!f?.terminal) return {};
    const term = (terminals() ?? []).find((x) => x.address === f.terminal);
    const pane = f.pane ? (panes() ?? []).find((p) => p.pane === f.pane) : null;
    const fid = term?.labels?.["lazuli.view"] ?? null;
    const fid8 = /^lazuli-view:(\S+)/.exec(term?.title || pane?.title || "")?.[1] ?? null;
    if (!fid && !fid8) return {};
    const reg = registry();
    const key = fid && reg[fid] ? fid : Object.keys(reg).find((k) => fid8 && k.startsWith(fid8));
    const e = key ? reg[key] : null;
    if (typeof e?.file === "string") return { space: e.space ?? f.space ?? null, cwd: dirname(e.file), on: e.on ?? null, file: e.file };
    // A label alone (no viewer title) is a leftover on a terminal that runs something else now: an ordinary pane.
    return fid8 ? null : {};
  }

  /** The folder in view follows the focused pane; a file tab whose file is inside it keeps it. True on a change.
   *  The scoped tree follows the settings instead. */
  follow() {
    if (this.scoped) return this.followSetting();
    const ctx = this.context;
    const f = focused();
    // A focus on a layout block (this panel, the sidebar) names no folder: the tree stays where it is.
    if (ctx && !f?.pane && !f?.terminal) return false;
    // A lazuli viewer pane runs in ~: the tree follows its file tab instead (or stays, when that is unknown).
    const viewer = this.viewerPlace(f);
    if (viewer === null) return false;
    const at = viewer.cwd ? viewer : context();
    this.space = at.space ?? this.space;
    this.selected = at.file ?? null;
    if (at.file && ctx && (ctx.on ?? null) === (at.on ?? null) && at.file.startsWith(`${ctx.cwd === "/" ? "" : ctx.cwd}/`)) return false;
    return this.place(at.cwd, at.on ?? null);
  }

  /** The scoped tree: the Assistant's folder once this window is known to be the Mac, and the active space (its
   *  preview tab's eye, where a click opens). True on a change. */
  followSetting() {
    const folder = settings().assistant?.folder ?? null;
    const host = this.preview ? null : snapshotMode() ? "relay" : hostLocal() ? null : "checking";
    this.gate = host ?? (folder ? null : "none");
    this.space = activeSpace();
    this.selected = null;
    return this.place(this.gate ? null : folder, null);
  }

  /** Shows folder `cwd` on machine `on` (null: this computer), with the folders that were open there before. True on
   *  a change. */
  place(cwd, on) {
    const ctx = this.context;
    const key = JSON.stringify({ cwd, on });
    if (key === ctx?.key) return false;
    if (ctx) this.saved.set(ctx.key, new Set(this.folders));
    this.watch?.cancel();
    this.watch = null;
    this.context = { key, cwd, on };
    this.entries = new Map();
    this.folders = new Set(this.saved.get(key) ?? []);
    this.pending = new Set();
    this.marks = {};
    this.branch = null;
    this.error = null;
    this.limited = false;
    this.loading = false;
    this.stale = false;
    this.edit = null;
    this.ask = null;
    this.pressed = null;
    // A drag ends here too, maybe while drawing: the ghost goes with it, unmounted below (render), not given props.
    this.drag = null;
    this.ghostProps = null;
    this.springTask?.cancel();
    this.springTask = null;
    this.moving = null;
    this.copying = null;
    this.failed = null;
    return true;
  }

  watchLoop(ctx, cx) {
    if (ctx.on || this.watch || this.preview || checking()) return;
    cx.spawn(async (cx) => {
      while (this.current(ctx) && !this.closed) {
        this.watch = watchFolder(ctx.cwd);
        let changed;
        try {
          changed = await this.watch;
        } catch {
          break;
        }
        if (!changed?.length || !this.current(ctx)) break;
        this.reread(cx);
      }
      if (this.current(ctx)) this.watch = null;
    });
  }

  async loadFolder(path, ctx) {
    const listed = await directory(path ? `${ctx.cwd}/${path}` : ctx.cwd, ctx.on);
    if (!this.current(ctx) || (path && !this.folders.has(path))) return;
    const used = [...this.entries.entries()].filter(([p]) => p !== path).reduce((n, [, e]) => n + e.length, 0);
    this.entries.set(path, listed.slice(0, Math.max(0, Math.min(PER_FOLDER, TOTAL - used))).sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name)));
    if (listed.length > PER_FOLDER || used + listed.length > TOTAL) this.limited = true;
  }

  refresh(cx) {
    if (this.closed || checking()) return;
    this.follow();
    const ctx = this.context;
    if (!ctx?.cwd || this.loading) return;
    this.loading = true;
    this.limited = false;
    cx.spawn(async (cx) => {
      try {
        for (const path of ["", ...this.folders]) {
          if (!this.current(ctx)) return;
          await this.loadFolder(path, ctx);
        }
        const g = await gitMarks(ctx.cwd, ctx.on);
        if (!this.current(ctx)) return;
        this.marks = g.marks;
        this.branch = g.branch;
        this.error = null;
        this.watchLoop(ctx, cx);
      } catch (e) {
        // The scoped folder gone: the listing's `test -d` fails silently, so the error is the folder itself.
        if (this.current(ctx)) this.error = this.scoped && e?.message === ctx.cwd ? t("assistant.gate.missing.title") : String(e?.message ?? e);
      } finally {
        if (this.current(ctx)) {
          this.loading = false;
          if (this.stale) {
            this.stale = false;
            this.refresh(cx);
          }
        }
        cx.notify();
      }
    });
  }

  reread(cx) {
    if (this.loading) this.stale = true;
    else this.refresh(cx);
  }

  toggle(path, cx) {
    if (this.folders.has(path)) {
      for (const f of [...this.folders]) {
        if (f === path || f.startsWith(`${path}/`)) {
          this.folders.delete(f);
          this.entries.delete(f);
        }
      }
    } else {
      this.folders.add(path);
      if (!this.entries.has(path) && !this.pending.has(path)) {
        const ctx = this.context;
        this.pending.add(path);
        cx.spawn(async (cx) => {
          try {
            await this.loadFolder(path, ctx);
          } catch (e) {
            if (this.current(ctx)) this.error = String(e?.message ?? e);
          } finally {
            if (this.current(ctx)) this.pending.delete(path);
            cx.notify();
          }
        });
      }
    }
    cx.notify();
  }

  collapse(cx) {
    this.folders = new Set();
    for (const p of [...this.entries.keys()]) if (p) this.entries.delete(p);
    cx.notify();
  }

  /** A file row's click: its preview tab, or (a second click) a normal tab, in the followed space (B2). The scoped
   *  tree opens it in the active space and shows the work view; with no active space it says so and opens nothing. */
  openPath(path, pin) {
    const ctx = this.context;
    if (!ctx?.cwd || this.preview) return;
    if (!this.scoped) {
      openFile(`${ctx.cwd}/${path}`, { on: ctx.on, space: this.space ?? undefined, ...(pin ? { pin: true } : { preview: true }) });
      return;
    }
    const space = activeSpace();
    if (!space) {
      this.failed = t("filetab.quickopen.no-place");
      return;
    }
    if (openFile(`${ctx.cwd}/${path}`, { on: null, space, ...(pin ? { pin: true } : { preview: true }) })) showCenter("work");
  }

  /** Whether a row has Attach: a file of the scoped tree that is not an image (images are not attached). */
  attachable(entry, path) {
    return this.scoped && !this.preview && !entry.dir && kindOf(path) !== "image";
  }

  /** Attach: the file joins the Assistant composer's attachments, by its path from the folder (K7). */
  attach(path) {
    if (this.scoped && !this.preview && this.context?.cwd) run(`lazuli.assistant:attach:${path}`);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // New, rename, delete. files-ops.js runs them; this side asks first.

  ops() {
    return !this.preview && Boolean(this.context?.cwd) && canOperate(this.context.on);
  }

  busy() {
    return Boolean(this.edit?.busy || this.ask?.busy || this.moving || this.copying);
  }

  entry(path) {
    const at = path.lastIndexOf("/");
    return (this.entries.get(at < 0 ? "" : path.slice(0, at)) ?? []).find((e) => e.name === path.slice(at + 1)) ?? null;
  }

  startNew(folder, cx, dir = false) {
    if (!this.ops() || this.busy() || (folder && !this.entry(folder)?.dir)) return;
    if (folder && !this.folders.has(folder)) this.toggle(folder, cx);
    this.openField({ kind: "new", dir, folder }, "");
  }

  startRename(path, cx) {
    const listed = this.entry(path);
    if (!this.ops() || this.busy() || !listed) return;
    const name = path.split("/").pop();
    // A file's name before its extension is selected: typing replaces it and keeps the extension.
    const dot = listed.dir ? -1 : name.lastIndexOf(".");
    this.openField({ kind: "rename", dir: listed.dir, folder: path.slice(0, Math.max(0, path.lastIndexOf("/"))), path, name }, name, { start: 0, end: dot > 0 ? dot : name.length });
    cx.notify();
  }

  openField(edit, value, selected = null) {
    this.edit = { ...edit, error: null, busy: false };
    this.ask = null;
    this.failed = null;
    this.input.set_value(value);
    if (selected) this.input.set_selected_range(selected);
    this.input.focus();
  }

  type(text) {
    if (!this.edit || this.edit.busy) return;
    this.input.set_value(text);
    this.edit.error = null;
  }

  cancelEdit(cx) {
    if (!this.edit || this.edit.busy) return;
    this.edit = null;
    this.handle.focus();
    cx.notify();
  }

  /** ⏎ in the name field: a refused name stays with why; the same name closes it; a new file opens in a tab. */
  submit(cx) {
    const e = this.edit;
    if (!e || e.busy) return;
    const ctx = this.context;
    const name = this.input.value();
    if (e.kind === "rename" && name === e.name) return this.cancelEdit(cx);
    const siblings = (this.entries.get(e.folder) ?? []).map((x) => x.name).filter((n) => n !== e.name);
    const why = invalidName(name, siblings);
    if (why) {
      e.error = t(`files.name.${why}`);
      return cx.notify();
    }
    const path = e.folder ? `${e.folder}/${name}` : name;
    const abs = `${ctx.cwd}/${path}`;
    e.busy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const r = e.kind === "rename" ? await renameEntry(`${ctx.cwd}/${e.path}`, abs, ctx.on) : e.dir ? await createFolder(abs, ctx.on) : await createFile(abs, ctx.on);
      e.busy = false;
      if (r.ok && e.kind === "rename") {
        this.remember(ctx, e.path, path);
        if (e.dir && this.current(ctx)) this.retarget(e.path, path);
      }
      if (this.current(ctx)) {
        if (r.taken) e.error = t("files.name.taken");
        else if (this.edit === e) {
          this.edit = null;
          this.handle.focus();
        }
        if (r.failed) this.failed = t(e.kind === "rename" ? "files.failed.rename" : e.dir ? "files.failed.mkdir" : "files.failed.new", { why: r.failed });
        await this.loadFolder(e.folder, ctx).catch(() => {});
        this.reread(cx);
        if (r.ok && e.kind === "new" && !e.dir) this.openPath(path, true);
      }
      cx.notify();
    });
  }

  /** The delete confirm, never the deletion. What the entry is (kind, identity, a link's target), Trash or not,
   *  and a folder's contents are settled first; the delete itself only removes that same entry. `changed`: the
   *  confirm opens again because what it showed before was replaced. */
  startDelete(path, cx, changed = false) {
    const listed = this.entry(path);
    if (!this.ops() || this.busy() || !listed) return;
    const ctx = this.context;
    const abs = `${ctx.cwd}/${path}`;
    if (!this.trashCheck) this.trashCheck = trashes(ctx.on);
    cx.spawn(async (cx) => {
      const ident = await identify(abs, ctx.on);
      if (!this.current(ctx) || this.busy()) return;
      if (!ident.kind) {
        this.ask = null;
        this.failed = t("files.failed.delete", { why: ident.missing ? t("files.failed.missing") : ident.failed });
        this.reread(cx);
        return cx.notify();
      }
      const [trash, contents] = await Promise.all([this.trashCheck, ident.kind === "dir" ? folderContents(abs, ctx.on) : null]);
      if (!this.current(ctx) || this.busy()) return;
      this.edit = null;
      this.failed = null;
      // A link goes alone; `toFolder` only says what the dialog tells about it.
      this.ask = { path, abs, on: ctx.on, trash, ident, toFolder: ident.kind === "link" && listed.dir, contents, changed, busy: false };
      this.handle.focus();
      cx.notify();
    });
  }

  cancelDelete(cx) {
    if (!this.ask || this.ask.busy) return;
    this.ask = null;
    cx.notify();
  }

  confirmDelete(cx) {
    const a = this.ask;
    if (!a || a.busy) return;
    const ctx = this.context;
    a.busy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await deleteEntry(a.abs, a.on, a.trash, a.ident);
      if (this.ask === a) this.ask = null;
      const parent = a.path.slice(0, Math.max(0, a.path.lastIndexOf("/")));
      if (r.ok) {
        this.remember(ctx, a.path, null);
        if (a.ident.kind === "dir" && this.current(ctx)) this.retarget(a.path, null);
      } else if (r.changed && this.current(ctx)) {
        // Not what the confirm showed any more: nothing was deleted; ask again about what is there now.
        await this.loadFolder(parent, ctx).catch(() => {});
        if (this.entry(a.path)) this.startDelete(a.path, cx, true);
        else this.failed = t("files.failed.delete", { why: t("files.failed.missing") });
      } else if (r.stranded && this.current(ctx)) {
        // Not deleted, and its name was taken meanwhile: it waits in the holding folder; say where.
        this.failed = t("files.failed.stranded", { path: tilde(r.stranded, home()) });
      } else if (this.current(ctx)) {
        this.failed = t(a.trash ? "files.failed.trash" : "files.failed.delete", { why: r.failed ?? t("files.failed.missing") });
      }
      if (this.current(ctx)) {
        await this.loadFolder(parent, ctx).catch(() => {});
        this.reread(cx);
      }
      cx.notify();
    });
  }

  /** Other places on the same folder remember their open folders by path: a rename moves them, a delete drops them. */
  remember(ctx, from, to) {
    for (const [key, folders] of this.saved) {
      const at = JSON.parse(key);
      if (at.cwd !== ctx.cwd || (at.on ?? null) !== (ctx.on ?? null)) continue;
      this.saved.set(key, new Set([...folders].map((p) => moved(p, from, to)).filter(Boolean)));
    }
  }

  /** After a folder `from` became `to` (null: deleted), what was open in it follows. */
  retarget(from, to) {
    this.folders = new Set([...this.folders].map((p) => moved(p, from, to)).filter(Boolean));
    const entries = new Map();
    for (const [p, e] of this.entries) {
      const now = moved(p, from, to);
      if (now !== null) entries.set(now, e);
    }
    this.entries = entries;
    for (const p of [...this.pending]) if (moved(p, from, to) !== p) this.pending.delete(p);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Move by drag, and `files:move`. A press on a row only arms a drag; it starts once the pointer has moved DRAG_PX
  // with the button still down. Each drop place (a row, the root row, the space below the rows) says when the
  // pointer is over it (`over`) and when it leaves (`out`); a release anywhere in the window drops or cancels. What
  // each of those decides is core/files-drag.js's; this side keeps the state and runs the move.

  /** Whether a row can be dragged now: where rename and delete can run, and not while a name field, a confirm or
   *  another operation is open. */
  canMove() {
    return this.ops() && !this.busy() && !this.edit && !this.ask;
  }

  /** A left press on the row of `path`: arms a drag of it. */
  press(path, e) {
    this.dragged = false;
    const at = e?.position;
    this.pressed = at && this.canMove() ? { path, x: at.x, y: at.y } : null;
  }

  /** Any pointer move in the window: past DRAG_PX the armed press becomes a drag; during a drag only the ghost
   *  follows the pointer, by its own props (the tree is not drawn again for a move); a move with the button up (it
   *  was released outside the window) ends both. */
  pointer(e, cx) {
    const p = this.pressed;
    if (!p && !this.drag) return;
    if (e?.pressed_button !== "left") return this.endDrag(cx);
    if (this.drag) return this.moveGhost(e.local_position);
    if (!startsDrag(p, e.position)) return;
    this.pressed = null;
    const listed = this.entry(p.path);
    if (!this.canMove() || !listed) return;
    this.drag = { path: p.path, hover: null, into: null };
    this.dragged = true;
    this.showGhost(p.path, listed, e.local_position);
    // `hover` keeps following the pointer (files-rows.js): the drag hides the row actions, and they show again on
    // the row the pointer is on when it ends.
    // esc reaches key() from here, wherever the keys were.
    this.handle.focus();
    cx.notify();
  }

  /** The ghost of the entry at `path` (`listed`, its listing) at the pointer `point` (against the root): its row's
   *  kind icon, in the row's open state, and its name. */
  showGhost(path, listed, point) {
    const at = ghostAt(point);
    if (!this.ghost || !at) return;
    const look = listed.dir ? folderIcon(listed.name, { open: this.folders.has(path), markers: listed.markers }) : fileIcon(listed.name);
    this.ghostProps = { shown: true, icon: look.icon, tone: look.tone, name: listed.name, ...at };
    this.ghost.set_props(this.ghostProps);
  }

  /** The ghost follows the pointer `point`: new props only when it moves a whole pixel (core/files-drag.js ghostAt),
   *  which rebuild the ghost's view alone. */
  moveGhost(point) {
    const g = this.ghostProps;
    const at = g ? ghostAt(point, g) : null;
    if (!at) return;
    this.ghostProps = { ...g, ...at };
    this.ghost.set_props(this.ghostProps);
  }

  /** The pointer over drop place `place` (core/files-drag.js: `{kind: "row", path, dir, open}`, ROOT or END): the
   *  folder it takes the drag into, and a closed folder there opens after SPRING_MS. */
  over(place, cx) {
    const d = this.drag;
    const key = placeKey(place);
    if (!d || d.hover === key) return;
    d.hover = key;
    d.into = dropInto(d.path, place);
    this.springTask?.cancel();
    this.springTask = null;
    const spring = springFolder(d.path, place);
    if (spring !== null) {
      this.springTask = cx.timer.after(SPRING_MS, (cx) => {
        this.springTask = null;
        if (this.drag === d && d.hover === key && !this.folders.has(spring)) this.toggle(spring, cx);
      });
    }
    cx.notify();
  }

  /** The pointer left drop place `place`. */
  out(place, cx) {
    const d = this.drag;
    if (!d || d.hover !== placeKey(place)) return;
    d.hover = null;
    d.into = null;
    this.springTask?.cancel();
    this.springTask = null;
    cx.notify();
  }

  /** What a release would do with the drag (core/files-drag.js dropVerdict: `{into, why, droppable, refused}`), or
   *  null over no drop place. */
  dropAt() {
    const d = this.drag;
    return d ? dropVerdict(d.path, d.into, d.into === null ? null : this.namesIn(d.into)) : null;
  }

  /** The names listed in folder `path` ("" the top level), or null when it is not read. */
  namesIn(path) {
    return this.entries.get(path)?.map((e) => e.name) ?? null;
  }

  /** A left release anywhere in the window: the drag goes into the folder under the pointer when that folder takes
   *  it; anywhere else (its own folder, a refusing one, outside the tree) nothing moves. */
  release(cx) {
    const d = this.drag;
    const at = this.dropAt();
    this.endDrag(cx);
    if (d && at?.droppable) this.move(d.path, at.into, cx);
  }

  /** Ends the press or drag without moving anything (esc, a release, a context change), and hides the ghost. */
  endDrag(cx) {
    this.pressed = null;
    this.springTask?.cancel();
    this.springTask = null;
    if (!this.drag) return;
    this.drag = null;
    if (this.ghostProps) {
      this.ghostProps = null;
      this.ghost.set_props({ shown: false });
    }
    cx.notify();
  }

  /** Moves the entry at `path` into the folder `into` ("" the top level), both from the folder in view: a drop, or
   *  `files:move`. `path` must be a listed entry and `into` "" or a listed folder (as startNew asks), so `..`, a
   *  file or a path not in view moves nothing. A refused move (moveRefusal: into itself, where it already is, a name
   *  taken there) does nothing, as a drop there would. After it the folder it went into opens to show it. */
  move(path, into, cx) {
    const listed = typeof path === "string" && typeof into === "string" ? this.entry(path) : null;
    if (!listed || (into !== "" && !this.entry(into)?.dir)) return;
    if (!this.canMove() || !dropVerdict(path, into, this.namesIn(into)).droppable) return;
    const ctx = this.context;
    const from = parentOf(path);
    const to = movedTo(path, into);
    const m = { path, into };
    this.moving = m;
    this.failed = null;
    cx.notify();
    cx.spawn(async (cx) => {
      let r;
      try {
        r = await moveEntry(`${ctx.cwd}/${path}`, into ? `${ctx.cwd}/${into}` : ctx.cwd, ctx.on);
      } catch (e) {
        r = { failed: String(e?.message ?? e) };
      }
      if (this.moving === m) this.moving = null;
      if (r.ok) {
        this.remember(ctx, path, to);
        if (listed.dir && this.current(ctx)) this.retarget(path, to);
      }
      if (this.current(ctx)) {
        if (r.ok) this.reveal(into);
        else {
          const why = moveFailure(r);
          this.failed = t("files.failed.move", { why: why.key ? t(why.key) : why.text });
        }
        await this.loadFolder(from, ctx).catch(() => {});
        await this.loadFolder(into, ctx).catch(() => {});
        this.reread(cx);
      }
      cx.notify();
    });
  }

  /** Opens folder `path` and every folder above it ("" the top level: nothing to open). */
  reveal(path) {
    const parts = path ? path.split("/") : [];
    for (let i = 1; i <= parts.length; i++) this.folders.add(parts.slice(0, i).join("/"));
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Copy by a drop from outside the app (Finder, another app), and `files:copy`. The rows, the root row, the space
  // below the rows and the text there take `on_drop`, none inside another, so one drop is handled once. Nothing
  // tells where a drag from outside hovers or when it leaves, so only a running copy is tinted. What each of these
  // decides is core/files-drop.js's; files-ops.js copyEntries copies.

  /** A drop from outside on drop place `place` (core/files-drag.js, as `over` takes it): its `paths` are copied into
   *  the place's folder. */
  drop(place, e, cx) {
    this.copyInto(e?.paths, dropFolder(place), cx);
  }

  /** Copies the absolute `paths` into the folder `into` ("" the top level, else a listed folder, as startNew asks)
   *  of the folder in view, one after another: a drop, or `files:copy`. Only where a row could be moved: a remote
   *  space or Windows says it is read-only, an open name field or a running operation says to finish it first, and
   *  a delete confirm or a preview copy takes nothing. While it runs `copying` counts the items done (CopyStatus)
   *  and tints the folder; after it the folder opens when anything was copied, and a notice says what was not. A
   *  context change meanwhile lets the rest finish in the folder it started in and drops its report, as a move does. */
  copyInto(paths, into, cx) {
    const ctx = this.context;
    const no = dropRefusal({ folder: !this.preview && Boolean(ctx?.cwd), operable: canOperate(ctx?.on), free: this.canMove() });
    if (no === "none") return;
    if (no) {
      // Under a delete confirm nothing is said: the confirm has the panel.
      if (!this.ask) {
        this.failed = t(`files.copy.${no}`);
        cx.notify();
      }
      return;
    }
    const sources = dropSources(paths);
    if (typeof into !== "string" || !sources.length || (into !== "" && !this.entry(into)?.dir)) return;
    this.endDrag(cx);
    const c = { into, total: sources.length, done: 0 };
    this.copying = c;
    this.failed = null;
    cx.notify();
    cx.spawn(async (cx) => {
      let results;
      try {
        results = await copyEntries(sources, into ? `${ctx.cwd}/${into}` : ctx.cwd, ctx.on, () => {
          if (this.copying !== c) return;
          c.done += 1;
          cx.notify();
        });
      } catch (e) {
        const failed = String(e?.message ?? e);
        results = sources.map((from) => ({ from, failed }));
      }
      if (this.copying === c) this.copying = null;
      if (this.current(ctx)) {
        if (results.some((r) => r.ok)) this.reveal(into);
        const n = copyNotice(results);
        if (n) this.failed = t(n.key, { ...n.vars, why: n.why.key ? t(n.why.key) : n.why.text });
        await this.loadFolder(into, ctx).catch(() => {});
        this.reread(cx);
      }
      cx.notify();
    });
  }

  /** What tints the tree and its rows: a drag's verdict (dropAt), else the folder a drop's copy runs into
   *  (core/files-drop.js copyTint); null for neither. */
  tintAt() {
    return this.dropAt() ?? copyTint(this.copying?.into);
  }

  command(c, cx) {
    if (typeof c !== "string" || !c.startsWith("files:")) return;
    const rest = (prefix) => c.slice(prefix.length);
    if (c === "files:new") this.startNew("", cx);
    else if (c.startsWith("files:new:")) this.startNew(rest("files:new:"), cx);
    else if (c === "files:mkdir") this.startNew("", cx, true);
    else if (c.startsWith("files:mkdir:")) this.startNew(rest("files:mkdir:"), cx, true);
    else if (c.startsWith("files:rename:")) this.startRename(rest("files:rename:"), cx);
    else if (c.startsWith("files:delete:")) this.startDelete(rest("files:delete:"), cx);
    else if (c.startsWith("files:move:")) this.move(...moveArgs(rest("files:move:")), cx);
    else if (c.startsWith("files:copy:")) this.copyInto(...copyArgs(rest("files:copy:")), cx);
    else if (c.startsWith("files:input:type:")) this.type(rest("files:input:type:"));
    else if (c === "files:input:submit") this.submit(cx);
    else if (c === "files:input:cancel") this.cancelEdit(cx);
    else if (c === "files:confirm:delete") this.confirmDelete(cx);
    else if (c === "files:confirm:cancel") this.cancelDelete(cx);
    else if (c === "files:collapse") this.collapse(cx);
    cx.notify();
  }

  key(e, cx) {
    if (e.keystroke !== "escape" && e.keystroke !== "enter") return false;
    if (this.drag && e.keystroke === "escape") {
      this.endDrag(cx);
      return true;
    }
    if (this.ask) {
      // The confirm's default is Cancel: ⏎ and esc both keep the file.
      this.cancelDelete(cx);
      return true;
    }
    if (this.edit && e.keystroke === "escape") {
      this.cancelEdit(cx);
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Drawing

  render(cx) {
    if (this.follow() && !this.preview) this.refresh(cx);
    const k = tokens();
    return ViewRoot("files-root")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (this.key(e, cx)) cx.stop_propagation();
      })
      // Move by drag: a press armed on a row becomes a drag here, and a left release anywhere ends it.
      .when(this.ops(), (e) =>
        e.on_window_mouse_move((ev, cx) => this.pointer(ev, cx)).on_window_mouse_up("left", (_ev, cx) => this.release(cx)),
      )
      .child(this.head(k))
      .when(Boolean(this.context?.cwd), (e) => e.child(this.rootRow(k)))
      .when(Boolean(this.ask), (e) => e.child(DeleteConfirm(this, k)))
      .when(!this.ask && Boolean(this.failed), (e) => e.child(FailedNotice(this)))
      .child(this.tree(k))
      .when(Boolean(this.drag), (e) => e.child(MoveStatus(this, k)))
      .when(Boolean(this.copying), (e) => e.child(CopyStatus(this, k)))
      // The ghost, over everything, from the root's top left corner (its props place it from there); mounted only
      // while a drag runs, so a drag that place() ends while drawing takes it along.
      .when(Boolean(this.drag && this.ghost), (e) => e.child(div().absolute().top(0).left(0).child(this.ghost)));
  }

  head(k) {
    const ops = this.ops();
    const busy = this.busy();
    return h_flex()
      .h(40)
      .flex_none()
      .pl(12)
      .pr(6)
      .gap(2)
      .items_center()
      .border_b_1()
      .border_color(k.line.soft)
      .child(Text(t("files.title"), { size: "sm", weight: "semibold", nowrap: true }).flex_1())
      .when(ops, (e) =>
        e
          .child(IconButton("files-new", "file-plus", t("files.new"), { disabled: busy, onClick: (_e, cx) => { this.startNew("", cx); cx.notify(); } }))
          .child(IconButton("files-mkdir", "folder-plus", t("files.mkdir"), { disabled: busy, onClick: (_e, cx) => { this.startNew("", cx, true); cx.notify(); } })),
      )
      .child(IconButton("files-collapse", "chevrons-down-up", t("files.collapse"), { disabled: !this.folders.size, onClick: (_e, cx) => this.collapse(cx) }));
  }

  /** The folder in view by name ("/" for the root of the disk). */
  rootName() {
    const cwd = this.context?.cwd ?? "";
    return cwd === "/" ? "/" : cwd.split("/").pop() || cwd;
  }

  /** What sits directly inside the folder in view, as core/file-icons.js FOLDER_MARKERS: from its own listing, and a
   *  repository when git names a branch (the listing leaves `.git` out). */
  rootMarkers() {
    const names = new Set((this.entries.get("") ?? []).map((e) => e.name));
    return FOLDER_MARKERS.filter((m) => (m === ".git" ? Boolean(this.branch) : names.has(m)));
  }

  /** The folder in view: its kind icon (core/file-icons.js, open), name, a remote's read-only note and the branch.
   *  While a row is dragged it is the top level's drop place; a drop from outside on it copies to the top level. */
  rootRow(k) {
    const { cwd, on } = this.context;
    const look = folderIcon(this.rootName(), { open: true, markers: this.rootMarkers() });
    const at = this.dropAt();
    const refused = this.drag?.hover === placeKey(ROOT) && Boolean(at?.refused);
    return h_flex()
      .id("files-root-row")
      .h(34)
      .flex_none()
      .px(12)
      .gap(7)
      .items_center()
      .tooltip([tilde(cwd, home()), on, projectLabel(look)].filter(Boolean).join(" · "))
      .when(topTint(this.tintAt()), (e) => e.bg(withAlpha(k.accent, 0.16)))
      .when(Boolean(this.drag), (e) => e.on_mouse_move((_e, cx) => this.over(ROOT, cx)))
      .when(Boolean(this.drag) && refused, (e) => e.cursor_no_drop())
      .when(Boolean(this.drag) && !refused, (e) => e.cursor_grabbing())
      .on_hover((hovered, cx) => {
        if (!hovered) this.out(ROOT, cx);
      })
      .on_drop((e, cx) => this.drop(ROOT, e, cx))
      .child(Icon(look.icon, { size: k.icon.sm, color: kindColor(look.tone, k) }))
      .child(Text(this.rootName(), { size: "sm", weight: "semibold", truncate: true }).flex_shrink_1())
      .child(Spacer())
      .when(Boolean(on), (e) => e.child(Text(t("files.readOnly", { machine: on }), { size: "xs", tone: "tertiary", nowrap: true })))
      .when(Boolean(this.branch), (e) =>
        e.child(
          div()
            .flex_none()
            .max_w(160)
            .px(6)
            .py(1)
            .rounded(k.radius.sm)
            .border_1()
            .border_color(k.line.soft)
            .font_family(k.fonts.mono)
            .text_size(k.fontSize.xs)
            .text_color(k.text.secondary)
            .truncate()
            .child(this.branch),
        ),
      );
  }

  tree(k) {
    const rows = treeRows(this, k);
    const naming = this.edit?.kind === "new" && this.edit.folder === "";
    const idle = this.error ?? (this.loading ? t("files.reading") : this.context?.cwd ? t("files.empty") : this.noFolder());
    const tint = this.tintAt();
    return v_flex()
      .id("files-tree")
      .flex_1()
      .min_h(0)
      .px(6)
      .pb(6)
      .overflow_y_scrollbar()
      .role("tree")
      .accessibility_label(t("files.title"))
      // A drag bound for the top level, or a drop's copy into it, tints the whole tree, the root row most.
      .when(topTint(tint), (e) => e.bg(withAlpha(k.accent, 0.05)))
      .when(Boolean(this.drag), (e) => e.cursor_grabbing())
      .children(rows)
      // The tree's last children take a drop from outside, as the space below the rows does (never the tree itself,
      // which holds the rows: one drop is handled once).
      .when(Boolean(this.error) || (!naming && !this.entries.get("")?.length), (e) =>
        e.child(Text(idle, { size: "sm", tone: "tertiary" }).p(8).on_drop((ev, cx) => this.drop(END, ev, cx))),
      )
      .when(this.limited, (e) =>
        e.child(
          Text(t("files.limited", { folder: PER_FOLDER, total: TOTAL.toLocaleString() }), { size: "xs", tone: "tertiary" })
            .p(8)
            .on_drop((ev, cx) => this.drop(END, ev, cx)),
        ),
      )
      // Drawn in a remote space too, so a drop there says the folder is read-only.
      .when(!this.preview && Boolean(this.context?.cwd), (e) => e.child(this.dropEnd(k)));
  }

  /** The space below the rows (at least a row high): the top level's drop place while a row is dragged, and for a
   *  drop from outside. */
  dropEnd(k) {
    const at = this.dropAt();
    const refused = this.drag?.hover === placeKey(END) && Boolean(at?.refused);
    return div()
      .id("files-drop-end")
      .flex_1()
      .min_h(k.row.sm)
      .when(Boolean(this.drag), (e) => e.on_mouse_move((_e, cx) => this.over(END, cx)))
      .when(refused, (e) => e.cursor_no_drop())
      .on_hover((hovered, cx) => {
        if (!hovered) this.out(END, cx);
      })
      .on_drop((e, cx) => this.drop(END, e, cx));
  }

  /** Why no folder shows: the panel's own words, or the scoped tree's note. */
  noFolder() {
    if (!this.scoped) return t("files.noFolder");
    if (this.gate === "relay") return t("assistant.gate.relay.short");
    if (this.gate === "checking") return t("files.reading");
    return t("assistant.files.none");
  }
}
