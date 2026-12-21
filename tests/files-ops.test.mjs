import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import { FOLDER_MARKERS } from '../mods/lazuli/core/file-icons.js';

// The real sh scripts of views/files-ops.js, run through a herdr stub that execs them on this machine
// (fixtures/files-ops/). Each test works in a fresh temp folder, also the working folder of every script it runs, so
// an injected command would leave a file the snapshot sees.
register('./fixtures/files-ops/hooks.mjs', import.meta.url);
const ops = await import('../mods/lazuli/views/files-ops.js');
const renamed = () => (globalThis.__lazuliRenamed ??= []);

// A tree as text: each path below the root ("/"-joined) -> "dir", "file:<contents>" or "link:<target text>".
function snap(root) {
  const out = {};
  const walk = (rel) => {
    for (const name of fs.readdirSync(rel ? `${root}/${rel}` : root)) {
      const r = rel ? `${rel}/${name}` : name;
      const abs = `${root}/${r}`;
      const st = fs.lstatSync(abs);
      if (st.isSymbolicLink()) out[r] = `link:${fs.readlinkSync(abs)}`;
      else if (st.isDirectory()) { out[r] = 'dir'; walk(r); }
      else out[r] = `file:${fs.readFileSync(abs, 'utf8')}`;
    }
  };
  walk('');
  return out;
}
function make(root, layout) {
  for (const rel of Object.keys(layout).sort()) {
    const abs = `${root}/${rel}`; const v = layout[rel];
    if (v === 'dir') fs.mkdirSync(abs);
    else if (v.startsWith('file:')) fs.writeFileSync(abs, v.slice(5));
    else if (v.startsWith('link:')) fs.symlinkSync(v.slice(5), abs);
    else throw new Error(`layout ${rel}: ${v}`);
  }
  assert.deepEqual(snap(root), layout, 'fixture as laid out');
}
// `layout` with the entry `from` (and all below it) at `to`.
const relocate = (layout, from, to) => Object.fromEntries(Object.entries(layout).map(([k, v]) => [k === from || k.startsWith(`${from}/`) ? to + k.slice(from.length) : k, v]));
async function inTmp(layout, fn) {
  const root = fs.mkdtempSync(os.tmpdir() + '/lz-files-ops-');
  const cwd = process.cwd();
  renamed().length = 0;
  try {
    process.chdir(root);
    const l = typeof layout === 'function' ? layout(root) : layout;
    make(root, l);
    await fn(root, l);
  } finally {
    process.chdir(cwd);
    fs.rmSync(root, { recursive: true, force: true });
  }
}
// A refused move: exactly `want`, nothing on disk changed, no tab followed.
async function refuses(root, layout, from, into, want) {
  assert.deepEqual(await ops.moveEntry(from, into), want, `${from} -> ${into}`);
  assert.deepEqual(snap(root), layout, `${from} -> ${into}: nothing changed`);
  assert.deepEqual(renamed(), [], `${from} -> ${into}: no tab follows a refusal`);
}
const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const entry = (name, dir, present = []) => ({ name, dir, markers: FOLDER_MARKERS.filter((m) => present.includes(m)) });
// Runs `fn` with the scripts' environment changed: `shims` ({name: sh body}) as executables in a fresh temp folder put
// first on PATH, and `env(bin)` merged over it (undefined unsets a name). Never the real HOME.
async function withShims(shims, env, fn) {
  const bin = fs.mkdtempSync(os.tmpdir() + '/lz-files-ops-');
  try {
    for (const [name, body] of Object.entries(shims)) { fs.writeFileSync(`${bin}/${name}`, `#!/bin/sh\n${body}\n`); fs.chmodSync(`${bin}/${name}`, 0o755); }
    globalThis.__lazuliExecEnv = { PATH: `${bin}:${process.env.PATH}`, ...env(bin) };
    await fn(bin);
  } finally {
    delete globalThis.__lazuliExecEnv;
    fs.rmSync(bin, { recursive: true, force: true });
  }
}
// What directory(`root/rel`) lists by `layout` (no links below `rel`): a folder's markers as present, unless
// `guarded(name)`, then [].
const listing = (layout, rel, guarded = () => false) => Object.keys(layout).filter((k) => k.startsWith(`${rel}/`) && !k.slice(rel.length + 1).includes('/') && !k.endsWith('/.git'))
  .map((k) => { const name = k.slice(rel.length + 1); const dir = layout[k] === 'dir'; return { name, dir, markers: dir && !guarded(name) ? FOLDER_MARKERS.filter((m) => `${k}/${m}` in layout) : [] }; }).sort(byName);
const PROTECTED = ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Movies', 'Music', 'Library'];
const project = (rel) => ({ [rel]: 'dir', [`${rel}/package.json`]: 'file:{}', [`${rel}/.git`]: 'dir' });
const HOME_LAYOUT = Object.assign({ home: 'dir', 'home/note.txt': 'file:n', homelink: 'link:home', elsewhere: 'dir', 'elsewhere/Library': 'dir', 'home/proj/Library': 'dir' },
  ...[...PROTECTED, 'proj', 'Documents-not', 'Musicx', '.config', 'Libraryx', 'Library/Caches', 'Library/Caches/deep', 'Library/Application Support', 'proj/Library/x', 'Libraryx/y'].map((n) => project(`home/${n}`)),
  project('elsewhere/Library/x'));
const NONE = () => false;
const HOME = (name) => PROTECTED.includes(name);
const ALL = () => true;

