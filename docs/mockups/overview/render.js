// Draws the whole lazuli window (layouts/lazuli.json) from the scenario (scene.js). Each function is one block of
// the layout and follows its view's sizes and order: brand (views/brand.js), sidebar and its footer
// (views/sidebar.js, views/shell/spaces.js), Herdr's tab bar and the bell (views/bell.js), the focused pane
// (views/pane-head.js and a coding agent's terminal), the Files panel (views/files-tree.js,
// views/panels/files-rows.js, files-parts.js), the activity rail (views/activity.js) and the status bar
// (views/status.js). Kind icons come from the mod's own resolver, core/file-icons.js.

import { t } from "./i18n.js";
import { SCENE } from "./scene.js";
import { fileIcon, folderIcon } from "../../../mods/lazuli/core/file-icons.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const attr = (label) => `aria-label="${esc(label)}" title="${esc(label)}"`;

/* ---------- kit pieces (ui/kit.js) ---------- */

const icon = (name, cls = "") => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

/** A program's mark (kit AgentMark / ProgramIcon): an agent's own, else the terminal glyph. */
const mark = (key) => (key === "terminal" ? icon("terminal") : `<svg class="am ${key}" aria-hidden="true"><use href="#agent-${key}"/></svg>`);

const kbd = (keys) => `<kbd>${esc(keys)}</kbd>`;

/** kit StatusDot: filled, or a ring for idle. */
const dot = (status, label, cls = "") => `<span class="dot ${status} ${cls}" role="img" aria-label="${esc(label)}"></span>`;

/** kit Count pill. */
const count = (n, tone = "default", label = "") => `<span class="count ${tone}" ${label ? `aria-label="${esc(label)}"` : ""}>${n}</span>`;

/** kit IconButton: 26 px (`lg`: 32 px), the label is the tooltip and what a screen reader says. */
function ib(name, label, { size = "", selected = false, iconCls = "", cls = "", extra = "" } = {}) {
  return `<button class="ib ${size} ${selected ? "on" : ""} ${cls}" ${attr(label)}>${icon(name, iconCls)}${extra}</button>`;
}

/** kit Spinner, still in the pictures (reduced motion). */
const spinner = (label, cls = "") => `<svg class="i spin c-working ${cls}" role="img" ${attr(label)}><use href="#i-loader"/></svg>`;

const dur = (minutes) => t("common.dur.min", { n: minutes });

/* ---------- sidebar ---------- */

function brand() {
  return `<div class="brand">
    <div class="name"><img src="../../../mods/lazuli/ui/logo.svg" width="20" height="20" alt=""><span class="trunc">${esc(t("shell.brand.name"))}</span></div>
    ${ib("search", `${t("shell.brand.search")}  ⇧⌘P`)}${ib("sidebar", t("shell.brand.fold"))}
  </div>`;
}

const PLACES = [
  ["home", "layout-dashboard", "⌥⌘0"],
  ["work", "columns", null],
  ["inbox", "inbox", "⌥⌘1"],
  ["todo", "list-todo", "⌥⌘2"],
  ["routines", "calendar-clock", "⌥⌘3"],
  ["assistant", "bot", "⌥⌘4"],
];

function placeTrailing(place) {
  if (place === "home") return kbd("⌥⌘0");
  const b = SCENE.places[place];
  if (!b) return "";
  if (b.dot) return `<span class="run-dot ${b.dot}" role="img" aria-label="${esc(t("shell.nav.assistant", { running: 1, waiting: 0 }))}"></span>`;
  const label = place === "inbox" ? t("shell.nav.inboxCount", { count: b.count }) : t("shell.nav.todoCount", { count: b.count });
  return count(b.count, b.tone, label);
}

function places() {
  const rows = PLACES.map(([place, glyph, key]) => {
    const label = t(`shell.app.${place}`);
    const sel = SCENE.places.selected === place;
    return `<div class="row ${sel ? "sel" : ""}" role="listitem" aria-selected="${sel}" title="${esc(key ? `${label}  ${key}` : label)}">${icon(glyph)}<span class="lbl">${esc(label)}</span>${placeTrailing(place)}</div>`;
  });
  return `<div class="places" role="list" aria-label="${esc(t("shell.nav.label"))}">${rows.join("")}</div>`;
}

