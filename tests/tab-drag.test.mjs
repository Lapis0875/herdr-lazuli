import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DRAG_PX,
  startsDrag,
  grabOf,
  ghostPlace,
  insertionIndex,
  moveIndex,
  dragOrder,
} from '../mods/lazuli/core/tab-drag.js';
import { DRAG_PX as FILES_DRAG_PX, startsDrag as filesStartsDrag } from '../mods/lazuli/core/files-drag.js';

const JSON_LIKE_BAD = [null, undefined, 5, 'x', [], {}];
const NON_FINITE_NUMS = [NaN, Infinity, -Infinity];
const NON_NUMS = ['1', '0', true, false, null, undefined, {}, []];

test('grabOf: computes logical dx, dy, w for zoom 1 and 2', () => {
  const directEvent = {
    local_position: { x: 24, y: 12 },
    bounds: { x: 100, y: 8, width: 120, height: 32 },
  };
  assert.deepEqual(grabOf(directEvent, 1), { dx: 24, dy: 12, w: 120 });
  assert.deepEqual(grabOf(directEvent, 2), { dx: 12, dy: 6, w: 60 });
  assert.deepEqual(
    grabOf({ local_position: { x: 0, y: 0 }, bounds: { x: 0, y: 0, width: 10, height: 24 } }, 2),
    { dx: 0, dy: 0, w: 5 },
  );

  // Fallback to bounds.size.width when bounds.width is absent
  const fallbackEvent = {
    local_position: { x: 24, y: 12 },
    bounds: { size: { width: 120 } },
  };
  assert.deepEqual(grabOf(fallbackEvent, 1), { dx: 24, dy: 12, w: 120 });
  assert.deepEqual(grabOf(fallbackEvent, 2), { dx: 12, dy: 6, w: 60 });
  assert.deepEqual(
    grabOf({ local_position: { x: 0, y: 0 }, bounds: { size: { width: 10 } } }, 2),
    { dx: 0, dy: 0, w: 5 },
  );
});

test('grabOf: prefers direct bounds.width over bounds.size.width when both exist', () => {
  const bothValid = {
    local_position: { x: 20, y: 10 },
    bounds: { x: 50, y: 0, width: 100, height: 32, size: { width: 200 } },
  };
  assert.deepEqual(grabOf(bothValid, 1), { dx: 20, dy: 10, w: 100 });
  assert.deepEqual(grabOf(bothValid, 2), { dx: 10, dy: 5, w: 50 });

  const undefinedDirect = {
    local_position: { x: 20, y: 10 },
    bounds: { width: undefined, size: { width: 80 } },
  };
  assert.deepEqual(grabOf(undefinedDirect, 1), { dx: 20, dy: 10, w: 80 });

  for (const badDirect of [0, -10, NaN, Infinity, '100']) {
    assert.equal(
      grabOf(
        {
          local_position: { x: 20, y: 10 },
          bounds: { x: 0, y: 0, width: badDirect, height: 32, size: { width: 80 } },
        },
        1,
      ),
      null,
      `direct width=${String(badDirect)}`,
    );
  }
});

test('grabOf: returns null for invalid zoom, missing/non-finite fields, and non-positive width', () => {
  const validEvent = {
    local_position: { x: 10, y: 5 },
    bounds: { size: { width: 80 } },
  };

  for (const zoom of [0, -0, -1, -2, ...NON_FINITE_NUMS, ...NON_NUMS]) {
    assert.equal(grabOf(validEvent, zoom), null, `zoom=${String(zoom)}`);
  }

  const missingFieldEvents = [
    {},
    { local_position: { x: 10, y: 5 } },
    { bounds: { size: { width: 80 } } },
    { local_position: null, bounds: { size: { width: 80 } } },
    { local_position: { x: 10 }, bounds: { size: { width: 80 } } },
    { local_position: { y: 5 }, bounds: { size: { width: 80 } } },
    { local_position: { x: 10, y: 5 }, bounds: null },
    { local_position: { x: 10, y: 5 }, bounds: {} },
    { local_position: { x: 10, y: 5 }, bounds: { size: null } },
    { local_position: { x: 10, y: 5 }, bounds: { size: {} } },
  ];
  for (const ev of missingFieldEvents) {
    assert.equal(grabOf(ev, 1), null, JSON.stringify(ev));
  }

  for (const bad of [...NON_FINITE_NUMS, ...NON_NUMS]) {
    assert.equal(
      grabOf({ local_position: { x: bad, y: 5 }, bounds: { size: { width: 80 } } }, 1),
      null,
      `x=${String(bad)}`,
    );
    assert.equal(
      grabOf({ local_position: { x: 10, y: bad }, bounds: { size: { width: 80 } } }, 1),
      null,
      `y=${String(bad)}`,
    );
    assert.equal(
      grabOf({ local_position: { x: 10, y: 5 }, bounds: { x: 0, y: 0, width: bad, height: 32 } }, 1),
      null,
      `direct width=${String(bad)}`,
    );
    assert.equal(
      grabOf({ local_position: { x: 10, y: 5 }, bounds: { size: { width: bad } } }, 1),
      null,
      `fallback width=${String(bad)}`,
    );
  }

  for (const width of [0, -0, -1, -50]) {
    assert.equal(
      grabOf({ local_position: { x: 10, y: 5 }, bounds: { x: 0, y: 0, width, height: 32 } }, 1),
      null,
      `direct width=${width}`,
    );
    assert.equal(
      grabOf({ local_position: { x: 10, y: 5 }, bounds: { size: { width } } }, 1),
      null,
      `fallback width=${width}`,
    );
  }
});