test('directory: markers as present, in FOLDER_MARKERS order; .git left out; links and files', async () => {
  const all = Object.fromEntries([...FOLDER_MARKERS].reverse().map((m) => [`all/${m}`, m === '.git' ? 'dir' : `file:${m}`]));
  await inTmp({
    all: 'dir', ...all,
    some: 'dir', 'some/package.json': 'file:{}', 'some/Cargo.toml': 'file:', 'some/.git': 'dir', 'some/README.md': 'file:r', 'some/deep': 'dir', 'some/deep/go.mod': 'file:m',
    worktree: 'dir', 'worktree/.git': 'file:gitdir: /elsewhere/.git/worktrees/w',
    dangling: 'dir', 'dangling/pyproject.toml': 'link:missing-target',
    deeponly: 'dir', 'deeponly/sub': 'dir', 'deeponly/sub/package.json': 'file:{}',
    empty: 'dir', '.github': 'dir', '.git': 'dir', '.git/HEAD': 'file:ref', '.gitignore': 'file:x', '.git2': 'file:',
    'plain.txt': 'file:p', 'package.json': 'file:{}', tolink: 'link:some', filelink: 'link:plain.txt', broken: 'link:nowhere',
  }, async (root, layout) => {
    assert.deepEqual((await ops.directory(root)).sort(byName), [
      entry('all', true, FOLDER_MARKERS), entry('some', true, ['.git', 'Cargo.toml', 'package.json']), entry('worktree', true, ['.git']),
      entry('dangling', true, ['pyproject.toml']), entry('deeponly', true), entry('empty', true), entry('.github', true), entry('.gitignore', false),
      entry('.git2', false), entry('plain.txt', false), entry('package.json', false), entry('tolink', true, ['.git', 'Cargo.toml', 'package.json']),
      entry('filelink', false), entry('broken', false),
    ].sort(byName));
    assert.deepEqual((await ops.directory(`${root}/all`)).find((e) => e.name === 'package.json'), entry('package.json', false));
    assert.equal((await ops.directory(`${root}/all`)).length, FOLDER_MARKERS.length - 1, '.git left out of a listing');
    assert.deepEqual((await ops.directory(`${root}/some`)).sort(byName), [entry('Cargo.toml', false), entry('README.md', false), entry('deep', true, ['go.mod']), entry('package.json', false)]);
    assert.deepEqual(await ops.directory(`${root}/empty`), []);
    assert.deepEqual(snap(root), layout, 'listing writes nothing');
  });
});

test('directory: odd names round-trip and run nothing', async () => {
  const names = ['with space', "quote'single", 'quote"double', '$(touch pwned)', '`touch pwned2`', '$HOME', '-n', '--', '*', '?x', '[ab]', 'semi;colon && touch pwned3',
    'back\\slash', '100%s', 'tab\there', 'unicode 한글 ✓', '.hidden', '..dots', '...', 'trailing ', ' leading', '|pipe>out'];
  await inTmp({
    ...Object.fromEntries(names.map((n) => [n, `file:${n}`])),
    '$(touch pwned) dir': 'dir', '$(touch pwned) dir/package.json': 'file:{}', '$(touch pwned) dir/.git': 'file:gitdir: x',
    'quote\'"dir`x`': 'dir', 'quote\'"dir`x`/Cargo.toml': 'link:nowhere',
  }, async (root, layout) => {
    assert.deepEqual((await ops.directory(root)).sort(byName), [
      ...names.map((n) => entry(n, false)), entry('$(touch pwned) dir', true, ['.git', 'package.json']), entry('quote\'"dir`x`', true, ['Cargo.toml']),
    ].sort(byName));
    assert.deepEqual(await ops.directory(`${root}/$(touch pwned) dir`), [entry('package.json', false)]);
    assert.deepEqual(snap(root), layout, 'no side files');
  });
});

test('directory: throws for anything but a folder', async () => {
  await inTmp({ 'plain.txt': 'file:p', broken: 'link:nowhere', filelink: 'link:plain.txt' }, async (root, layout) => {
    for (const p of ['plain.txt', 'missing', 'broken', 'filelink', 'missing/deeper']) await assert.rejects(ops.directory(`${root}/${p}`), Error, p);
    assert.deepEqual(snap(root), layout);
  });
});

test('moveEntry: a file into a folder, the same file at its new path', async () => {
  await inTmp({ 'a.txt': 'file:A', dst: 'dir', 'dst/keep': 'file:K', 'a.txtx': 'file:prefix sibling' }, async (root, layout) => {
    const ino = fs.statSync(`${root}/a.txt`).ino;
    assert.deepEqual(await ops.moveEntry(`${root}/a.txt`, `${root}/dst`), { ok: true, to: `${root}/dst/a.txt` });
    assert.deepEqual(snap(root), relocate(layout, 'a.txt', 'dst/a.txt'));
    assert.equal(fs.statSync(`${root}/dst/a.txt`).ino, ino, 'moved, not copied');
    assert.deepEqual(renamed(), [[`${root}/a.txt`, `${root}/dst/a.txt`, { on: null }]]);
  });
});

test('moveEntry: a folder into a folder with everything in it; up a level; a prefix sibling is not inside', async () => {
  await inTmp({
    src: 'dir', 'src/f.txt': 'file:F', 'src/.dot': 'file:D', 'src/empty': 'dir', 'src/deep': 'dir', 'src/deep/x': 'dir', 'src/deep/x/y.txt': 'file:Y', 'src/ln': 'link:f.txt',
    srcx: 'dir', 'srcx/z': 'file:Z', dst: 'dir', a: 'dir', 'a/f': 'file:1', ab: 'dir',
  }, async (root, layout) => {
    const ino = fs.statSync(`${root}/src`).ino;
    assert.deepEqual(await ops.moveEntry(`${root}/src`, `${root}/dst`), { ok: true, to: `${root}/dst/src` });
    let want = relocate(layout, 'src', 'dst/src');
    assert.deepEqual(snap(root), want);
    assert.equal(fs.statSync(`${root}/dst/src`).ino, ino, 'moved, not copied');
    assert.deepEqual(await ops.moveEntry(`${root}/a`, `${root}/ab`), { ok: true, to: `${root}/ab/a` });
    want = relocate(want, 'a', 'ab/a');
    assert.deepEqual(await ops.moveEntry(`${root}/dst/src/deep`, root), { ok: true, to: `${root}/deep` });
    want = relocate(want, 'dst/src/deep', 'deep');
    assert.deepEqual(await ops.moveEntry(`${root}/deep/x/y.txt`, root), { ok: true, to: `${root}/y.txt` });
    want = relocate(want, 'deep/x/y.txt', 'y.txt');
    assert.deepEqual(snap(root), want);
    assert.deepEqual(renamed(), [
      [`${root}/src`, `${root}/dst/src`, { on: null }], [`${root}/a`, `${root}/ab/a`, { on: null }],
      [`${root}/dst/src/deep`, `${root}/deep`, { on: null }], [`${root}/deep/x/y.txt`, `${root}/y.txt`, { on: null }],
    ]);
  });
});

