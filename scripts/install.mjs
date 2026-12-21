#!/usr/bin/env node
// lazuli's installer and updater: copies this repository's mod, layout, layout picture, themes and keys into a Herdr
// app home, keeping what other mods added to the layout and the keys there.
//   node scripts/install.mjs [--ref <git ref> | --worktree] [--app <dir>] [--dry-run] [--no-check]
//
// - Source: the files of one commit (`--ref`, HEAD by default), read with `git archive`; or, with `--worktree`, the
//   working tree, uncommitted and untracked files included and ignored files (gpui-kit.d.ts, jsconfig.json, *.error,
//   .DS_Store) left out.
// - App home: `--app`, else $HERDR_APP_HOME, else ~/.config/herdr-app.
// - The mod is staged in `<app>/.lazuli-install-*` (outside `<app>/mods`, where Herdr would load it) and swapped in by
//   rename. The previous `mods/lazuli` and every file the install replaces go first to
//   `<backups>/<YYYYMMDD-HHMMSS>/`, under their paths in the app home. `<backups>` is $LAZULI_BACKUP_DIR, else
//   ~/.cache/herdr-lazuli/backups; it may not lie inside `<app>/mods`. Nothing is restored by itself: a failing step or
//   check prints the backup folder and the commands that put it back.
// - `layouts/lazuli.json` is written as `mergeLayout(repo, installed)` and `keys.json` as `mergeKeys(repo,
//   installed).keys`; the other files are copied as they are. A file whose bytes would not change is not written.
//   A missing app home is created. A missing keys.json is not created: Herdr writes its own, with its default keys,
//   on its first start, and treats any other keys.json as the person's, defaults left out. The keys step is then
//   skipped with a note (start Herdr once, then run this again); the rest installs and the exit status stays 0.
// - Refuses, writing nothing: an app home that is not a folder; an installed layout or keys.json that is not valid
//   JSON; an installed mod, layout, picture, theme or keys.json that is a symbolic link or of the wrong kind; a staging
//   folder an earlier run left behind; a backup folder inside `<app>/mods`.
// - Then `herdr-app check <app>/mods/lazuli`, unless `--no-check`. `--dry-run` prints what would change and writes
//   nothing.
// - Exit status: 0 done (or a dry run), 1 refused or failed, 2 bad arguments, 3 installed but the check failed.
//
// Importing this module runs nothing: the CLI starts only when it is the entry module. It uses node: built-ins and
// the `git` and `herdr-app` executables only.

import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { panelExtensions } from "../mods/lazuli/core/panel-ext.js";

const MOD = "mods/lazuli";
const LAYOUT = "layouts/lazuli.json";
const KEYS = "keys.json";
/** The files besides the mod, at the same path in the repository and in the app home. */
const FILES = [LAYOUT, "layouts/lazuli.svg", "themes/lazuli-light.json", "themes/lazuli-dark.json", KEYS];
const SECTION = "layout:lazuli";
const PANEL_BODY = "panel-body";
const STAGE_PREFIX = ".lazuli-install-";
/** What the install says, and does, when the app home has no keys.json. */
const KEYS_MISSING = "keys.json not found: start Herdr once so it writes its defaults, then run this again to add lazuli's keys";
const REPO = resolve(fileURLToPath(new URL("..", import.meta.url)));

const EXIT = { ok: 0, failed: 1, usage: 2, checkFailed: 3 };

const USAGE = `Usage: node scripts/install.mjs [--ref <git ref> | --worktree] [--app <dir>] [--dry-run] [--no-check]

Installs or updates lazuli in a Herdr app home: mods/lazuli, layouts/lazuli.json, layouts/lazuli.svg,
themes/lazuli-light.json, themes/lazuli-dark.json and the layout:lazuli section of keys.json.

  --ref <git ref>  install the files of this commit, read with git archive (default HEAD)
  --worktree       install the working tree instead: uncommitted and untracked files included, ignored ones left out
  --app <dir>      the Herdr app home (default $HERDR_APP_HOME, else ~/.config/herdr-app)
  --dry-run        print what would change and write nothing
  --no-check       skip herdr-app check of the installed mod
  -h, --help       print this text

Kept from the installed copy: side-panel tabs (children of the panel-body stack) and floating entries of
layouts/lazuli.json that this repository's layout lacks and that another mod hosts, or, for a tab, that declare
props.panel (other nodes lazuli hosts follow this repository's layout), and the keys of the layout:lazuli section it
does not set. Without a keys.json (Herdr writes it
on its first start) the keys are not added; start Herdr once, then run this again.
The previous files go to $LAZULI_BACKUP_DIR/<YYYYMMDD-HHMMSS>/ (default ~/.cache/herdr-lazuli/backups).

Exit status: 0 done, 1 refused or failed, 2 bad arguments, 3 installed but herdr-app check failed.`;

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// JSON text of `v` with object keys sorted, so that equal values compare equal whatever their key order.
const canon = (v) =>
  JSON.stringify(v, (_, x) =>
    isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x,
  );
