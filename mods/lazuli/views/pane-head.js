// A pane's header in the work view (layout `main`, `pane.header`; Herdr gives each copy `props().pane` and
// `props().terminal`, H/AGENTS.md Pane frames).
// - A lazuli file tab's pane, or its HTML viewer pane: the file tab's own header row (U5's file/ui/head.js: breadcrumb,
//   save state, Edit / Split / Preview, view in Chrome), so a file tab has one header row as in mockup A; the file view
//   hides its own row while this one draws it.
// - Any other pane, on one line: the program, the role lazuli-office gave the pane (one badge, when it set one), its
//   title, then `~/folder · branch`, then its agent state.
// On hover or while focused, the pane's controls follow on the right: open in the external editor, fork the agent's
// session, split right or down, zoom, close. A click focuses the pane; a double click on a terminal's header zooms it.
// When the program paints its own background (btop, vim: the layout's `program_background` header, DESIGN F3), Herdr
// fills the header with it and the row draws in core/ink.js programInk instead of the theme's text colors.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, props, run, shared, spaces } from "herdr";
import { entryOf } from "../sys/filetabs.js";
import { PEER_KEY } from "../sys/state.js";
import { fileHeadFor, fileHeader, fileHeadActions } from "../file/ui/head.js";
import { t } from "../core/i18n.js";
import { programInk } from "../core/ink.js";
import { roleOf } from "../core/vitals.js";
import { tokens } from "../ui/tokens.js";
import { ViewRoot, Icon, IconButton, ProgramIcon, Spinner, StatusDot, Badge, Text } from "../ui/kit.js";
import { act, canFork, editorName } from "./shell/actions.js";
import { shortPath } from "./shell/format.js";

// The pane frame (or the program's own background) draws the fill; the header lets it show.
const CLEAR = "#00000000";
// One control's room in the row: a 26 px button and the 2 px gap before it.
const CONTROL_W = 28;
const isAgent = (p) => Boolean(p?.program?.agent || p?.app || p?.status);

/** A small badge drawn on the program's own background (`ink`: core/ink.js programInk) instead of the theme's. */
function inkBadge(k, ink, text, color) {
  return h_flex()
    .flex_none()
    .h(18)
    .px(6)
    .items_center()
    .rounded(k.radius.sm)
    .bg(ink.hover)
    .text_size(k.fontSize.xs)
    .line_height(`${k.lineHeight.xs}px`)
    .font_weight(k.weight.medium)
    .whitespace_nowrap()
    .text_color(color)
    .child(text);
}

export default class PaneHead {
  constructor(name) {
    this.name = name;
  }

  init(p, _cx) {
    this.props = props() ?? p ?? {};
    this.hovered = false;
    this.width = 0;
  }

  me() {
    const id = props()?.pane ?? this.props.pane;
    return id ? (panes() ?? []).find((x) => x.pane === id) ?? null : null;
  }

  /** The agent state mark. `ink`: the header's programInk, when it draws on the program's background. */
  status(st, ink) {
    const k = tokens();
    if (st === "working") return Spinner({ size: 12, color: ink?.primary, label: t("shell.stage.working") });
    if (st === "blocked") {
      if (!ink) return Badge(t("shell.pane.needsYou"), { tone: "blocked" });
      return inkBadge(k, ink, t("shell.pane.needsYou"), ink.primary);
    }
    if (st === "done") {
      if (!ink) return StatusDot("done", { label: t("shell.stage.done") });
      return div().flex_none().size(7).rounded(k.radius.full).bg(ink.primary).accessibility_label(t("shell.stage.done"));
    }
    return null;
  }

  /** The pane's role that lazuli-office set (`PEER_KEY.officeRoles`, core/vitals.js roleOf) as one badge; null when
   *  there is none, the key is absent or its shape is not v1, so the header draws as before. */
  role(pane, ink) {
    const role = roleOf(shared(PEER_KEY.officeRoles), pane);
    if (!role) return null;
    return ink ? inkBadge(tokens(), ink, role, ink.secondary) : Badge(role);
  }