test('moveEntry: a destination with trailing slashes; odd names run nothing', async () => {
  const odd = '$(touch pwned) \'q" `touch pwned2` ;x';
  await inTmp({ 'a.txt': 'file:A', dst: 'dir', d: 'dir', 'd/f': 'file:F', [odd]: `file:${odd}`, '`touch pwned3` dir': 'dir', '-n': 'dir', '-n/g': 'file:G', 'a b': 'dir' }, async (root, layout) => {
    assert.deepEqual(await ops.moveEntry(`${root}/a.txt`, `${root}/dst/`), { ok: true, to: `${root}/dst/a.txt` });
    assert.deepEqual(await ops.moveEntry(`${root}/d`, `${root}/dst//`), { ok: true, to: `${root}/dst/d` });
    assert.deepEqual(await ops.moveEntry(`${root}/${odd}`, `${root}/\`touch pwned3\` dir`), { ok: true, to: `${root}/\`touch pwned3\` dir/${odd}` });
    assert.deepEqual(await ops.moveEntry(`${root}/-n`, `${root}/a b`), { ok: true, to: `${root}/a b/-n` });
    let want = relocate(layout, 'a.txt', 'dst/a.txt');
    want = relocate(want, 'd', 'dst/d');
    want = relocate(want, odd, `\`touch pwned3\` dir/${odd}`);
    want = relocate(want, '-n', 'a b/-n');
    assert.deepEqual(snap(root), want, 'moved, and no side files');
    assert.deepEqual(renamed().map(([, to, o]) => [to, o]), [[`${root}/dst/a.txt`, { on: null }], [`${root}/dst/d`, { on: null }], [`${root}/\`touch pwned3\` dir/${odd}`, { on: null }], [`${root}/a b/-n`, { on: null }]]);
  });
});

test('moveEntry: a taken name refuses and never overwrites', async () => {
  await inTmp({
    'a.txt': 'file:new', dst: 'dir', 'dst/a.txt': 'file:old', src: 'dir', 'src/f': 'file:mine', 'dst/src': 'dir', 'dst/src/g': 'file:theirs',
    'dst/empty': 'dir', empty: 'dir', x: 'file:a file', 'dst/x': 'dir', y: 'dir', 'y/z': 'file:z', 'dst/y': 'file:other file',
    l: 'file:L', 'dst/l': 'link:nowhere', sl: 'link:a.txt', 'dst/sl': 'file:other', fl: 'link:src', 'dst/fl': 'dir',
  }, async (root, layout) => {
    for (const name of ['a.txt', 'src', 'empty', 'x', 'y', 'l', 'sl', 'fl']) await refuses(root, layout, `${root}/${name}`, `${root}/dst`, { taken: true });
    // Into the folder it is already in: its own name is taken there.
    for (const name of ['a.txt', 'src', 'x', 'y']) await refuses(root, layout, `${root}/dst/${name}`, `${root}/dst`, { taken: true });
  });
});

test('moveEntry: a folder into itself or anywhere below it, links leading inside too, refuses', async () => {
  await inTmp((root) => ({
    src: 'dir', 'src/f': 'file:F', 'src/sub': 'dir', 'src/sub/deeper': 'dir', 'src/sub/deeper/g': 'file:G',
    in: `link:${root}/src/sub`, rel: 'link:src/sub/deeper', self: 'link:src', 'src/sub/back': 'link:../../src',
  }), async (root, layout) => {
    const physical = fs.realpathSync(root);
    for (const [from, into] of [['src', 'src'], ['src', 'src/sub'], ['src', 'src/sub/deeper'], ['src', 'in'], ['src', 'rel'], ['src', 'self'], ['src', 'src/./sub/'],
      ['src/sub', 'src/sub/deeper'], ['src/sub', 'rel'], ['src/sub', 'src/sub/back/sub'], ['src', 'src/sub/back']]) {
      await refuses(root, layout, `${root}/${from}`, `${root}/${into}`, { inside: true });
    }
    // The same folder by another spelling of its path (macOS: /var is /private/var).
    await refuses(root, layout, `${physical}/src`, `${root}/src/sub`, { inside: true });
    await refuses(root, layout, `${root}/src`, `${physical}/in`, { inside: true });
  });
});

test('moveEntry: a missing entry, a missing destination or one that is no folder refuses as missing', async () => {
  await inTmp({ 'a.txt': 'file:A', dst: 'dir', afile: 'file:F', dl: 'link:nowhere', fl: 'link:afile', src: 'dir', 'src/f': 'file:F' }, async (root, layout) => {
    for (const [from, into] of [['gone.txt', 'dst'], ['gone', 'nodir'], ['a.txt', 'nodir'], ['a.txt', 'afile'], ['a.txt', 'dl'], ['a.txt', 'fl'],
      ['src', 'afile'], ['src', 'nodir/deeper'], ['src', 'dl'], ['dst/gone', 'src']]) {
      await refuses(root, layout, `${root}/${from}`, `${root}/${into}`, { missing: true });
    }
  });
});

test('moveEntry: a link moves as a link, its target text unchanged', async () => {
  await inTmp((root) => ({ dl: 'link:nowhere/../x', fl: 'link:src', abs: `link:${root}/src`, src: 'dir', 'src/f': 'file:F', tosrc: 'link:src', dst: 'dir' }), async (root, layout) => {
    let want = layout;
    for (const [name, into] of [['dl', 'dst'], ['fl', 'dst'], ['abs', 'dst'], ['tosrc', 'src']]) {
      const text = fs.readlinkSync(`${root}/${name}`);
      assert.deepEqual(await ops.moveEntry(`${root}/${name}`, `${root}/${into}`), { ok: true, to: `${root}/${into}/${name}` }, name);
      assert.ok(fs.lstatSync(`${root}/${into}/${name}`).isSymbolicLink(), `${name} is still a link`);
      assert.equal(fs.readlinkSync(`${root}/${into}/${name}`), text, name);
      want = relocate(want, name, `${into}/${name}`);
    }
    assert.deepEqual(snap(root), want, 'what the links lead to is untouched');
    assert.equal(renamed().length, 4);
  });
});

test('moveEntry: anything but a link onto another file system refuses as device', async (t) => {
  let other = false;
  let writable = true;
  try { other = fs.statSync('/dev').dev !== fs.statSync(os.tmpdir()).dev; } catch {}
  try { fs.accessSync('/dev', fs.constants.W_OK); } catch { writable = false; }
  if (!other) return t.skip('/dev is not another file system here');
  if (writable) return t.skip('/dev is writable here (root?): a broken check could create entries in it');
  await inTmp({ 'lz-files-ops-probe.txt': 'file:A', 'lz-files-ops-probe': 'dir', 'lz-files-ops-probe/f': 'file:F', 'lz-files-ops-probe/sub': 'dir' }, async (root, layout) => {
    for (const name of ['lz-files-ops-probe.txt', 'lz-files-ops-probe']) {
      await refuses(root, layout, `${root}/${name}`, '/dev', { device: true });
      assert.equal(fs.existsSync(`/dev/${name}`), false, `/dev/${name}`);
    }
  });
});

