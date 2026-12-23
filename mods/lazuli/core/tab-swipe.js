// The tab row's wheel and swipe steps (views/tabs.js wheel, for pixel deltas): one tab per wheel notch. A touchpad or
// smooth-scrolling mouse sends many small events per gesture: a short swipe or one smoothed notch (20 px or more)
// steps one tab, a longer swipe keeps going a tab per 60 px, at most one every 100 ms so each shows. Phases often
// arrive only as moves (a macOS touchpad included): a pause of more than 250 ms or a turn starts a new gesture. The
// step goes the way the gesture's amount points, not the last event's, so a late event with no movement never steps
// back.
// Pure: no herdr imports, no clock (the caller passes `now`, epoch ms).
// The rule is Herdr's shipped `sheet-tabs` mod's (main.js `wheel`), Herdr app 0.1.20, under the Apache License 2.0,
// changed by lazuli: the direction from the gathered amount instead of the event's, and an event without movement
// ignored.

/** How far (px) the first step of a gesture needs, then each further one. */
const FIRST = 20;
const NEXT = 60;
/** A pause longer than this (ms) starts a new gesture; steps come at most this often (ms). */
const PAUSE = 250;
const GAP = 100;

const num = (v) => typeof v === "number" && Number.isFinite(v);
const field = (s, key) => (num(s?.[key]) ? s[key] : 0);

/** One wheel event of `dy` px (`phase`: its touch phase; `now`: epoch ms) on the gesture `swipe` ({acc, steps, at,
 *  last}: the amount gathered, the steps taken, the last event's and the last step's time; a missing or not finite
 *  field counts as 0): `{swipe, step}`, the new state (a new object) and the step, 1 (back: tab.prev), -1 (on:
 *  tab.next) or 0. An event without movement (`dy` not finite or 0) or without a finite `now` changes nothing. A
 *  new gesture (phase "started", a pause, a turn) starts from nothing; the first step needs 20 px, each further 60,
 *  at most one every 100 ms, the way the gathered amount points. */
export function swipeStep(swipe, dy, phase, now) {
  let acc = field(swipe, "acc");
  let steps = field(swipe, "steps");
  let at = field(swipe, "at");
  let last = field(swipe, "last");
  if (!num(dy) || dy === 0 || !num(now)) return { swipe: { acc, steps, at, last }, step: 0 };
  if (phase === "started" || now - at > PAUSE || dy * acc < 0) {
    acc = 0;
    steps = 0;
  }
  at = now;
  acc += dy;
  const need = steps ? NEXT : FIRST;
  if (Math.abs(acc) < need || now - last < GAP) return { swipe: { acc, steps, at, last }, step: 0 };
  const dir = Math.sign(acc);
  return { swipe: { acc: acc - dir * need, steps: steps + 1, at, last: now }, step: dir };
}