  /** The pane's controls, shown on hover or while it has the keyboard. `edit`: the path the editor opens; `ink`: the
   *  header's programInk, when it draws on the program's background. */
  controls(p, edit, machine, ink) {
    const pane = p.pane;
    const on = ink ? { rest: ink.tertiary, strong: ink.primary, hover: ink.hover } : undefined;
    const button = (id, glyph, label, action) =>
      IconButton(`ph-${id}-${pane}`, glyph, label, {
        iconSize: 14,
        ink: on,
        onClick: (_e, cx) => {
          cx.stop_propagation();
          action();
        },
      });
    return [
      edit && button("editor", "code", t("shell.pane.editor", { editor: editorName() }), () => act({ kind: "editor", path: edit.path, on: edit.on ?? machine, folder: edit.folder === true })),
      p.terminal && isAgent(p) && canFork(p.terminal) && button("fork", "git-fork", t("shell.pane.fork"), () => act({ kind: "fork", address: p.terminal, place: "tab" })),
      button("split-right", "columns", t("shell.pane.splitRight"), () => run("pane.split", { direction: "right", pane })),
      button("split-down", "rows-2", t("shell.pane.splitDown"), () => run("pane.split", { direction: "down", pane })),
      button("zoom", p.zoomed ? "minimize-2" : "maximize-2", p.zoomed ? t("shell.pane.unzoom") : t("shell.pane.zoom"), () => run("pane.zoom", { pane })),
      button("close", "x", t("shell.pane.close"), () => run("pane.close", { pane })),
    ].filter(Boolean);
  }

  render(_cx) {
    const k = tokens();
    const preview = props()?.preview === true;
    const root = ViewRoot("lz-pane-head", { bg: CLEAR })
      .flex_row()
      .items_center()
      .on_size_change((size, cx) => {
        if (Math.abs(size.width - this.width) < 1) return;
        this.width = size.width;
        cx.notify();
      })
      .on_hover((hovered, cx) => {
        if (this.hovered === hovered) return;
        this.hovered = hovered;
        cx.notify();
      });
    const p = this.me();
    if (!p) return root;
    const pane = p.pane;
    const machine = (spaces() ?? []).find((s) => (s.tabs ?? []).some((tab) => tab.id === p.tab))?.machine ?? null;
    const showControls = !preview && (this.hovered || p.focused);
    const bg = typeof p.program_background === "string" && p.program_background ? p.program_background : null;
    const ink = bg ? programInk(bg) : null;
    const focus = () => {
      if (!preview && !p.focused) run("pane.focus", { pane });
    };

    const head = fileHeadFor(pane);
    if (head) {
      const entry = entryOf(head.fid);
      const controls = showControls ? this.controls(p, entry ? { path: entry.file, on: entry.on || null } : null, machine, ink) : [];
      const width = this.width ? Math.max(0, this.width - controls.length * CONTROL_W - (controls.length ? 4 : 0)) : 0;
      return root
        .on_click(() => focus())
        .child(div().flex_1().min_w(0).h_full().child(fileHeader(head.state, { compact: true, width, ...(preview ? {} : fileHeadActions(head.fid)) })))
        .when(controls.length > 0, (e) => e.child(h_flex().flex_none().h_full().pr(4).gap(2).items_center().children(controls)));
    }

    const icon = p.terminal ? ProgramIcon(p.program, { size: 14, color: ink?.primary }) : Icon("layers", { size: 14, color: ink?.secondary ?? k.text.secondary });
    const program = p.program?.agent || p.program?.shell ? p.program.name : null;
    const name = program || p.title || p.program?.name || p.mod || t("shell.pane.terminal");
    const title = typeof p.title === "string" ? p.title.replace(/^[^@\s]+@[^:\s]+:\s*/, "") : "";
    const where = [shortPath(p.cwd), p.branch].filter(Boolean).join(" · ");
    const st = this.status(p.status, ink);
    const role = this.role(pane, ink);
    const controls = showControls ? this.controls(p, p.cwd ? { path: p.cwd, on: machine, folder: true } : null, machine, ink) : [];
    const nameInk = ink ? (p.focused ? ink.primary : ink.secondary) : p.focused ? k.text.primary : k.text.secondary;
    return root
      .pl(10)
      .pr(4)
      .gap(8)
      .text_size(k.fontSize.sm)
      .line_height(`${k.lineHeight.sm}px`)
      .when(Boolean(ink), (e) => e.text_color(ink.primary))
      .on_click((e, _cx) => {
        if (preview) return;
        if (e?.click_count === 2) run("pane.zoom", { pane });
        else focus();
      })
      .child(icon)
      .child(div().flex_none().max_w(260).truncate().font_weight(k.weight.medium).text_color(nameInk).child(name))
      .when(Boolean(role), (e) => e.child(role))
      .when(Boolean(program && title && title !== name && title !== p.terminal), (e) => e.child(Text(title, { size: "sm", tone: "secondary", truncate: true, color: ink?.secondary }).max_w(280)))
      .child(div().flex_1().min_w(0).truncate().text_color(ink?.tertiary ?? k.text.tertiary).child(where))
      .when(Boolean(st), (e) => e.child(st))
      .when(controls.length > 0, (e) => e.child(h_flex().flex_none().gap(2).items_center().children(controls)));
  }
}
