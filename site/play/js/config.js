// CROSSWIRE — Shared game configuration & tunable constants.
// All hit-decision, matching, weapon, and performance thresholds live here.

export const APP_NAME = 'CROSSWIRE';
export const APP_VERSION = '1.0.0';
export const APP_ID = 'com.crosswire.artag/v1';

// Network defaults: Trystero (Nostr public relays) primary + PeerJS 1.5.5 fallback.
export const NET_CONFIG = {
  primaryTransport: 'nostr',
  trysteroNostrUrl: 'https://esm.run/@trystero-p2p/nostr',
  peerJsVersion: '1.5.5',
  peerJsCdn: 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/+esm',
  peerPrefix: 'crosswire-v1-',
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
  locationBroadcastMs: 1200,
  heartbeatMs: 3000,
};

// MediaPipe ObjectDetector (EfficientDet-Lite0) CDN assets.
export const VISION_CONFIG = {
  mediapipeEsm: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.34/+esm',
  mediapipeWasm: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.34/wasm',
  modelInt8: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite',
  modelFloat16: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite',
  personScoreThreshold: 0.42,
  maxDetections: 10,
  // Frame analysis sizes (kept small for weak phones & 8 MP cameras)
  analysisWidthHigh: 320,
  analysisHeightHigh: 240,
  analysisWidthLow: 256,
  analysisHeightLow: 192,
  // Adaptive detector rate (Hz)
  targetDetectHzHigh: 6,
  targetDetectHzBalanced: 4.5,
  targetDetectHzLow: 2.5,
  minDetectHz: 1.5,
  maxDetectHz: 8,
  slowInferenceMs: 140,
  hotFrameMs: 42,
};

// Identification & hit-decision tuning ("clearly the best match").
export const MATCH_CONFIG = {
  minMatchScore: 0.56,     // Must beat this absolute score to lock on
  minMargin: 0.12,         // Must lead 2nd-best candidate by at least this much
  weights: {
    top: 0.44,             // Top clothing colour histogram (primary clue)
    bottom: 0.27,          // Trousers / lower body colour histogram
    shape: 0.11,           // Aspect ratio + estimated relative height
    phone: 0.08,           // Phone / case accent colour
    face: 0.10,            // Close-range coarse face/head tiebreaker
  },
  // Outfit similarity conflict warnings during lobby scan
  similarWarnScore: 0.72,
  similarRejectScore: 0.84,
  // Close-range face tiebreaker activation thresholds
  faceMinBoxHeightFrac: 0.34, // Target must fill >=34% of frame height ("close")
  faceAmbiguityMargin: 0.18,  // Only run face clue if margin is under this
  // Lock hysteresis: once locked on a tracked box, keep label slightly easier
  lockKeepScoreDrop: 0.09,
  lockKeepMarginDrop: 0.05,
  recheckIntervalMs: 650,
  // GPS / compass sanity veto (NEVER awards a hit alone)
  gpsMaxAccuracyM: 18,        // Ignore GPS veto if accuracy is worse than 18m
  gpsMaxStaleMs: 6000,
  gpsImpossibleDistM: 65,     // Camera tag cannot realistically hit >65m indoors/park
  gpsBackArcDeg: 118,         // Clearly behind shooter if >118 deg off compass heading
  gpsMinDistForBearingM: 12,  // Only check bearing veto if >12m apart (GPS jitter!)
  gpsVetoMultiplier: 0.32,    // Heavily penalise impossible targets
  // Base lock-on timing (seconds)
  baseLockSec: 0.14,
  distanceLockScaleSec: 0.42, // Longer lock-on for smaller/farther bounding boxes
  crosshairPadFrac: 0.035,    // Small forgiveness pad around narrow distant silhouettes
};

