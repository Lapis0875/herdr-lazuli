import { test } from "node:test";
import assert from "node:assert/strict";
import { SECTIONS, sectionOf, isSeen, rank, markSeen } from "../mods/lazuli/core/attention.js";

const rows = () => [
  { address: "t1", status: "blocked", since: 300 },
  { address: "t2", status: "blocked", since: 100 },
  { address: "t3", status: "done", since: 200 },
  { address: "t4", status: "done", since: 400 },
  { address: "t5", status: "working", since: 50 },
  { address: "t6", status: "blocked", since: 10, snoozedUntil: 9999 },
  { address: "t7", status: "idle", stage: "needs", since: 20 },
];
const line = (r) => `${r.address}:${r.section}:${r.seen}`;

test("SECTIONS order", () => {
  assert.deepEqual([...SECTIONS], ["needs", "done", "working", "idle"]);
  assert.ok(Object.isFrozen(SECTIONS));
});

test("sectionOf: status and stage rules", () => {
  assert.equal(sectionOf({ address: "a", status: "blocked" }), "needs");
  assert.equal(sectionOf({ address: "a", status: "idle", stage: "needs" }), "needs");
  assert.equal(sectionOf({ address: "a", status: "working" }), "working");
  assert.equal(sectionOf({ address: "a", status: "idle", stage: "working" }), "working");
  assert.equal(sectionOf({ address: "a", status: "done" }), "done");
  assert.equal(sectionOf({ address: "a", status: "idle", stage: "ready" }), "done");
  assert.equal(sectionOf({ address: "a", status: "idle" }), "idle");
  assert.equal(sectionOf({ address: "a" }), "idle");
  // rule 2 beats rules 3 and 4
  assert.equal(sectionOf({ address: "a", status: "done", stage: "needs" }), "needs");
  assert.equal(sectionOf({ address: "a", status: "blocked", stage: "working" }), "needs");
  // rule 3 beats rule 4
  assert.equal(sectionOf({ address: "a", status: "done", stage: "working" }), "working");
});

test("sectionOf: non-object rows are idle", () => {
  for (const bad of [null, undefined, 5, "x", []]) assert.equal(sectionOf(bad), "idle");
});

test("sectionOf: snooze puts a row in Idle until it ends", () => {
  const row = { address: "t6", status: "blocked" };
  assert.equal(sectionOf(row, { snooze: { t6: 2000 }, now: 1000 }), "idle");
  assert.equal(sectionOf(row, { snooze: { t6: 2000 }, now: 3000 }), "needs");
  // exactly at the end: no longer snoozed (strictly greater than now)
  assert.equal(sectionOf(row, { snooze: { t6: 2000 }, now: 2000 }), "needs");
  assert.equal(sectionOf({ ...row, snoozedUntil: 5000 }, { now: 1000 }), "idle");
  assert.equal(sectionOf({ ...row, snoozedUntil: 500 }, { now: 1000 }), "needs");
  // working and done rows are snoozed too
  assert.equal(sectionOf({ address: "w", status: "working", snoozedUntil: 5000 }, { now: 1 }), "idle");
  assert.equal(sectionOf({ address: "d", status: "done" }, { snooze: { d: 5000 }, now: 1 }), "idle");
});

test("sectionOf: now defaults to 0 and non-finite snooze values are ignored", () => {
  assert.equal(sectionOf({ address: "a", status: "blocked", snoozedUntil: 5 }), "idle");
  assert.equal(sectionOf({ address: "a", status: "blocked", snoozedUntil: "9999" }, { now: 1 }), "needs");
  assert.equal(sectionOf({ address: "a", status: "blocked", snoozedUntil: Infinity }, { now: 1 }), "needs");
  assert.equal(sectionOf({ address: "a", status: "blocked" }, { snooze: { a: NaN }, now: 1 }), "needs");
  assert.equal(sectionOf({ address: "a", status: "blocked" }, { snooze: { other: 9999 }, now: 1 }), "needs");
});

test("isSeen: looked at after the last change", () => {
  assert.equal(isSeen({ address: "a", since: 100 }, { a: 100 }), true);
  assert.equal(isSeen({ address: "a", since: 100 }, { a: 150 }), true);
  assert.equal(isSeen({ address: "a", since: 100 }, { a: 99 }), false);
  assert.equal(isSeen({ address: "a", since: 100 }, {}), false);
  assert.equal(isSeen({ address: "a" }, { a: 1 }), true); // no since: any finite stamp
  assert.equal(isSeen({ address: "a", since: 100 }, { a: "200" }), false);
  assert.equal(isSeen({ address: "a" }, { a: NaN }), false);
  for (const bad of [null, undefined, 5, "x"]) assert.equal(isSeen({ address: "a" }, bad), false);
});

test("rank: the contract's worked example", () => {
  const out = rank(rows(), { now: 1000, seen: { t2: 150 } });
  assert.deepEqual(out.map(line), [
    "t7:needs:false", "t1:needs:false", "t2:needs:true", "t4:done:false", "t3:done:false", "t5:working:false", "t6:idle:false",
  ]);
});

test("rank: Needs you is oldest first, Done newest first", () => {
  const out = rank(
    [
      { address: "n-new", status: "blocked", since: 900 },
      { address: "n-old", status: "blocked", since: 100 },
      { address: "n-mid", status: "blocked", since: 500 },
      { address: "d-old", status: "done", since: 100 },
      { address: "d-new", status: "done", since: 900 },
      { address: "d-mid", status: "done", since: 500 },
    ],
    { now: 1000 },
  );
  assert.deepEqual(out.map((r) => r.address), ["n-old", "n-mid", "n-new", "d-new", "d-mid", "d-old"]);
});

