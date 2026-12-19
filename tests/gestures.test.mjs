import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePose } from '../src/gestures.js';
import { placeHand } from './helpers.mjs';

// "fist" in the fixtures is MediaPipe's thumbs_up.jpg sample photo.
test('real thumbs-up photo reads as thumbs up, not fist or open', () => {
  const p = analyzePose(placeHand('fist'));
  assert.equal(p.thumbsUp, true);
  assert.equal(p.thumbsDown, false);
  assert.equal(p.fist, false);
  assert.equal(p.openHand, false);
});

test('the same hand turned upside down reads as thumbs down', () => {
  const p = analyzePose(placeHand('fist', { flipY: true }));
  assert.equal(p.thumbsDown, true);
  assert.equal(p.thumbsUp, false);
});

test('open hand, pointing and two fingers are never thumbs or fist', () => {
  for (const name of ['open', 'pointing', 'twoFinger']) {
    const p = analyzePose(placeHand(name));
    assert.equal(p.thumbsUp, false, name);
    assert.equal(p.thumbsDown, false, name);
    assert.equal(p.fist, false, name);
  }
  assert.equal(analyzePose(placeHand('open')).openHand, true);
});

test('detection works at any hand size', () => {
  for (const size of [30, 90, 260]) {
    assert.equal(analyzePose(placeHand('fist', { size })).thumbsUp, true, `size ${size}`);
    assert.equal(analyzePose(placeHand('open', { size })).openHand, true, `size ${size}`);
  }
});
