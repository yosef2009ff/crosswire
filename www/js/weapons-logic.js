// CROSSWIRE — Original Tactical Weapons Logic Engine.
// Pure, deterministic weapon mechanics shared by client HUD, host referee, and tests:
//   - M9-V Pulse Pistol: Quick-Draw sidearm (fastest swap, keeps lock when switching from empty)
//   - K-14 Burst Carbine: 3-round controlled burst with sticky lock retention
//   - B-8 Breacher Shotgun: 6-pellet distance cone + interruptible shell-by-shell reload
//   - SR-7 Longshot Sniper: Hold-steady FOCUS charge (100 dmg one-shot) + zero falloff
//   - EMP-3 Arc Disruptor: Low damage + 2.4s JAM (interrupts reload & slows target lock-on)

import { WEAPONS } from './config.js';
import { clamp } from './utils.js';

/**
 * Compute authoritative damage & effects for a confirmed shot.
 * distFrac = bounding-box height fraction (0.14 far .. 0.66+ close).
 * focusCharged = true when Sniper held 100% red lock past steadyChargeSec.
 */
export function computeWeaponHit({ weaponId, distFrac = 0.4, focusCharged = false }) {
  const w = WEAPONS[weaponId] || WEAPONS.pistol;
  const closeness = clamp((distFrac - 0.14) / 0.50, 0, 1);

  if (w.fireMode === 'spread') {
    // Shotgun: 6 virtual pellets; closer target fills wider cone so more pellets connect.
    const pelletsTotal = w.pellets || 6;
    const hitProb = 0.24 + closeness * 0.76; // far ~1-2 pellets, close 5-6 pellets
    // Deterministic smooth count based on closeness (fair & predictable, no RNG frustration!)
    const pelletsHit = clamp(Math.round(pelletsTotal * hitProb), 1, pelletsTotal);
    const dmgPerPellet = w.damagePerPellet || 12;
    const damage = pelletsHit * dmgPerPellet;
    return {
      damage,
      pelletsHit,
      pelletsTotal,
      crit: pelletsHit === pelletsTotal,
      jamMs: 0,
      note: `${pelletsHit}/${pelletsTotal} pellets`,
    };
  }

  if (w.id === 'sniper') {
    const isFocused = Boolean(focusCharged);
    const damage = isFocused ? (w.focusDamage || 100) : w.damage;
    return {
      damage,
      pelletsHit: 1,
      pelletsTotal: 1,
      crit: isFocused,
      jamMs: 0,
      note: isFocused ? 'STEADY FOCUS' : 'STANDARD',
    };
  }

  if (w.id === 'emp') {
    const scale = w.minRangeFalloff + (1 - w.minRangeFalloff) * closeness;
    return {
      damage: Math.max(1, Math.round(w.damage * scale)),
      pelletsHit: 1,
      pelletsTotal: 1,
      crit: false,
      jamMs: w.jamDurationMs || 2400,
      note: 'EMP JAM',
    };
  }

  // Pistol & Burst Carbine: smooth distance falloff
  const scale = w.minRangeFalloff + (1 - w.minRangeFalloff) * closeness;
  return {
    damage: Math.max(1, Math.round(w.damage * scale)),
    pelletsHit: 1,
    pelletsTotal: 1,
    crit: false,
    jamMs: 0,
    note: closeness > 0.7 ? 'CLOSE' : closeness < 0.25 ? 'FAR' : 'MID',
  };
}

/**
 * Compute required lock-on duration (seconds), accounting for distance, weapon, and EMP jam.
 */
export function computeLockDurationSec({ weaponId, boxHeightFrac = 0.4, jammed = false, baseLockSec = 0.14, distanceLockScaleSec = 0.42 }) {
  const w = WEAPONS[weaponId] || WEAPONS.pistol;
  const farFactor = clamp(1 - (boxHeightFrac - 0.16) / 0.54, 0, 1);
  let dur = baseLockSec + farFactor * distanceLockScaleSec + (w.lockBonusSec || 0);
  if (jammed) dur *= 1.82; // EMP slows target lock acquisition by ~45% effective speed
  return Math.max(0.08, dur);
}

/**
 * Compute swap draw delay when switching weapons.
 * Quick-Draw perk: swapping to Pistol from an empty magazine is instant (0s) and retains partial lock!
 */
export function computeSwapPolicy({ fromWeaponId, toWeaponId, fromAmmo = 0 }) {
  const next = WEAPONS[toWeaponId] || WEAPONS.pistol;
  const quickDraw = Boolean(next.quickDraw && fromWeaponId !== toWeaponId && fromAmmo <= 0);
  return {
    swapMs: quickDraw ? 0 : Math.round((next.swapSec || 0.25) * 1000),
    keepLockFrac: quickDraw ? 0.65 : 0,
    quickDraw,
  };
}

/**
 * Compute lock decay rate (per second) when crosshair slips off target.
 * Burst carbine keeps lock stickier during close strafing fights.
 */
export function computeLockDecayRate(weaponId) {
  const w = WEAPONS[weaponId] || WEAPONS.pistol;
  return w.lockDecayRate || 3.5;
}

/**
 * Create a clean reload plan for a weapon.
 * Shotgun uses shell-by-shell progressive reload; other weapons reload the whole mag.
 */
export function getReloadPlan(weaponId, currentAmmo) {
  const w = WEAPONS[weaponId] || WEAPONS.pistol;
  if (currentAmmo >= w.magSize) return null;
  if (w.progressiveReload) {
    return {
      mode: 'shell',
      stepMs: Math.round((w.shellReloadSec || 0.42) * 1000),
      targetMag: w.magSize,
      interruptible: true,
    };
  }
  return {
    mode: 'mag',
    stepMs: Math.round((w.reloadSec || 1.5) * 1000),
    targetMag: w.magSize,
    interruptible: false,
  };
}

/**
 * Minimum server-side interval between accepted shot events (anti-spam with burst allowance).
 */
export function getMinServerShotIntervalMs(weaponId) {
  const w = WEAPONS[weaponId] || WEAPONS.pistol;
  if (w.fireMode === 'burst') {
    // Allow rapid individual rounds inside a 3-round burst
    return Math.round((w.burstIntervalSec || 0.07) * 650);
  }
  return Math.round((w.fireRateSec || 0.34) * 780);
}