const same = (a, b) => canon(a) === canon(b);

// The first node with this id, depth first through `children`, or null.
function findNode(node, id) {
  if (!isObj(node)) return null;
  if (node.id === id) return node;
  if (!Array.isArray(node.children)) return null;
  for (const child of node.children) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
}

// The ids of the objects in `list` (a Set; empty for anything but an array).
const idsOf = (list) => new Set(Array.isArray(list) ? list.filter(isObj).map((n) => n.id) : []);

// A layout node hosting lazuli itself (`content.mod` "lazuli").
const hostedByLazuli = (n) => isObj(n) && isObj(n.content) && n.content.mod === "lazuli";

// A `panel-body` child that declares a side-panel tab by the rules lazuli reads them with (core/panel-ext.js).
const declaresPanel = (child) => panelExtensions({ children: [child] }, [], "en").length === 1;

// An installed `panel-body` child the repository lacks that the installer keeps: another mod's node, or a declared tab.
const keepsPanelChild = (child) => isObj(child) && (!hostedByLazuli(child) || declaresPanel(child));

/** The layout to install: a copy of `repoLayout` with what other mods added to `installedLayout` kept.
 *  (a) Every child of the installed `panel-body` stack whose id the repository's `panel-body` lacks goes in right
 *  after the child it followed in the installed stack when a child with that (string) id is in the result, else at
 *  the end, in installed order, unless its `content.mod` is "lazuli" and it declares no valid side-panel tab
 *  (`content.props.panel` by the rules of core/panel-ext.js): such a child is one lazuli shipped and later removed or
 *  renamed, and goes away. (b) Every root `floating` entry of the installed layout whose id the repository's
 *  `floating` lacks is appended, unless its `content.mod` is "lazuli". The repository's layout is the whole truth for
 *  lazuli's own nodes; nodes of any other mod, or without a string `content.mod`, are kept. An `installedLayout` that
 *  is not an object, or lacks these parts, gives a plain copy of `repoLayout`. Neither input is changed; never throws
 *  on JSON-like input. */
export function mergeLayout(repoLayout, installedLayout) {
  const merged = structuredClone(repoLayout);
  if (!isObj(merged) || !isObj(installedLayout)) return merged;
  const body = findNode(merged, PANEL_BODY);
  const theirs = findNode(installedLayout, PANEL_BODY);
  if (body && theirs && Array.isArray(theirs.children)) {
    const children = Array.isArray(body.children) ? body.children : [];
    const own = new Set([...idsOf(children)].filter((id) => typeof id === "string"));
    let kept = 0;
    let prevId = null; // the string id of the installed child just before, or null
    for (const child of theirs.children) {
      if (isObj(child) && !own.has(child.id) && keepsPanelChild(child)) {
        const at = prevId === null ? -1 : children.findIndex((c) => isObj(c) && c.id === prevId);
        const copy = structuredClone(child);
        if (at >= 0) children.splice(at + 1, 0, copy);
        else children.push(copy);
        kept++;
        if (typeof child.id === "string") own.add(child.id); // a later child with the same id is not kept again
      }
      prevId = isObj(child) && typeof child.id === "string" ? child.id : null;
    }
    if (kept > 0) body.children = children;
  }
  if (Array.isArray(installedLayout.floating)) {
    const floating = Array.isArray(merged.floating) ? merged.floating : [];
    const own = idsOf(floating);
    const extra = installedLayout.floating
      .filter((e) => isObj(e) && !own.has(e.id) && !hostedByLazuli(e))
      .map((e) => structuredClone(e));
    if (extra.length > 0) merged.floating = [...floating, ...extra];
  }
  return merged;
}

