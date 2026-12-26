// CROSSWIRE — Fast lighting-resilient visual feature extraction.
// Extracts compact descriptors (NO raw photos retained):
//   - Top clothing colour histogram (12 hue bins + 3 neutral bins)
//   - Trousers / bottom clothing colour histogram
//   - Dominant RGB swatch for UI & outfit-clash warnings
//   - Body shape (aspect ratio w/h + torso/leg luminance ratio)
//   - Phone/case accent hue (when a distinct saturated cluster sits in chest/hand area)
//   - Close-range coarse head/face luminance grid (8x8 normalized)

import { clamp, rgbToHex } from './utils.js';

export const HUE_BINS = 12;
export const NEUTRAL_BINS = 3; // dark (black/charcoal), mid (grey), bright (white)
export const HIST_LEN = HUE_BINS + NEUTRAL_BINS; // 15

export function rgbToHsv(r, g, b) {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const d = max - min;
  let h = 0;
  if (d > 1e-5) {
    if (max === rf) h = ((gf - bf) / d + (gf < bf ? 6 : 0)) / 6;
    else if (max === gf) h = ((bf - rf) / d + 2) / 6;
    else h = ((rf - gf) / d + 4) / 6;
  }
  const s = max < 1e-5 ? 0 : d / max;
  return { h, s, v: max };
}

function addSampleToHist(hist, r, g, b, weight = 1) {
  const { h, s, v } = rgbToHsv(r, g, b);

  // Compute soft neutral vs chromatic blend so real indoor warm/cool light & shadows
  // never cause cliff-edge drops (e.g. white pants -> peach tint giving 0.00 match,
  // or dark navy jeans in shadow turning into pure black with 0.00 match!).
  const neutralIdx = v < 0.28 ? HUE_BINS : v > 0.62 ? HUE_BINS + 2 : HUE_BINS + 1;

  // How strongly neutral (0 = vivid colour, 1 = pure black/grey/white)?
  let nFrac = 0;
  if (v <= 0.12) {
    nFrac = 1;
  } else if (v < 0.30) {
    // Soft transition across dark navy / dark green / charcoal in shadow
    const vNeutral = (0.30 - v) / 0.18;
    const sNeutral = s < 0.38 ? (0.38 - s) / 0.38 : 0;
    nFrac = clamp(Math.max(vNeutral * 0.72, sNeutral), 0, 1);
  } else if (s <= 0.16) {
    nFrac = 1;
  } else if (s < 0.42) {
    // Soft transition for warm/cool white-balance tinted white & grey clothing!
    nFrac = clamp((0.42 - s) / 0.26, 0, 1);
    if (v > 0.78) nFrac = Math.min(1, nFrac * 1.18);
  }

  if (nFrac > 0) {
    hist[neutralIdx] += weight * nFrac;
  }

  const cFrac = 1 - nFrac;
  if (cFrac > 0.01) {
    const bin = Math.min(HUE_BINS - 1, Math.floor(h * HUE_BINS));
    const frac = h * HUE_BINS - bin;
    const cw = weight * cFrac;
    hist[bin] += cw * 0.86;
    const neighbor = frac > 0.5 ? (bin + 1) % HUE_BINS : (bin + HUE_BINS - 1) % HUE_BINS;
    hist[neighbor] += cw * 0.14;
  }
}

function normalizeHist(hist) {
  let sum = 0;
  for (let i = 0; i < hist.length; i++) sum += hist[i];
  if (sum <= 1e-6) return hist.map(() => 0);
  const out = new Array(hist.length);
  for (let i = 0; i < hist.length; i++) out[i] = Number((hist[i] / sum).toFixed(4));
  return out;
}

