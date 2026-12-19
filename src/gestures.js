// Hand-pose analysis and per-hand tracking.
// Reused from World in Your Hands (src/gestures.js), with thumbs up/down
// and fist added for the Mirror's air controls.
//
// Everything in here works on landmarks that have already been mapped to
// screen pixels ({x, y, z}), so distances are aspect-correct. No DOM, no
// MediaPipe, no Three.js: this file is plain logic and is unit-tested in Node.

// MediaPipe's 21 hand landmarks.
export const LM = {
  WRIST: 0,
  THUMB_TIP: 4,
  THUMB_MCP: 2, THUMB_IP: 3,
  INDEX_MCP: 5, INDEX_PIP: 6, INDEX_TIP: 8,
  MIDDLE_MCP: 9, MIDDLE_PIP: 10, MIDDLE_TIP: 12,
  RING_MCP: 13, RING_PIP: 14, RING_TIP: 16,
  PINKY_MCP: 17, PINKY_PIP: 18, PINKY_TIP: 20,
};

// Bones to draw between landmarks.
export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4], // thumb
  [0, 5], [5, 6], [6, 7], [7, 8], // index
  [5, 9], [9, 10], [10, 11], [11, 12], // middle
  [9, 13], [13, 14], [14, 15], [15, 16], // ring
  [13, 17], [17, 18], [18, 19], [19, 20], // pinky
  [0, 17], // palm edge
];

export const GESTURE_CONFIG = {
  // Pinch: thumb-tip to index-tip distance divided by palm size.
  // Two thresholds (hysteresis) so the pinch doesn't flicker at the edge.
  pinchEnter: 0.3,
  pinchExit: 0.4,
  // A finger counts as raised when wrist→tip is this much longer than wrist→PIP,
  // and as folded when it's below `foldedRatio`.
  extendedRatio: 1.2,
  foldedRatio: 1.12,
  // The two-finger pose must hold for this many frames to start, and be gone
  // for this many frames to end.
  enterFrames: 2,
  exitFrames: 3,
  // Matching hands between frames: max wrist jump, as a fraction of the screen diagonal.
  matchDistance: 0.25,
  // Keep a hand's last state this long after it drops out of a frame.
  lostGraceMs: 160,
  // Smoothing for the palm velocity estimate (0..1, higher = snappier).
  velocitySmoothing: 0.5,
};

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
const dist2D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z || 0) + (b.z || 0)) / 2 });

/** Palm size: wrist to the base of the middle finger. Used to normalise every distance. */
export function palmSize(p) {
  return dist(p[LM.WRIST], p[LM.MIDDLE_MCP]) || 1;
}

/** Thumb-to-index distance relative to palm size. Small = pinch. */
export function pinchRatio(p) {
  return dist(p[LM.THUMB_TIP], p[LM.INDEX_TIP]) / palmSize(p);
}

/** wrist→tip over wrist→PIP. ~1.3+ when a finger is straight, below ~1 when curled. */
export function fingerRatio(p, pip, tip) {
  return dist(p[LM.WRIST], p[tip]) / (dist(p[LM.WRIST], p[pip]) || 1);
}

/**
 * Is the thumb straight, and which way does it point?
 * dir: -1 = straight up the screen, +1 = straight down (y grows downward).
 */
export function thumbState(p) {
  const mcp = p[LM.THUMB_MCP], ip = p[LM.THUMB_IP], tip = p[LM.THUMB_TIP];
  const len = dist2D(mcp, tip) || 1;
  // Straight when MCP→IP→TIP is close to a line.
  const straight = (dist2D(mcp, ip) + dist2D(ip, tip)) / len < 1.12 &&
    len / palmSize(p) > 0.45;
  return { straight, dir: (tip.y - mcp.y) / len };
}

export function palmCenter(p) {
  const ids = [LM.WRIST, LM.INDEX_MCP, LM.MIDDLE_MCP, LM.PINKY_MCP];
  let x = 0, y = 0, z = 0;
  for (const i of ids) { x += p[i].x; y += p[i].y; z += p[i].z || 0; }
  return { x: x / ids.length, y: y / ids.length, z: z / ids.length };
}

/**
 * Analyse one hand's landmarks for a single frame.
 * `wasPinching` feeds the pinch hysteresis.
 */
export function analyzePose(p, cfg = GESTURE_CONFIG, wasPinching = false) {
  const ratio = pinchRatio(p);
  const pinching = wasPinching ? ratio < cfg.pinchExit : ratio < cfg.pinchEnter;
  const fingers = {
    index: fingerRatio(p, LM.INDEX_PIP, LM.INDEX_TIP),
    middle: fingerRatio(p, LM.MIDDLE_PIP, LM.MIDDLE_TIP),
    ring: fingerRatio(p, LM.RING_PIP, LM.RING_TIP),
    pinky: fingerRatio(p, LM.PINKY_PIP, LM.PINKY_TIP),
  };
  const up = (r) => r > cfg.extendedRatio;
  const down = (r) => r < cfg.foldedRatio;
  const twoFingerRaw =
    !pinching && up(fingers.index) && up(fingers.middle) && down(fingers.ring) && down(fingers.pinky);
  const openHand = up(fingers.index) && up(fingers.middle) && up(fingers.ring) && up(fingers.pinky);
  const thumb = thumbState(p);
  const allFolded = down(fingers.index) && down(fingers.middle) && down(fingers.ring) && down(fingers.pinky);
  // Thumbs up/down: other fingers curled, thumb straight and pointing clearly up or down.
  const thumbsUp = !pinching && allFolded && thumb.straight && thumb.dir < -0.55;
  const thumbsDown = !pinching && allFolded && thumb.straight && thumb.dir > 0.55;
  const fist = allFolded && !thumbsUp && !thumbsDown;
  // Pointing: index finger out, the other three folded.
  const pointingRaw =
    !pinching && up(fingers.index) && down(fingers.middle) && down(fingers.ring) && down(fingers.pinky);
  return {
    palm: palmSize(p),
    pinchRatio: ratio,
    pinching,
    pinchPoint: mid(p[LM.THUMB_TIP], p[LM.INDEX_TIP]),
    fingers,
    twoFingerRaw,
    pointingRaw,
    openHand,
    thumbsUp,
    thumbsDown,
    fist,
    indexTip: p[LM.INDEX_TIP],
    palmCenter: palmCenter(p),
    tipsPoint: mid(p[LM.INDEX_TIP], p[LM.MIDDLE_TIP]),
  };
}

