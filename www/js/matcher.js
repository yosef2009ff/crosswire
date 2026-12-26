// CROSSWIRE — Player matching engine & outfit conflict detector.
// Implements the brief's exact pre-shot identification & "clearly the best" rules.

import { MATCH_CONFIG } from './config.js';
import { angleDiffDegrees, bearingDegrees, clamp, haversineMeters } from './utils.js';
import { cosineSimilarity, histSimilarity } from './vision-math.js';

/**
 * Compare a live person observation against a single player's stored profile.
 * Returns detailed breakdown for both live play and debug overlay.
 */
export function scoreObservationAgainstProfile(obs, profile, opts = {}) {
  if (!obs || !profile) {
    return { total: 0, top: 0, bottom: 0, shape: 0, phone: 0, face: null, gpsFactor: 1, gpsNote: 'none' };
  }

  // Top clothing: take blend of averaged profile & best individual angle (handles front vs back print!)
  const avgTop = histSimilarity(obs.topHist, profile.topHist);
  let bestAngleTop = avgTop;
  if (Array.isArray(profile.angleTopHists)) {
    for (const h of profile.angleTopHists) {
      const s = histSimilarity(obs.topHist, h);
      if (s > bestAngleTop) bestAngleTop = s;
    }
  }
  const top = 0.45 * avgTop + 0.55 * bestAngleTop;

  // Bottom clothing (trousers)
  const avgBottom = histSimilarity(obs.bottomHist, profile.bottomHist);
  let bestAngleBottom = avgBottom;
  if (Array.isArray(profile.angleBottomHists)) {
    for (const h of profile.angleBottomHists) {
      const s = histSimilarity(obs.bottomHist, h);
      if (s > bestAngleBottom) bestAngleBottom = s;
    }
  }
  const bottom = 0.5 * avgBottom + 0.5 * bestAngleBottom;

  // Body shape clue (width/height aspect + torso/leg luminance contrast)
  const bottomVis = typeof obs.bottomVisible === 'number' ? clamp(obs.bottomVisible, 0.2, 1) : 1;
  const aspectSim = Math.exp(-Math.abs(obs.aspect - profile.aspect) * 3.1);
  const lumSim = Math.exp(-Math.abs(Math.log(Math.max(0.1, obs.lumRatio) / Math.max(0.1, profile.lumRatio))) * 0.9);
  const shape = clamp(bottomVis < 0.6 ? aspectSim : 0.55 * aspectSim + 0.45 * lumSim, 0, 1);

  // Phone/case accent clue (only weighted when clearly seen on both & not tiny far target)
  const hasPhone = Boolean(obs.phoneHist && profile.phoneHist && (obs.boxHeightFrac ?? 0.4) >= 0.26);
  const phone = hasPhone ? histSimilarity(obs.phoneHist, profile.phoneHist) : null;

  // Face/head close-range tiebreaker (only when requested & available)
  const hasFace = Boolean(opts.useFace && obs.headGrid && profile.headGrid);
  const face = hasFace ? cosineSimilarity(obs.headGrid, profile.headGrid) : null;

  const w = MATCH_CONFIG.weights;
  // Dynamically reduce lower-body weight if legs are cropped/occluded behind cover or frame edge
  const wBottom = w.bottom * bottomVis;
  let num = top * w.top + bottom * wBottom + shape * w.shape;
  let den = w.top + wBottom + w.shape;
  if (hasPhone) {
    num += phone * w.phone;
    den += w.phone;
  }
  if (hasFace) {
    num += face * w.face;
    den += w.face;
  }
  let total = num / den;

  // GPS + compass sanity veto — ONLY rules out impossible targets, NEVER awards a hit alone.
  let gpsFactor = 1;
  let gpsNote = 'ok';
  const shooterLoc = opts.shooterLocation;
  const targetLoc = opts.targetLocation;
  const now = opts.nowMs ?? Date.now();
  if (
    shooterLoc &&
    targetLoc &&
    Number.isFinite(shooterLoc.lat) &&
    Number.isFinite(targetLoc.lat) &&
    shooterLoc.accuracy <= MATCH_CONFIG.gpsMaxAccuracyM &&
    targetLoc.accuracy <= MATCH_CONFIG.gpsMaxAccuracyM &&
    now - shooterLoc.ts < MATCH_CONFIG.gpsMaxStaleMs &&
    now - targetLoc.ts < MATCH_CONFIG.gpsMaxStaleMs
  ) {
    const distM = haversineMeters(shooterLoc.lat, shooterLoc.lng, targetLoc.lat, targetLoc.lng);
    if (distM > MATCH_CONFIG.gpsImpossibleDistM) {
      gpsFactor = MATCH_CONFIG.gpsVetoMultiplier;
      gpsNote = `far(${Math.round(distM)}m)`;
    } else if (Number.isFinite(shooterLoc.heading) && distM >= MATCH_CONFIG.gpsMinDistForBearingM) {
      const brg = bearingDegrees(shooterLoc.lat, shooterLoc.lng, targetLoc.lat, targetLoc.lng);
      const diff = angleDiffDegrees(shooterLoc.heading, brg);
      if (diff > MATCH_CONFIG.gpsBackArcDeg) {
        gpsFactor = MATCH_CONFIG.gpsVetoMultiplier;
        gpsNote = `behind(${Math.round(diff)}°)`;
      } else {
        gpsNote = `${Math.round(distM)}m/${Math.round(diff)}°`;
      }
    } else {
      gpsNote = `${Math.round(distM)}m`;
    }
  } else {
    gpsNote = 'skip';
  }

  total = clamp(total * gpsFactor, 0, 1);

  return {
    total: Number(total.toFixed(3)),
    top: Number(top.toFixed(3)),
    bottom: Number(bottom.toFixed(3)),
    shape: Number(shape.toFixed(3)),
    phone: phone == null ? null : Number(phone.toFixed(3)),
    face: face == null ? null : Number(face.toFixed(3)),
    gpsFactor,
    gpsNote,
  };
}

