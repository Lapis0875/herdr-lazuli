import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';

// Run the real sys/machine-stats.js against a fake host: no Herdr, no exec, no shared store. The fake records every
// exec and every setShared in order; a fake clock and a hand-driven timer stand in for real time.
const host = `data:text/javascript,${encodeURIComponent(`
  export let state;
  export const use = (value) => { state = value; };
  export const checking = () => state.checking === true;
  export const window = () => state.win;
  export const machines = () => state.machines;
  export const shared = (key) => state.shared[key] ?? null;
  export const setShared = (key, value) => { state.sets.push([key, value]); state.shared[key] = value; };
  export const exec = async (command, args, opts) => { state.calls.push([command, args, opts?.on ?? null]); return state.onExec(command, args, opts); };
  export const settings = () => state.settings;
  export const debugLog = () => {};
  export const blockShown = (name) => state.nav && name === 'nav';
`)}`;
register(`data:text/javascript,${encodeURIComponent(`
  export function resolve(specifier, context, next) {
    const service = context.parentURL?.includes('/sys/machine-stats.js');
    if (service && ['herdr', './store.js', '../views/panels/common.js'].includes(specifier)) {
      return { url: ${JSON.stringify(host)}, shortCircuit: true };
    }
    return next(specifier, context);
  }
`)}`, import.meta.url);
const { use } = await import(host);
const stats = await import('../mods/lazuli/sys/machine-stats.js');

const KEY = 'lazuli.stats';
const STEP = 10_000;
console.log = () => {}; // the service logs its first failure; keep the test output clean

// A fake clock the tests move by hand.
let clock = 1_800_000_000_000;
Date.now = () => clock;
let jobs = [];
let timers = [];
const cx = {
  spawn(body) {
    jobs.push(Promise.resolve().then(() => body(cx)));
    return { cancel() {} };
  },
  timer: {
    every(ms, cb) {
      const t = { ms, cb, cancelled: false, cancel() { t.cancelled = true; } };
      timers.push(t);
      return t;
    },
  },
};
async function settle() {
  while (jobs.length) {
    const now = jobs;
    jobs = [];
    await Promise.all(now);
  }
}
/** Moves the clock and fires the live timer once, as the host would. */
async function tick(ms = STEP) {
  clock += ms;
  const live = timers.filter((t) => !t.cancelled).at(-1);
  assert.ok(live, 'a timer is armed');
  live.cb(cx);
  await settle();
}

const out = (s) => `os=mac\ncpu=${s.cpu}\nram=${s.ram}\ndisk=${s.disk}\n`;

/** A Mac in front of the person with the feature on, unless `over` says otherwise. */
function mac(over = {}) {
  const s = {
    checking: false,
    win: { active: true, visible: true, platform: 'darwin' },
    nav: true,
    machines: [],
    shared: {},
    calls: [],
    sets: [],
    settings: { features: { machineStats: true }, stats: { interval: 10, remote: false } },
    stat: { cpu: 10, ram: 20, disk: 30 },
    onExec(command, args) {
      if (command === 'uname') return { code: 0, stdout: 'Darwin\n', stderr: '' };
      if (command === 'sh') return { code: 0, stdout: out(s.stat), stderr: '' };
      throw new Error(`unexpected exec ${command}`);
    },
    ...over,
  };
  use(s);
  jobs = [];
  timers = [];
  return s;
}

async function started(over) {
  const s = mac(over);
  stats.start(cx);
  await settle();
  return s;
}

const execs = (s) => s.calls.length;
const reads = (s) => s.calls.filter(([c]) => c === 'sh').length;

// ---- no exec while it should not read

for (const [name, over] of [
  ['the window is hidden', { win: { active: true, visible: false, platform: 'darwin' } }],
  ['there is no window', { win: null }],
  ['the nav block is not shown', { nav: false }],
  ['the feature is off', { settings: { features: { machineStats: false }, stats: { interval: 10, remote: false } } }],
  ['this computer is Windows', { win: { active: true, visible: true, platform: 'windows' } }],
]) {
  test(`no exec at all while ${name}`, async () => {
    const s = await started(over);
    for (let i = 0; i < 4; i++) await tick();
    assert.equal(execs(s), 0);
    assert.deepEqual(s.sets, []);
    stats.stop();
  });
}

test('under herdr-app check the service does nothing', async () => {
  const s = mac({ checking: true });
  stats.start(cx);
  await settle();
  assert.equal(timers.length, 0, 'no timer');
  assert.equal(execs(s), 0);
});

