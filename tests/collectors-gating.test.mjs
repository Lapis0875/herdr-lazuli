import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';

// The real sys/agent-tasks.js, sys/vitals.js and sys/limits.js against one fake host: no Herdr, no scan, no store on
// disk. Pure core/ modules and sys/state.js are real. A fake clock and a hand-driven scheduler stand in for time.
const host = `data:text/javascript,${encodeURIComponent(`
  export let state;
  export const use = (value) => { state = value; };
  export const checking = () => state.checking === true;
  export const window = () => state.win;
  export const agents = () => state.agents;
  export const terminals = () => state.terminals;
  export const machines = () => state.machines ?? [];
  export const shared = (key) => state.shared[key] ?? null;
  export const setShared = (key, value) => { state.sets.push([key, value]); state.shared[key] = value; };
  export const settings = () => state.settings;
  export const get = (name) => state.store[name] ?? null;
  export const set = (name, value, opts) => { state.storeSets.push([name, value, opts ?? null]); state.store[name] = value; };
  export const onSettingsChange = (fn) => { state.listeners.push(fn); return () => { state.listeners = state.listeners.filter((f) => f !== fn); }; };
  export const load = (name) => { state.loads.push(name); };
  export const blockShown = (name) => state.nav && name === 'nav';
  export const SESSION_RECORD = '_lazuli';
  export const runScan = async (args, timeout) => { state.scans.push([args, timeout]); return state.onScan(args, timeout); };
  export const current = () => state.current;
`)}`;
register(`data:text/javascript,${encodeURIComponent(`
  export function resolve(specifier, context, next) {
    const sys = /\\/sys\\/(agent-tasks|vitals|limits)\\.js/.test(context.parentURL ?? '');
    if (sys && ['herdr', './store.js', '../views/panels/common.js', './scan.js', './fleet.js'].includes(specifier)) {
      return { url: ${JSON.stringify(host)}, shortCircuit: true };
    }
    return next(specifier, context);
  }
`)}`, import.meta.url);
const { use } = await import(host);
console.log = () => {};

let n = 0;
/** A fresh copy of a sys module, so its module-level state never leaks between tests. */
const load = (name) => import(`../mods/lazuli/sys/${name}.js?case=${n++}`);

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
      const t = { ms, cb, due: clock + ms, repeat: true, cancelled: false, cancel() { t.cancelled = true; } };
      timers.push(t);
      return t;
    },
    after(ms, cb) {
      const t = { ms, cb, due: clock + ms, repeat: false, cancelled: false, cancel() { t.cancelled = true; } };
      timers.push(t);
      return t;
    },
  },
};
// A scan that never answers must not hang the test, so jobs are flushed by turns, not awaited to the end.
async function settle() {
  for (let i = 0; i < 4; i++) await new Promise((r) => setImmediate(r));
}
/** Moves the clock by `ms`, firing every live timer that falls due, in order, as the host would. */
async function advance(ms) {
  const target = clock + ms;
  for (;;) {
    const live = timers.filter((t) => !t.cancelled && t.due <= target);
    if (!live.length) break;
    const t = live.reduce((a, b) => (b.due < a.due ? b : a));
    clock = t.due;
    if (t.repeat) t.due += t.ms;
    else t.cancelled = true;
    t.cb(cx);
    await settle();
  }
  clock = target;
}

const ALL = { omp: true, claude: true, codex: true, agy: true };
const WIN = { active: true, visible: true };

function world(over = {}) {
  const s = {
    checking: false,
    win: { ...WIN },
    nav: true,
    agents: [],
    terminals: [],
    shared: {},
    store: {},
    settings: { features: { agentTasks: true, machineStats: true, usage: true }, usage: { sources: { ...ALL } } },
    scans: [],
    sets: [],
    storeSets: [],
    loads: [],
    listeners: [],
    current: null,
    onScan: async () => ({}),
    ...over,
  };
  use(s);
  jobs = [];
  timers = [];
  return s;
}

/** Changes settings the way store.publishSettings does: swap them, then call every subscriber. */
async function change(s, patch) {
  const prev = s.settings;
  s.settings = { ...prev, ...patch };
  for (const fn of [...s.listeners]) fn(s.settings, prev);
  await advance(0);
}

const agent = (address, app) => ({ address, app });
const setsOf = (s, key) => s.sets.filter(([k]) => k === key);
const storeSetsOf = (s, name) => s.storeSets.filter(([k]) => k === name);

// ======================================================================== agent-tasks

const tasksReply = (by) => async () => ({ agents: by });

async function tasksStarted(over) {
  const s = world(over);
  const mod = await load('agent-tasks');
  mod.start(cx);
  await settle();
  return { s, mod };
}