const mini = (glyph, label) => `<span class="mini" ${attr(label)}>${icon(glyph, "s12")}</span>`;

function tabDetail(d) {
  if (!d) return "";
  if (d === "needs") return `<span class="det blocked">${esc(t("shell.sidebar.needsYou"))}</span>`;
  if (d === "preview") return `<span class="det">${esc(t("shell.sidebar.preview"))}</span>`;
  if (d.minutes) return `<span class="det">${esc(dur(d.minutes))}</span>`;
  return `<span class="det">#${d.pr}</span>`;
}

/** Live terminals the tab's agent started (spaces.js subRows): tree lines under it, each with its state. */
function subRows(subs = []) {
  return subs
    .map((s, i) => `<div class="row sub" role="treeitem" title="${esc(t("shell.sidebar.peek"))}"><span class="branch">${i === subs.length - 1 ? "└" : "├"}</span><span class="lbl">${esc(s.name)}</span>${dot(s.status, t(`shell.agent.status.${s.status}`), "s6")}</div>`)
    .join("");
}

function tabRow(tab) {
  const label = tab.file ?? tab.name ?? t(tab.title);
  const lead = tab.file ? icon("eye", "s13 t2") : mark(tab.mark);
  return `<div class="row tab ${tab.current ? "cur" : ""}" role="treeitem"><span class="lead">${dot(tab.status, t(`shell.agent.status.${tab.status}`))}${lead}</span><span class="lbl">${esc(label)}</span>${tabDetail(tab.detail)}</div>${subRows(tab.subs)}`;
}

function spaceRows(s) {
  const chev = mini(s.folded ? "chevron-right" : "chevron-down", t(s.folded ? "shell.sidebar.unfoldSpace" : "shell.sidebar.foldSpace"));
  const head = `<div class="space" role="treeitem" title="${esc(t("shell.sidebar.spaceHint"))}">${chev}<b>${esc(s.name)}</b><span class="br">${esc(s.branch)}</span>${s.folded && s.status ? dot(s.status, t(`shell.agent.status.${s.status}`)) : ""}</div>`;
  return head + (s.folded ? "" : s.tabs.map(tabRow).join(""));
}

function machineRows(m, i) {
  const label = m.name ?? t("shell.sidebar.thisMac");
  const head = `<div class="machine ${i ? "spaced" : ""}">${icon("server", "s12")}<span class="trunc">${esc(label)}</span><span class="sp"></span>${mini("plus", t("shell.sidebar.newSpaceOn", { machine: label }))}</div>`;
  return head + m.spaces.map(spaceRows).join("");
}

function sidebar() {
  return `<aside class="sidebar">
    ${brand()}
    <div class="nav">
      <div class="search" role="search" title="${esc(t("shell.sidebar.searchHint"))}">${icon("command", "s13")}<span class="trunc">${esc(t("shell.sidebar.search"))}</span>${kbd("⇧⌘P")}</div>
      ${places()}
      <div class="sec" role="heading"><span class="trunc">${esc(t("shell.sidebar.spaces"))}</span>${ib("chevrons-down-up", t("shell.sidebar.foldAll"), { iconCls: "s13" })}${ib("plus", t("shell.sidebar.newSpace"), { iconCls: "s13" })}</div>
      <div class="tree" role="tree" aria-label="${esc(t("shell.sidebar.spaces"))}">${SCENE.machines.map(machineRows).join("")}</div>
    </div>
    <div class="foot">
      <div class="frow" role="button">${icon("settings")}<span class="trunc">${esc(t("shell.footer.settings"))}</span><span class="herdr" title="${esc(t("shell.footer.herdr"))}">${esc(t("shell.footer.herdrShort"))}</span></div>
      <div class="frow dim" role="button">${icon("plus")}<span class="trunc">${esc(t("shell.footer.addMachine"))}</span></div>
    </div>
  </aside>`;
}

/* ---------- top bar: Herdr's tab bar, then the bell ---------- */