test('grabOf: never throws on JSON-like inputs', () => {
  for (const a of JSON_LIKE_BAD) {
    assert.doesNotThrow(() => assert.equal(grabOf(a, 1), null));
    for (const b of JSON_LIKE_BAD) {
      assert.doesNotThrow(() => assert.equal(grabOf(a, b), null));
    }
  }
});

test('DRAG_PX and startsDrag: required re-exports match files-drag', () => {
  assert.equal(DRAG_PX, FILES_DRAG_PX);
  assert.equal(typeof startsDrag, 'function');
  assert.equal(startsDrag, filesStartsDrag);
});

test('ghostPlace: grab offset at zoom 1, 0.9, 2, rounding, and bottom y', () => {
  const grab = { dx: 10, w: 40 };
  const box = { left: 20, right: 220, height: 100, ghost: 20 };

  assert.deepEqual(ghostPlace({ x: 60 }, grab, box, 1), { x: 50, y: 80 });
  assert.deepEqual(ghostPlace({ x: 120 }, grab, box, 2), { x: 50, y: 80 });
  assert.deepEqual(ghostPlace({ x: 54 }, grab, box, 0.9), { x: 50, y: 80 });
  assert.deepEqual(ghostPlace({ x: 54.45 }, grab, box, 0.9), { x: 51, y: 80 });

  // Rounding on half-pixel boundaries for x and y
  assert.deepEqual(ghostPlace({ x: 60.4 }, grab, box, 1), { x: 50, y: 80 });
  assert.deepEqual(ghostPlace({ x: 60.5 }, grab, box, 1), { x: 51, y: 80 });
  assert.deepEqual(ghostPlace({ x: 60.6 }, grab, box, 1), { x: 51, y: 80 });
  assert.deepEqual(ghostPlace({ x: 60 }, grab, { left: 20, right: 220, height: 100.4, ghost: 20 }, 1), {
    x: 50,
    y: 80,
  });
  assert.deepEqual(ghostPlace({ x: 60 }, grab, { left: 20, right: 220, height: 100.5, ghost: 20 }, 1), {
    x: 50,
    y: 81,
  });
});

test('ghostPlace: clamps to left/right with nonzero left, narrow span, and bottom y clamp', () => {
  const grab = { dx: 10, w: 40 };
  const box = { left: 20, right: 220, height: 100, ghost: 20 };
  // x clamped to [20, 180]
  assert.deepEqual(ghostPlace({ x: 0 }, grab, box, 1), { x: 20, y: 80 });
  assert.deepEqual(ghostPlace({ x: 29 }, grab, box, 1), { x: 20, y: 80 });
  assert.deepEqual(ghostPlace({ x: 30 }, grab, box, 1), { x: 20, y: 80 });
  assert.deepEqual(ghostPlace({ x: 190 }, grab, box, 1), { x: 180, y: 80 });
  assert.deepEqual(ghostPlace({ x: 300 }, grab, box, 1), { x: 180, y: 80 });

  // Narrow span: right - grab.w < left clamps to left
  assert.deepEqual(
    ghostPlace({ x: 100 }, { dx: 10, w: 60 }, { left: 20, right: 50, height: 100, ghost: 20 }, 1),
    { x: 20, y: 80 },
  );

  // Bottom y clamps to 0 when height < ghost
  assert.deepEqual(
    ghostPlace({ x: 60 }, grab, { left: 20, right: 220, height: 15, ghost: 20 }, 1),
    { x: 50, y: 0 },
  );
  assert.deepEqual(
    ghostPlace({ x: 60 }, grab, { left: 20, right: 220, height: 0, ghost: 20 }, 1),
    { x: 50, y: 0 },
  );
});