for (const [name, win] of [
  ['the window is hidden', { active: true, visible: false }],
  ['there is no window', null],
]) {
  test(`agent-tasks: ${name}: no scan, no store write, no seen write`, async () => {
    const { s, mod } = await tasksStarted({
      win,
      agents: [agent('a1', 'omp')],
      current: { address: 'a1' },
    });
    await advance(20_000);
    assert.equal(s.scans.length, 0);
    assert.deepEqual(s.storeSets, []);
    assert.deepEqual(s.sets, []);
    mod.stop();
  });
}

test('agent-tasks: window visible but not active: still scans, never touches seen', async () => {
  const { s, mod } = await tasksStarted({
    win: { active: false, visible: true },
    agents: [agent('a1', 'omp')],
    current: { address: 'a1' },
    onScan: tasksReply({ a1: { tool: 'omp', tasks: [] } }),
  });
  await advance(10_000);
  assert.ok(s.scans.length >= 1);
  assert.deepEqual(setsOf(s, 'lazuli.seen'), []);
  mod.stop();
});

test('agent-tasks: nav block not shown: no scan, but the seen upkeep still runs while active', async () => {
  const { s, mod } = await tasksStarted({
    nav: false,
    agents: [agent('a1', 'omp')],
    current: { address: 'a1' },
  });
  await advance(10_000);
  assert.equal(s.scans.length, 0);
  assert.deepEqual(storeSetsOf(s, 'tasks'), []);
  const seen = setsOf(s, 'lazuli.seen');
  assert.equal(seen.length, 1, 'the focused agent is marked seen once');
  assert.ok('a1' in seen[0][1]);
  mod.stop();
});

test('agent-tasks: feature off: no scan, STORE.tasks cleared once, seen upkeep still runs', async () => {
  const { s, mod } = await tasksStarted({
    settings: { features: { agentTasks: false, machineStats: true, usage: true }, usage: { sources: { ...ALL } } },
    agents: [agent('a1', 'omp')],
    current: { address: 'a1' },
  });
  await advance(30_000);
  assert.equal(s.scans.length, 0);
  const writes = storeSetsOf(s, 'tasks');
  assert.equal(writes.length, 1, 'cleared exactly once');
  assert.deepEqual(writes[0][1].by, {});
  assert.equal(setsOf(s, 'lazuli.seen').length, 1);
  mod.stop();
});

test('agent-tasks: feature off then on scans again, and off again clears again', async () => {
  const { s, mod } = await tasksStarted({
    settings: { features: { agentTasks: false }, usage: { sources: { ...ALL } } },
    agents: [agent('a1', 'claude')],
    onScan: tasksReply({ a1: { tool: 'claude', tasks: [] } }),
  });
  await advance(5_000);
  assert.equal(s.scans.length, 0);
  s.settings = { ...s.settings, features: { agentTasks: true } };
  await advance(5_000);
  assert.equal(s.scans.length, 1);
  s.settings = { ...s.settings, features: { agentTasks: false } };
  await advance(5_000);
  assert.equal(s.scans.length, 1);
  assert.deepEqual(storeSetsOf(s, 'tasks').at(-1)[1].by, {});
  mod.stop();
});

test('agent-tasks: scans only local omp/claude/codex agents, with the contract args and timeout', async () => {
  const { s, mod } = await tasksStarted({
    agents: [
      agent('l-omp', 'omp'),
      agent('l-claude', 'claude'),
      agent('l-codex', 'codex'),
      agent('l-agy', 'agy'),
      agent('l-other', 'vim'),
      agent('box/r-omp', 'omp'),
    ],
    terminals: [{ address: 'l-omp', records: { _lazuli: { msg: 'sess-1' } }, foreground: { pid: 42, cwd: '/w' } }],
    onScan: tasksReply({}),
  });
  assert.equal(s.scans.length, 1);
  const [args, timeout] = s.scans[0];
  assert.equal(args[0], 'tasks');
  assert.equal(timeout, 30000);
  const sent = JSON.parse(args[1]).agents;
  assert.deepEqual(sent.map((a) => a.key), ['l-omp', 'l-claude', 'l-codex']);
  assert.equal(sent[0].session, 'sess-1');
  assert.equal(sent[0].pid, 42);
  assert.equal(sent[0].cwd, '/w');
  assert.equal(sent[1].session, null);
  mod.stop();
});

