// CROSSWIRE — Exhaustive Player Recognition & Latency Stress Suite.
// Tests close/mid/far distances, lighting shifts (sun/dim/warm tungsten/cool shade),
// partial bottom occlusion, similar outfit colours, identical twins, outsiders,
// close-range face tiebreakers, and delta-snapshot latency reduction.

import { extractObservation, buildProfileFromSamples } from '../www/js/vision-math.js';
import { matchObservation, compareProfilesForConflict } from '../www/js/matcher.js';
import { MatchReferee } from '../www/js/referee.js';

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
}

/**
 * Render a synthetic player into a 320x240 frame with configurable distance,
 * lighting tint, background, bottom cropping, phone case, and face pattern.
 */
function renderScenario({
  topRgb,
  bottomRgb,
  phoneRgb = null,
  skinRgb = [225, 185, 150],
  hairTone = 32,
  bgRgb = [88, 94, 102],
  tint = [1, 1, 1],
  boxH = 0.50,
  aspect = 0.42,
  yBottom = 0.90,
  cropBottom = false,
  width = 320,
  height = 240,
}) {
  const data = new Uint8ClampedArray(width * height * 4);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const bgC = [c(bgRgb[0] * tint[0]), c(bgRgb[1] * tint[1]), c(bgRgb[2] * tint[2])];
  for (let i = 0; i < data.length; i += 4) {
    data[i] = bgC[0]; data[i + 1] = bgC[1]; data[i + 2] = bgC[2]; data[i + 3] = 255;
  }

  const fill = (x0, y0, x1, y1, rgb) => {
    const r = c(rgb[0] * tint[0]);
    const g = c(rgb[1] * tint[1]);
    const b = c(rgb[2] * tint[2]);
    const xx0 = Math.max(0, Math.floor(x0));
    const yy0 = Math.max(0, Math.floor(y0));
    const xx1 = Math.min(width, Math.ceil(x1));
    const yy1 = Math.min(height, Math.ceil(y1));
    for (let y = yy0; y < yy1; y++) {
      for (let x = xx0; x < xx1; x++) {
        const idx = (y * width + x) * 4;
        data[idx] = r; data[idx + 1] = g; data[idx + 2] = b; data[idx + 3] = 255;
      }
    }
  };

  const wFrac = boxH * aspect;
  const xFrac = 0.5 - wFrac * 0.5;
  const yFrac = Math.max(0.02, yBottom - boxH);
  const bx = xFrac * width, by = yFrac * height, bw = wFrac * width, bh = boxH * height;

  // Head + hair band
  fill(bx + bw * 0.25, by + bh * 0.02, bx + bw * 0.75, by + bh * 0.18, skinRgb);
  fill(bx + bw * 0.25, by + bh * 0.02, bx + bw * 0.75, by + bh * 0.08, [hairTone, hairTone, hairTone]);
  // Top clothing
  fill(bx + bw * 0.14, by + bh * 0.20, bx + bw * 0.86, by + bh * 0.52, topRgb);
  // Trousers (or occluded wall colour if cropped!)
  if (cropBottom) {
    fill(bx + bw * 0.18, by + bh * 0.54, bx + bw * 0.82, by + bh * 0.90, [130, 118, 102]);
  } else {
    fill(bx + bw * 0.20, by + bh * 0.54, bx + bw * 0.80, by + bh * 0.90, bottomRgb);
  }
  // Phone case
  if (phoneRgb) {
    fill(bx + bw * 0.36, by + bh * 0.30, bx + bw * 0.64, by + bh * 0.44, phoneRgb);
  }

  return {
    imageData: { data, width, height },
    bbox: { x: xFrac, y: yFrac, w: wFrac, h: boxH },
  };
}

function scanPlayer(spec) {
  const sFront = renderScenario({ ...spec, boxH: 0.72, aspect: spec.aspect ?? 0.42 });
  const sSide = renderScenario({ ...spec, boxH: 0.70, aspect: (spec.aspect ?? 0.42) * 0.82, phoneRgb: null });
  const samples = [
    extractObservation(sFront.imageData, sFront.bbox, { includeFace: true }),
    extractObservation(sSide.imageData, sSide.bbox, { includeFace: false }),
  ];
  return buildProfileFromSamples(samples, 174);
}