function regionStats(imageData, x0, y0, x1, y1, step = 2) {
  const { data, width, height } = imageData;
  const rx0 = clamp(Math.floor(x0), 0, width - 1);
  const ry0 = clamp(Math.floor(y0), 0, height - 1);
  const rx1 = clamp(Math.ceil(x1), rx0 + 1, width);
  const ry1 = clamp(Math.ceil(y1), ry0 + 1, height);

  const hist = new Array(HIST_LEN).fill(0);
  let rSum = 0, gSum = 0, bSum = 0, lumSum = 0, count = 0;

  // Weight center columns more than edges to avoid background bleed
  const cx = (rx0 + rx1) * 0.5;
  const halfW = Math.max(1, (rx1 - rx0) * 0.5);

  // Also track saturated accent cluster (e.g. phone/case)
  let accR = 0, accG = 0, accB = 0, accW = 0;

  for (let y = ry0; y < ry1; y += step) {
    const rowOff = y * width * 4;
    for (let x = rx0; x < rx1; x += step) {
      const i = rowOff + x * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const distNorm = Math.abs(x - cx) / halfW;
      const w = distNorm < 0.55 ? 1.25 : 0.65;
      addSampleToHist(hist, r, g, b, w);
      rSum += r * w;
      gSum += g * w;
      bSum += b * w;
      lumSum += (0.299 * r + 0.587 * g + 0.114 * b) * w;
      count += w;

      const { s, v } = rgbToHsv(r, g, b);
      if (s > 0.58 && v > 0.25) {
        accR += r;
        accG += g;
        accB += b;
        accW += 1;
      }
    }
  }

  const inv = count > 0 ? 1 / count : 1;
  const avgR = rSum * inv;
  const avgG = gSum * inv;
  const avgB = bSum * inv;
  return {
    hist: normalizeHist(hist),
    hex: rgbToHex(avgR, avgG, avgB),
    lum: Number(((lumSum * inv) / 255).toFixed(3)),
    accentHex: accW >= 4 ? rgbToHex(accR / accW, accG / accW, accB / accW) : null,
    accentRatio: count > 0 ? accW / count : 0,
  };
}

// Compute compact 8x8 zero-mean unit-variance grayscale head patch for close-range tiebreak
export function extractHeadGrid(imageData, x0, y0, x1, y1) {
  const { data, width, height } = imageData;
  const grid = new Array(64);
  let mean = 0;
  for (let gy = 0; gy < 8; gy++) {
    const sy = clamp(Math.floor(y0 + ((gy + 0.5) / 8) * (y1 - y0)), 0, height - 1);
    for (let gx = 0; gx < 8; gx++) {
      const sx = clamp(Math.floor(x0 + ((gx + 0.5) / 8) * (x1 - x0)), 0, width - 1);
      const i = (sy * width + sx) * 4;
      const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      grid[gy * 8 + gx] = l;
      mean += l;
    }
  }
  mean /= 64;
  let normSq = 0;
  for (let i = 0; i < 64; i++) {
    grid[i] -= mean;
    normSq += grid[i] * grid[i];
  }
  const norm = Math.sqrt(normSq);
  if (norm < 12) return null; // Flat/blank head box — unusable
  for (let i = 0; i < 64; i++) grid[i] = Number((grid[i] / norm).toFixed(3));
  return grid;
}

/**
 * Extracts a single frame's visual observation from an ImageData + normalized bbox.
 * bbox = { x, y, w, h } in [0..1] fraction of image dimensions.
 */
