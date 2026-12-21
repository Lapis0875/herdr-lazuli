// The Files panel's rows (views/files-tree.js): folders and files depth-first under their open folders, with the
// chevron (an empty one on a file, so names align), the kind icon (core/file-icons.js: by name, and for a folder
// by what sits directly inside it), the git mark (a dot on a folder holding changes), the eye of the space's
// preview tab, the actions shown while the pointer is on a row, and the name field where a new entry or a renamed
// one goes. While a row is dragged (files-tree.js, "Move by drag") the rows draw the drag as core/files-drag.js
// decides it: the dragged entry and what is under it lifted (dimmed), the folder a release would put it in tinted
// with what it holds, and the no-drop cursor over a folder that refuses it. Each row also takes a drop from outside
// the app (files-tree.js, "Copy"): a folder's row copies what is dropped into that folder, a file's row into the
// file's folder, and that folder is tinted the same way while the copy runs.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { spaces } from "herdr";
import { t } from "../../core/i18n.js";
import { fileIcon, folderIcon } from "../../core/file-icons.js";
import { placeKey, lifted, rowTint } from "../../core/files-drag.js";
import { withAlpha } from "../../ui/tokens.js";
import { Text, Icon, IconButton, Row, TextInput } from "../../ui/kit.js";
import { registry } from "../../sys/filetabs.js";
import { TOTAL } from "../files-ops.js";
import { markColor, KindIcon } from "./files-parts.js";

// A level's indent equals the chevron and its gap, so a child's chevron sits under its folder's icon.
const CHEVRON = 14;
const CHEVRON_GAP = 2;
const INDENT = CHEVRON + CHEVRON_GAP;
const RANK = { C: 5, D: 4, M: 3, A: 2, U: 1 };

/** The folders holding changes, by relative path, each with its strongest mark. */
function folderMarks(view) {
  const cwd = view.context.cwd;
  const out = new Map();
  for (const [abs, mark] of Object.entries(view.marks)) {
    if (!abs.startsWith(`${cwd}/`)) continue;
    const parts = abs.slice(cwd.length + 1).split("/");
    for (let i = 1; i < parts.length; i++) {
      const p = parts.slice(0, i).join("/");
      if ((RANK[mark] ?? 0) > (RANK[out.get(p)] ?? 0)) out.set(p, mark);
    }
  }
  return out;
}

/** Files shown in the followed space's preview tab. */
function previewFiles(view) {
  // The registry keeps a closed tab's entry for two pruning ticks: only tabs still in spaces() count.
  const tabs = new Set((spaces() ?? []).flatMap((s) => (s.tabs ?? []).map((t) => t.id)));
  const out = new Set();
  for (const e of Object.values(registry())) {
    if (e?.preview === true && e.tab && tabs.has(e.tab) && e.space === view.space && (e.on ?? null) === (view.context?.on ?? null)) out.add(e.file);
  }
  return out;
}

/** The name field's kind icon, for the name typed so far: what the entry would look like with it (a renamed
 *  folder keeps its open state and what is inside it). */
export function fieldLook(view) {
  const e = view.edit;
  const name = view.input.value();
  if (!e.dir) return fileIcon(name);
  const renamed = e.kind === "rename" ? view.entry(e.path) : null;
  return folderIcon(name, { open: Boolean(renamed) && view.folders.has(e.path), markers: renamed?.markers ?? [] });
}

/** The name field: a new entry's first row in its folder, or a renamed one's own row; why a name was refused below.
 *  Its icon follows the name as it is typed (`look` lets files-tree.js redraw only when the icon changes). */