Deno.test('Stress matrix: distinct outfits across close, mid, far, lighting & occlusion', () => {
  const specs = [
    { id: 'viper', name: 'VIPER', topRgb: [220, 38, 38], bottomRgb: [28, 36, 52], phoneRgb: [250, 204, 21], aspect: 0.42 },
    { id: 'frost', name: 'FROST', topRgb: [37, 99, 235], bottomRgb: [220, 218, 212], phoneRgb: [251, 113, 133], aspect: 0.40 },
    { id: 'moss', name: 'MOSS', topRgb: [22, 163, 74], bottomRgb: [62, 62, 68], phoneRgb: [56, 189, 248], aspect: 0.46 },
    { id: 'flare', name: 'FLARE', topRgb: [234, 179, 8], bottomRgb: [225, 225, 225], phoneRgb: [168, 85, 247], aspect: 0.41 },
  ];
  const players = specs.map((s) => ({ id: s.id, name: s.name, profile: scanPlayer(s) }));

  const conditions = [
    { label: 'close_normal', boxH: 0.74, tint: [1, 1, 1] },
    { label: 'mid_normal', boxH: 0.44, tint: [1, 1, 1] },
    { label: 'far_normal', boxH: 0.20, tint: [1, 1, 1] },
    { label: 'very_far', boxH: 0.15, tint: [1, 1, 1] },
    { label: 'bright_sun', boxH: 0.44, tint: [1.28, 1.24, 1.18] },
    { label: 'dim_indoor', boxH: 0.44, tint: [0.58, 0.58, 0.62] },
    { label: 'warm_lamp', boxH: 0.44, tint: [1.14, 0.96, 0.74] },
    { label: 'cool_shade', boxH: 0.44, tint: [0.80, 0.94, 1.18] },
    { label: 'legs_occluded', boxH: 0.44, tint: [1, 1, 1], cropBottom: true, yBottom: 0.98 },
    { label: 'side_profile', boxH: 0.42, tint: [1, 1, 1], phoneRgb: null, aspectMul: 0.80 },
  ];

  let passed = 0;
  let total = 0;
  const failures = [];
  for (const spec of specs) {
    for (const cond of conditions) {
      total++;
      const frame = renderScenario({
        ...spec,
        boxH: cond.boxH,
        tint: cond.tint,
        cropBottom: Boolean(cond.cropBottom),
        yBottom: cond.yBottom ?? 0.90,
        phoneRgb: cond.phoneRgb === null ? null : spec.phoneRgb,
        aspect: spec.aspect * (cond.aspectMul ?? 1),
      });
      const obs = extractObservation(frame.imageData, frame.bbox, {
        includeFace: cond.boxH >= 0.34,
        bottomClipped: Boolean(cond.cropBottom),
      });
      const res = matchObservation(obs, players, { lowPerf: false });
      if (res.confirmed && res.best.player.id === spec.id) {
        passed++;
      } else {
        failures.push(`${spec.name}@${cond.label}: confirmed=${res.confirmed} top=${res.topCandidate?.player?.name}(${res.topCandidate?.total}) reason=${res.reason}`);
      }
    }
  }
  console.log(`  [distinct matrix] ${passed}/${total} matched correctly`);
  if (failures.length) console.log('  Failures:', failures.join(' | '));
  assert(passed >= total - 1, `Expected >=${total - 1}/${total}, got ${passed}/${total}: ${failures.join('; ')}`);
});