test('renameEntry: renames, and never over a taken name', async () => {
  await inTmp({ 'a.txt': 'file:A', 'b.txt': 'file:B', d: 'dir', 'd/f': 'file:F', e: 'dir', 'e/g': 'file:G' }, async (root, layout) => {
    for (const [from, to] of [['a.txt', 'b.txt'], ['d', 'e'], ['a.txt', 'e'], ['d', 'b.txt']]) {
      assert.deepEqual(await ops.renameEntry(`${root}/${from}`, `${root}/${to}`), { taken: true }, `${from} -> ${to}`);
      assert.deepEqual(snap(root), layout, `${from} -> ${to}: nothing changed`);
    }
    assert.deepEqual(renamed(), []);
    assert.equal((await ops.renameEntry(`${root}/a.txt`, `${root}/c.txt`)).ok, true);
    assert.equal((await ops.renameEntry(`${root}/d`, `${root}/n`)).ok, true);
    assert.deepEqual(snap(root), relocate(relocate(layout, 'a.txt', 'c.txt'), 'd', 'n'));
    assert.deepEqual(renamed(), [[`${root}/a.txt`, `${root}/c.txt`, { on: null }], [`${root}/d`, `${root}/n`, { on: null }]]);
  });
});

test('directory: on macOS the protected folders of HOME and everything in HOME/Library are not looked into', async () => {
  await inTmp(HOME_LAYOUT, async (root, layout) => {
    const list = async (rel, guarded, at = `${root}/${rel}`) => assert.deepEqual((await ops.directory(at)).sort(byName), listing(layout, rel, guarded), `${at} ${JSON.stringify(globalThis.__lazuliExecEnv?.HOME)}`);
    const home = `${root}/home`;
    await withShims({ uname: 'echo Darwin' }, () => ({ HOME: home }), async () => {
      for (const at of [home, `${home}/`, `${home}//`, `${root}/homelink`, `${root}/homelink/`]) await list('home', HOME, at);
      await list('home/Library', ALL); await list('home/Library/Caches', ALL); await list('home/Library', ALL, `${root}/homelink/Library/`);
      // Lookalikes: another Library, a folder below a project, a name that only starts like Library.
      for (const rel of ['elsewhere/Library', 'home/proj/Library', 'home/Libraryx', 'home/proj', 'home/Documents-not']) await list(rel, NONE);
    });
    // HOME itself given through a link, or with a trailing slash.
    for (const h of [`${root}/homelink`, `${home}/`]) await withShims({ uname: 'echo Darwin' }, () => ({ HOME: h }), async () => { await list('home', HOME); await list('home/Library', ALL); await list('home/proj', NONE); });
    // No HOME, an empty one or one that is gone: the home rule is off.
    for (const h of [undefined, '', `${root}/gone`]) await withShims({ uname: 'echo Darwin' }, () => ({ HOME: h }), async () => { await list('home', NONE); await list('home/Library', NONE); await list('home/Library/Caches', NONE); });
    // Not macOS: nothing is skipped.
    await withShims({ uname: 'echo Linux' }, () => ({ HOME: home }), async () => { await list('home', NONE); await list('home/Library', NONE); await list('home', NONE, `${root}/homelink`); });
    // This machine's own uname.
    await withShims({}, () => ({ HOME: home }), async () => { await list('home', process.platform === 'darwin' ? HOME : NONE); await list('home/Library', process.platform === 'darwin' ? ALL : NONE); });
    assert.deepEqual(snap(root), layout, 'listing writes nothing');
  });
});

test('directory: /Volumes on macOS lists every child without markers', async (t) => {
  if (process.platform !== 'darwin') return t.skip('/Volumes is macOS only');
  if (!fs.existsSync('/Volumes')) return t.skip('no /Volumes here');
  const kids = await ops.directory('/Volumes');
  for (const k of kids) assert.deepEqual(k.markers, [], k.name);
  await withShims({}, () => ({ HOME: '/Volumes' }), async () => { for (const k of await ops.directory('/Volumes')) assert.deepEqual(k.markers, [], `HOME=/Volumes ${k.name}`); });
});

// stat as a broken system's: GNU `-c` fails, `-f` exits 0 printing LZ_STAT's kind of output, by path; each call logged.
const STAT = [
  'printf "%s\\n" "$*" >> "$LZ_SHIM_LOG"',
  'case "$1" in -c) exit 1;; esac',
  'for last; do :; done',
  'n=$(printf %s "$last" | cksum); n=${n%%[!0-9]*}',
  'case "$LZ_STAT" in multi) printf "%s\\n7\\n" "$n";; junk) printf "disk%s\\n" "$n";; number) printf "%s\\n" "$n";; esac',
  'exit 0',
].join('\n');

test('moveEntry: a device stat cannot tell as one number is unknown, and the move goes ahead', async () => {
  const layout = { 'a.txt': 'file:A', src: 'dir', 'src/f': 'file:F', 'src/.dot': 'file:D', 'src/empty': 'dir', dst: 'dir', 'dst/keep': 'file:K', 'dst/b.txt': 'file:old', 'b.txt': 'file:new' };
  for (const kind of ['multi', 'junk', 'empty']) {
    await inTmp(layout, async (root) => {
      await withShims({ stat: STAT }, (bin) => ({ LZ_STAT: kind, LZ_SHIM_LOG: `${bin}/log` }), async (bin) => {
        await refuses(root, layout, `${root}/src`, `${root}/src`, { inside: true });
        await refuses(root, layout, `${root}/src`, `${root}/src/empty`, { inside: true });
        await refuses(root, layout, `${root}/b.txt`, `${root}/dst`, { taken: true });
        const ino = { a: fs.statSync(`${root}/a.txt`).ino, src: fs.statSync(`${root}/src`).ino };
        assert.deepEqual(await ops.moveEntry(`${root}/a.txt`, `${root}/dst`), { ok: true, to: `${root}/dst/a.txt` }, kind);
        assert.deepEqual(await ops.moveEntry(`${root}/src`, `${root}/dst`), { ok: true, to: `${root}/dst/src` }, kind);
        assert.deepEqual(snap(root), relocate(relocate(layout, 'a.txt', 'dst/a.txt'), 'src', 'dst/src'), kind);
        assert.equal(fs.statSync(`${root}/dst/a.txt`).ino, ino.a); assert.equal(fs.statSync(`${root}/dst/src`).ino, ino.src);
        assert.equal(renamed().length, 2);
        assert.match(fs.readFileSync(`${bin}/log`, 'utf8'), /^-f %d -- /m, `${kind}: the shim answered the device check`);
      });
    });
  }
  // The same shim giving one number per path: two different devices, so the check really reads it.
  await inTmp(layout, async (root) => {
    await withShims({ stat: STAT }, (bin) => ({ LZ_STAT: 'number', LZ_SHIM_LOG: `${bin}/log` }), async () => {
      for (const name of ['a.txt', 'src']) await refuses(root, layout, `${root}/${name}`, `${root}/dst`, { device: true });
    });
  });
});