test('agent-tasks: STORE.tasks is written without a snapshot and only when the result changes', async () => {
  let reply = { a1: { tool: 'omp', tasks: [{ id: 't1' }] } };
  const { s, mod } = await tasksStarted({
    agents: [agent('a1', 'omp')],
    onScan: async () => ({ agents: reply }),
  });
  assert.equal(storeSetsOf(s, 'tasks').length, 1);
  assert.deepEqual(storeSetsOf(s, 'tasks')[0][2], { snapshot: false });
  assert.deepEqual(mod.tasksOf('a1'), [{ id: 't1' }]);
  await advance(5_000);
  await advance(5_000);
  assert.ok(s.scans.length >= 3, 'it kept scanning');
  assert.equal(storeSetsOf(s, 'tasks').length, 1, 'same result: no write');
  reply = { a1: { tool: 'omp', tasks: [{ id: 't2' }] } };
  await advance(5_000);
  assert.equal(storeSetsOf(s, 'tasks').length, 2);
  assert.deepEqual(mod.tasksOf('a1'), [{ id: 't2' }]);
  mod.stop();
});

test('agent-tasks: no task agent: no scan, an empty list is written once', async () => {
  const { s, mod } = await tasksStarted({ agents: [agent('a1', 'agy'), agent('box/r', 'omp')] });
  await advance(15_000);
  assert.equal(s.scans.length, 0);
  const writes = storeSetsOf(s, 'tasks');
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0][1].by, {});
  mod.stop();
});

test('agent-tasks: one scan at a time', async () => {
  let release;
  const { s, mod } = await tasksStarted({
    agents: [agent('a1', 'omp')],
    onScan: () => new Promise((r) => { release = () => r({ agents: {} }); }),
  });
  await advance(20_000);
  assert.equal(s.scans.length, 1, 'the slow scan blocks the next ticks');
  release();
  await settle();
  await advance(5_000);
  assert.equal(s.scans.length, 2);
  mod.stop();
});

test('agent-tasks: a result that arrives after the feature went off is dropped', async () => {
  let release;
  const { s, mod } = await tasksStarted({
    agents: [agent('a1', 'omp')],
    onScan: () => new Promise((r) => { release = () => r({ agents: { a1: { tool: 'omp', tasks: [] } } }); }),
  });
  s.settings = { ...s.settings, features: { agentTasks: false } };
  release();
  await settle();
  assert.deepEqual(storeSetsOf(s, 'tasks'), []);
  mod.stop();
});

test('agent-tasks: stop() cancels the timer and no work follows', async () => {
  const { s, mod } = await tasksStarted({
    agents: [agent('a1', 'omp')],
    current: { address: 'a1' },
    onScan: tasksReply({ a1: { tool: 'omp', tasks: [] } }),
  });
  const scans = s.scans.length;
  const sets = s.sets.length;
  const stores = s.storeSets.length;
  mod.stop();
  assert.ok(timers.every((t) => t.cancelled));
  await advance(60_000);
  assert.equal(s.scans.length, scans);
  assert.equal(s.sets.length, sets);
  assert.equal(s.storeSets.length, stores);
  mod.stop(); // safe twice
});

test('agent-tasks: under herdr-app check nothing starts', async () => {
  const { s } = await tasksStarted({ checking: true, agents: [agent('a1', 'omp')], current: { address: 'a1' } });
  assert.equal(timers.length, 0);
  assert.equal(s.scans.length, 0);
  assert.deepEqual(s.sets, []);
});

test('agent-tasks: seen marks of an absent or not-ready remote machine are kept; a ready machine\'s gone agent and a gone local one are pruned', async () => {
  const { s, mod } = await tasksStarted({
    agents: [agent('here', 'omp')],
    machines: [{ name: 'up', layout: 'ready' }, { name: 'booting', layout: 'loading' }],
    shared: { 'lazuli.seen': { 'gone-local': 1, 'away/x': 2, 'booting/y': 3, 'up/gone': 4, 'up/live': 5 } },
    current: { address: 'here' },
  });
  const next = setsOf(s, 'lazuli.seen').at(-1)[1];
  assert.equal('away/x' in next, true, 'absent machine keeps its mark');
  assert.equal('booting/y' in next, true, 'not-ready machine keeps its mark');
  assert.equal('up/gone' in next, false, 'ready machine: gone agent pruned');
  assert.equal('gone-local' in next, false, 'gone local agent pruned');
  assert.equal('here' in next, true, 'the focused agent is marked seen');
  mod.stop();
});

test('agent-tasks: a scan that answers after stop() publishes nothing', async () => {
  let release;
  const { s, mod } = await tasksStarted({
    agents: [agent('a1', 'omp')],
    onScan: () => new Promise((r) => { release = () => r({ agents: { a1: { tool: 'omp', tasks: [{ id: 't' }] } } }); }),
  });
  assert.equal(s.scans.length, 1);
  mod.stop();
  release();
  await settle();
  assert.deepEqual(s.storeSets, []);
});

// ======================================================================== vitals

async function vitalsStarted(over) {
  const s = world(over);
  const mod = await load('vitals');
  mod.start(cx);
  await settle();
  return { s, mod };
}
const lbl = (address, labels) => ({ address, labels });

