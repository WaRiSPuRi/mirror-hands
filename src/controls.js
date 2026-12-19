// Air controls: turns tracked hands into Mirror commands.
// Plain logic (no DOM, no MediaPipe), unit-tested in Node.
//
// Input each frame: the tracked hands (src/gestures.js), with landmarks in
// camera pixels already flipped left↔right so they match the reflection.
//
//   Swipe left / right   -> { type: 'swipe', dir }
//   Hold 👍 / 👎 / ✋ / ✊  -> { type: 'hold', gesture }   (fires once per hold)
//   Pinch, slide up/down -> { type: 'volume', delta }     (while audio is on)

export const CONTROL_CONFIG = {
  // Swipe: palm travels this fraction of the camera width inside the window.
  swipeDistance: 0.2,
  swipeWindowMs: 380,
  swipeCooldownMs: 850,
  // Holds: the hand must stay this still (camera widths per second).
  stillSpeed: 0.45,
  holdMs: { thumbsUp: 900, thumbsDown: 900, openHand: 1100, fist: 1100 },
  // A pose can blink out for this long without losing the hold.
  holdGraceMs: 180,
  // Volume: sliding a pinch this fraction of the camera height = full range.
  volumeRange: 0.45,
};

const HOLD_ORDER = ['thumbsUp', 'thumbsDown', 'fist', 'openHand'];

function poseName(hand) {
  const p = hand.pose;
  if (!p) return null;
  if (p.pinching) return 'pinch';
  for (const g of HOLD_ORDER) if (p[g]) return g;
  return 'hand';
}

export class AirControls {
  constructor(cfg = CONTROL_CONFIG) {
    this.cfg = cfg;
    this.reset();
  }

  reset() {
    this.trail = [];          // [{t, x, y}] palm positions for swipes
    this.lastSwipe = -Infinity;
    this.hold = null;         // { gesture, since, lastSeen, fired }
    this.pinch = null;        // { y }
  }

  /**
   * @param hands   tracked hands (fresh ones are used)
   * @param now     ms
   * @param frame   { width, height } of the camera image
   * @param ctx     { audio: boolean } whether volume control is live
   * @returns { cursor, events } cursor = { x, y, gesture, progress } in 0..1, or null
   */
  update(hands, now, frame, ctx = {}) {
    const cfg = this.cfg;
    const events = [];
    const live = hands.filter((h) => h.fresh && h.pose);
    if (!live.length) {
      this.trail = [];
      this.pinch = null;
      if (this.hold && now - this.hold.lastSeen > cfg.holdGraceMs) this.hold = null;
      return { cursor: null, events };
    }
    // Use the closest hand (biggest palm on camera).
    const hand = live.reduce((a, b) => (b.pose.palm > a.pose.palm ? b : a));
    const pc = hand.pose.palmCenter;
    const nx = pc.x / frame.width, ny = pc.y / frame.height;
    const speed = Math.hypot(hand.velocity.x / frame.width, hand.velocity.y / frame.width);
    const gesture = poseName(hand);

    // ---- Swipes (any non-pinch hand moving fast sideways) ----
    this.trail.push({ t: now, x: nx, y: ny });
    while (this.trail.length && now - this.trail[0].t > cfg.swipeWindowMs) this.trail.shift();
    if (gesture !== 'pinch' && now - this.lastSwipe > cfg.swipeCooldownMs && this.trail.length >= 3) {
      const first = this.trail[0];
      const dx = nx - first.x, dy = ny - first.y;
      if (Math.abs(dx) > cfg.swipeDistance && Math.abs(dx) > 2 * Math.abs(dy)) {
        events.push({ type: 'swipe', dir: dx < 0 ? 'left' : 'right' });
        this.lastSwipe = now;
        this.trail = [];
        this.hold = null;
      }
    }

    // ---- Holds ----
    let progress = 0;
    const holdable = cfg.holdMs[gesture] != null;
    const recentlySwiped = now - this.lastSwipe < 500;
    if (holdable && speed < cfg.stillSpeed && !recentlySwiped) {
      if (!this.hold || this.hold.gesture !== gesture) {
        this.hold = { gesture, since: now, lastSeen: now, fired: false };
      }
      this.hold.lastSeen = now;
      const need = cfg.holdMs[gesture];
      progress = Math.min(1, (now - this.hold.since) / need);
      if (progress >= 1 && !this.hold.fired) {
        this.hold.fired = true;
        events.push({ type: 'hold', gesture });
      }
      if (this.hold.fired) progress = 1;
    } else if (this.hold) {
      if (!holdable || this.hold.gesture !== gesture) {
        // A different pose: only drop the hold after the grace period (pose blink).
        if (now - this.hold.lastSeen > cfg.holdGraceMs) this.hold = null;
      } else if (speed >= cfg.stillSpeed && !this.hold.fired) {
        this.hold.since = now; // moving: start the count again
      }
      if (this.hold && this.hold.gesture === gesture) this.hold.lastSeen = now;
    }

    // ---- Pinch-slide volume ----
    if (gesture === 'pinch' && ctx.audio) {
      if (!this.pinch) { this.pinch = { y: ny }; events.push({ type: 'volumeStart' }); }
      const delta = (this.pinch.y - ny) / cfg.volumeRange; // up = louder
      events.push({ type: 'volume', delta });
    } else {
      this.pinch = null;
    }

    return {
      cursor: { x: nx, y: ny, gesture, progress, holding: this.hold ? this.hold.gesture : null },
      events,
    };
  }
}