/**
 * Match a person observation against all eligible candidates.
 * Pass `eligiblePlayers` already filtered to players other than the shooter
 * (living players for firing; separately check eliminated players for the big X marker!).
 */
export function matchObservation(obs, eligiblePlayers, opts = {}) {
  const candidates = [];
  const lowPerf = Boolean(opts.lowPerf);
  const previousLockId = opts.lockedPlayerId || null;

  // First pass without face descriptor (fast path)
  for (const player of eligiblePlayers) {
    if (!player.profile) continue;
    const score = scoreObservationAgainstProfile(obs, player.profile, {
      useFace: false,
      shooterLocation: opts.shooterLocation,
      targetLocation: player.location,
      nowMs: opts.nowMs,
    });
    candidates.push({ player, ...score });
  }

  candidates.sort((a, b) => b.total - a.total);

  // Close-range face tiebreaker ONLY if target is close, ambiguous, and not low-perf mode
  const isClose = obs.boxHeightFrac >= MATCH_CONFIG.faceMinBoxHeightFrac;
  const topMargin = candidates.length >= 2 ? candidates[0].total - candidates[1].total : 1;
  let usedFaceTiebreak = false;
  if (!lowPerf && isClose && obs.headGrid && candidates.length >= 2 && topMargin < MATCH_CONFIG.faceAmbiguityMargin) {
    usedFaceTiebreak = true;
    for (const c of candidates) {
      const score = scoreObservationAgainstProfile(obs, c.player.profile, {
        useFace: true,
        shooterLocation: opts.shooterLocation,
        targetLocation: c.player.location,
        nowMs: opts.nowMs,
      });
      Object.assign(c, score);
    }
    candidates.sort((a, b) => b.total - a.total);
  }

  const best = candidates[0] || null;
  const second = candidates[1] || null;
  const margin = best ? (second ? Number((best.total - second.total).toFixed(3)) : 1) : 0;

  // Hysteresis for already-locked track so names don't flicker mid-aim.
  // Also allow slightly lower absolute threshold for very far targets ONLY when margin is very strong.
  const isFar = (obs.boxHeightFrac ?? 0.4) < 0.24;
  const keepingPrev = best && previousLockId && best.player.id === previousLockId;
  let minScore = keepingPrev
    ? MATCH_CONFIG.minMatchScore - MATCH_CONFIG.lockKeepScoreDrop
    : MATCH_CONFIG.minMatchScore;
  if (isFar && !keepingPrev && second && margin >= 0.18) {
    minScore -= 0.04;
  }
  const minMargin = keepingPrev
    ? MATCH_CONFIG.minMargin - MATCH_CONFIG.lockKeepMarginDrop
    : MATCH_CONFIG.minMargin;

  let confirmed = false;
  let reason = 'NO_PROFILE';
  if (!best) {
    reason = 'NO_CANDIDATE';
  } else if (best.total < minScore) {
    reason = `LOW_SCORE(${best.total.toFixed(2)}<${minScore.toFixed(2)})`;
  } else if (second && margin < minMargin) {
    reason = `AMBIGUOUS(m=${margin.toFixed(2)}<${minMargin.toFixed(2)})`;
  } else {
    confirmed = true;
    reason = usedFaceTiebreak ? 'LOCKED_FACE_TIEBREAK' : 'LOCKED';
  }

  return {
    confirmed,
    best: confirmed ? best : null,
    topCandidate: best,
    secondCandidate: second,
    margin,
    reason,
    usedFaceTiebreak,
    candidates: candidates.slice(0, 4),
  };
}