test('vitals: window hidden or absent: no scan, no publish, however many ticks', async () => {
  for (const win of [{ active: true, visible: false }, null]) {
    const { s, mod } = await vitalsStarted({
      win,
      agents: [agent('a1', 'omp'), agent('a2', 'claude')],
      terminals: [lbl('a2', { 'agent.context': '40' })],
    });
    await advance(120_000);
    assert.equal(s.scans.length, 0);
    assert.deepEqual(s.sets, []);
    mod.stop();
  }
});

test('vitals: needs only a visible window; an inactive one still reads', async () => {
  const { s, mod } = await vitalsStarted({
    win: { active: false, visible: true },
    agents: [agent('a1', 'claude')],
    terminals: [lbl('a1', { 'agent.context': '40' })],
  });
  assert.equal(setsOf(s, 'lazuli.vitals').length, 1);
  mod.stop();
});

test('vitals: a context label wins over the transcript and spares that agent the scan', async () => {
  const { s, mod } = await vitalsStarted({
    agents: [agent('a1', 'claude'), agent('a2', 'omp')],
    terminals: [lbl('a1', { 'agent.context': '40', 'agent.model': 'lbl-model' }), lbl('a2', {})],
    onScan: async () => ({
      agents: {
        a1: { contextPct: 99, model: 'tx-model', effort: 'high' },
        a2: { contextPct: 12, model: 'tx2', effort: 'low' },
      },
    }),
  });
  assert.equal(s.scans.length, 1);
  const [args, timeout] = s.scans[0];
  assert.equal(args[0], 'vitals');
  assert.equal(timeout, 30000);
  assert.deepEqual(JSON.parse(args[1]).agents.map((a) => a.key), ['a2'], 'only the unlabeled agent is scanned');
  assert.equal(mod.vitalsOf('a1').contextPct, 40);
  assert.equal(mod.vitalsOf('a1').source, 'label');
  assert.equal(mod.vitalsOf('a1').model, 'lbl-model');
  assert.equal(mod.vitalsOf('a2').contextPct, 12);
  assert.equal(mod.vitalsOf('a2').source, 'transcript');
  mod.stop();
});

test('vitals: a label without a context % still lets the transcript give it, label model and effort win', async () => {
  const { s, mod } = await vitalsStarted({
    agents: [agent('a1', 'codex')],
    terminals: [lbl('a1', { 'agent.model': 'lbl-model' })],
    onScan: async () => ({ agents: { a1: { contextPct: 55, model: 'tx-model', effort: 'xhigh' } } }),
  });
  assert.equal(s.scans.length, 1);
  const v = mod.vitalsOf('a1');
  assert.equal(v.contextPct, 55);
  assert.equal(v.model, 'lbl-model');
  assert.equal(v.effort, 'xhigh');
  mod.stop();
});

test('vitals: only local omp/claude/codex/agy are scanned; remote labels are still read and published', async () => {
  const { s, mod } = await vitalsStarted({
    agents: [agent('l-agy', 'agy'), agent('l-vim', 'vim'), agent('box/r', 'omp'), agent('box/r2', 'claude')],
    terminals: [lbl('box/r2', { 'agent.context': '10' })],
    onScan: async () => ({ agents: {} }),
  });
  assert.equal(s.scans.length, 1);
  assert.deepEqual(JSON.parse(s.scans[0][0][1]).agents.map((a) => a.key), ['l-agy']);
  const pub = setsOf(s, 'lazuli.vitals')[0][1];
  assert.equal(pub.by['box/r2'].contextPct, 10);
  mod.stop();
});

test('vitals: all agents labeled or none eligible: no scan at all', async () => {
  const { s, mod } = await vitalsStarted({
    agents: [agent('a1', 'claude'), agent('a2', 'vim')],
    terminals: [lbl('a1', { 'agent.context': '5' })],
  });
  await advance(60_000);
  assert.equal(s.scans.length, 0);
  mod.stop();
});

test('vitals: a labeled agent in the same folder and tool as an unlabeled one is scanned too, but its label wins', async () => {
  const { s, mod } = await vitalsStarted({
    agents: [agent('a1', 'claude'), agent('a2', 'claude')],
    terminals: [
      { address: 'a1', labels: { 'agent.context': '40' }, foreground: { cwd: '/w' } },
      { address: 'a2', labels: {}, foreground: { cwd: '/w' } },
    ],
    onScan: async () => ({
      agents: { a1: { contextPct: 99, model: 'tx', effort: 'high' }, a2: { contextPct: 12, model: 'tx2', effort: 'low' } },
    }),
  });
  assert.equal(s.scans.length, 1);
  assert.deepEqual(JSON.parse(s.scans[0][0][1]).agents.map((a) => a.key), ['a1', 'a2']);
  const v = mod.vitalsOf('a1');
  assert.equal(v.contextPct, 40);
  assert.equal(v.source, 'label');
  assert.equal(v.model, null);
  assert.equal(v.effort, null);
  assert.equal(mod.vitalsOf('a2').contextPct, 12);
  const pub = setsOf(s, 'lazuli.vitals')[0][1];
  assert.deepEqual([pub.by.a1.contextPct, pub.by.a1.model, pub.by.a1.effort], [40, null, null]);
  mod.stop();
});

