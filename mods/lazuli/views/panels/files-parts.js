// Parts of the Files panel (views/files-tree.js): the delete confirm, the failed-operation notice, the colors
// of git marks (DESIGN A3; behavior of lh-files.js `askNotice`), the rows' kind icons in their colors
// (core/file-icons.js), the line that says where a dragged row goes, and the line that counts a drop's copies.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { t } from "../../core/i18n.js";
import { withAlpha } from "../../ui/tokens.js";
import { Text, Icon, Button, Banner } from "../../ui/kit.js";

// A tone's slot in the theme's terminal palette (tokens().ansi): every theme tunes these six to read on its
// own background, light or dark.
const HUES = Object.freeze({ red: 1, green: 2, yellow: 3, blue: 4, magenta: 5, cyan: 6 });

/** A kind icon's color for a core/file-icons.js tone: a palette hue, tertiary text for muted, secondary text for
 *  neutral (and for a hue the theme lacks). */
export function kindColor(tone, k) {
  if (tone === "muted") return k.text.tertiary;
  return k.ansi[HUES[tone]] ?? k.text.secondary;
}

/** What a folder's icon stands for, for its tooltip: the project kind, then "Git repository"; "" for neither. */
export function projectLabel(look) {
  return [look.project ? t(`files.project.${look.project}`) : null, look.repo ? t("files.project.git") : null].filter(Boolean).join(" · ");
}

/** A row's kind icon (decorative: the row's label names it). A project or repository folder's icon, given an
 *  `id`, tells which on hover. */
export function KindIcon(look, k, id = null) {
  const icon = Icon(look.icon, { size: k.icon.sm, color: kindColor(look.tone, k) });
  const label = id ? projectLabel(look) : "";
  return label ? div().id(id).flex_none().tooltip(label).child(icon) : icon;
}

/** A git mark's color: M working, U and A done (new), D and C error. */
export function markColor(mark, k) {
  if (mark === "M") return k.state.working;
  if (mark === "U" || mark === "A") return k.state.done;
  if (mark === "D" || mark === "C") return k.state.error;
  return k.text.tertiary;
}

const count = (n) => n.toLocaleString();

/** The delete confirm: what goes (a file, a folder with what it holds, a link alone, as the entry was when the
 *  confirm opened), where (the Trash, or gone for good), and two buttons: Cancel (also ⏎ and esc) and the delete
 *  itself, which removes only that same entry. */
export function DeleteConfirm(view, k) {
  const a = view.ask;
  const c = a.contents;
  const kind = a.ident.kind;
  const what = kind === "dir" ? "folder" : kind === "link" ? "link" : "file";
  const where = a.trash ? "trash" : "delete";
  const inside = kind === "link"
    ? (a.toFolder ? t("files.confirm.link") : null)
    : kind !== "dir"
      ? null
      : !c
        ? t(`files.confirm.uncounted.${where}`)
        : c.more
          ? t(`files.confirm.more.${where}`, { count: count(c.count) })
          : c.count
            ? t(`files.confirm.count.${where}`, { count: count(c.count) })
            : t("files.confirm.emptyFolder");
  const heavy = kind === "dir" && (!c || c.count > 0 || c.more);
  const danger = Button("files-ask-delete", a.busy ? t("files.confirm.busy") : t(`files.confirm.go.${where}`), {
    size: "sm",
    icon: "trash-2",
    disabled: a.busy,
    tooltip: t(`files.confirm.go.${where}`),
    onClick: (_e, cx) => view.confirmDelete(cx),
  });
  return div().flex_none().px(8).pb(8).child(
    v_flex()
      .id("files-ask")
      .gap(8)
      .p(12)
      .rounded(k.radius.md)
      .border_1()
      .border_color(withAlpha(k.state.error, 0.45))
      .bg(withAlpha(k.state.error, 0.08))
      .role("alert_dialog")
      .accessibility_label(t(`files.confirm.title.${where}.${what}`))
      .child(h_flex().gap(8).items_center().child(Icon("triangle-alert", { size: 15, color: k.state.error })).child(Text(t(`files.confirm.title.${where}.${what}`), { weight: "semibold" })))
      .when(Boolean(a.changed), (e) => e.child(Text(t("files.confirm.changed"), { size: "sm", tone: "warning", weight: "medium" })))
      .child(Text(kind === "dir" ? `${a.path}/` : a.path, { size: "sm", mono: true }))
      .when(Boolean(inside), (e) => e.child(Text(inside, { size: "sm", tone: heavy ? "error" : "secondary" })))
      .child(Text(t(a.trash ? "files.confirm.restorable" : a.on ? "files.confirm.remote" : "files.confirm.final", { machine: a.on ?? "" }), { size: "sm", tone: "secondary" }))
      .child(
        h_flex()
          .gap(8)
          .justify_end()
          .child(Button("files-ask-cancel", t("common.cancel"), { size: "sm", kbd: "esc", disabled: a.busy, tooltip: t("files.confirm.keep"), onClick: (_e, cx) => view.cancelDelete(cx) }))
          .child(a.busy ? danger : danger.text_color(k.state.error).border_color(withAlpha(k.state.error, 0.55))),
      ),
  );
}

