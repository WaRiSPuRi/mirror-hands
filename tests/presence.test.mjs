import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Presence, toGray } from '../src/presence.js';

const W = 64, H = 36;
const frame = (fill = 40) => new Uint8Array(W * H).fill(fill);
function withBlob(x0, fill = 40) {   // a bright "person" 12 px wide
  const f = frame(fill);
  for (let y = 5; y < 30; y++) for (let x = x0; x < x0 + 12; x++) f[y * W + x] = 200;
  return f;
}

test('starts away; someone walking past wakes it after two moving frames', () => {
  const p = new Presence();
  let t = 0;
  assert.equal(p.update(t, { motion: p.motion(frame()) }).state, 'away');
  assert.equal(p.update((t += 200), { motion: p.motion(withBlob(5)) }).state, 'away'); // 1st hit
  assert.equal(p.update((t += 200), { motion: p.motion(withBlob(20)) }).state, 'awake'); // 2nd hit
});

test('goes back to the faint clock after the quiet period, not before', () => {
  const p = new Presence();
  p.update(0, { hands: 1 });
  assert.equal(p.update(60_000).state, 'awake');
  const r = p.update(91_000);
  assert.equal(r.state, 'away');
  assert.equal(r.changed, true);
});

test('a whole-room brightness change alone is not a person', () => {
  const p = new Presence();
  p.motion(frame(40));
  assert.equal(p.motion(frame(52)), 0); // every pixel +12: below pixelDelta
});

test('a hand in view keeps it awake with no other movement', () => {
  const p = new Presence();
  for (let t = 0; t <= 300_000; t += 10_000) p.update(t, { hands: 1 });
  assert.equal(p.state, 'awake');
});

test('toGray weights green most', () => {
  const g = toGray(new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]));
  assert.ok(g[1] > g[0] && g[0] > g[2]);
});