test('vitals: labeled and unlabeled agents of the same tool in different folders: only the unlabeled one is scanned', async () => {
  const { s, mod } = await vitalsStarted({
    agents: [agent('a1', 'claude'), agent('a2', 'claude')],
    terminals: [
      { address: 'a1', labels: { 'agent.context': '40' }, foreground: { cwd: '/x' } },
      { address: 'a2', labels: {}, foreground: { cwd: '/y' } },
    ],
    onScan: async () => ({ agents: { a2: { contextPct: 12 } } }),
  });
  assert.deepEqual(JSON.parse(s.scans[0][0][1]).agents.map((a) => a.key), ['a2']);
  mod.stop();
});

test('vitals: a failed scan leaves the label values in place', async () => {
  const { s, mod } = await vitalsStarted({
    agents: [agent('a1', 'claude'), agent('a2', 'omp')],
    terminals: [lbl('a1', { 'agent.context': '33' })],
    onScan: async () => { throw new Error('boom'); },
  });
  assert.equal(mod.vitalsOf('a1').contextPct, 33);
  assert.equal(mod.vitalsOf('a2').contextPct, null);
  assert.equal(setsOf(s, 'lazuli.vitals').length, 1);
  mod.stop();
});

test('vitals: publishes on the first value, then only on a change or the 60 s heartbeat', async () => {
  const lab = { 'agent.context': '40' };
  const { s, mod } = await vitalsStarted({
    agents: [agent('a1', 'claude')],
    terminals: [lbl('a1', lab)],
  });
  const pubs = () => setsOf(s, 'lazuli.vitals');
  assert.equal(pubs().length, 1, 'first value at start');
  await advance(15_000);
  await advance(15_000);
  await advance(15_000);
  assert.equal(pubs().length, 1, 'unchanged at 15, 30, 45 s');
  await advance(15_000);
  assert.equal(pubs().length, 2, 'heartbeat at 60 s');
  assert.equal(pubs()[1][1].by.a1.contextPct, 40);
  s.terminals = [lbl('a1', { 'agent.context': '41' })];
  await advance(15_000);
  assert.equal(pubs().length, 3, 'a change publishes at once');
  assert.equal(pubs()[2][1].by.a1.contextPct, 41);
  await advance(15_000);
  assert.equal(pubs().length, 3);
  mod.stop();
});

test('vitals: nothing to publish: nothing is written', async () => {
  const { s, mod } = await vitalsStarted({ agents: [agent('a1', 'vim')] });
  await advance(120_000);
  assert.deepEqual(s.sets, []);
  mod.stop();
});

test('vitals: start picks up the value already published, so it is not republished before the heartbeat', async () => {
  const at = clock - 1000;
  const { s, mod } = await vitalsStarted({
    shared: { 'lazuli.vitals': { v: 1, at, by: { a1: { contextPct: 30, model: 'm', effort: null, at } } } },
    agents: [agent('a1', 'claude')],
    terminals: [lbl('a1', { 'agent.context': '30', 'agent.model': 'm' })],
  });
  assert.equal(setsOf(s, 'lazuli.vitals').length, 0, 'same as the published value: silent at start');
  await advance(15_000);
  await advance(15_000);
  await advance(15_000);
  assert.equal(setsOf(s, 'lazuli.vitals').length, 0);
  await advance(15_000);
  assert.equal(setsOf(s, 'lazuli.vitals').length, 1, 'heartbeat 60 s after the picked-up value');
  mod.stop();
});

test('vitals: one scan at a time', async () => {
  let release;
  const { s, mod } = await vitalsStarted({
    agents: [agent('a1', 'omp')],
    onScan: () => new Promise((r) => { release = () => r({ agents: {} }); }),
  });
  await advance(60_000);
  assert.equal(s.scans.length, 1);
  release();
  await settle();
  await advance(15_000);
  assert.equal(s.scans.length, 2);
  mod.stop();
});