/** Why the last operation failed, dismissable. */
export function FailedNotice(view) {
  return div().flex_none().px(8).pb(8).child(
    Banner({
      id: "files-failed",
      tone: "error",
      title: view.failed,
      onDismiss: (_e, cx) => {
        view.failed = null;
        cx.notify();
      },
      dismissLabel: t("common.close"),
    }),
  );
}

/** While a row is dragged, under the tree: where a release would put it (accent), why the folder under the pointer
 *  refuses it (warning: a folder into itself, or the name taken there), or, over no folder (or its own, or the one
 *  already holding it), what to do; and that esc cancels. `view.dropAt()` is core/files-drag.js dropVerdict's. */
export function MoveStatus(view, k) {
  const path = view.drag.path;
  const name = path.slice(path.lastIndexOf("/") + 1);
  const at = view.dropAt();
  const refused = Boolean(at?.refused);
  const go = Boolean(at?.droppable);
  const folder = at ? at.into || view.rootName() : "";
  const text = refused ? t(`files.move.${at.why}`, { name, folder }) : go ? t("files.move.into", { name, folder }) : t("files.move.hint", { name });
  return h_flex()
    .id("files-move")
    .flex_none()
    .min_h(32)
    .px(12)
    .py(6)
    .gap(8)
    .items_center()
    .border_t_1()
    .border_color(k.line.soft)
    .role("status")
    .accessibility_label(text)
    .child(Icon(refused ? "circle-x" : "folder-input", { size: k.icon.sm, color: refused ? k.state.warning : go ? k.accent : k.text.tertiary }))
    .child(Text(text, { size: "xs", tone: refused ? "warning" : go ? "primary" : "secondary", truncate: true }).flex_1())
    .child(Text(t("files.move.cancel"), { size: "xs", tone: "tertiary", nowrap: true }));
}

/** While a drop from outside is copied, under the tree, in MoveStatus's frame: the folder it goes into and how many
 *  of the dropped items are done. `view.copying` is files-tree.js's `{into, total, done}`. */
export function CopyStatus(view, k) {
  const c = view.copying;
  const text = t("files.copy.busy", { folder: c.into || view.rootName(), done: c.done, total: c.total });
  return h_flex()
    .id("files-copy")
    .flex_none()
    .min_h(32)
    .px(12)
    .py(6)
    .gap(8)
    .items_center()
    .border_t_1()
    .border_color(k.line.soft)
    .role("status")
    .accessibility_label(text)
    .child(Icon("copy", { size: k.icon.sm, color: k.accent }))
    .child(Text(text, { size: "xs", tone: "primary", truncate: true }).flex_1());
}