// A copy must never follow a tab or leave its private holding folder behind.
function copyClean(dest) {
  assert.deepEqual(renamed(), []);
  if (fs.existsSync(dest) && fs.statSync(dest).isDirectory()) {
    assert.deepEqual(fs.readdirSync(dest).filter((name) => name.startsWith('.lazuli-copy-')), []);
  }
}
async function copyChecked(source, dest) {
  const parent = source.replace(/\/+$/, '').replace(/\/[^/]+$/, '');
  const before = snap(parent);
  const result = await ops.copyEntry(source, dest);
  assert.deepEqual(snap(parent), before, 'source tree unchanged');
  copyClean(dest);
  return result;
}

test('copyEntry 1: file bytes, independent inode, mode and timestamp', async () => {
  await inTmp({src:'dir','src/a':'file:hello',dst:'dir'}, async (root) => {
    const source = `${root}/src/a`, dest = `${root}/dst`;
    fs.chmodSync(source, 0o640);
    fs.utimesSync(source, 946684800, 946684800);
    const before = fs.statSync(source);
    assert.deepEqual(await copyChecked(source, dest), {ok:true,to:`${dest}/a`});
    const copied = fs.statSync(`${dest}/a`);
    assert.equal(fs.readFileSync(`${dest}/a`, 'utf8'), 'hello');
    assert.notEqual(copied.ino, before.ino);
    assert.equal(copied.nlink, 1);
    assert.equal(copied.mode & 0o777, before.mode & 0o777);
    assert.equal(copied.mtimeMs, before.mtimeMs);
  });
});

test('copyEntry 2: nested tree, dot files, empty directories and links', async () => {
  const layout = {src:'dir','src/tree':'dir','src/tree/.hidden':'file:h','src/tree/empty':'dir','src/tree/nested':'dir','src/tree/nested/data':'file:content','src/tree/nested/link':'link:../.hidden',dst:'dir'};
  await inTmp(layout, async (root) => {
    assert.deepEqual(await copyChecked(`${root}/src/tree`, `${root}/dst`), {ok:true,to:`${root}/dst/tree`});
    assert.deepEqual(snap(`${root}/dst/tree`), snap(`${root}/src/tree`));
  });
});

test('copyEntry 3: top-level links retain target text without touching targets', async () => {
  await inTmp((root) => ({src:'dir',dst:'dir',target:'dir','target/file':'file:original','src/dangling':'link:missing','src/file':'link:../target/file','src/folder':'link:../target','src/absolute':`link:${root}/target/file`}), async (root) => {
    const target = snap(`${root}/target`);
    for (const name of ['dangling','file','folder','absolute']) {
      assert.deepEqual(await copyChecked(`${root}/src/${name}`, `${root}/dst`), {ok:true,to:`${root}/dst/${name}`});
      assert.equal(fs.readlinkSync(`${root}/dst/${name}`), fs.readlinkSync(`${root}/src/${name}`));
      assert.deepEqual(snap(`${root}/target`), target);
    }
  });
});

test('copyEntry 4: every source and destination kind refuses a taken name; same folder refuses', async () => {
  for (const sourceKind of ['file:s','dir','link:nowhere']) for (const destKind of ['file:d','dir','link:missing']) {
    await inTmp({src:'dir','src/item':sourceKind,dst:'dir','dst/item':destKind}, async (root) => {
      const before = snap(root);
      assert.deepEqual(await copyChecked(`${root}/src/item`, `${root}/dst`), {taken:true});
      assert.deepEqual(snap(root), before);
      assert.deepEqual(await ops.copyEntry(`${root}/src/item`, `${root}/src`), {taken:true});
      assert.deepEqual(snap(root), before);
      copyClean(`${root}/src`);
    });
  }
});

test('copyEntry 5: self, descendants, links into descendants and physical aliases refuse inside', async () => {
  await inTmp({src:'dir','src/tree':'dir','src/tree/child':'dir',alias:'link:src/tree',inside:'link:src/tree/child'}, async (root) => {
    const before = snap(root);
    for (const dest of [`${root}/src/tree`,`${root}/src/tree/child`,`${root}/inside`,`${root}/alias/child`]) {
      assert.deepEqual(await ops.copyEntry(`${root}/src/tree`, dest), {inside:true});
      assert.deepEqual(snap(root), before);
      copyClean(dest);
    }
    assert.deepEqual(await ops.copyEntry(`${root}/alias`, `${root}/src/tree/child`), {ok:true,to:`${root}/src/tree/child/alias`});
    assert.equal(fs.readlinkSync(`${root}/src/tree/child/alias`), 'src/tree');
    fs.unlinkSync(`${root}/src/tree/child/alias`);
    assert.deepEqual(snap(root), before);
    copyClean(`${root}/src/tree/child`);
  });
});

test('copyEntry 6: missing source or missing, file, dangling destination', async () => {
  await inTmp({src:'dir','src/a':'file:a',dst:'dir',file:'file:x',dangling:'link:absent'}, async (root) => {
    const before = snap(root);
    for (const [source,dest] of [[`${root}/src/gone`,`${root}/dst`],[`${root}/src/a`,`${root}/gone`],[`${root}/src/a`,`${root}/file`],[`${root}/src/a`,`${root}/dangling`]]) {
      assert.deepEqual(await ops.copyEntry(source,dest), {missing:true});
      assert.deepEqual(snap(root),before);
      copyClean(`${root}/dst`);
    }
  });
});