function topbar() {
  const tabs = SCENE.tabs.map((tab) => {
    const label = tab.file ? `• ${tab.file}` : tab.name ?? t(tab.title);
    const lead = tab.file ? "" : mark(tab.mark);
    const tail = tab.active ? `${tab.working ? spinner(t("shell.stage.working"), "s13") : ""}${icon("x", "s13 x")}` : "";
    return `<div class="htab ${tab.active ? "on" : ""}" role="tab" aria-selected="${Boolean(tab.active)}">${lead}<span class="t">${esc(label)}</span>${tail}</div>`;
  });
  const switches = `<span class="hadd">${icon("plus")}</span><span class="hpanel on">${icon("file")}${esc(t("overview.herdr.files"))}</span><span class="hpanel">${icon("git-merge")}${esc(t("overview.herdr.changes"))}</span>`;
  const n = SCENE.bell;
  const label = t("shell.bell.count", { count: n });
  const bell = ib(n ? "bell-dot" : "bell", `${label} · ${t("shell.bell.hint")}`, { cls: n ? "wait" : "", iconCls: "s17", extra: n ? count(n, "wait ring") : "" });
  return `<header class="topbar"><div class="tabs" role="tablist" data-fit>${tabs.join("")}<span class="sp"></span>${switches}</div><div class="bell">${bell}</div></header>`;
}

/* ---------- the focused pane: header and terminal ---------- */

function paneHead() {
  const p = SCENE.pane;
  const title = t(p.title);
  const controls = [
    ["code", t("shell.pane.editor", { editor: "VS Code" })],
    ["git-fork", t("shell.pane.fork")],
    ["columns", t("shell.pane.splitRight")],
    ["rows-2", t("shell.pane.splitDown")],
    ["maximize-2", t("shell.pane.zoom")],
    ["x", t("shell.pane.close")],
  ].map(([glyph, label]) => ib(glyph, label)).join("");
  const status = p.status === "working" ? spinner(t("shell.stage.working"), "s12") : "";
  return `<div class="ph">${mark(p.mark)}<span class="nm">${esc(p.program)}</span><span class="ti">${esc(title)}</span><span class="cwd">${esc(p.cwd)}</span>${status}<span class="ctl">${controls}</span></div>`;
}

/** Display columns of a string: Hangul and other wide characters take two, as in a terminal. */
const wide = (ch) => /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/.test(ch);
const cols = (s) => [...s].reduce((n, ch) => n + (wide(ch) ? 2 : 1), 0);

/** Words wrapped to `width` columns, as the agent's terminal UI wraps them. */
function wrap(text, width) {
  const out = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && cols(next) > width) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

const WRAP = 86;

/** A symbol the code font lacks (⏺ ⎿ ✻ ☒ ⏵): drawn from a fallback font, so held to one terminal cell to keep the
 *  columns after it in place, as a terminal's grid does. */
const cell = (ch, cls = "") => `<span class="g ${cls}">${ch}</span>`;

/** Claude Code's transcript as its terminal draws it: messages, tool calls with their results, the diff, the
 *  to-do list, the working line, then the input box. */
function transcript() {
  const L = [];
  const line = (html, cls = "") => L.push(`<div class="tl ${cls}">${html}</div>`);
  const blank = () => line("");
  const prose = (lead, text, cls) => wrap(text, WRAP).forEach((part, i) => line(`${i ? "  " : lead}${esc(part)}`, cls));
  const result = (i) => (i ? "     " : `  ${cell("⎿", "t-dim")}  `);
  for (const b of SCENE.transcript) {
    if (b.kind === "user") prose("&gt; ", t(b.text), "t-user");
    if (b.kind === "say") prose(`${cell("⏺")} `, t(b.text));
    if (b.kind === "tool") {
      line(`${cell("⏺", "t-ok")} <b>${esc(b.name)}</b>(${esc(b.arg)})`);
      b.out.forEach((o, i) => line(`${result(i)}${esc(o)}`, "t-out"));
      for (const [n, sign, code] of b.diff ?? []) {
        const kind = sign === "+" ? "t-add" : sign === "-" ? "t-rem" : "";
        line(`<span class="t-dim">     ${String(n).padStart(4)} </span>${esc(sign)} ${esc(code)}`, kind);
      }
    }
    if (b.kind === "todos") {
      line(`${cell("⏺", "t-ok")} <b>Update Todos</b>`);
      b.items.forEach(([state, key], i) => {
        line(`${result(i)}<span class="${state === "done" ? "t-done" : "t-now"}">${cell(state === "done" ? "☒" : "☐")} ${esc(t(key))}</span>`);
      });
    }
    if (b.kind === "spinner") line(`<span class="t-claude">${cell("✻")} ${esc(t(b.text))}</span> <span class="t-dim">${esc(b.meta)}</span>`);
    blank();
  }
  L.pop();
  return L.join("");
}