function fieldRow(view, k, depth) {
  const e = view.edit;
  const look = fieldLook(view);
  e.look = `${look.icon} ${look.tone}`;
  const verb = t(e.kind === "rename" ? "files.field.rename" : e.dir ? "files.field.mkdir" : "files.field.create");
  const hint = e.error ?? (e.busy ? t("files.field.busy") : t("files.field.hint", { verb }));
  return v_flex()
    .id("files-field")
    .flex_none()
    .py(3)
    .pl(8 + depth * INDENT + CHEVRON + CHEVRON_GAP)
    .pr(4)
    .gap(3)
    .child(
      h_flex()
        .gap(4)
        .items_center()
        .child(KindIcon(look, k))
        .child(TextInput(view.input, { id: "files-name", focused: view.inputFocus.focused, invalid: Boolean(e.error), a11y: verb }).flex_1())
        .child(IconButton("files-field-ok", "check", verb, { disabled: e.busy, onClick: (_e, cx) => view.submit(cx) }))
        .child(IconButton("files-field-cancel", "x", t("common.cancel"), { disabled: e.busy, onClick: (_e, cx) => view.cancelEdit(cx) })),
    )
    .child(
      h_flex()
        .pl(k.icon.sm + 4)
        .gap(4)
        .items_center()
        .when(Boolean(e.error), (x) => x.role("alert").child(Icon("circle-x", { size: 12, color: k.state.error })))
        .child(Text(hint, { size: "xs", tone: e.error ? "error" : "tertiary" })),
    );
}

/** A row's actions, each stopping its click there: Attach on a file of the Assistant's tree, new file and folder on a
 *  folder, then rename and delete. */
function rowActions(view, entry, path) {
  const act = (id, icon, label, fn) =>
    IconButton(id, icon, label, {
      iconSize: 13,
      onClick: (_e, cx) => {
        cx.stop_propagation();
        fn(cx);
        cx.notify();
      },
    }).size(20);
  return [
    ...(view.attachable(entry, path) ? [act(`files-attach-${path}`, "paperclip", t("assistant.files.attach"), () => view.attach(path))] : []),
    ...(entry.dir
      ? [act(`files-new-${path}`, "file-plus", t("files.newIn"), (cx) => view.startNew(path, cx)), act(`files-mkdir-${path}`, "folder-plus", t("files.mkdirIn"), (cx) => view.startNew(path, cx, true))]
      : []),
    act(`files-rename-${path}`, "pencil", t("files.rename"), (cx) => view.startRename(path, cx)),
    act(`files-delete-${path}`, "trash-2", t(entry.dir ? "files.deleteFolder" : "files.delete"), (cx) => view.startDelete(path, cx)),
  ];
}