test('copyEntry 7: invalid paths never invoke a shell', async () => {
  await inTmp({dst:'dir'}, async (root) => {
    const before = snap(root);
    await withShims({sh:'echo invoked > \"$MARKER\"; exit 1'}, () => ({MARKER:`${root}/invoked`}), async () => {
      for (const source of ['/','relative','a/b','/a/.','/a/..']) assert.deepEqual(await ops.copyEntry(source,`${root}/dst`), {invalid:true});
    });
    assert.deepEqual(snap(root),before);
    copyClean(`${root}/dst`);
  });
});

test('copyEntry 8: shell metacharacters, Unicode, leading dash and trailing slashes', async () => {
  const name = '- quote \\u0027 $(touch INJECTED) `touch BAD` 한글';
  const destName = 'dest \\u0027 $(touch WRONG) 한글';
  await inTmp({src:'dir',[`src/${name}`]:'dir',[`src/${name}/data`]:'file:ok',[destName]:'dir'}, async (root) => {
    assert.deepEqual(await copyChecked(`${root}/src/${name}///`,`${root}/${destName}///`), {ok:true,to:`${root}/${destName}/${name}`});
    assert.deepEqual(snap(`${root}/${destName}/${name}`), {data:'file:ok'});
    assert.equal(fs.existsSync(`${root}/INJECTED`),false);
    assert.equal(fs.existsSync(`${root}/BAD`),false);
    assert.equal(fs.existsSync(`${root}/WRONG`),false);
  });
});

test('copyEntries 9: ordered results and callbacks continue after taken and missing', async () => {
  await inTmp({src:'dir','src/a':'file:a','src/b':'file:b','src/c':'file:c',other:'dir','other/a':'file:other',dst:'dir','dst/b':'file:existing'}, async (root) => {
    const before = snap(`${root}/src`), other = snap(`${root}/other`);
    const sources = ['a','b','missing','c'].map((x) => `${root}/src/${x}`).concat(`${root}/other/a`);
    const calls = [];
    const results = await ops.copyEntries(sources,`${root}/dst`,undefined,(answer,index) => calls.push([answer,index]));
    assert.deepEqual(results, [{from:sources[0],ok:true,to:`${root}/dst/a`},{from:sources[1],taken:true},{from:sources[2],missing:true},{from:sources[3],ok:true,to:`${root}/dst/c`},{from:sources[4],taken:true}]);
    assert.deepEqual(calls,results.map((answer,index) => [answer,index]));
    assert.deepEqual(snap(`${root}/src`),before);
    assert.deepEqual(snap(`${root}/other`),other);
    assert.deepEqual(snap(`${root}/dst`),{a:'file:a',b:'file:existing',c:'file:c'});
    copyClean(`${root}/dst`);
  });
});

test('copyEntry 10: destination created during copy wins without overwrite', async () => {
  await inTmp({src:'dir','src/a':'file:source',dst:'dir'}, async (root) => {
    await withShims({cp:`/bin/cp "$@" || exit $?
printf rival > "$RIVAL"`}, () => ({RIVAL:`${root}/dst/a`}), async () => {
      assert.deepEqual(await copyChecked(`${root}/src/a`,`${root}/dst`),{taken:true});
    });
    assert.equal(fs.readFileSync(`${root}/dst/a`,'utf8'),'rival');
  });
});

test('copyEntry 11: unreadable nested file fails atomically and cleans read-only staging', async (t) => {
  if (process.getuid?.() === 0) return t.skip('root can read mode 000 files');
  await inTmp({src:'dir','src/tree':'dir','src/tree/locked':'dir','src/tree/locked/file':'file:secret',dst:'dir'}, async (root) => {
    const file = `${root}/src/tree/locked/file`, dir = `${root}/src/tree/locked`;
    fs.chmodSync(file,0); fs.chmodSync(dir,0o555);
    try {
      const result = await ops.copyEntry(`${root}/src/tree`,`${root}/dst`);
      assert.equal(typeof result.failed,'string');
      assert.equal(fs.existsSync(`${root}/dst/tree`),false);
      assert.equal(fs.statSync(file).mode & 0o777,0);
      assert.equal(fs.statSync(dir).mode & 0o777,0o555);
      copyClean(`${root}/dst`);
    } finally { fs.chmodSync(dir,0o755); fs.chmodSync(file,0o644); }
    assert.deepEqual(snap(`${root}/src/tree`),{locked:'dir','locked/file':'file:secret'});
  });
});

test('copyEntry 12: read-only top folder stays read-only', async () => {
  await inTmp({src:'dir','src/tree':'dir','src/tree/a':'file:a',dst:'dir'}, async (root) => {
    const source = `${root}/src/tree`;
    fs.chmodSync(source,0o555);
    try {
      assert.deepEqual(await copyChecked(source,`${root}/dst`),{ok:true,to:`${root}/dst/tree`});
      assert.equal(fs.statSync(source).mode & 0o777,0o555);
      assert.equal(fs.statSync(`${root}/dst/tree`).mode & 0o777,0o555);
      assert.deepEqual(snap(`${root}/dst/tree`),{a:'file:a'});
    } finally {
      fs.chmodSync(source,0o755);
      if (fs.existsSync(`${root}/dst/tree`)) fs.chmodSync(`${root}/dst/tree`,0o755);
    }
  });
});

test('copyEntry 13: macOS immutable flag does not leave a holding folder', async (t) => {
  if (process.platform !== 'darwin') return t.skip('macOS chflags only');
  const { spawnSync } = await import('node:child_process');
  await inTmp({src:'dir','src/a':'file:locked',dst:'dir'}, async (root) => {
    const source = `${root}/src/a`, copy = `${root}/dst/a`;
    assert.equal(spawnSync('chflags',['uchg',source]).status,0);
    try {
      assert.deepEqual(await copyChecked(source,`${root}/dst`),{ok:true,to:copy});
      assert.equal(fs.readFileSync(copy,'utf8'),'locked');
    } finally {
      spawnSync('chflags',['nouchg',source]);
      if (fs.existsSync(copy)) spawnSync('chflags',['nouchg',copy]);
    }
  });
});

