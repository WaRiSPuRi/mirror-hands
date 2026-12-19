import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HandTracker } from '../src/gestures.js';
import { AirControls } from '../src/controls.js';
import { placeHand, det } from './helpers.mjs';

const FRAME = { width: 1280, height: 720 };
const DIAG = Math.hypot(1280, 720);

// Feed a sequence of hand poses at 30 fps; collect every event.
function run(steps, ctx = {}) {
  const tr = new HandTracker();
  const ac = new AirControls();
  const events = [];
  let t = 1000, last = null;
  for (const s of steps) {
    const hands = tr.update(s ? [det(s)] : [], t, DIAG);
    last = ac.update(hands, t, FRAME, ctx);
    events.push(...last.events.map((e) => ({ ...e, t })));
    t += 33;
  }
  return { events, last };
}
const still = (name, frames, opts = {}) => Array.from({ length: frames }, () => placeHand(name, opts));
const moving = (name, frames, x0, x1, opts = {}) =>
  Array.from({ length: frames }, (_, i) => placeHand(name, { ...opts, cx: x0 + ((x1 - x0) * i) / (frames - 1) }));

test('holding a thumbs up for about a second fires once', () => {
  const { events } = run(still('fist', 60)); // ~2 s
  const holds = events.filter((e) => e.type === 'hold');
  assert.equal(holds.length, 1);
  assert.equal(holds[0].gesture, 'thumbsUp');
  assert.ok(holds[0].t - 1000 >= 850 && holds[0].t - 1000 <= 1100, `fired at ${holds[0].t - 1000} ms`);
});

test('a quick flash of thumbs up does not fire', () => {
  const { events } = run([...still('fist', 12), ...still('open', 10)]);
  assert.equal(events.filter((e) => e.gesture === 'thumbsUp').length, 0);
});

test('open palm hold fires play/pause; fist hold fires stop', () => {
  assert.equal(run(still('open', 45)).events.filter((e) => e.gesture === 'openHand').length, 1);
  const upsideDown = run(still('fist', 45, { flipY: true })).events;
  assert.equal(upsideDown.filter((e) => e.gesture === 'thumbsDown').length, 1);
});

test('a fast sideways sweep is a swipe in the right direction, and does not double fire', () => {
  const left = run(moving('open', 9, 1000, 300)).events.filter((e) => e.type === 'swipe');
  assert.deepEqual(left.map((e) => e.dir), ['left']);
  const right = run(moving('open', 9, 300, 1000)).events.filter((e) => e.type === 'swipe');
  assert.deepEqual(right.map((e) => e.dir), ['right']);
});

test('slowly drifting hand is neither a swipe nor a hold', () => {
  const { events } = run(moving('open', 90, 300, 900)); // 3 s across
  assert.equal(events.filter((e) => e.type === 'swipe').length, 0);
});

test('moving during a hold restarts the count', () => {
  const steps = [...still('open', 20), ...moving('open', 8, 640, 490), ...still('open', 20, { cx: 490 })];
  const { events } = run(steps);
  assert.equal(events.filter((e) => e.type === 'hold').length, 0);
});

test('no hands: no cursor and no events', () => {
  const { last, events } = run([null, null, null]);
  assert.equal(last.cursor, null);
  assert.equal(events.length, 0);
});