/**
 * Compare two scanned player profiles in the lobby to reject or warn about similar outfits.
 */
export function compareProfilesForConflict(profileA, profileB) {
  if (!profileA || !profileB) return { score: 0, level: 'ok', detail: '' };
  const topSim = histSimilarity(profileA.topHist, profileB.topHist);
  const bottomSim = histSimilarity(profileA.bottomHist, profileB.bottomHist);
  const shapeSim = Math.exp(-Math.abs(profileA.aspect - profileB.aspect) * 2.5);
  const score = clamp(topSim * 0.56 + bottomSim * 0.34 + shapeSim * 0.10, 0, 1);

  let level = 'ok';
  let detail = '';
  if (score >= MATCH_CONFIG.similarRejectScore) {
    level = 'reject';
    detail =
      topSim > 0.85 && bottomSim > 0.80
        ? 'Top and trousers both look too similar'
        : topSim > 0.85
          ? 'Top clothing looks nearly identical'
          : 'Overall outfit looks too similar';
  } else if (score >= MATCH_CONFIG.similarWarnScore || topSim >= 0.82) {
    level = 'warn';
    detail =
      topSim >= bottomSim
        ? 'Similar top colour — swap jacket/shirt if possible'
        : 'Similar trousers/overall tone — expect slower lock-on';
  }
  return {
    score: Number(score.toFixed(3)),
    topSim: Number(topSim.toFixed(3)),
    bottomSim: Number(bottomSim.toFixed(3)),
    level,
    detail,
  };
}

export function findAllOutfitConflicts(players) {
  const conflicts = [];
  const scanned = players.filter((p) => p.profile);
  for (let i = 0; i < scanned.length; i++) {
    for (let j = i + 1; j < scanned.length; j++) {
      const cmp = compareProfilesForConflict(scanned[i].profile, scanned[j].profile);
      if (cmp.level !== 'ok') {
        conflicts.push({
          aId: scanned[i].id,
          aName: scanned[i].name,
          bId: scanned[j].id,
          bName: scanned[j].name,
          ...cmp,
        });
      }
    }
  }
  conflicts.sort((x, y) => y.score - x.score);
  return conflicts;
}