test('copyEntry 14: FIFO returns without hanging', {timeout:5000}, async (t) => {
  const { spawnSync } = await import('node:child_process');
  await inTmp({src:'dir',dst:'dir'}, async (root) => {
    const fifo = `${root}/src/pipe`, dest = `${root}/dst`;
    const made = spawnSync('mkfifo',[fifo]);
    if (made.error?.code === 'ENOENT') return t.skip('mkfifo unavailable');
    assert.equal(made.status,0);
    const before = fs.lstatSync(fifo);
    const result = await ops.copyEntry(fifo,dest);
    assert.ok(result.ok === true || typeof result.failed === 'string');
    assert.ok(fs.lstatSync(fifo).isFIFO());
    assert.equal(fs.lstatSync(fifo).ino,before.ino);
    if (result.ok) assert.ok(fs.lstatSync(`${dest}/pipe`).isFIFO());
    copyClean(dest);
  });
});

test('copyEntry: top-level and nested links preserve trailing newline bytes', async () => {
  await inTmp({src:'dir','src/one':'link:target\n','src/two':'link:a\n\n','src/tree':'dir','src/tree/nested':'link:a\n\n',dst:'dir'}, async (root) => {
    const sourceBefore = snap(`${root}/src`);
    for (const name of ['one','two','tree']) {
      const source = `${root}/src/${name}`;
      assert.deepEqual(await copyChecked(source,`${root}/dst`),{ok:true,to:`${root}/dst/${name}`});
      const rel = name === 'tree' ? 'tree/nested' : name;
      assert.deepEqual(fs.readlinkSync(`${root}/dst/${rel}`,{encoding:'buffer'}),fs.readlinkSync(`${root}/src/${rel}`,{encoding:'buffer'}));
    }
    assert.deepEqual(snap(`${root}/src`),sourceBefore);
    copyClean(`${root}/dst`);
  });
});

test('moveEntry and renameEntry: link target trailing newline survives publication', async () => {
  await inTmp({move:'link:target\n',rename:'link:target\n',dst:'dir'}, async (root) => {
    const moveTarget = fs.readlinkSync(`${root}/move`,{encoding:'buffer'});
    const renameTarget = fs.readlinkSync(`${root}/rename`,{encoding:'buffer'});
    assert.deepEqual(await ops.moveEntry(`${root}/move`,`${root}/dst`),{ok:true,to:`${root}/dst/move`});
    assert.deepEqual(fs.readlinkSync(`${root}/dst/move`,{encoding:'buffer'}),moveTarget);
    assert.equal((await ops.renameEntry(`${root}/rename`,`${root}/renamed`)).ok,true);
    assert.deepEqual(fs.readlinkSync(`${root}/renamed`,{encoding:'buffer'}),renameTarget);
  });
});

test('link publication race: move and rename refuse a newly created directory', async () => {
  const { spawnSync } = await import('node:child_process');
  const realReadlink = process.platform === 'darwin' ? '/usr/bin/readlink' : spawnSync('sh',['-c','command -v readlink'],{encoding:'utf8'}).stdout.trim();
  assert.ok(realReadlink);
  for (const operation of ['move','rename']) {
    await inTmp({src:'dir','src/link':'link:target\n',dst:'dir'}, async (root) => {
      const source = `${root}/src/link`, rival = `${root}/dst/link`;
      await withShims({readlink:'mkdir "$RIVAL"\nexec "$REAL_READLINK" "$@"'}, () => ({RIVAL:rival,REAL_READLINK:realReadlink}), async () => {
        const result = operation === 'move' ? await ops.moveEntry(source,`${root}/dst`) : await ops.renameEntry(source,rival);
        assert.deepEqual(result,{taken:true});
      });
      assert.deepEqual(fs.readdirSync(rival),[]);
      assert.equal(fs.readlinkSync(source),'target\n');
      assert.deepEqual(renamed(),[]);
    });
  }
});

test('link publication race: copy refuses a directory created at the second readlink', async () => {
  const { spawnSync } = await import('node:child_process');
  const realReadlink = process.platform === 'darwin' ? '/usr/bin/readlink' : spawnSync('sh',['-c','command -v readlink'],{encoding:'utf8'}).stdout.trim();
  assert.ok(realReadlink);
  await inTmp({src:'dir','src/link':'link:target\n',dst:'dir'}, async (root) => {
    const source = `${root}/src/link`, rival = `${root}/dst/link`;
    await withShims({readlink:'if [ -e "$COUNT" ]; then mkdir "$RIVAL"; else : > "$COUNT"; fi\nexec "$REAL_READLINK" "$@"'}, (bin) => ({RIVAL:rival,COUNT:`${bin}/count`,REAL_READLINK:realReadlink}), async () => {
      assert.deepEqual(await copyChecked(source,`${root}/dst`),{taken:true});
    });
    assert.deepEqual(fs.readdirSync(rival),[]);
    assert.equal(fs.readlinkSync(source),'target\n');
    copyClean(`${root}/dst`);
  });
});

test('newline-ending folder names: copy and move distinguish descendants from sibling names', async () => {
  for (const operation of ['copy','move']) {
    await inTmp({src:'dir','src/tree\n':'dir','src/tree\n/child':'dir','src/tree\n/file':'file:content','src/tree':'dir'}, async (root) => {
      const source = `${root}/src/tree\n`, child = `${source}/child`, sibling = `${root}/src/tree`;
      const before = snap(root);
      const act = operation === 'copy' ? ops.copyEntry : ops.moveEntry;
      assert.deepEqual(await act(source,child),{inside:true});
      assert.deepEqual(snap(root),before);
      assert.deepEqual(renamed(),[]);
      copyClean(child);
      assert.deepEqual(await act(source,sibling),{ok:true,to:`${sibling}/tree\n`});
      assert.deepEqual(snap(`${sibling}/tree\n`),{child:'dir',file:'file:content'});
      if (operation === 'copy') {
        assert.deepEqual(snap(source),{child:'dir',file:'file:content'});
        copyClean(sibling);
      } else {
        assert.equal(fs.existsSync(source),false);
      }
    });
  }
});