/** The keys to install. `keys` is `installedKeys` (an object; anything else counts as {}) with its `layout:lazuli`
 *  section replaced by the installed section's entries whose key the repository's section lacks, followed by the
 *  repository's section; every other section is kept as it is. `overridden` lists `{key, was, now}` for each key in
 *  both sections with a different action (the repository's wins), in the repository's key order. Neither input is
 *  changed; never throws on JSON-like input. */
export function mergeKeys(repoKeys, installedKeys) {
  const keys = isObj(installedKeys) ? structuredClone(installedKeys) : {};
  const repo = isObj(repoKeys) && isObj(repoKeys[SECTION]) ? repoKeys[SECTION] : {};
  const mine = isObj(keys[SECTION]) ? keys[SECTION] : {};
  const overridden = [];
  for (const [key, now] of Object.entries(repo)) {
    if (Object.hasOwn(mine, key) && !same(mine[key], now)) overridden.push({ key, was: mine[key], now: structuredClone(now) });
  }
  keys[SECTION] = Object.fromEntries([
    ...Object.entries(mine).filter(([key]) => !Object.hasOwn(repo, key)),
    ...Object.entries(structuredClone(repo)),
  ]);
  return { keys, overridden };
}

// ---------------------------------------------------------------------------------------------------------------
// CLI

/** A reason to stop that the person can act on; printed without a stack. */
class Refusal extends Error {}

const out = (line = "") => process.stdout.write(`${line}\n`);
const err = (line = "") => process.stderr.write(`${line}\n`);

// The options, or {error} for arguments the CLI does not take.
function parseArgs(argv) {
  const o = { ref: null, worktree: false, app: null, dryRun: false, check: true, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const eq = arg.startsWith("--") ? arg.indexOf("=") : -1;
    const flag = eq > 0 ? arg.slice(0, eq) : arg;
    const inline = eq > 0 ? arg.slice(eq + 1) : null;
    const value = () => {
      if (inline !== null) return inline;
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) return null;
      i++;
      return next;
    };
    if (flag === "--ref" || flag === "--app") {
      const v = value();
      if (!v) return { error: `${flag} needs a value` };
      o[flag === "--ref" ? "ref" : "app"] = v;
      continue;
    }
    if (inline !== null) return { error: `${flag} takes no value` };
    if (flag === "--worktree") o.worktree = true;
    else if (flag === "--dry-run") o.dryRun = true;
    else if (flag === "--no-check") o.check = false;
    else if (flag === "-h" || flag === "--help") o.help = true;
    else return { error: `unknown argument: ${arg}` };
  }
  if (o.ref !== null && o.worktree) return { error: "--ref and --worktree exclude each other" };
  return o;
}

const expandHome = (p, home) => (p === "~" ? home : p.startsWith("~/") ? join(home, p.slice(2)) : p);