function rows(view, k, prefix, depth, out, ctx) {
  if (out.length >= TOTAL || depth > 40) return out;
  const edit = view.edit;
  if (edit?.kind === "new" && edit.folder === prefix) out.push(fieldRow(view, k, depth));
  for (const entry of view.entries.get(prefix) ?? []) {
    if (out.length >= TOTAL) break;
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    const abs = `${view.context.cwd}/${path}`;
    if (edit?.kind === "rename" && edit.path === path) {
      out.push(fieldRow(view, k, depth));
      // A folder being renamed keeps what is open under it in view.
      if (entry.dir && view.folders.has(path)) rows(view, k, path, depth + 1, out, ctx);
      continue;
    }
    const open = view.folders.has(path);
    const markOf = entry.dir ? ctx.folderMarks.get(path) ?? null : view.marks[abs] ?? null;
    const id = `files-row-${path}`;
    // This row as a drop place (core/files-drag.js): a folder's takes the drag in, a file's into its folder.
    const place = { kind: "row", path, dir: entry.dir, open };
    const asked = view.ask?.path === path;
    const selected = !entry.dir && view.selected === abs;
    const drag = ctx.drag;
    const tint = rowTint(path, ctx.tint);
    const refused = Boolean(drag) && drag.hover === placeKey(place) && Boolean(ctx.verdict?.refused);
    const trailing = [
      ...(!entry.dir && ctx.previews.has(abs) ? [div().id(`${id}-preview`).flex_none().tooltip(t("files.previewTab")).child(Icon("eye", { size: 13, color: k.text.tertiary }))] : []),
      ...(ctx.ops && (asked || view.hover === id) ? rowActions(view, entry, path) : []),
      ...(markOf
        ? [div().id(`${id}-mark`).w(12).flex_none().text_center().font_family(k.fonts.mono).text_size(k.fontSize.xs).text_color(markColor(markOf, k)).tooltip(t(`files.mark.${markOf}`)).child(entry.dir ? "•" : markOf)]
        : []),
    ];
    const chevron = h_flex()
      .w(CHEVRON)
      .h(CHEVRON)
      .flex_none()
      .items_center()
      .justify_center()
      .text_color(k.text.tertiary)
      .when(entry.dir, (e) => e.child(Icon(open ? "chevron-down" : "chevron-right", { size: 12 })));
    const look = entry.dir ? folderIcon(entry.name, { open, markers: entry.markers }) : fileIcon(entry.name);
    out.push(
      Row(id, {
        label: entry.name,
        leading: h_flex().flex_none().gap(CHEVRON_GAP).items_center().child(chevron).child(KindIcon(look, k, `${id}-kind`)),
        size: "sm",
        tone: "primary",
        indent: depth * INDENT,
        selected,
        trailing,
        tooltip: asked || entry.name.length < 32 ? undefined : entry.name,
      })
        .gap(5)
        .role("tree_item")
        .aria_level(depth + 1)
        .tab_index(0)
        .focus((s) => s.bg(k.bg.hover))
        // Row's click and hover are drawn here, not by Row: a drag turns the hover fill off (the drop tint must show
        // under the pointer), and a press that became a drag never also opens or toggles its row.
        .on_click((e, cx) => {
          if (view.dragged) {
            view.dragged = false;
            return;
          }
          if (entry.dir) view.toggle(path, cx);
          else view.openPath(path, (e?.click_count ?? 1) >= 2);
          cx.notify();
        })
        .on_mouse_down("left", (e) => view.press(path, e))
        // A drop from outside the app: copied into this row's folder (files-tree.js drop).
        .on_drop((e, cx) => view.drop(place, e, cx))
        .when(!drag, (e) => e.cursor_pointer().hover((s) => s.bg(selected ? k.bg.selected : k.bg.hover).text_color(k.text.primary)))
        .when(Boolean(drag) && refused, (e) => e.cursor_no_drop())
        .when(Boolean(drag) && !refused, (e) => e.cursor_grabbing())
        // Over a folder the drag goes into it, over a file into the file's folder; a closed folder held under
        // the pointer opens (core/files-drag.js SPRING_MS).
        .when(Boolean(drag), (e) =>
          e.on_mouse_move((_e, cx) => {
            view.hover = id;
            view.over(place, cx);
          }),
        )
        .on_key_down((e, cx) => {
          if (e.keystroke !== "enter" && e.keystroke !== "space" && e.keystroke !== "cmd-enter") return;
          cx.stop_propagation();
          if (entry.dir) view.toggle(path, cx);
          else view.openPath(path, e.keystroke === "cmd-enter");
          cx.notify();
        })
        .when(asked, (e) => e.bg(withAlpha(k.state.error, 0.12)))
        .when(tint === "into", (e) => e.bg(withAlpha(k.accent, 0.16)))
        .when(tint === "under", (e) => e.bg(withAlpha(k.accent, 0.07)))
        .when(lifted(path, ctx.lift), (e) => e.opacity(0.45))
        // `hover` follows the pointer during a drag too, without a redraw: the drag hides the actions, and they show
        // at once on the row the pointer is on when it ends (endDrag redraws).
        .on_hover((hovered, cx) => {
          if (!hovered) view.out(place, cx);
          const next = hovered ? id : view.hover === id ? null : view.hover;
          if (next === view.hover) return;
          view.hover = next;
          if (!view.drag) cx.notify();
        }),
    );
    if (entry.dir && open) rows(view, k, path, depth + 1, out, ctx);
  }
  return out;
}

/** Every drawn row of the folder in view (at most TOTAL), depth-first. While a row is dragged (or its move runs)
 *  it and what is under it are lifted; the folder a release would put it in, or a drop's copy goes into while it
 *  runs, is tinted (`into`) with its rows (`under`); the top level tints the tree itself (files-tree.js). */
export function treeRows(view, k) {
  if (!view.context?.cwd) return [];
  const drag = view.drag;
  const ctx = {
    folderMarks: folderMarks(view),
    previews: previewFiles(view),
    ops: view.ops() && !view.busy() && !drag,
    drag,
    verdict: view.dropAt(),
    tint: view.tintAt(),
    lift: drag?.path ?? view.moving?.path ?? null,
  };
  return rows(view, k, "", 0, [], ctx);
}
