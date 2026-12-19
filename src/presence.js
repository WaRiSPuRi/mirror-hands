// Wake-up: is anybody in front of the Mirror?
// Compares tiny greyscale camera frames for movement, and counts any
// tracked hand as someone being there. Plain logic, unit-tested in Node.

export const PRESENCE_CONFIG = {
  // Average brightness change (0..255) between frames that counts as movement.
  motionThreshold: 6,
  // Fraction of pixels that must change by more than pixelDelta.
  changedFraction: 0.02,
  pixelDelta: 22,
  // Go to the faint clock after this long with no movement or hands.
  awayAfterMs: 90 * 1000,
  // Ignore a single noisy frame: movement must show up this many frames in a row.
  confirmFrames: 2,
};

export class Presence {
  constructor(cfg = PRESENCE_CONFIG) {
    this.cfg = cfg;
    this.prev = null;
    this.hits = 0;
    this.lastActive = -Infinity;
    this.state = 'away';
  }

  /** @param gray Uint8Array of a small greyscale frame (same size every call) */
  motion(gray) {
    const prev = this.prev;
    this.prev = gray.slice();
    if (!prev || prev.length !== gray.length) return 0;
    let changed = 0, sum = 0;
    for (let i = 0; i < gray.length; i++) {
      const d = Math.abs(gray[i] - prev[i]);
      sum += d;
      if (d > this.cfg.pixelDelta) changed++;
    }
    const mean = sum / gray.length;
    // A whole-frame brightness jump (lights switched on, auto-exposure) moves
    // every pixel a little; a person moves some pixels a lot.
    return changed / gray.length >= this.cfg.changedFraction ? mean : 0;
  }

  /**
   * @returns 'awake' | 'away', and whether it just changed
   */
  update(now, { motion = 0, hands = 0 } = {}) {
    const moving = motion > this.cfg.motionThreshold;
    this.hits = moving ? this.hits + 1 : 0;
    if (hands > 0 || this.hits >= this.cfg.confirmFrames) this.lastActive = now;
    const next = now - this.lastActive < this.cfg.awayAfterMs ? 'awake' : 'away';
    const changed = next !== this.state;
    this.state = next;
    return { state: next, changed };
  }

  /** Something else (a key, the mouse, music starting) counts as activity. */
  poke(now) { this.lastActive = now; }
}

/** Shrink an RGBA ImageData-like buffer to greyscale (no DOM needed). */
export function toGray(rgba) {
  const out = new Uint8Array(rgba.length / 4);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) {
    out[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
  }
  return out;
}