test('copyEntry: swapped holding path preserves replacement and cleans pinned contents', async () => {
  await inTmp({src:'dir','src/item':'file:original',dst:'dir'}, async (root) => {
    const source = `${root}/src/item`, dest = `${root}/dst`, away = `${root}/away`;
    const sourceBefore = snap(`${root}/src`);
    let hold;
    try {
      await withShims({cp:`hold=$(pwd -P)
printf '%s' "$hold" > "$HOLD_RECORD"
mv "$hold" "$AWAY" || exit 1
mkdir "$hold" || exit 1
printf sentinel > "$hold/keep"
chmod 444 "$hold/keep"
/bin/cp "$@"
exit 1`}, (bin) => ({AWAY:away,HOLD_RECORD:`${bin}/hold`}), async (bin) => {
        const result = await ops.copyEntry(source,dest);
        assert.equal(typeof result.failed,'string');
        hold = fs.readFileSync(`${bin}/hold`,'utf8');
        assert.equal(fs.readFileSync(`${hold}/keep`,'utf8'),'sentinel');
        assert.equal(fs.statSync(`${hold}/keep`).mode & 0o777,0o444);
        assert.equal(fs.existsSync(`${away}/item`),false);
        assert.equal(fs.existsSync(`${dest}/item`),false);
        assert.deepEqual(snap(`${root}/src`),sourceBefore);
        assert.deepEqual(renamed(),[]);
      });
    } finally {
      if (hold && fs.existsSync(hold)) fs.rmSync(hold,{recursive:true,force:true});
      if (fs.existsSync(away)) fs.rmSync(away,{recursive:true,force:true});
    }
  });
});

test('copyEntry: failed read-only restoration reports writable copy without losing it', async () => {
  const { spawnSync } = await import('node:child_process');
  const realChmod = spawnSync('sh',['-c','command -v chmod'],{encoding:'utf8'}).stdout.trim();
  assert.ok(realChmod);
  await inTmp({src:'dir','src/tree':'dir','src/tree/file':'file:content',dst:'dir'}, async (root) => {
    const source = `${root}/src/tree`, dest = `${root}/dst`, copied = `${dest}/tree`;
    fs.chmodSync(source,0o555);
    try {
      await withShims({chmod:`for arg do
  if [ "$arg" = u-w ]; then echo 'restore denied' >&2; exit 1; fi
done
exec "$REAL_CHMOD" "$@"`}, () => ({REAL_CHMOD:realChmod}), async () => {
        const result = await copyChecked(source,dest);
        assert.equal(result.ok,true);
        assert.equal(result.to,copied);
        assert.equal(typeof result.writable,'string');
        assert.notEqual(result.writable,'');
      });
      assert.deepEqual(snap(copied),{file:'file:content'});
      assert.equal(fs.statSync(source).mode & 0o777,0o555);
      copyClean(dest);
    } finally {
      fs.chmodSync(source,0o755);
      if (fs.existsSync(copied)) fs.chmodSync(copied,0o755);
    }
  });
});

// FAT/exFAT simulation: every `link` fails as the file system's hard-link refusal does.
const NO_LINK = {link:'echo "link: Operation not supported" >&2; exit 1'};
// A rival lands at the destination (the last argument) just before link fails.
const RIVAL_LINK = {link:'for a do last=$a; done\nprintf rival > "$last"\necho "link: File exists" >&2\nexit 1'};

test('hard links unsupported: copyEntry of a file still copies, leaving no holding folder', async () => {
  await inTmp({src:'dir','src/a':'file:hello',dst:'dir'}, async (root) => {
    await withShims(NO_LINK, () => ({}), async () => {
      const dest = `${root}/dst`;
      assert.deepEqual(await copyChecked(`${root}/src/a`, dest), {ok:true,to:`${dest}/a`});
      assert.equal(fs.readFileSync(`${dest}/a`, 'utf8'), 'hello');
      assert.equal(fs.readFileSync(`${root}/src/a`, 'utf8'), 'hello');
      assert.deepEqual(fs.readdirSync(dest), ['a']);
    });
  });
});

test('hard links unsupported: moveEntry and renameEntry of a file succeed with bytes intact', async () => {
  await inTmp({'a.txt':'file:moved',dst:'dir',r:'file:renamed'}, async (root) => {
    await withShims(NO_LINK, () => ({}), async () => {
      const moved = await ops.moveEntry(`${root}/a.txt`, `${root}/dst`);
      assert.equal(moved.ok, true);
      assert.equal(fs.readFileSync(`${root}/dst/a.txt`, 'utf8'), 'moved');
      assert.equal(fs.existsSync(`${root}/a.txt`), false);
      const ren = await ops.renameEntry(`${root}/r`, 'r2');
      assert.equal(ren.ok, true);
      assert.equal(fs.readFileSync(`${root}/r2`, 'utf8'), 'renamed');
      assert.equal(fs.existsSync(`${root}/r`), false);
      assert.deepEqual(fs.readdirSync(`${root}/dst`), ['a.txt']);
    });
  });
});

test('hard links unsupported: a taken destination name still refuses and is untouched', async () => {
  await inTmp({src:'dir','src/item':'file:new',dst:'dir','dst/item':'file:existing'}, async (root) => {
    await withShims(NO_LINK, () => ({}), async () => {
      assert.deepEqual(await copyChecked(`${root}/src/item`, `${root}/dst`), {taken:true});
      assert.equal(fs.readFileSync(`${root}/dst/item`, 'utf8'), 'existing');
      assert.deepEqual(fs.readdirSync(`${root}/dst`), ['item']);
    });
  });
});

test('hard links unsupported: a rival created at the destination during the fallback is never replaced', async () => {
  await inTmp({src:'dir','src/item':'file:new',dst:'dir',mv:'file:mine'}, async (root) => {
    await withShims(RIVAL_LINK, () => ({}), async () => {
      assert.deepEqual(await copyChecked(`${root}/src/item`, `${root}/dst`), {taken:true});
      assert.equal(fs.readFileSync(`${root}/dst/item`, 'utf8'), 'rival');
      assert.equal(fs.readFileSync(`${root}/src/item`, 'utf8'), 'new');
      fs.rmSync(`${root}/dst/item`);
      assert.deepEqual(await ops.moveEntry(`${root}/src/item`, `${root}/dst`), {taken:true});
      assert.equal(fs.readFileSync(`${root}/dst/item`, 'utf8'), 'rival');
      assert.equal(fs.readFileSync(`${root}/src/item`, 'utf8'), 'new');
      assert.deepEqual(renamed(), []);
    });
  });
});

test('hard links unsupported: copying a folder still works (folders do not use link)', async () => {
  await inTmp({src:'dir','src/tree':'dir','src/tree/f':'file:x',dst:'dir'}, async (root) => {
    await withShims(NO_LINK, () => ({}), async () => {
      assert.deepEqual(await copyChecked(`${root}/src/tree`, `${root}/dst`), {ok:true,to:`${root}/dst/tree`});
      assert.deepEqual(snap(`${root}/dst/tree`), {f:'file:x'});
    });
  });
});