test('inactive but visible: the first read is at once, the next not before 60 s', async () => {
  const s = await started({ win: { active: false, visible: true, platform: 'darwin' } });
  assert.equal(execs(s), 2, 'uname once, then the script, at once');
  assert.equal(reads(s), 1);
  for (let i = 0; i < 5; i++) await tick(); // 10 s … 50 s
  assert.equal(reads(s), 1, 'slowed: no read before 60 s');
  await tick(); // 60 s
  assert.equal(reads(s), 2, 'a read at 60 s');
  stats.stop();
});

test('hidden or nav-hidden stops the reads; coming back resumes them', async () => {
  const s = await started();
  const before = execs(s);
  s.win = { active: true, visible: false, platform: 'darwin' };
  await tick();
  await tick();
  assert.equal(execs(s), before, 'hidden: zero exec');
  s.win = { active: true, visible: true, platform: 'darwin' };
  s.nav = false;
  await tick();
  assert.equal(execs(s), before, 'nav hidden: zero exec');
  s.nav = true;
  await tick();
  assert.ok(execs(s) > before, 'reading resumes');
  stats.stop();
});

test('the feature turned off: KEY.stats is cleared once and nothing is read', async () => {
  const s = await started();
  assert.equal(reads(s), 1);
  assert.notEqual(s.shared[KEY], null);
  s.settings = { features: { machineStats: false }, stats: { interval: 10, remote: false } };
  const before = execs(s);
  await tick();
  await tick();
  await tick();
  assert.equal(execs(s), before);
  assert.deepEqual(s.sets.filter(([k, v]) => k === KEY && v === null), [[KEY, null]], 'cleared exactly once');
  assert.equal(s.shared[KEY], null);
  stats.stop();
});

// ---- what a read does

test('first read: uname once, then the script with "full"; later reads run the script without it and do not ask uname again', async () => {
  const s = await started();
  assert.deepEqual(s.calls.map(([c, a]) => [c, a[0] === '-c' ? ['-c', '<script>', ...a.slice(2)] : a]), [['uname', ['-s']], ['sh', ['-c', '<script>', 'sh', 'full']]]);
  await tick();
  assert.deepEqual(s.calls.slice(2).map(([c, a]) => [c, a[0] === '-c' ? ['-c', '<script>', ...a.slice(2)] : a]), [['sh', ['-c', '<script>', 'sh']]]);
  assert.ok(s.calls.every(([, , on]) => on === null), 'this computer is read without `on`');
  stats.stop();
});

test('remote machines are read only with stats.remote on and only when their layout is ready', async () => {
  const machines = [{ name: 'box', layout: 'ready' }, { name: 'cold', layout: 'starting' }, { name: '', layout: 'ready' }];
  const off = await started({ machines });
  assert.deepEqual([...new Set(off.calls.map(([, , on]) => on))], [null]);
  stats.stop();
  const on = await started({ machines, settings: { features: { machineStats: true }, stats: { interval: 10, remote: true } } });
  assert.deepEqual([...new Set(on.calls.map(([, , o]) => o))].sort(), ['box', null].sort());
  assert.ok(Object.hasOwn(on.shared[KEY].machines, 'box'));
  assert.ok(!Object.hasOwn(on.shared[KEY].machines, 'cold'));
  // a machine that leaves loses its sample at once
  on.machines = [];
  await tick();
  assert.ok(!Object.hasOwn(on.shared[KEY].machines, 'box'));
  stats.stop();
});

// ---- publishing

test('publishes lazuli.stats on the first sample, again only on a change or after the heartbeat', async () => {
  const s = await started();
  assert.equal(s.sets.length, 1);
  const [key, value] = s.sets[0];
  assert.equal(key, KEY);
  assert.equal(value.v, 1);
  assert.equal(value.machines[''].cpu, 10);
  assert.equal(value.machines[''].failed, false);
  assert.equal(value.machines[''].at, clock);

  // the same figures every 10 s: nothing new until the minute is up
  for (let i = 0; i < 5; i++) await tick();
  assert.equal(reads(s), 6, 'it keeps reading');
  assert.equal(s.sets.length, 1, 'no write while unchanged and within the heartbeat');

  await tick(); // 60 s after the first write
  assert.equal(s.sets.length, 2, 'heartbeat');
  assert.equal(s.sets[1][1].machines[''].at, clock, 'with the fresh time');

  // a headline figure that rounds the same is not a change
  s.stat = { cpu: 10.4, ram: 20, disk: 30 };
  await tick();
  assert.equal(s.sets.length, 2);

  // a figure that rounds differently is
  s.stat = { cpu: 55, ram: 20, disk: 30 };
  await tick();
  assert.equal(s.sets.length, 3);
  assert.equal(s.sets[2][1].machines[''].cpu, 55);
  stats.stop();
});

