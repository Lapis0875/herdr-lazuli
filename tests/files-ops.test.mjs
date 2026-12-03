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