test('vitals: stop() cancels the timer and no further work follows', async () => {
  const { s, mod } = await vitalsStarted({
    agents: [agent('a1', 'omp'), agent('a2', 'claude')],
    terminals: [lbl('a2', { 'agent.context': '20' })],
  });
  const scans = s.scans.length;
  const sets = s.sets.length;
  mod.stop();
  assert.ok(timers.every((t) => t.cancelled));
  s.terminals = [lbl('a2', { 'agent.context': '90' })];
  await advance(120_000);
  assert.equal(s.scans.length, scans);
  assert.equal(s.sets.length, sets);
  mod.stop();
});

test('vitals: under herdr-app check nothing starts', async () => {
  const { s } = await vitalsStarted({ checking: true, agents: [agent('a1', 'omp')] });
  assert.equal(timers.length, 0);
  assert.equal(s.scans.length, 0);
});

test('vitals: a scan that answers after stop() publishes nothing', async () => {
  let release;
  const { s, mod } = await vitalsStarted({
    agents: [agent('a1', 'omp')],
    onScan: () => new Promise((r) => { release = () => r({ agents: { a1: { contextPct: 50, model: 'm', effort: 'high' } } }); }),
  });
  assert.equal(s.scans.length, 1);
  mod.stop();
  release();
  await settle();
  assert.deepEqual(s.sets, []);
  assert.equal(mod.vitalsOf('a1'), null);
});

// ======================================================================== limits

const claude5h = (usedPct, extra = {}) => ({ tool: 'claude', window: '5h', usedPct, resetsAt: null, at: clock, source: 'file', ...extra });

async function limitsStarted(over) {
  const s = world(over);
  const mod = await load('limits');
  mod.start(cx);
  await settle();
  return { s, mod };
}

test('limits: first read 10 s after start, then every 5 min, with the enabled tools and the 120 s timeout', async () => {
  const { s, mod } = await limitsStarted({ onScan: async () => ({ limits: [claude5h(20)], sources: {} }) });
  assert.deepEqual(s.loads, ['limits'], 'warm-loaded at start');
  assert.equal(s.scans.length, 0, 'nothing at start');
  await advance(9_999);
  assert.equal(s.scans.length, 0);
  await advance(1);
  assert.equal(s.scans.length, 1, 'read at 10 s');
  const [args, timeout] = s.scans[0];
  assert.equal(args[0], 'limits');
  assert.equal(timeout, 120000);
  assert.deepEqual(JSON.parse(args[1]).tools, ['omp', 'claude', 'codex', 'agy']);
  await advance(289_999);
  assert.equal(s.scans.length, 1, 'quiet until 5 min after start');
  await advance(1);
  assert.equal(s.scans.length, 2, 'read at 300 s');
  await advance(300_000);
  assert.equal(s.scans.length, 3, 'read at 600 s');
  mod.stop();
});

test('limits: sources turned off are left out of the tools', async () => {
  const { s, mod } = await limitsStarted({
    settings: { features: { usage: true }, usage: { sources: { ...ALL, omp: false, agy: false } } },
  });
  await advance(10_000);
  assert.deepEqual(JSON.parse(s.scans[0][0][1]).tools, ['claude', 'codex']);
  mod.stop();
});

test('limits: window hidden or absent: nothing is read or published, however long', async () => {
  for (const win of [{ active: true, visible: false }, null]) {
    const { s, mod } = await limitsStarted({ win, agents: [agent('a1', 'claude')], terminals: [lbl('a1', { 'agent.quota': '50' })] });
    await advance(900_000);
    assert.equal(s.scans.length, 0);
    assert.deepEqual(s.sets, []);
    assert.deepEqual(s.storeSets, []);
    mod.stop();
  }
});

test('limits: reading resumes at the next timer once the window is visible again', async () => {
  const { s, mod } = await limitsStarted({ win: { active: true, visible: false }, onScan: async () => ({ limits: [] }) });
  await advance(10_000);
  assert.equal(s.scans.length, 0);
  s.win = { ...WIN };
  await advance(290_000);
  assert.equal(s.scans.length, 1);
  mod.stop();
});

test('limits: an inactive but visible window still reads', async () => {
  const { s, mod } = await limitsStarted({ win: { active: false, visible: true }, onScan: async () => ({ limits: [] }) });
  await advance(10_000);
  assert.equal(s.scans.length, 1);
  mod.stop();
});

test('limits: feature off: KEY.limits is set to null once and nothing is read', async () => {
  const { s, mod } = await limitsStarted({
    settings: { features: { usage: false }, usage: { sources: { ...ALL } } },
    agents: [agent('a1', 'claude')],
    terminals: [lbl('a1', { 'agent.quota': '50' })],
  });
  await advance(900_000);
  assert.equal(s.scans.length, 0);
  assert.deepEqual(setsOf(s, 'lazuli.limits'), [['lazuli.limits', null]]);
  assert.deepEqual(s.storeSets, []);
  mod.stop();
});