test("rank: Working and Idle are newest first too", () => {
  const out = rank(
    [
      { address: "w1", status: "working", since: 1 },
      { address: "w2", status: "working", since: 9 },
      { address: "i1", status: "idle", since: 2 },
      { address: "i2", status: "idle", since: 8 },
    ],
    { now: 100 },
  );
  assert.deepEqual(out.map((r) => r.address), ["w2", "w1", "i2", "i1"]);
});

test("rank: a seen row stays in Needs you, only sorts after unseen ones", () => {
  const out = rank(
    [
      { address: "a", status: "blocked", since: 100 },
      { address: "b", status: "blocked", since: 200 },
      { address: "c", status: "done", since: 100 },
    ],
    { now: 1000, seen: { a: 500, c: 500 } },
  );
  assert.deepEqual(out.map(line), ["b:needs:false", "a:needs:true", "c:done:true"]);
});

test("rank: seen is judged against since; a later change makes the row unseen again", () => {
  const out = rank([{ address: "a", status: "blocked", since: 600 }], { now: 1000, seen: { a: 500 } });
  assert.equal(out[0].seen, false);
  assert.equal(out[0].section, "needs");
});

test("rank: snoozed rows go to Idle", () => {
  const out = rank(
    [
      { address: "a", status: "blocked", since: 1 },
      { address: "b", status: "blocked", since: 2 },
    ],
    { now: 100, snooze: { a: 500 } },
  );
  assert.deepEqual(out.map(line), ["b:needs:false", "a:idle:false"]);
});

test("rank: rows with since come before rows without, input order breaks ties", () => {
  const out = rank(
    [
      { address: "x1", status: "done" },
      { address: "x2", status: "done", since: 5 },
      { address: "x3", status: "done" },
      { address: "x4", status: "done", since: 5 },
    ],
    { now: 10 },
  );
  assert.deepEqual(out.map((r) => r.address), ["x2", "x4", "x1", "x3"]);
});

test("rank: unseen beats seen before since is looked at", () => {
  const out = rank(
    [
      { address: "seen-new", status: "done", since: 900 },
      { address: "unseen-old", status: "done", since: 100 },
    ],
    { now: 1000, seen: { "seen-new": 950 } },
  );
  assert.deepEqual(out.map((r) => r.address), ["unseen-old", "seen-new"]);
});

test("rank: drops invalid rows, keeps the first of a repeated address, does not mutate", () => {
  const input = [
    null,
    "x",
    { status: "blocked" },
    { address: "", status: "blocked" },
    { address: 5, status: "blocked" },
    { address: "a", status: "idle", since: 1 },
    { address: "a", status: "blocked", since: 2 },
    { address: "b", status: "idle" },
  ];
  const copy = JSON.parse(JSON.stringify(input));
  const out = rank(input, {});
  assert.deepEqual(out.map((r) => r.address), ["a", "b"]);
  assert.equal(out[0].status, "idle");
  assert.deepEqual(JSON.parse(JSON.stringify(input)), copy);
  assert.notEqual(out[0], input[5]);
  assert.equal("section" in input[5], false);
  assert.deepEqual(rank("nope"), []);
  assert.deepEqual(rank([]), []);
});

test("rank: keeps the row's own fields", () => {
  const [r] = rank([{ address: "a", status: "working", title: "T", since: 3 }], {});
  assert.deepEqual(r, { address: "a", status: "working", title: "T", since: 3, section: "working", seen: false });
});

test("markSeen: contract examples", () => {
  assert.deepEqual(markSeen({ t1: 5, gone: 1 }, { address: "t2", since: 10 }, 20, ["t1", "t2"]), { t1: 5, t2: 20 });
  assert.equal(markSeen({ t2: 20 }, { address: "t2", since: 10 }, 30), null);
});

test("markSeen: an unseen row gets the stamp, a changed row is re-stamped", () => {
  assert.deepEqual(markSeen({}, { address: "a" }, 7), { a: 7 });
  assert.deepEqual(markSeen({ a: 5 }, { address: "a", since: 10 }, 20), { a: 20 });
});

test("markSeen: drops non-finite values and addresses missing from live; input is not mutated", () => {
  const seen = { a: 1, b: "x", c: NaN, d: 4 };
  const out = markSeen(seen, null, 9, ["a", "b", "c"]);
  assert.deepEqual(out, { a: 1 });
  assert.deepEqual(seen, { a: 1, b: "x", c: NaN, d: 4 });
  // no live list: nothing dropped for being absent
  assert.deepEqual(markSeen({ a: 1, d: 4 }, null, 9), null);
  assert.deepEqual(markSeen({ a: 1, b: "x" }, null, 9), { a: 1 });
});

test("markSeen: null when nothing changes, non-object seen reads as empty", () => {
  assert.equal(markSeen({ a: 1 }, null, 5, ["a"]), null);
  assert.equal(markSeen({}, null, 5), null);
  assert.equal(markSeen(null, null, 5), null);
  assert.deepEqual(markSeen(null, { address: "a" }, 5), { a: 5 });
  assert.deepEqual(markSeen("x", { address: "a" }, 5), { a: 5 });
  assert.equal(markSeen({}, { address: "" }, 5), null);
  assert.equal(markSeen({}, { status: "done" }, 5), null);
});

test("markSeen: live prunes the copy first, then the row is stamped", () => {
  assert.deepEqual(markSeen({ x: 1, z: 2 }, { address: "y" }, 5, ["x", "y"]), { x: 1, y: 5 });
});