test('ghostPlace: ignores point.y and grab.dy even when absent or non-finite', () => {
  const box = { left: 20, right: 220, height: 100, ghost: 20 };
  for (const badY of [undefined, null, NaN, Infinity, -Infinity, 'bad', {}]) {
    assert.deepEqual(
      ghostPlace({ x: 60, y: badY }, { dx: 10, dy: badY, w: 40 }, box, 1),
      { x: 50, y: 80 },
      `badY=${String(badY)}`,
    );
  }
});

test('ghostPlace: same/different last including clamping, and frozen input immutability', () => {
  const point = Object.freeze({ x: 60, y: 30 });
  const grab = Object.freeze({ dx: 10, dy: 5, w: 40 });
  const box = Object.freeze({ left: 20, right: 220, height: 100, ghost: 20 });
  const last = Object.freeze({ x: 50, y: 80 });

  assert.equal(ghostPlace(point, grab, box, 1, last), null);
  assert.equal(ghostPlace({ x: 60.4 }, grab, box, 1, last), null);
  // Clamped to same edge as last
  assert.equal(ghostPlace({ x: 0 }, grab, box, 1, Object.freeze({ x: 20, y: 80 })), null);
  assert.equal(ghostPlace({ x: 500 }, grab, box, 1, Object.freeze({ x: 180, y: 80 })), null);

  const movedX = ghostPlace({ x: 61 }, grab, box, 1, last);
  assert.deepEqual(movedX, { x: 51, y: 80 });
  assert.notEqual(movedX, last);

  const movedY = ghostPlace(point, grab, Object.freeze({ left: 20, right: 220, height: 101, ghost: 20 }), 1, last);
  assert.deepEqual(movedY, { x: 50, y: 81 });
  assert.notEqual(movedY, last);

  const fromNull = ghostPlace(point, grab, box, 1, null);
  assert.deepEqual(fromNull, { x: 50, y: 80 });
  assert.notEqual(fromNull, last);
});

test('ghostPlace: invalid inputs return null and JSON-like inputs never throw', () => {
  const point = { x: 60 };
  const grab = { dx: 10, w: 40 };
  const box = { left: 20, right: 220, height: 100, ghost: 20 };

  for (const zoom of [0, -0, -1, ...NON_FINITE_NUMS, ...NON_NUMS]) {
    assert.equal(ghostPlace(point, grab, box, zoom), null, `zoom=${String(zoom)}`);
  }

  for (const bad of [...NON_FINITE_NUMS, ...NON_NUMS]) {
    assert.equal(ghostPlace({ x: bad }, grab, box, 1), null);
    assert.equal(ghostPlace(point, { dx: bad, w: 40 }, box, 1), null);
    assert.equal(ghostPlace(point, { dx: 10, w: bad }, box, 1), null);
    assert.equal(ghostPlace(point, grab, { left: bad, right: 220, height: 100, ghost: 20 }, 1), null);
    assert.equal(ghostPlace(point, grab, { left: 20, right: bad, height: 100, ghost: 20 }, 1), null);
    assert.equal(ghostPlace(point, grab, { left: 20, right: 220, height: bad, ghost: 20 }, 1), null);
    assert.equal(ghostPlace(point, grab, { left: 20, right: 220, height: 100, ghost: bad }, 1), null);
  }

  for (const a of JSON_LIKE_BAD) {
    assert.doesNotThrow(() => assert.equal(ghostPlace(a, grab, box, 1), null));
    assert.doesNotThrow(() => assert.equal(ghostPlace(point, a, box, 1), null));
    assert.doesNotThrow(() => assert.equal(ghostPlace(point, grab, a, 1), null));
    assert.doesNotThrow(() =>
      a === 5
        ? assert.deepEqual(ghostPlace({ x: 200 }, grab, box, a), { x: 30, y: 80 })
        : assert.equal(ghostPlace({ x: 200 }, grab, box, a), null),
    );
  }
});

