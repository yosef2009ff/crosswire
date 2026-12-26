// CROSSWIRE — Lightweight IoU + velocity person tracker.
// Keeps boxes smooth between detector runs and remembers locked identities.

import { clamp, lerp } from './utils.js';

function iou(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const iw = Math.max(0, x2 - x1);
  const ih = Math.max(0, y2 - y1);
  const inter = iw * ih;
  if (inter <= 0) return 0;
  return inter / (a.w * a.h + b.w * b.h - inter);
}

export class PersonTracker {
  constructor() {
    this.tracks = [];
    this.nextId = 1;
    this.maxAgeMs = 950;
  }

  reset() {
    this.tracks = [];
  }

  /**
   * Update tracks with fresh detections [{ x, y, w, h, score, obs? }]
   */
  update(detections, nowMs) {
    // Predict forward slightly using velocity for smoother association
    for (const tr of this.tracks) {
      const dt = clamp((nowMs - tr.lastUpdateMs) / 1000, 0, 0.25);
      tr.predX = clamp(tr.x + tr.vx * dt, 0, 1 - tr.w);
      tr.predY = clamp(tr.y + tr.vy * dt, 0, 1 - tr.h);
    }

    const pairs = [];
    for (let ti = 0; ti < this.tracks.length; ti++) {
      const tr = this.tracks[ti];
      const predBox = { x: tr.predX, y: tr.predY, w: tr.w, h: tr.h };
      for (let di = 0; di < detections.length; di++) {
        const s = iou(predBox, detections[di]);
        if (s >= 0.22) pairs.push({ ti, di, s });
      }
    }
    pairs.sort((a, b) => b.s - a.s);

    const usedT = new Set();
    const usedD = new Set();

    for (const { ti, di } of pairs) {
      if (usedT.has(ti) || usedD.has(di)) continue;
      usedT.add(ti);
      usedD.add(di);
      const tr = this.tracks[ti];
      const det = detections[di];
      const dt = Math.max(0.05, (nowMs - tr.lastDetectMs) / 1000);
      const rawVx = (det.x - tr.x) / dt;
      const rawVy = (det.y - tr.y) / dt;
      tr.vx = clamp(lerp(tr.vx, rawVx, 0.4), -1.5, 1.5);
      tr.vy = clamp(lerp(tr.vy, rawVy, 0.4), -1.5, 1.5);
      tr.x = lerp(tr.x, det.x, 0.72);
      tr.y = lerp(tr.y, det.y, 0.72);
      tr.w = lerp(tr.w, det.w, 0.65);
      tr.h = lerp(tr.h, det.h, 0.65);
      tr.detScore = det.score ?? tr.detScore;
      tr.lastDetectMs = nowMs;
      tr.lastUpdateMs = nowMs;
      tr.hits += 1;
      if (det.obs) tr.obs = det.obs;
      if (det.simPlayerId) tr.simPlayerId = det.simPlayerId;
    }

    // Create new tracks for unmatched detections
    for (let di = 0; di < detections.length; di++) {
      if (usedD.has(di)) continue;
      const det = detections[di];
      this.tracks.push({
        id: this.nextId++,
        x: det.x,
        y: det.y,
        w: det.w,
        h: det.h,
        predX: det.x,
        predY: det.y,
        vx: 0,
        vy: 0,
        detScore: det.score ?? 0.5,
        obs: det.obs || null,
        simPlayerId: det.simPlayerId || null,
        hits: 1,
        createdMs: nowMs,
        lastDetectMs: nowMs,
        lastUpdateMs: nowMs,
        // Identity lock state
        playerId: null,
        playerName: null,
        isEliminated: false,
        lastMatch: null,
        lastMatchMs: 0,
      });
    }

    // Drop stale tracks
    this.tracks = this.tracks.filter((tr) => nowMs - tr.lastDetectMs <= this.maxAgeMs);
    return this.tracks;
  }

  /**
   * Cheap prediction step at display FPS (30-60 Hz) between detector ticks.
   */
  predict(nowMs) {
    for (const tr of this.tracks) {
      const dt = clamp((nowMs - tr.lastUpdateMs) / 1000, 0, 0.08);
      if (nowMs - tr.lastDetectMs < 350) {
        tr.x = clamp(tr.x + tr.vx * dt, -0.05, 1.05 - tr.w);
        tr.y = clamp(tr.y + tr.vy * dt, -0.05, 1.05 - tr.h);
      }
      tr.lastUpdateMs = nowMs;
    }
    return this.tracks;
  }

  findUnderCrosshair(cx = 0.5, cy = 0.5, padFrac = 0.035) {
    let best = null;
    let bestDist = Infinity;
    for (const tr of this.tracks) {
      const px = padFrac * (0.6 + tr.w);
      const py = padFrac * 0.6;
      if (cx >= tr.x - px && cx <= tr.x + tr.w + px && cy >= tr.y - py && cy <= tr.y + tr.h + py) {
        const dx = cx - (tr.x + tr.w * 0.5);
        const dy = cy - (tr.y + tr.h * 0.45);
        const d = dx * dx + dy * dy;
        if (d < bestDist) {
          bestDist = d;
          best = tr;
        }
      }
    }
    return best;
  }
}