// `child` is `parent` or lies inside it.
function inside(child, parent) {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

// lstat, or null when nothing is there.
function statOrNull(path) {
  try {
    return lstatSync(path);
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}

const quote = (s) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replaceAll("'", `'\\''`)}'`);

function run(cmd, args, encoding = "utf8") {
  return spawnSync(cmd, args, { encoding, maxBuffer: 1 << 30 });
}

// --- source

const ignored = (path) => {
  const name = basename(path);
  return name === "gpui-kit.d.ts" || name === "jsconfig.json" || name === ".DS_Store" || name.endsWith(".error");
};

// The fields of one 512-byte tar header.
function tarHeader(h) {
  const text = (from, len) => {
    const field = h.subarray(from, from + len);
    const nul = field.indexOf(0);
    return field.subarray(0, nul < 0 ? len : nul).toString("utf8");
  };
  const octal = (from, len) => Number.parseInt(text(from, len).trim() || "0", 8);
  return {
    name: text(0, 100),
    mode: octal(100, 8),
    size: octal(124, 12),
    type: h[156] === 0 ? "0" : String.fromCharCode(h[156]),
    link: text(157, 100),
    prefix: text(345, 155),
  };
}

// The records of a pax extended header ("<len> <key>=<value>\n" each).
function paxRecords(data) {
  const records = {};
  for (let at = 0; at < data.length; ) {
    const space = data.indexOf(0x20, at);
    if (space < 0) break;
    const len = Number.parseInt(data.subarray(at, space).toString("ascii"), 10);
    if (!(len > 0)) break;
    const record = data.subarray(space + 1, at + len - 1).toString("utf8");
    const eq = record.indexOf("=");
    if (eq > 0) records[record.slice(0, eq)] = record.slice(eq + 1);
    at += len;
  }
  return records;
}

// The files and symbolic links of a tar archive as git archive writes it (ustar with pax headers), by path.
function untar(buf) {
  const entries = new Map();
  let pax = {};
  for (let at = 0; at + 512 <= buf.length; ) {
    const block = buf.subarray(at, at + 512);
    if (block.every((b) => b === 0)) break;
    const h = tarHeader(block);
    const data = buf.subarray(at + 512, at + 512 + h.size);
    at += 512 + Math.ceil(h.size / 512) * 512;
    if (h.type === "x") {
      pax = paxRecords(data);
      continue;
    }
    if (h.type === "g") continue;
    const path = (pax.path ?? (h.prefix ? `${h.prefix}/${h.name}` : h.name)).replace(/\/+$/, "");
    const link = pax.linkpath ?? h.link;
    pax = {};
    if (h.type === "0") entries.set(path, { kind: "file", data, exec: (h.mode & 0o111) !== 0 });
    else if (h.type === "2") entries.set(path, { kind: "link", target: link });
  }
  return entries;
}

// The install paths at one commit.
function readCommit(ref) {
  if (ref.startsWith("-")) throw new Refusal(`not a git ref: ${ref}`);
  const rev = run("git", ["-C", REPO, "rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
  if (rev.error) throw new Refusal(rev.error.code === "ENOENT" ? "git is not on PATH" : `git: ${rev.error.message}`);
  if (rev.status !== 0) throw new Refusal(`${ref} is not a commit in ${REPO}`);
  const commit = rev.stdout.trim();
  const tar = run("git", ["-C", REPO, "archive", "--format=tar", commit, "--", MOD, ...FILES], "buffer");
  if (tar.error) throw new Refusal(`git archive: ${tar.error.message}`);
  if (tar.status !== 0) throw new Refusal(`git archive of ${ref} failed: ${tar.stderr.toString().trim()}`);
  return { label: `commit ${commit.slice(0, 12)} (${ref})`, entries: untar(tar.stdout) };
}

// Every file under the install paths of the working tree, walked without git.
function walkWorktree() {
  const paths = [];
  const visit = (rel) => {
    const st = statOrNull(join(REPO, rel));
    if (st?.isDirectory()) for (const name of readdirSync(join(REPO, rel)).sort()) visit(`${rel}/${name}`);
    else if (st) paths.push(rel);
  };
  for (const p of [MOD, ...FILES]) visit(p);
  return paths;
}

// The install paths of the working tree: what git tracks or would track (its ignore rules applied), else a walk.
function readWorktree() {
  const listed = run("git", ["-C", REPO, "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", MOD, ...FILES]);
  const paths = listed.status === 0 ? [...new Set(listed.stdout.split("\0").filter(Boolean))] : walkWorktree();
  const entries = new Map();
  for (const rel of paths) {
    if (ignored(rel)) continue;
    const abs = join(REPO, rel);
    const st = statOrNull(abs); // a tracked file deleted in the working tree is gone
    if (st?.isSymbolicLink()) entries.set(rel, { kind: "link", target: readlinkSync(abs) });
    else if (st?.isFile()) entries.set(rel, { kind: "file", data: readFileSync(abs), exec: (st.mode & 0o111) !== 0 });
  }
  return { label: `the working tree of ${REPO} (uncommitted and untracked files included)`, entries };
}

function parseSource(entries, rel) {
  try {
    return JSON.parse(entries.get(rel).data.toString("utf8"));
  } catch (e) {
    throw new Refusal(`the source's ${rel} is not valid JSON (${e.message})`);
  }
}

// --- app home

// Refuses when the app home cannot take a clean install (see the header). True when the app home is not there yet.
function inspectApp(app, backups) {
  const home = statOrNull(app);
  if (home && !home.isDirectory()) throw new Refusal(`${app} is not a folder: pass --app <dir> or set HERDR_APP_HOME`);
  if (inside(backups, join(app, "mods"))) {
    throw new Refusal(`the backup folder ${backups} lies inside ${join(app, "mods")}, where Herdr would load it`);
  }
  if (!home) return true;
  const left = readdirSync(app).find((name) => name.startsWith(STAGE_PREFIX));
  if (left) {
    throw new Refusal(
      `an earlier install did not finish: ${join(app, left)} is still there. Its lazuli/ is the new copy and ` +
        "previous/, when present, the mod it replaced. Put back what you need, delete the folder, then run again",
    );
  }
  const mod = statOrNull(join(app, MOD));
  if (mod && !mod.isDirectory()) {
    const what = mod.isSymbolicLink() ? "a symbolic link" : "not a folder";
    throw new Refusal(`${join(app, MOD)} is ${what}; the installer would replace it with a copy. Move it away first`);
  }
  for (const rel of FILES) {
    const st = statOrNull(join(app, rel));
    if (st && !st.isFile()) {
      const what = st.isSymbolicLink() ? "a symbolic link" : "not a file";
      throw new Refusal(`${join(app, rel)} is ${what}; the installer would replace it. Move it away first`);
    }
  }
  return false;
}

// The bytes of an installed file, or null when it is not there.
function readOrNull(path) {
  try {
    return readFileSync(path);
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}

// The value of an installed JSON file, or null when it is not there.
function parseInstalled(bytes, path) {
  if (bytes === null) return null;
  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch (e) {
    throw new Refusal(`${path} is not valid JSON (${e.message}); fix it or move it away, then run again`);
  }
}

// The indentation of a JSON text's first nested line, else two spaces.
const indentOf = (bytes) => /^[{[]\r?\n([ \t]+)\S/.exec(bytes?.toString("utf8") ?? "")?.[1] ?? 2;

const showAction = (a) => (typeof a === "string" ? a : JSON.stringify(a));

/** What the install changes: the mod step, then one step per file, each with its notes for the summary. A file is
 *  "unchanged" only when its bytes would stay the same. */
function stepsFor(entries, app) {
  const missing = [`${MOD}/mod.json`, ...FILES].filter((rel) => entries.get(rel)?.kind !== "file");
  if (missing.length > 0) throw new Refusal(`the source lacks ${missing.join(", ")}`);
  const prefix = `${MOD}/`;
  const modEntries = [...entries].filter(([rel]) => rel.startsWith(prefix)).map(([rel, e]) => [rel.slice(prefix.length), e]);
  const steps = [{ rel: MOD, mod: true, had: statOrNull(join(app, MOD)) !== null, entries: modEntries, notes: [] }];

  for (const rel of FILES) {
    const target = join(app, rel);
    const before = readOrNull(target);
    const step = { rel, mod: false, notes: [], data: entries.get(rel).data };
    if (rel === LAYOUT) {
      const repo = parseSource(entries, rel);
      const installed = parseInstalled(before, target);
      const value = mergeLayout(repo, installed);
      const repoPanel = idsOf(findNode(repo, PANEL_BODY)?.children);
      const repoFloating = idsOf(repo?.floating);
      const others = (list, repoIds) => (Array.isArray(list) ? list.filter((n) => isObj(n) && !repoIds.has(n.id)) : []);
      const names = (list) => list.map((n) => String(n.id)).join(", ");
      const keptPanel = others(findNode(value, PANEL_BODY)?.children, repoPanel);
      const keptFloating = others(value?.floating, repoFloating);
      const droppedPanel = others(findNode(installed, PANEL_BODY)?.children, repoPanel).filter((n) => !keepsPanelChild(n));
      const droppedFloating = others(installed?.floating, repoFloating).filter(hostedByLazuli);
      if (keptPanel.length > 0) step.notes.push(`kept side-panel tabs other mods added: ${names(keptPanel)}`);
      if (keptFloating.length > 0) step.notes.push(`kept other mods' floating entries: ${names(keptFloating)}`);
      if (droppedPanel.length > 0) step.notes.push(`removed lazuli side-panel tabs it no longer ships: ${names(droppedPanel)}`);
      if (droppedFloating.length > 0) {
        step.notes.push(`removed lazuli floating entries it no longer ships: ${names(droppedFloating)}`);
      }
      step.data = Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
    } else if (rel === KEYS && before === null) {
      step.action = "skip";
      step.notes.push(KEYS_MISSING);
      steps.push(step);
      continue;
    } else if (rel === KEYS) {
      const repo = parseSource(entries, rel);
      const installed = parseInstalled(before, target);
      const merged = mergeKeys(repo, installed);
      const repoSection = isObj(repo?.[SECTION]) ? repo[SECTION] : {};
      const mine = isObj(installed?.[SECTION]) ? installed[SECTION] : {};
      const kept = Object.keys(mine).filter((key) => !Object.hasOwn(repoSection, key));
      if (kept.length > 0) step.notes.push(`kept your ${SECTION} keys: ${kept.join(", ")}`);
      for (const { key, was, now } of merged.overridden) {
        step.notes.push(`${key}: ${showAction(was)} → ${showAction(now)} (lazuli's action replaces yours)`);
      }
      step.data = Buffer.from(`${JSON.stringify(merged.keys, null, indentOf(before))}\n`);
    }
    step.action = before === null ? "add" : before.equals(step.data) ? "unchanged" : "update";
    steps.push(step);
  }
  return steps;
}

const VERBS = {
  add: ["would add", "added"],
  update: ["would update", "updated"],
  replace: ["would replace", "replaced"],
  skip: ["would skip", "skipped"],
  unchanged: ["unchanged", "unchanged"],
};

function describe(steps, dry) {
  const width = Math.max(...steps.map((s) => s.rel.length)) + 2;
  for (const s of steps) {
    const action = s.mod ? (s.had ? "replace" : "add") : s.action;
    const count = s.mod ? ` (${s.entries.length} files)` : "";
    out(`  ${s.rel.padEnd(width)}${VERBS[action][dry ? 0 : 1]}${count}`);
    for (const note of s.notes) out(`  ${" ".repeat(width)}  ${note}`);
  }
}

// A new folder <root>/<YYYYMMDD-HHMMSS>, local time, with -2, -3, … when that second's folder exists.
function makeBackupDir(root) {
  mkdirSync(root, { recursive: true });
  const now = new Date();
  const two = (n) => String(n).padStart(2, "0");
  const stamp =
    `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-` +
    `${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
  for (let n = 1; ; n++) {
    const dir = join(root, n === 1 ? stamp : `${stamp}-${n}`);
    try {
      mkdirSync(dir);
      return dir;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
}

// Moves a file or folder, copying across file systems.
function move(from, to) {
  mkdirSync(dirname(to), { recursive: true });
  try {
    renameSync(from, to);
  } catch (e) {
    if (e.code !== "EXDEV") throw e;
    cpSync(from, to, { recursive: true, verbatimSymlinks: true });
    rmSync(from, { recursive: true, force: true });
  }
}

function writeTree(dir, entries) {
  mkdirSync(dir, { recursive: true });
  for (const [rel, e] of entries) {
    const to = join(dir, rel);
    mkdirSync(dirname(to), { recursive: true });
    if (e.kind === "link") symlinkSync(e.target, to);
    else writeFileSync(to, e.data, { mode: e.exec ? 0o755 : 0o644 });
  }
}

/** Backs up, swaps the mod in and writes the files. Returns {backup, done}: the backup folder (null when nothing was
 *  there to back up) and the completed steps. A failure carries the same, plus the staging folder when it still holds
 *  the previous mod. */
function apply(steps, app, backups) {
  const [mod, ...files] = steps;
  let backup = null;
  const backupPath = (rel) => join((backup ??= makeBackupDir(backups)), rel);
  const done = [];
  mkdirSync(join(app, "mods"), { recursive: true });
  const stage = mkdtempSync(join(app, STAGE_PREFIX));
  const previous = join(stage, "previous");
  try {
    writeTree(join(stage, "lazuli"), mod.entries);
    for (const s of files) {
      if (s.action !== "update") continue;
      const to = backupPath(s.rel);
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(join(app, s.rel), to);
    }
    const target = join(app, MOD);
    if (mod.had) renameSync(target, previous);
    try {
      renameSync(join(stage, "lazuli"), target);
    } catch (e) {
      if (mod.had) renameSync(previous, target);
      throw e;
    }
    if (mod.had) move(previous, backupPath(MOD));
    done.push(mod);
    for (const s of files) {
      if (s.action === "unchanged" || s.action === "skip") continue;
      const to = join(app, s.rel);
      const tmp = join(stage, "file");
      // A replaced file keeps its permissions, whatever the umask.
      writeFileSync(tmp, s.data, { mode: 0o644 });
      if (s.action === "update") chmodSync(tmp, lstatSync(to).mode & 0o777);
      move(tmp, to);
      done.push(s);
    }
    rmSync(stage, { recursive: true, force: true });
    return { backup, done };
  } catch (e) {
    const keepStage = existsSync(previous);
    if (!keepStage) rmSync(stage, { recursive: true, force: true });
    throw Object.assign(e, { backup, done, stage: keepStage ? stage : null });
  }
}

// The shell commands that undo the completed steps.
function rollback(done, app, backup) {
  const lines = [];
  for (const s of done) {
    const to = quote(join(app, s.rel));
    if (s.mod) lines.push(s.had ? `rm -rf ${to} && mv ${quote(join(backup, MOD))} ${to}` : `rm -rf ${to}`);
    else lines.push(s.action === "update" ? `cp ${quote(join(backup, s.rel))} ${to}` : `rm ${to}`);
  }
  return lines;
}

function printRollback(done, app, backup) {
  if (backup) err(`The previous files are in ${backup}.`);
  const lines = rollback(done, app, backup);
  if (lines.length === 0) return;
  err("To undo this install:");
  for (const line of lines) err(`  ${line}`);
}

// Null when the check passed, else why it did not.
function check(app) {
  const mod = join(app, MOD);
  out(`Checking: herdr-app check ${mod}`);
  const r = spawnSync("herdr-app", ["check", mod], { stdio: "inherit", env: { ...process.env, HERDR_APP_HOME: app } });
  if (r.error) return r.error.code === "ENOENT" ? "herdr-app is not on PATH" : r.error.message;
  if (r.status !== 0) return `it exited with ${r.status ?? r.signal}`;
  return null;
}

function main(argv, env) {
  const o = parseArgs(argv);
  if (o.error) {
    err(`${o.error}\n\n${USAGE}`);
    return EXIT.usage;
  }
  if (o.help) {
    out(USAGE);
    return EXIT.ok;
  }
  const home = homedir();
  const app = resolve(expandHome(o.app ?? (env.HERDR_APP_HOME || join(home, ".config/herdr-app")), home));
  const backups = resolve(expandHome(env.LAZULI_BACKUP_DIR || join(home, ".cache/herdr-lazuli/backups"), home));

  let source;
  let steps;
  let fresh;
  try {
    fresh = inspectApp(app, backups);
    source = o.worktree ? readWorktree() : readCommit(o.ref ?? "HEAD");
    steps = stepsFor(source.entries, app);
  } catch (e) {
    err(`lazuli install refused: ${e.message}. Nothing was written.`);
    return EXIT.failed;
  }

  out(`lazuli: ${o.dryRun ? "dry run of installing" : "installing"} ${source.label}`);
  out(`into ${app}${fresh ? ` (not there yet: ${o.dryRun ? "it would be created" : "created"})` : ""}`);
  if (o.dryRun) {
    describe(steps, true);
    out(`Backups would go to ${join(backups, "<YYYYMMDD-HHMMSS>")}.`);
    if (o.check) out(`Then: herdr-app check ${join(app, MOD)}`);
    out("Dry run: nothing was written.");
    return EXIT.ok;
  }

  let result;
  try {
    result = apply(steps, app, backups);
  } catch (e) {
    err(`lazuli install stopped: ${e.message}`);
    if (e.stage) {
      const target = quote(join(app, MOD));
      err(`The previous mod is still in ${join(e.stage, "previous")}. To put it back:`);
      err(`  rm -rf ${target} && mv ${quote(join(e.stage, "previous"))} ${target} && rm -rf ${quote(e.stage)}`);
    }
    printRollback(e.done ?? [], app, e.backup ?? null);
    return EXIT.failed;
  }
  describe(steps, false);
  out(result.backup ? `Backup of the previous files: ${result.backup}` : "Backup: none needed (nothing was replaced).");
  const keysNote = steps.some((s) => s.action === "skip") ? `\n${KEYS_MISSING}.` : "";

  if (!o.check) {
    out(`Skipped herdr-app check (--no-check).${keysNote}`);
    return EXIT.ok;
  }
  const problem = check(app);
  if (problem) {
    err(`herdr-app check failed: ${problem}. The install stays in place.`);
    printRollback(result.done, app, result.backup);
    return EXIT.checkFailed;
  }
  out(`herdr-app check passed. lazuli is installed.${keysNote}`);
  return EXIT.ok;
}

// True when this file is the script node was started with.
function isEntry() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isEntry()) process.exitCode = main(process.argv.slice(2), process.env);