function pane() {
  const box = `<div class="t-box"><span><span class="t-dim">&gt;</span> <span class="t-cursor"></span></span></div>`;
  const hint = `<div class="tl">  <span class="t-mode">${cell("⏵")}${cell("⏵")} accept edits on</span> <span class="t-dim">(shift+tab to cycle)</span></div>`;
  return `<section class="pane" aria-label="${esc(SCENE.pane.program)}">${paneHead()}<div class="term" role="log"><div class="rows">${transcript()}<div class="tl"></div>${box}${hint}</div></div></section>`;
}

/* ---------- the Files panel ---------- */

const HUE = { red: 1, green: 2, yellow: 3, blue: 4, magenta: 5, cyan: 6 };

/** files-parts.js kindColor: a palette hue, tertiary text for muted, secondary text for neutral. */
const kindColor = (tone) => (tone === "muted" ? "var(--text-tertiary)" : HUE[tone] ? `var(--ansi-${HUE[tone]})` : "var(--text-secondary)");

/** files-parts.js KindIcon. */
const kindIcon = (look) => `<svg class="i" style="color:${kindColor(look.tone)}" aria-hidden="true"><use href="#i-${look.icon}"/></svg>`;

const RANK = { C: 5, D: 4, M: 3, A: 2, U: 1 };
const MARK_TONE = { M: "working", U: "done", A: "done", D: "error", C: "error" };

/** files-rows.js folderMarks: each folder holding changes with its strongest mark. */
function folderMarks(marks) {
  const out = new Map();
  for (const [path, m] of Object.entries(marks)) {
    const parts = path.split("/");
    for (let i = 1; i < parts.length; i++) {
      const p = parts.slice(0, i).join("/");
      if ((RANK[m] ?? 0) > (RANK[out.get(p)] ?? 0)) out.set(p, m);
    }
  }
  return out;
}

/** Folders first, then by name. The app's JavaScript runtime compares names by code point (capitals before small
 *  letters, as its Files panel shows), so the pictures sort the same way. */
const byKind = (a, b) => Number(Boolean(b.dir)) - Number(Boolean(a.dir)) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

function fileRows(entries, prefix, depth, ctx, out) {
  for (const e of [...entries].sort(byKind)) {
    const path = prefix ? `${prefix}/${e.name}` : e.name;
    const look = e.dir ? folderIcon(e.name, { open: Boolean(e.open), markers: e.markers ?? [] }) : fileIcon(e.name);
    const m = e.dir ? ctx.folderMarks.get(path) : ctx.files.marks[path];
    const selected = !e.dir && ctx.files.selected === path;
    const chev = e.dir ? icon(e.open ? "chevron-down" : "chevron-right", "s12") : "";
    const eye = !e.dir && ctx.files.previews.includes(path) ? `<span class="eye" title="${esc(t("files.previewTab"))}">${icon("eye", "s13")}</span>` : "";
    const mk = m ? `<span class="mk ${MARK_TONE[m]}" title="${esc(t(`files.mark.${m}`))}">${e.dir ? "•" : m}</span>` : "";
    out.push(`<div class="fr ${selected ? "sel" : ""}" role="treeitem" aria-level="${depth + 1}" aria-selected="${selected}" style="padding-left:${8 + depth * 16}px"><span class="lead"><span class="chev">${chev}</span>${kindIcon(look)}</span><span class="lbl">${esc(e.name)}</span>${eye}${mk}</div>`);
    if (e.dir && e.open) fileRows(e.children ?? [], path, depth + 1, ctx, out);
  }
  return out;
}