test('insertionIndex: strict boundary thresholds for equal and unequal widths, boundaries, and determinism', () => {
  const equal = Object.freeze([20, 20]);
  assert.equal(insertionIndex(-10, equal, 10), 0);
  assert.equal(insertionIndex(15, equal, 10), 0);
  assert.equal(insertionIndex(15.01, equal, 10), 1);
  assert.equal(insertionIndex(35, equal, 10), 1);
  assert.equal(insertionIndex(35.01, equal, 10), 2);
  assert.equal(insertionIndex(100, equal, 10), 2);

  const unequal = Object.freeze([10, 30, 20]);
  assert.equal(insertionIndex(0, unequal, 8), 0);
  assert.equal(insertionIndex(9, unequal, 8), 0);
  assert.equal(insertionIndex(9.01, unequal, 8), 1);
  assert.equal(insertionIndex(29, unequal, 8), 1);
  assert.equal(insertionIndex(29.01, unequal, 8), 2);
  assert.equal(insertionIndex(54, unequal, 8), 2);
  assert.equal(insertionIndex(54.01, unequal, 8), 3);
  assert.equal(insertionIndex(500, unequal, 8), 3);

  // Empty and zero widths
  assert.equal(insertionIndex(25, Object.freeze([]), 10), 0);
  assert.equal(insertionIndex(0, Object.freeze([0, 0]), 0), 0);
  assert.equal(insertionIndex(0.01, Object.freeze([0, 0]), 0), 2);
  assert.equal(insertionIndex(5, Object.freeze([0, 0]), 10), 0);
  assert.equal(insertionIndex(5.01, Object.freeze([0, 0]), 10), 2);

  // Repeat same center for determinism and stability
  assert.equal(insertionIndex(29, unequal, 8), 1);
  assert.equal(insertionIndex(29, unequal, 8), 1);
  assert.equal(insertionIndex(29.01, unequal, 8), 2);
  assert.equal(insertionIndex(29.01, unequal, 8), 2);
});

test('insertionIndex: invalid inputs return null and JSON-like values never throw', () => {
  const widths = [20, 20];
  for (const badCenter of [...NON_FINITE_NUMS, ...NON_NUMS]) {
    assert.equal(insertionIndex(badCenter, widths, 10), null, `center=${String(badCenter)}`);
  }
  for (const badGap of [-0.01, -1, ...NON_FINITE_NUMS, ...NON_NUMS]) {
    assert.equal(insertionIndex(20, widths, badGap), null, `gap=${String(badGap)}`);
  }
  for (const badWidths of [null, undefined, 5, 'x', {}]) {
    assert.doesNotThrow(() => assert.equal(insertionIndex(20, badWidths, 10), null));
  }
  for (const badEl of [-0.01, -1, ...NON_FINITE_NUMS, ...NON_NUMS]) {
    assert.equal(insertionIndex(20, [10, badEl], 10), null, `el=${String(badEl)}`);
  }
  for (const a of JSON_LIKE_BAD) {
    assert.doesNotThrow(() => insertionIndex(a, widths, 10));
    assert.doesNotThrow(() => insertionIndex(20, a, 10));
    assert.doesNotThrow(() => insertionIndex(20, widths, a));
  }
});

test('moveIndex: 1-based k+1 for first/middle/last moves, null on invalid or unchanged', () => {
  const tabs = Object.freeze([
    Object.freeze({ id: 'a' }),
    Object.freeze({ id: 'b' }),
    Object.freeze({ id: 'c' }),
    Object.freeze({ id: 'd' }),
  ]);

  // First, middle, last moves in both directions
  assert.equal(moveIndex('a', 1, tabs), 2);
  assert.equal(moveIndex('a', 3, tabs), 4);
  assert.equal(moveIndex('b', 0, tabs), 1);
  assert.equal(moveIndex('b', 3, tabs), 4);
  assert.equal(moveIndex('d', 0, tabs), 1);
  assert.equal(moveIndex('d', 2, tabs), 3);

  // Unchanged index -> null
  assert.equal(moveIndex('a', 0, tabs), null);
  assert.equal(moveIndex('b', 1, tabs), null);
  assert.equal(moveIndex('d', 3, tabs), null);

  // Whitespace-only non-empty string id
  const wsTabs = Object.freeze([{ id: ' ' }, { id: '\t' }]);
  assert.equal(moveIndex(' ', 1, wsTabs), 2);

  // Unknown, empty, non-string id
  for (const badId of ['missing', '', null, undefined, 0, 1, true, {}, []]) {
    assert.equal(moveIndex(badId, 1, tabs), null, `fromId=${String(badId)}`);
  }

  // Out-of-range integer k clamps to [0, tabs.length - 1]
  assert.equal(moveIndex('a', -3, tabs), null);
  assert.equal(moveIndex('d', -3, tabs), 1);
  assert.equal(moveIndex('d', tabs.length + 5, tabs), null);
  assert.equal(moveIndex('a', tabs.length + 5, tabs), 4);

  // Non-integer / invalid k
  for (const badK of [1.5, NaN, Infinity, -Infinity, '1', null, undefined, {}, []]) {
    assert.equal(moveIndex('a', badK, tabs), null, `k=${String(badK)}`);
  }

  // Non-array or empty tabs
  assert.equal(moveIndex('a', 0, []), null);
  for (const badTabs of [null, undefined, 5, 'x', {}]) {
    assert.doesNotThrow(() => assert.equal(moveIndex('a', 0, badTabs), null));
  }

  // Malformed JSON-like entries in tabs never throw
  const malformed = [null, undefined, 5, 'x', [], {}, { id: null }, { id: 1 }, { id: 'a' }, { id: 'b' }];
  assert.doesNotThrow(() => assert.equal(moveIndex('a', 9, malformed), 10));
  assert.doesNotThrow(() => assert.equal(moveIndex('a', 8, malformed), null));
});

