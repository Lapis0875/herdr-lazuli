import { test } from 'node:test';
import assert from 'node:assert/strict';
import { swipeStep } from '../mods/lazuli/core/tab-swipe.js';

const JSON_LIKE = [null, undefined, 5, 'x', [], {}];
const NON_FINITE_OR_NON_NUM = [NaN, Infinity, -Infinity, '10', '0', true, false, null, undefined, {}, []];

test('swipeStep: exact 19/20 initial and 59/60 subsequent thresholds in both directions', () => {
  const init = Object.freeze({ acc: 0, steps: 0, at: 1000, last: 0 });

  // Positive 19 -> 20
  const p19 = swipeStep(init, 19, 'updated', 1000);
  assert.deepEqual(p19, { swipe: { acc: 19, steps: 0, at: 1000, last: 0 }, step: 0 });
  const p20 = swipeStep(p19.swipe, 1, 'updated', 1000);
  assert.deepEqual(p20, { swipe: { acc: 0, steps: 1, at: 1000, last: 1000 }, step: 1 });
  assert.deepEqual(swipeStep(init, 20, 'updated', 1000), {
    swipe: { acc: 0, steps: 1, at: 1000, last: 1000 },
    step: 1,
  });

  // Negative -19 -> -20
  const n19 = swipeStep(init, -19, 'updated', 1000);
  assert.deepEqual(n19, { swipe: { acc: -19, steps: 0, at: 1000, last: 0 }, step: 0 });
  const n20 = swipeStep(n19.swipe, -1, 'updated', 1000);
  assert.deepEqual(n20, { swipe: { acc: 0, steps: 1, at: 1000, last: 1000 }, step: -1 });

  // Positive subsequent 59 -> 60
  const p59 = swipeStep(p20.swipe, 59, 'updated', 1100);
  assert.deepEqual(p59, { swipe: { acc: 59, steps: 1, at: 1100, last: 1000 }, step: 0 });
  const p60 = swipeStep(p59.swipe, 1, 'updated', 1100);
  assert.deepEqual(p60, { swipe: { acc: 0, steps: 2, at: 1100, last: 1100 }, step: 1 });

  // Negative subsequent -59 -> -60
  const n59 = swipeStep(n20.swipe, -59, 'updated', 1100);
  assert.deepEqual(n59, { swipe: { acc: -59, steps: 1, at: 1100, last: 1000 }, step: 0 });
  const n60 = swipeStep(n59.swipe, -1, 'updated', 1100);
  assert.deepEqual(n60, { swipe: { acc: 0, steps: 2, at: 1100, last: 1100 }, step: -1 });
});

test('swipeStep: 99/100ms time gate, continued accumulation when gated, and initial 100ms gate', () => {
  // Initial 100ms gate against normalized last=0
  assert.deepEqual(swipeStep({}, 20, 'started', 99), {
    swipe: { acc: 20, steps: 0, at: 99, last: 0 },
    step: 0,
  });
  assert.deepEqual(swipeStep({}, 20, 'started', 100), {
    swipe: { acc: 0, steps: 1, at: 100, last: 100 },
    step: 1,
  });

  // Subsequent 99/100ms gate with continued accumulation
  const base = Object.freeze({ acc: 0, steps: 1, at: 1000, last: 1000 });
  const gated = swipeStep(base, 70, 'updated', 1099);
  assert.deepEqual(gated, {
    swipe: { acc: 70, steps: 1, at: 1099, last: 1000 },
    step: 0,
  });
  const fired = swipeStep(gated.swipe, 10, 'updated', 1100);
  assert.deepEqual(fired, {
    swipe: { acc: 20, steps: 2, at: 1100, last: 1100 },
    step: 1,
  });
});

test('swipeStep: 250/251ms pause boundary, started reset, and direction turns both ways', () => {
  const pausedBase = Object.freeze({ acc: 15, steps: 0, at: 1000, last: 0 });
  // Exactly 250ms does not reset
  assert.deepEqual(swipeStep(pausedBase, 5, 'updated', 1250), {
    swipe: { acc: 0, steps: 1, at: 1250, last: 1250 },
    step: 1,
  });
  // 251ms resets acc and steps
  assert.deepEqual(swipeStep(pausedBase, 5, 'updated', 1251), {
    swipe: { acc: 5, steps: 0, at: 1251, last: 0 },
    step: 0,
  });
  // 251ms resets steps so need returns to 20
  assert.deepEqual(swipeStep({ acc: 50, steps: 2, at: 1000, last: 1000 }, 20, 'updated', 1251), {
    swipe: { acc: 0, steps: 1, at: 1251, last: 1251 },
    step: 1,
  });

  // phase === 'started' resets acc and steps even within 250ms
  assert.deepEqual(swipeStep({ acc: 50, steps: 2, at: 1000, last: 1000 }, 20, 'started', 1100), {
    swipe: { acc: 0, steps: 1, at: 1100, last: 1100 },
    step: 1,
  });

  // Direction turns both ways reset acc and steps
  assert.deepEqual(swipeStep({ acc: 40, steps: 1, at: 1000, last: 1000 }, -20, 'updated', 1100), {
    swipe: { acc: 0, steps: 1, at: 1100, last: 1100 },
    step: -1,
  });
  assert.deepEqual(swipeStep({ acc: -40, steps: 1, at: 1000, last: 1000 }, 20, 'updated', 1100), {
    swipe: { acc: 0, steps: 1, at: 1100, last: 1100 },
    step: 1,
  });
});