test('limits: feature on again reads; off again nulls once more', async () => {
  const { s, mod } = await limitsStarted({
    settings: { features: { usage: false }, usage: { sources: { ...ALL } } },
    onScan: async () => ({ limits: [claude5h(10)] }),
  });
  await advance(10_000);
  assert.equal(setsOf(s, 'lazuli.limits').length, 1);
  s.settings = { ...s.settings, features: { usage: true } };
  await advance(290_000);
  assert.equal(s.scans.length, 1);
  assert.notEqual(setsOf(s, 'lazuli.limits').at(-1)[1], null);
  s.settings = { ...s.settings, features: { usage: false } };
  await advance(300_000);
  assert.equal(s.scans.length, 1);
  assert.equal(setsOf(s, 'lazuli.limits').at(-1)[1], null);
  assert.equal(setsOf(s, 'lazuli.limits').filter(([, v]) => v === null).length, 2);
  mod.stop();
});

test('limits: STORE.limits is written only when the list, sources or error change; KEY.limits after every read', async () => {
  let reply = { limits: [claude5h(20)], sources: { claude: 'cache' } };
  const { s, mod } = await limitsStarted({ onScan: async () => reply });
  await advance(10_000);
  assert.equal(storeSetsOf(s, 'limits').length, 1);
  assert.equal(setsOf(s, 'lazuli.limits').length, 1);
  assert.equal(mod.limits().list[0].usedPct, 20);
  clock += 1000; // a later read time alone is not a change (the entry keeps its own `at`)
  reply = { limits: [claude5h(20, { at: reply.limits[0].at })], sources: { claude: 'cache' } };
  await advance(290_000);
  assert.equal(storeSetsOf(s, 'limits').length, 1, 'same list: no store write');
  assert.equal(setsOf(s, 'lazuli.limits').length, 2, 'still published');
  reply = { limits: [claude5h(35, { at: reply.limits[0].at })], sources: { claude: 'cache' } };
  await advance(300_000);
  assert.equal(storeSetsOf(s, 'limits').length, 2);
  assert.equal(mod.limits().list[0].usedPct, 35);
  assert.equal(setsOf(s, 'lazuli.limits').at(-1)[1].list[0].usedPct, 35);
  mod.stop();
});

test('limits: a failed read keeps the last list and records the error; the next good read clears it', async () => {
  let fail = false;
  const { s, mod } = await limitsStarted({
    onScan: async () => {
      if (fail) throw new Error('scan exploded');
      return { limits: [claude5h(20)], sources: { claude: 'cache' } };
    },
  });
  await advance(10_000);
  assert.equal(mod.limits().error, null);
  fail = true;
  await advance(290_000);
  const kept = mod.limits();
  assert.equal(s.scans.length, 2);
  assert.match(kept.error, /scan exploded/);
  assert.equal(kept.list.length, 1);
  assert.equal(kept.list[0].tool, 'claude');
  assert.equal(kept.list[0].usedPct, 20);
  assert.deepEqual(kept.sources, { claude: 'cache' });
  assert.equal(setsOf(s, 'lazuli.limits').at(-1)[1].list[0].usedPct, 20, 'cross-mod value keeps the list too');
  fail = false;
  await advance(300_000);
  assert.equal(mod.limits().error, null);
  mod.stop();
});

test('limits: terminal label quotas of every agent, remote too, are merged; a failed read keeps them', async () => {
  const { s, mod } = await limitsStarted({
    agents: [agent('a1', 'codex'), agent('box/r', 'claude'), agent('a3', 'vim')],
    terminals: [lbl('a1', { 'agent.quota': '70' }), lbl('box/r', { 'agent.quota': '60' }), lbl('a3', { 'agent.quota': '10' })],
    onScan: async () => { throw new Error('no files'); },
  });
  await advance(10_000);
  const list = mod.limits().list;
  assert.deepEqual(list.map((l) => [l.tool, l.usedPct]), [['claude', 40], ['codex', 30]]);
  assert.match(mod.limits().error, /no files/);
  mod.stop();
});

test('limits: a read that ends after the feature went off writes nothing', async () => {
  let release;
  const { s, mod } = await limitsStarted({
    onScan: () => new Promise((r) => { release = () => r({ limits: [claude5h(20)] }); }),
  });
  await advance(10_000);
  assert.equal(s.scans.length, 1);
  s.settings = { ...s.settings, features: { usage: false } };
  release();
  await settle();
  assert.deepEqual(s.storeSets, []);
  assert.deepEqual(s.sets, []);
  mod.stop();
});