test('dragOrder: reorders with null placeholder, preserves references, copies on fallback', () => {
  const a = Object.freeze({ id: 'a' });
  const b = Object.freeze({ id: 'b' });
  const c = Object.freeze({ id: 'c' });
  const tabs = Object.freeze([a, b, c]);

  // Start, middle, end
  const atStart = dragOrder(tabs, 'c', 0);
  assert.deepEqual(atStart, [null, a, b]);
  assert.equal(atStart[1], a);
  assert.equal(atStart[2], b);

  const atMid = dragOrder(tabs, 'a', 1);
  assert.deepEqual(atMid, [b, null, c]);
  assert.equal(atMid[0], b);
  assert.equal(atMid[2], c);

  const atEnd = dragOrder(tabs, 'a', 2);
  assert.deepEqual(atEnd, [b, c, null]);
  assert.equal(atEnd[0], b);
  assert.equal(atEnd[1], c);

  // Out-of-bounds k clamps to [0, others.length]
  assert.deepEqual(dragOrder(tabs, 'b', -5), [null, a, c]);
  assert.deepEqual(dragOrder(tabs, 'b', 99), [a, c, null]);

  // Empty array
  assert.deepEqual(dragOrder(Object.freeze([]), 'a', 0), []);

  // Unknown fromId or non-integer k returns unchanged COPY of array
  for (const unknownId of ['missing', '', null, undefined, 1]) {
    const copy = dragOrder(tabs, unknownId, 1);
    assert.deepEqual(copy, [a, b, c]);
    assert.notEqual(copy, tabs);
    assert.equal(copy[0], a);
    assert.equal(copy[1], b);
    assert.equal(copy[2], c);
  }
  for (const badK of [1.5, NaN, Infinity, -Infinity, '1', null, undefined, {}]) {
    const copy = dragOrder(tabs, 'a', badK);
    assert.deepEqual(copy, [a, b, c]);
    assert.notEqual(copy, tabs);
    assert.equal(copy[0], a);
  }

  // Non-array returns []
  for (const badTabs of [null, undefined, 5, 'x', {}]) {
    assert.doesNotThrow(() => assert.deepEqual(dragOrder(badTabs, 'a', 0), []));
  }

  // Malformed entries preserved without throwing
  const malformed = [null, undefined, 5, 'x', [], {}, a, b];
  const reordered = dragOrder(malformed, 'a', 0);
  assert.equal(reordered[0], null);
  assert.equal(reordered[7], b);
  const unchanged = dragOrder(malformed, 'missing', 0);
  assert.notEqual(unchanged, malformed);
  assert.equal(unchanged.length, malformed.length);
  assert.equal(unchanged[6], a);
});

test('regression: dragging A with k=2 after B closes clamps over [A, C]', () => {
  const A = Object.freeze({ id: 'A' });
  const C = Object.freeze({ id: 'C' });
  const remaining = Object.freeze([A, C]);

  const order = dragOrder(remaining, 'A', 2);
  assert.deepEqual(order, [C, null]);
  assert.equal(order[0], C);
  assert.equal(moveIndex('A', 2, remaining), 2);
});