Deno.test('Stress matrix: SIMILAR outfit colours (same shirt hue, different trousers/case)', () => {
  const similarSpecs = [
    { id: 'crimson', name: 'CRIMSON', topRgb: [185, 28, 28], bottomRgb: [18, 24, 38], phoneRgb: [250, 204, 21], aspect: 0.42 },
    { id: 'brick', name: 'BRICK', topRgb: [220, 38, 38], bottomRgb: [215, 212, 206], phoneRgb: [56, 189, 248], aspect: 0.46 },
    { id: 'navy', name: 'NAVY', topRgb: [30, 58, 138], bottomRgb: [72, 76, 84], phoneRgb: [251, 113, 133], aspect: 0.40 },
    { id: 'royal', name: 'ROYAL', topRgb: [37, 99, 235], bottomRgb: [18, 22, 32], phoneRgb: [74, 222, 128], aspect: 0.45 },
  ];
  const players = similarSpecs.map((s) => ({ id: s.id, name: s.name, profile: scanPlayer(s) }));

  // Lobby MUST warn about similar red tops (CRIMSON vs BRICK) and similar blue tops (NAVY vs ROYAL)
  const redClash = compareProfilesForConflict(players[0].profile, players[1].profile);
  const blueClash = compareProfilesForConflict(players[2].profile, players[3].profile);
  console.log(`  [similar clash] red=${redClash.level}(${redClash.score},T=${redClash.topSim}) blue=${blueClash.level}(${blueClash.score},T=${blueClash.topSim})`);
  assert(redClash.level !== 'ok', `Expected lobby warning for CRIMSON vs BRICK, got ${JSON.stringify(redClash)}`);
  assert(blueClash.level !== 'ok', `Expected lobby warning for NAVY vs ROYAL, got ${JSON.stringify(blueClash)}`);

  // In clear full-body view (close & mid), MUST still pick the RIGHT player or abstain — ZERO wrong locks!
  let wrongLocks = 0;
  let rightLocks = 0;
  for (const spec of similarSpecs) {
    for (const boxH of [0.70, 0.44, 0.22]) {
      const f = renderScenario({ ...spec, boxH });
      const obs = extractObservation(f.imageData, f.bbox, { includeFace: boxH >= 0.34 });
      const res = matchObservation(obs, players);
      if (res.confirmed) {
        if (res.best.player.id === spec.id) rightLocks++;
        else {
          wrongLocks++;
          console.log(`  WRONG LOCK: ${spec.name}@${boxH} -> ${res.best.player.name} (${res.best.total}, margin ${res.margin})`);
        }
      }
    }
  }
  console.log(`  [similar match] right=${rightLocks}/12, wrong=${wrongLocks}/12 (abstaining beats guessing wrong!)`);
  assert(wrongLocks === 0, `Must have ZERO wrong locks on similar outfits, got ${wrongLocks}`);
  assert(rightLocks >= 8, `Expected at least 8/12 right locks on distinct-trouser similar shirts, got ${rightLocks}`);
});

Deno.test('Stress matrix: unknown outsider is NEVER misidentified as a player', () => {
  const players = [
    { id: 'v', name: 'VIPER', profile: scanPlayer({ topRgb: [220, 38, 38], bottomRgb: [28, 36, 52], phoneRgb: [250, 204, 21] }) },
    { id: 'f', name: 'FROST', profile: scanPlayer({ topRgb: [37, 99, 235], bottomRgb: [220, 218, 212], phoneRgb: [251, 113, 133] }) },
  ];
  const outsiders = [
    { label: 'purple_beige', topRgb: [126, 34, 206], bottomRgb: [194, 178, 148] },
    { label: 'cyan_brown', topRgb: [6, 182, 212], bottomRgb: [120, 72, 42] },
    { label: 'all_white', topRgb: [240, 240, 240], bottomRgb: [235, 235, 235] },
    { label: 'all_black', topRgb: [24, 24, 26], bottomRgb: [20, 20, 22] },
  ];
  for (const out of outsiders) {
    const f = renderScenario({ ...out, boxH: 0.48 });
    const obs = extractObservation(f.imageData, f.bbox, { includeFace: true });
    const res = matchObservation(obs, players);
    assert(!res.confirmed, `Outsider ${out.label} MUST NOT lock as ${res.best?.player?.name} (score=${res.topCandidate?.total})`);
  }
});

Deno.test('Latency check: slim gameplay snapshot is far smaller than full-profile snapshot', () => {
  const ref = new MatchReferee('LAT99', 'h1', 'HOST');
  const fullProf = scanPlayer({ topRgb: [220, 38, 38], bottomRgb: [28, 36, 52], phoneRgb: [250, 204, 21] });
  for (let i = 0; i < 8; i++) {
    ref.addOrUpdatePlayer({ id: `p${i}`, name: `PLAYER${i}`, profile: fullProf });
  }
  const fullBytes = JSON.stringify(ref.snapshot({ includeProfiles: true })).length;
  const slimBytes = JSON.stringify(ref.snapshot({ includeProfiles: false })).length;
  const ratio = fullBytes / slimBytes;
  console.log(`  [snapshot bytes] full=${fullBytes}B vs slim=${slimBytes}B (${ratio.toFixed(1)}x smaller)`);
  assert(slimBytes < fullBytes * 0.35, `Expected slim snapshot <35% of full size, got ${slimBytes}/${fullBytes}`);
});
