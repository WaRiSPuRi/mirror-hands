// One Euro filter (Casiez et al., 2012): smooths jitter when the input is
// still, and adds little lag when it moves fast. Used for the globe's
// position and size so it doesn't shake with landmark noise.

class LowPass {
  constructor() {
    this.y = null;
  }
  filter(x, alpha) {
    this.y = this.y === null ? x : alpha * x + (1 - alpha) * this.y;
    return this.y;
  }
  reset() {
    this.y = null;
  }
}

const alphaFor = (cutoff, dt) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};

export class OneEuroFilter {
  constructor({ minCutoff = 1.0, beta = 0.0, dCutoff = 1.0 } = {}) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.x = new LowPass();
    this.dx = new LowPass();
    this.lastT = null;
  }

  /** @param t time in seconds */
  filter(value, t) {
    if (this.lastT === null || t <= this.lastT) {
      this.lastT = t;
      this.dx.filter(0, 1);
      return this.x.y === null ? this.x.filter(value, 1) : this.x.y;
    }
    const dt = t - this.lastT;
    this.lastT = t;
    const prev = this.x.y ?? value;
    const edx = this.dx.filter((value - prev) / dt, alphaFor(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.x.filter(value, alphaFor(cutoff, dt));
  }

  reset() {
    this.x.reset();
    this.dx.reset();
    this.lastT = null;
  }
}