// Original CROSSWIRE tactical weapons arsenal (mechanics implemented in weapons-logic.js).
export const WEAPONS = {
  pistol: {
    id: 'pistol',
    name: 'M9-V PULSE',
    short: 'PISTOL',
    role: 'Quick-Draw Sidearm',
    fireMode: 'semi',
    damage: 25,
    magSize: 12,
    fireRateSec: 0.30,
    reloadSec: 1.25,
    swapSec: 0.15,
    quickDraw: true,          // Instant draw + retains 65% lock when swapping from an empty gun
    lockBonusSec: 0.06,
    lockDecayRate: 3.2,
    minRangeFalloff: 0.82,
    recoil: 0.60,
    scope: false,
    progressiveReload: false,
  },
  rifle: {
    id: 'rifle',
    name: 'K-14 BURST',
    short: 'BURST',
    role: '3-Round Burst',
    fireMode: 'burst',
    burstCount: 3,
    burstIntervalSec: 0.075,
    damage: 14,
    magSize: 24,              // 8 bursts of 3
    fireRateSec: 0.44,        // cooldown between bursts
    reloadSec: 1.65,
    swapSec: 0.30,
    quickDraw: false,
    lockBonusSec: 0.08,
    lockDecayRate: 2.4,       // Sticky lock retention during strafes
    minRangeFalloff: 0.78,
    recoil: 0.48,
    scope: false,
    progressiveReload: false,
  },
  shotgun: {
    id: 'shotgun',
    name: 'B-8 BREACHER',
    short: 'SHOTGUN',
    role: '6-Pellet Cone',
    fireMode: 'spread',
    pellets: 6,
    damagePerPellet: 12,      // up to 72 dmg point-blank
    damage: 72,
    magSize: 6,
    fireRateSec: 0.78,
    reloadSec: 2.2,
    shellReloadSec: 0.42,     // Progressive shell-by-shell reload (interruptible!)
    swapSec: 0.36,
    quickDraw: false,
    lockBonusSec: 0.04,
    lockDecayRate: 3.6,
    minRangeFalloff: 0.17,
    recoil: 1.40,
    scope: false,
    progressiveReload: true,
  },
  sniper: {
    id: 'sniper',
    name: 'SR-7 LONGSHOT',
    short: 'SNIPER',
    role: 'Hold-Steady Focus',
    fireMode: 'bolt',
    damage: 72,
    focusDamage: 100,         // Hold red lock extra 0.45s for 1-shot elimination
    focusChargeSec: 0.45,
    magSize: 4,
    fireRateSec: 1.42,
    reloadSec: 2.35,
    swapSec: 0.46,
    quickDraw: false,
    lockBonusSec: 0.55,
    lockDecayRate: 3.8,
    minRangeFalloff: 1.0,
    recoil: 1.60,
    scope: true,
    progressiveReload: false,
  },
  emp: {
    id: 'emp',
    name: 'EMP-3 ARC',
    short: 'EMP',
    role: 'Jammer Utility',
    fireMode: 'semi',
    damage: 28,
    jamDurationMs: 2400,      // Interrupts target reload & slows their lock speed
    magSize: 3,
    fireRateSec: 0.95,
    reloadSec: 2.25,
    swapSec: 0.28,
    quickDraw: false,
    lockBonusSec: 0.18,
    lockDecayRate: 3.4,
    minRangeFalloff: 0.70,
    recoil: 0.72,
    scope: false,
    progressiveReload: false,
  },
};

export const WEAPON_ORDER = ['pistol', 'rifle', 'shotgun', 'sniper', 'emp'];

export const GAME_CONFIG = {
  maxPlayers: 8,
  defaultPlayers: 8,
  maxHealth: 100,
  respawnDelaySec: 5,
  countdownSec: 5,
  defaultMatchMinutes: 5,
  killFeedLimit: 5,
  killFeedTtlMs: 7500,
  scanAngles: ['FRONT', 'LEFT', 'BACK', 'RIGHT'],
  codeAlphabet: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  codeLength: 6,
  teamColors: {
    alpha: { name: 'ALPHA', hex: '#38bdf8', badge: 'A' },
    bravo: { name: 'BRAVO', hex: '#f59e0b', badge: 'B' },
    ffa: { name: 'FREE', hex: '#94a3b8', badge: 'F' },
  },
};
