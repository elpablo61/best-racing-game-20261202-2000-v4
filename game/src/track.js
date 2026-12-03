// Track model: Catmull-Rom centreline, dense sampling, curvature, and nearest-point lookup.
// The race is measured in distance along the centreline, so laps and positions are exact.

import { clamp } from './rng.js';

export class Track {
  constructor(def) {
    this.def = def;
    this.name = def.name;
    this.halfWidth = def.halfWidth;
    this.points = this.sampleCentreline(def.points, 28);
    this.length = this.points[this.points.length - 1].dist;
    this.bounds = this.computeBounds();
  }

  sampleCentreline(ctrl, perSeg) {
    const pts = [];
    const n = ctrl.length;
    const catmull = (p0, p1, p2, p3, t) => {
      const t2 = t * t, t3 = t2 * t;
      return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
    };
    let dist = 0;
    let prev = null;
    for (let i = 0; i < n; i++) {
      const p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
      for (let j = 0; j < perSeg; j++) {
        const t = j / perSeg;
        const x = catmull(p0[0], p1[0], p2[0], p3[0], t);
        const y = catmull(p0[1], p1[1], p2[1], p3[1], t);
        if (prev) dist += Math.hypot(x - prev.x, y - prev.y);
        pts.push({ x, y, dist, angle: 0, curve: 0 });
        prev = pts[pts.length - 1];
      }
    }
    // Heading + curvature per sample (curvature drives AI braking and the racing line).
    const m = pts.length;
    for (let i = 0; i < m; i++) {
      const a = pts[(i - 1 + m) % m], b = pts[i], c = pts[(i + 1) % m];
      b.angle = Math.atan2(c.y - a.y, c.x - a.x);
      const d1 = Math.atan2(b.y - a.y, b.x - a.x);
      const d2 = Math.atan2(c.y - b.y, c.x - b.x);
      let turn = d2 - d1;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      const seg = Math.max(1, Math.hypot(c.x - b.x, c.y - b.y));
      b.curve = turn / seg;
    }
    return pts;
  }

  computeBounds() {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of this.points) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    return { minX: minX - 260, minY: minY - 260, maxX: maxX + 260, maxY: maxY + 260 };
  }

  // Nearest centreline sample to (x, y); searches around a hint index for speed.
  nearest(x, y, hint) {
    const pts = this.points;
    const m = pts.length;
    let best = hint | 0, bestD = Infinity;
    const span = 24;
    for (let k = -span; k <= span; k++) {
      const i = (((hint + k) % m) + m) % m;
      const dx = pts[i].x - x, dy = pts[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
    // If the hint was stale (teleport / start), fall back to a full scan.
    if (bestD > this.halfWidth * this.halfWidth * 9) {
      for (let i = 0; i < m; i++) {
        const dx = pts[i].x - x, dy = pts[i].y - y;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = i; }
      }
    }
    const p = pts[best];
    const nx = x - p.x, ny = y - p.y;
    const tx = Math.cos(p.angle), ty = Math.sin(p.angle);
    const lateral = -nx * ty + ny * tx; // +left of travel direction
    const along = nx * tx + ny * ty;
    return { index: best, dist: p.dist + along, lateral, point: p, d2: bestD };
  }

  pointAt(distance) {
    const d = ((distance % this.length) + this.length) % this.length;
    const pts = this.points;
    let lo = 0, hi = pts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (pts[mid].dist <= d) lo = mid; else hi = mid - 1;
    }
    const a = pts[lo], b = pts[(lo + 1) % pts.length];
    const span = (b.dist - a.dist + this.length) % this.length || 1;
    const t = clamp((d - a.dist) / span, 0, 1);
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      angle: a.angle,
      curve: a.curve,
      index: lo,
      dist: d,
    };
  }

  // Mean absolute curvature over the next `ahead` px: 0 = straight, 1 = hairpin.
  cornerAhead(distance, ahead) {
    let sum = 0, n = 0;
    for (let d = 0; d < ahead; d += 40) {
      sum += Math.abs(this.pointAt(distance + d).curve);
      n++;
    }
    return n ? sum / n : 0;
  }

  startPose(slot, lateralOffset) {
    // Grid slot `slot` sits (slot*46+30) px behind the start line. pointAt() already
    // wraps that negative distance onto the final approach, so p.dist IS the car's
    // track distance — never subtract the offset a second time (that put the car's
    // believed position hundreds of px behind its real one and made the AI reverse).
    const p = this.pointAt(-slot * 46 - 30);
    const nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
    return {
      x: p.x + nx * lateralOffset,
      y: p.y + ny * lateralOffset,
      angle: p.angle,
      dist: p.dist,
    };
  }
}