test('limits: refresh() skips a read younger than maxAgeMs and a read in flight', async () => {
  let release;
  const s = world({ onScan: () => new Promise((r) => { release = () => r({ limits: [] }); }) });
  const mod = await load('limits');
  mod.refresh(cx);
  mod.refresh(cx);
  await settle();
  assert.equal(s.scans.length, 1, 'one in flight at a time');
  release();
  await settle();
  clock += 30_000;
  mod.refresh(cx);
  await settle();
  assert.equal(s.scans.length, 1, 'younger than 60 s');
  mod.refresh(cx, { maxAgeMs: 0 });
  await settle();
  assert.equal(s.scans.length, 2);
  release();
  await settle();
});

test('limits: stop() cancels both timers, including the pending first read', async () => {
  const { s, mod } = await limitsStarted({ onScan: async () => ({ limits: [] }) });
  mod.stop();
  assert.ok(timers.length === 2 && timers.every((t) => t.cancelled));
  await advance(900_000);
  assert.equal(s.scans.length, 0);
  assert.deepEqual(s.sets, []);
  mod.stop();
});

test('limits: under herdr-app check nothing starts and refresh does nothing', async () => {
  const s = world({ checking: true });
  const mod = await load('limits');
  mod.start(cx);
  mod.refresh(cx);
  await settle();
  assert.equal(timers.length, 0);
  assert.equal(s.scans.length, 0);
  assert.deepEqual(s.sets, []);
  assert.deepEqual(s.loads, []);
});

// ---- limits: a settings change applies at once

test('limits: usage turned off: lazuli.limits is null at once, nothing read', async () => {
  const { s, mod } = await limitsStarted({ onScan: async () => ({ limits: [claude5h(20)] }) });
  await advance(10_000);
  assert.equal(s.scans.length, 1);
  await change(s, { features: { usage: false } });
  assert.equal(setsOf(s, 'lazuli.limits').at(-1)[1], null);
  assert.equal(s.scans.length, 1);
  await change(s, { features: { usage: false } });
  assert.equal(setsOf(s, 'lazuli.limits').filter(([, v]) => v === null).length, 1, 'null once');
  mod.stop();
});

test('limits: a source turned off drops its tool from the published list at once, without a read', async () => {
  const { s, mod } = await limitsStarted({
    onScan: async () => ({ limits: [claude5h(20), { ...claude5h(30), tool: 'codex' }] }),
  });
  await advance(10_000);
  assert.deepEqual(setsOf(s, 'lazuli.limits').at(-1)[1].list.map((l) => l.tool), ['claude', 'codex']);
  await change(s, { usage: { sources: { ...ALL, claude: false } } });
  assert.deepEqual(setsOf(s, 'lazuli.limits').at(-1)[1].list.map((l) => l.tool), ['codex']);
  assert.equal(s.scans.length, 1, 'no read for the drop');
  mod.stop();
});

test('limits: a source turned back on reads soon, not after 5 min', async () => {
  const { s, mod } = await limitsStarted({ onScan: async () => ({ limits: [claude5h(20)] }) });
  await advance(10_000);
  await change(s, { usage: { sources: { ...ALL, claude: false } } });
  await change(s, { usage: { sources: { ...ALL } } });
  await advance(10_000);
  assert.equal(s.scans.length, 2);
  assert.ok(JSON.parse(s.scans[1][0][1]).tools.includes('claude'));
  assert.equal(JSON.parse(s.scans[1][0][1]).tools.length, 4);
  mod.stop();
});

test('limits: usage turned back on reads soon', async () => {
  const { s, mod } = await limitsStarted({
    settings: { features: { usage: false }, usage: { sources: { ...ALL } } },
    onScan: async () => ({ limits: [claude5h(20)] }),
  });
  await change(s, { features: { usage: true } });
  await advance(10_000);
  assert.equal(s.scans.length, 1);
  mod.stop();
});

test('limits: a turn-on while the window is hidden reads nothing, until it shows again', async () => {
  const { s, mod } = await limitsStarted({
    win: { active: true, visible: false },
    settings: { features: { usage: false }, usage: { sources: { ...ALL } } },
    onScan: async () => ({ limits: [] }),
  });
  await change(s, { features: { usage: true } });
  await advance(20_000);
  assert.equal(s.scans.length, 0);
  s.win = { ...WIN };
  await advance(300_000);
  assert.equal(s.scans.length, 1);
  mod.stop();
});

test('limits: after stop() a settings change does nothing', async () => {
  const { s, mod } = await limitsStarted({ onScan: async () => ({ limits: [claude5h(20)] }) });
  await advance(10_000);
  mod.stop();
  assert.equal(s.listeners.length, 0, 'unsubscribed');
  const sets = s.sets.length;
  const scans = s.scans.length;
  await change(s, { features: { usage: false } });
  await change(s, { features: { usage: true } });
  await advance(60_000);
  assert.equal(s.sets.length, sets);
  assert.equal(s.scans.length, scans);
});