test('swipeStep: positive and negative regression sequences', () => {
  // Positive regression
  const r1 = swipeStep(Object.freeze({}), 100, 'started', 1000);
  assert.deepEqual(r1, {
    swipe: { acc: 80, steps: 1, at: 1000, last: 1000 },
    step: 1,
  });
  const frozenR1 = Object.freeze(r1.swipe);
  const zeroStep = swipeStep(frozenR1, 0, 'updated', 1150);
  assert.deepEqual(zeroStep, {
    swipe: { acc: 80, steps: 1, at: 1000, last: 1000 },
    step: 0,
  });
  assert.notEqual(zeroStep.swipe, frozenR1);

  const sameDir = swipeStep(frozenR1, 5, 'updated', 1150);
  assert.deepEqual(sameDir, {
    swipe: { acc: 25, steps: 2, at: 1150, last: 1150 },
    step: 1,
  });

  // Negative regression
  const nr1 = swipeStep(Object.freeze({}), -100, 'started', 1000);
  assert.deepEqual(nr1, {
    swipe: { acc: -80, steps: 1, at: 1000, last: 1000 },
    step: -1,
  });
  const frozenNr1 = Object.freeze(nr1.swipe);
  assert.deepEqual(swipeStep(frozenNr1, 0, 'updated', 1150), {
    swipe: { acc: -80, steps: 1, at: 1000, last: 1000 },
    step: 0,
  });
  assert.deepEqual(swipeStep(frozenNr1, -5, 'updated', 1150), {
    swipe: { acc: -25, steps: 2, at: 1150, last: 1150 },
    step: -1,
  });
});

test('swipeStep: invalid/zero dy or invalid now ignored, fields normalized, immutable, no throws on JSON-like', () => {
  const base = Object.freeze({ acc: 12, steps: 1, at: 1000, last: 1000 });

  for (const badDy of [0, -0, ...NON_FINITE_OR_NON_NUM]) {
    const res = swipeStep(base, badDy, 'started', 5000);
    assert.deepEqual(res, { swipe: { acc: 12, steps: 1, at: 1000, last: 1000 }, step: 0 });
    assert.notEqual(res.swipe, base);
  }

  for (const badNow of NON_FINITE_OR_NON_NUM) {
    const res = swipeStep(base, 100, 'started', badNow);
    assert.deepEqual(res, { swipe: { acc: 12, steps: 1, at: 1000, last: 1000 }, step: 0 });
    assert.notEqual(res.swipe, base);
  }

  // Missing / non-finite / non-number state fields normalize to 0
  const dirty = Object.freeze({ acc: NaN, steps: '2', at: Infinity, last: null });
  const normalized = swipeStep(dirty, 0, 'started', 2000);
  assert.deepEqual(normalized, { swipe: { acc: 0, steps: 0, at: 0, last: 0 }, step: 0 });
  assert.notEqual(normalized.swipe, dirty);

  // JSON-like inputs at every argument position never throw
  for (const a of JSON_LIKE) {
    assert.doesNotThrow(() => {
      const r = swipeStep(a, 0, 'updated', 1000);
      assert.deepEqual(r, { swipe: { acc: 0, steps: 0, at: 0, last: 0 }, step: 0 });
    });
    assert.doesNotThrow(() => {
      const r = swipeStep(base, a, 'started', 5000);
      assert.deepEqual(
        r,
        a === 5
          ? { swipe: { acc: 5, steps: 0, at: 5000, last: 1000 }, step: 0 }
          : { swipe: { acc: 12, steps: 1, at: 1000, last: 1000 }, step: 0 },
      );
    });
    assert.doesNotThrow(() => {
      const r = swipeStep(base, 100, a, 1200);
      assert.equal(r.step, 1);
    });
    assert.doesNotThrow(() => {
      const r = swipeStep({}, 5, 'updated', a);
      assert.deepEqual(
        r,
        a === 5
          ? { swipe: { acc: 5, steps: 0, at: 5, last: 0 }, step: 0 }
          : { swipe: { acc: 0, steps: 0, at: 0, last: 0 }, step: 0 },
      );
    });
  }
});