/** One tracked hand, kept across frames so gestures can be debounced. */
export class TrackedHand {
  constructor(id, cfg) {
    this.id = id;
    this.cfg = cfg;
    this.label = '';
    this.points = null;
    this.fresh = false; // seen in the latest detection frame
    this.lastSeen = 0;
    this.pinching = false;
    this.twoFinger = false;
    this.pointing = false;
    this.openHand = false;
    this._on = 0;
    this._off = 0;
    this._pOn = 0;
    this._pOff = 0;
    this.velocity = { x: 0, y: 0 }; // palm velocity, px/s
    this.pose = null;
  }

  update(det, now) {
    const cfg = this.cfg;
    const pose = analyzePose(det.points, cfg, this.pinching);

    // Palm velocity, smoothed. The palm centre doesn't move when fingers
    // curl, so releasing the two-finger pose doesn't fling the globe.
    if (this.pose && this.fresh && now > this.lastSeen) {
      const dt = (now - this.lastSeen) / 1000;
      const vx = (pose.palmCenter.x - this.pose.palmCenter.x) / dt;
      const vy = (pose.palmCenter.y - this.pose.palmCenter.y) / dt;
      const a = cfg.velocitySmoothing;
      this.velocity = { x: this.velocity.x + (vx - this.velocity.x) * a, y: this.velocity.y + (vy - this.velocity.y) * a };
    } else {
      this.velocity = { x: 0, y: 0 };
    }

    this.points = det.points;
    this.label = det.label || this.label;
    this.pose = pose;
    this.pinching = pose.pinching;
    this.openHand = pose.openHand;
    this.lastSeen = now;
    this.fresh = true;

    if (pose.twoFingerRaw) {
      this._on++;
      this._off = 0;
      if (!this.twoFinger && this._on >= cfg.enterFrames) this.twoFinger = true;
    } else {
      this._off++;
      this._on = 0;
      if (this.twoFinger && this._off >= cfg.exitFrames) this.twoFinger = false;
    }
    if (this.pinching) this.twoFinger = false; // pinch always wins

    // Pointing, debounced the same way.
    if (pose.pointingRaw) {
      this._pOn++;
      this._pOff = 0;
      if (!this.pointing && this._pOn >= cfg.enterFrames) this.pointing = true;
    } else {
      this._pOff++;
      this._pOn = 0;
      if (this.pointing && (this.pinching || this._pOff >= cfg.exitFrames)) this.pointing = false;
    }

    return this;
  }

  /** Short name of the current gesture, for the HUD. */
  get gesture() {
    if (this.pinching) return 'pinch';
    if (this.twoFinger) return 'two';
    if (this.pointing) return 'point';
    if (this.openHand) return 'open';
    return 'hand';
  }
}

/** Keeps hand identities stable between frames by matching wrists. */
export class HandTracker {
  constructor(cfg = GESTURE_CONFIG) {
    this.cfg = cfg;
    this.hands = [];
    this.nextId = 1;
  }

  /**
   * @param detections [{points: [{x,y,z}] in screen px, label: 'Left'|'Right'}]
   * @param now  timestamp in ms
   * @param diag screen diagonal in px (for the matching distance)
   * @returns the tracked hands, including ones inside the lost-grace window
   */
  update(detections, now, diag) {
    const maxJump = this.cfg.matchDistance * diag;
    const pairs = [];
    this.hands.forEach((h, hi) =>
      detections.forEach((d, di) => {
        const j = dist2D(h.points[LM.WRIST], d.points[LM.WRIST]);
        if (j < maxJump) pairs.push({ hi, di, j });
      }),
    );
    pairs.sort((a, b) => a.j - b.j);

    const usedH = new Set();
    const usedD = new Set();
    for (const { hi, di } of pairs) {
      if (usedH.has(hi) || usedD.has(di)) continue;
      usedH.add(hi);
      usedD.add(di);
      this.hands[hi].update(detections[di], now);
    }
    this.hands.forEach((h, hi) => {
      if (!usedH.has(hi)) h.fresh = false;
    });
    detections.forEach((d, di) => {
      if (usedD.has(di)) return;
      const h = new TrackedHand(this.nextId++, this.cfg);
      this.hands.push(h.update(d, now));
    });

    this.hands = this.hands.filter((h) => h.fresh || now - h.lastSeen <= this.cfg.lostGraceMs);
    return this.hands;
  }

  reset() {
    this.hands = [];
  }
}