export function extractObservation(imageData, bbox, options = {}) {
  const { width, height } = imageData;
  const bx = bbox.x * width;
  const by = bbox.y * height;
  const bw = Math.max(8, bbox.w * width);
  const bh = Math.max(16, bbox.h * height);

  // Visibility flags for distance & partial-occlusion resilience
  const bottomClipped = Boolean(options.bottomClipped) || (bbox.y + bbox.h >= 0.96 && bbox.h < 0.62);
  const bottomVisible = bottomClipped ? 0.25 : bbox.h < 0.24 ? 0.72 : 1.0;

  // Inner horizontal crop to reduce background bleed around arms/legs
  const ix0 = bx + bw * 0.2;
  const ix1 = bx + bw * 0.8;

  // Head / face region: top 2%–18%
  const head = options.includeFace
    ? extractHeadGrid(imageData, bx + bw * 0.28, by + bh * 0.03, bx + bw * 0.72, by + bh * 0.19)
    : null;

  // Top clothing (chest/torso): 20%–52% (use finer step when player is far/small!)
  const step = bw * bh > 9000 ? 3 : bw * bh > 2200 ? 2 : 1;
  const top = regionStats(imageData, ix0, by + bh * 0.20, ix1, by + bh * 0.52, step);

  // Trousers / lower clothing: 54%–88%
  const bottom = regionStats(imageData, bx + bw * 0.23, by + bh * 0.54, bx + bw * 0.77, by + bh * 0.88, step);

  // Phone / case accent zone: skip tiny far boxes where case is just a few noisy pixels
  const phone = bbox.h >= 0.26
    ? regionStats(imageData, bx + bw * 0.30, by + bh * 0.28, bx + bw * 0.70, by + bh * 0.48, step)
    : { hist: null, accentHex: null, accentRatio: 0 };

  // Shape clue
  const aspect = clamp(bbox.w / Math.max(0.05, bbox.h), 0.16, 1.2);
  const lumRatio = clamp(top.lum / Math.max(0.08, bottom.lum), 0.2, 5.0);

  return {
    topHist: top.hist,
    topHex: top.hex,
    bottomHist: bottom.hist,
    bottomHex: bottom.hex,
    bottomVisible,
    bottomClipped,
    phoneHist: phone.accentRatio > 0.06 ? phone.hist : null,
    phoneHex: phone.accentHex,
    aspect: Number(aspect.toFixed(3)),
    lumRatio: Number(lumRatio.toFixed(3)),
    headGrid: head,
    boxHeightFrac: bbox.h,
  };
}

/**
 * Averages multiple angle captures (front/left/back/right) into a compact PlayerVisualProfile.
 * Only derived numeric descriptors are kept — no raw image pixels leave RAM.
 */
export function buildProfileFromSamples(samples, estHeightCm = 172) {
  if (!samples?.length) return null;
  const n = samples.length;
  const avgHist = (key) => {
    const out = new Array(HIST_LEN).fill(0);
    let count = 0;
    for (const s of samples) {
      if (!s[key]) continue;
      count++;
      for (let i = 0; i < HIST_LEN; i++) out[i] += s[key][i];
    }
    if (!count) return null;
    for (let i = 0; i < HIST_LEN; i++) out[i] = Number((out[i] / count).toFixed(4));
    return out;
  };

  // Pick front sample (index 0) for face/phone preference
  const front = samples[0];
  let aspectSum = 0;
  let lumRatioSum = 0;
  for (const s of samples) {
    aspectSum += s.aspect;
    lumRatioSum += s.lumRatio;
  }

  // Keep per-angle top histograms too (max 4) for sharper front vs back matching
  const angleTopHists = samples.slice(0, 4).map((s) => s.topHist);
  const angleBottomHists = samples.slice(0, 4).map((s) => s.bottomHist);

  return {
    version: 1,
    topHist: avgHist('topHist'),
    bottomHist: avgHist('bottomHist'),
    angleTopHists,
    angleBottomHists,
    topHex: front.topHex,
    bottomHex: front.bottomHex,
    phoneHist: front.phoneHist || avgHist('phoneHist'),
    phoneHex: front.phoneHex || samples.find((s) => s.phoneHex)?.phoneHex || null,
    aspect: Number((aspectSum / n).toFixed(3)),
    lumRatio: Number((lumRatioSum / n).toFixed(3)),
    estHeight: clamp(Number(estHeightCm) || 172, 130, 215),
    headGrid: front.headGrid || samples.find((s) => s.headGrid)?.headGrid || null,
    sampleCount: n,
  };
}

/**
 * Bhattacharyya coefficient histogram similarity in [0, 1].
 * Fast, well-behaved across lighting shifts, zero allocations.
 */
export function histSimilarity(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let bc = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i] > 0 ? a[i] : 0;
    const vb = b[i] > 0 ? b[i] : 0;
    bc += Math.sqrt(va * vb);
  }
  return clamp(bc, 0, 1);
}

export function cosineSimilarity(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return clamp((dot + 1) * 0.5, 0, 1);
}