test('stop() cancels the timer, reads nothing more and leaves lazuli.stats as it was', async () => {
  const s = await started();
  const sets = s.sets.length;
  const calls = execs(s);
  stats.stop();
  assert.ok(timers.every((t) => t.cancelled));
  timers.at(-1).cb(cx); // a tick already queued by the host
  await settle();
  assert.equal(execs(s), calls);
  assert.equal(s.sets.length, sets, 'KEY.stats is not cleared');
  assert.notEqual(s.shared[KEY], null);
});

// ---- failures

test('a failed read backs off min(300 s, interval × 2^fails): reads at 0, 20, 60, 140, 300 and 600 s', async () => {
  const s = await started({ onExec: (command) => (command === 'uname' ? { code: 0, stdout: 'Linux\n', stderr: '' } : { code: 1, stdout: '', stderr: 'boom' }) });
  const t0 = clock;
  const times = [0];
  assert.equal(reads(s), 1, 'the start read failed');
  assert.equal(s.sets.length, 0, 'no sample, nothing to publish');
  let seen = reads(s);
  for (let i = 1; i <= 60; i++) {
    await tick();
    if (reads(s) !== seen) {
      seen = reads(s);
      times.push((clock - t0) / 1000);
    }
  }
  assert.deepEqual(times, [0, 20, 60, 140, 300, 600]);
  assert.equal(s.calls.filter(([c]) => c === 'uname').length, 1, 'uname answered once and is not asked again');
  stats.stop();
});

test('a throwing exec is a failed read too and waits the same', async () => {
  let boom = true;
  const s = await started({
    onExec(command) {
      if (command === 'uname') return { code: 0, stdout: 'Darwin\n', stderr: '' };
      if (boom) throw new Error('timed out');
      return { code: 0, stdout: out({ cpu: 1, ram: 2, disk: 3 }), stderr: '' };
    },
  });
  assert.equal(reads(s), 1);
  await tick();
  assert.equal(reads(s), 1, 'still waiting after one interval (2 × interval)');
  await tick();
  assert.equal(reads(s), 2, 'tried again after 2 intervals');
  boom = false;
  await tick(); // fails = 2 → waits 4 intervals: the next try is 40 s after the last
  await tick();
  await tick();
  assert.equal(reads(s), 2);
  await tick();
  assert.equal(reads(s), 3, 'a good read after the wait');
  assert.equal(s.shared[KEY].machines[''].failed, false);
  await tick();
  assert.equal(reads(s), 4, 'a good read clears the wait: the next tick reads again');
  stats.stop();
});

test('a failure keeps the last sample marked failed; the next good read clears the mark', async () => {
  let fail = false;
  const s = await started({
    onExec(command) {
      if (command === 'uname') return { code: 0, stdout: 'Darwin\n', stderr: '' };
      return fail ? { code: 1, stdout: '', stderr: '' } : { code: 0, stdout: out({ cpu: 33, ram: 44, disk: 55 }), stderr: '' };
    },
  });
  assert.equal(s.shared[KEY].machines[''].failed, false);
  const setsBefore = s.sets.length;
  fail = true;
  await tick();
  assert.equal(s.sets.length, setsBefore + 1);
  const kept = s.shared[KEY].machines[''];
  assert.equal(kept.failed, true);
  assert.equal(kept.cpu, 33, 'the last figures stay');

  // a second failure is not a change
  await tick(); // within the wait: no read
  await tick(); // wait over (2 × 10 s): read fails again
  assert.equal(s.sets.length, setsBefore + 1, 'still marked, nothing new to say');

  fail = false;
  for (let i = 0; i < 5 && s.shared[KEY].machines[''].failed; i++) await tick();
  assert.equal(s.shared[KEY].machines[''].failed, false);
  assert.equal(s.shared[KEY].machines[''].cpu, 33);
  stats.stop();
});

test('an unknown OS is asked again the next interval and publishes nothing', async () => {
  let name = 'Plan9\n';
  const s = await started({
    onExec(command) {
      if (command === 'uname') return { code: 0, stdout: name, stderr: '' };
      return { code: 0, stdout: out({ cpu: 5, ram: 6, disk: 7 }), stderr: '' };
    },
  });
  assert.equal(reads(s), 0, 'no script for an unknown OS');
  assert.equal(s.sets.length, 0);
  await tick();
  assert.equal(s.calls.filter(([c]) => c === 'uname').length, 2, 'uname asked again at once, not backed off');
  name = 'Darwin\n';
  await tick();
  assert.equal(reads(s), 1);
  assert.equal(s.shared[KEY].machines[''].cpu, 5);
  stats.stop();
});