function filesPanel() {
  const f = SCENE.files;
  const look = folderIcon(f.root.name, { open: true, markers: f.root.markers });
  const project = [look.project ? t(`files.project.${look.project}`) : null, look.repo ? t("files.project.git") : null].filter(Boolean).join(" · ");
  const head = `<div class="fh"><span class="ttl">${esc(t("files.title"))}</span>${ib("file-plus", t("files.new"))}${ib("folder-plus", t("files.mkdir"))}${ib("chevrons-down-up", t("files.collapse"))}</div>`;
  const root = `<div class="froot" title="${esc(`~/code/${f.root.name} · ${project}`)}">${kindIcon(look)}<b>${esc(f.root.name)}</b><span class="sp"></span><span class="br">${esc(f.root.branch)}</span></div>`;
  const rows = fileRows(f.entries, "", 0, { files: f, folderMarks: folderMarks(f.marks) }, []).join("");
  return `<section class="panel card" aria-label="${esc(t("files.title"))}">${head}${root}<div class="ftree" role="tree" aria-label="${esc(t("files.title"))}">${rows}</div></section>`;
}

/* ---------- activity rail ---------- */

const RAIL = [
  ["review", "git-pull-request", "⌘1"],
  ["files", "folder", "⌘2"],
  ["changes", "file-diff", "⌘3"],
  ["tree", "workflow", "⌘4"],
];

function rail() {
  const items = RAIL.map(([child, glyph, key]) => {
    const label = t(`shell.activity.${child}`);
    const on = SCENE.rail.open === child;
    const b = SCENE.rail.badges[child];
    const badge = b ? `<span class="rb ${b.tone}" aria-label="${esc(t("shell.activity.badge", { count: b.count }))}">${b.count}</span>` : "";
    return ib(glyph, `${on ? t("shell.activity.hide", { name: label }) : label}  ${key}`, { size: "lg", selected: on, iconCls: "s17", extra: badge });
  });
  return `<nav class="rail card" role="toolbar" aria-label="${esc(t("shell.activity.label"))}">${items.join("")}</nav>`;
}

/* ---------- status bar ---------- */

const STAGES = [["needs", "blocked"], ["working", "working"], ["ready", "done"], ["done", "idle"]];

function statusbar() {
  const s = SCENE.status;
  const num = (n) => `<span class="n">${n}</span>`;
  const stages = STAGES.map(([stage, d]) => {
    const label = t(`shell.stage.${stage}`);
    return `<span class="si">${dot(d, label, stage === "needs" ? "pulse" : "")}${num(s.stages[stage])}<span>${esc(label)}</span></span>`;
  }).join("");
  const a = s.agent;
  const agent = `<span class="ag">${mark(a.mark)}<span class="trunc">${esc(`${a.program} · ${a.space}`)}</span></span>
    <span class="si accent mono">#${a.pr} ↗</span>
    <span class="si">${spinner(t(`shell.ci.${a.ci}`), "s13")}<span class="c-working">${esc(t(`shell.ci.${a.ci}`))}</span></span>${kbd("⌘G")}`;
  const queue = `<span class="si" title="${esc(t("shell.status.queueHint"))}">${icon("send", "s13")}<span>${esc(t("shell.status.queued"))}</span>${num(s.queued)}${kbd("⌥⌘Q")}</span>`;
  const relay = `<span class="si accent">${icon("tablet-smartphone", "s13")}<span>${esc(t("shell.relay.label.on"))}</span></span>`;
  const caffeinate = `<span class="si accent">${icon("coffee", "s13")}<span>${esc(t("shell.caffeinate.label.agent"))}</span>${icon("lock", "s12")}</span>`;
  return `<footer class="status" data-fit><span class="stages">${stages}</span><span class="vr"></span><span class="agent">${agent}</span><span class="sp"></span>${queue}${relay}${caffeinate}</footer>`;
}

/* ---------- the window ---------- */

export function screen() {
  return `<div class="window">
    <div class="lights" aria-hidden="true"><span></span><span></span><span></span></div>
    ${sidebar()}
    <div class="divider"></div>
    <div class="main">
      ${topbar()}
      <div class="body"><div class="work">${pane()}${filesPanel()}</div>${rail()}</div>
      ${statusbar()}
    </div>
  </div>`;
}
