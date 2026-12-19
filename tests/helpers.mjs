import fs from 'node:fs';
const FIX = JSON.parse(fs.readFileSync(new URL('./fixtures/hands.json', import.meta.url)));
/** A fixture hand, scaled so its palm is `size` px and centred at (cx, cy). */
export function placeHand(name, { size = 100, cx = 640, cy = 360, flipY = false } = {}) {
  const f = FIX[name];
  const pts = f.points;
  const palm = Math.hypot(pts[0].x - pts[9].x, pts[0].y - pts[9].y);
  const k = size / palm;
  const ox = pts[9].x, oy = pts[9].y;
  return pts.map((q) => ({
    x: cx + (q.x - ox) * k,
    y: cy + (flipY ? -(q.y - oy) : (q.y - oy)) * k,
    z: (q.z || 0) * k,
  }));
}
export const det = (points, label = 'Right') => ({ points, label });
