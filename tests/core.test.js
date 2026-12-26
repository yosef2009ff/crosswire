// Automated verification tests for CROSSWIRE core logic (Deno).
// Tests feature extraction, matching thresholds, outfit clash warnings,
// GPS/compass sanity veto, tracking, and host referee combat rules.

import { extractObservation, buildProfileFromSamples } from '../www/js/vision-math.js';
import { matchObservation, compareProfilesForConflict, findAllOutfitConflicts } from '../www/js/matcher.js';
import { PersonTracker } from '../www/js/tracker.js';
import { MatchReferee } from '../www/js/referee.js';
import {
  computeWeaponHit,
  computeLockDurationSec,
  computeSwapPolicy,
  getReloadPlan,
  computeLockDecayRate,
} from '../www/js/weapons-logic.js';

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
}

function makeFakePersonImage(topRgb, bottomRgb, phoneRgb = null, brightnessScale = 1.0, width = 128, height = 96) {
  const data = new Uint8ClampedArray(width * height * 4);
  const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)));
  // Neutral background
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 90; data[i + 1] = 96; data[i + 2] = 104; data[i + 3] = 255;
  }
  const fill = (x0, y0, x1, y1, rgb) => {
    for (let y = Math.floor(y0); y < Math.ceil(y1); y++) {
      for (let x = Math.floor(x0); x < Math.ceil(x1); x++) {
        if (x < 0 || x >= width || y < 0 || y >= height) continue;
        const idx = (y * width + x) * 4;
        data[idx] = clampByte(rgb[0] * brightnessScale);
        data[idx + 1] = clampByte(rgb[1] * brightnessScale);
        data[idx + 2] = clampByte(rgb[2] * brightnessScale);
        data[idx + 3] = 255;
      }
    }
  };
  // Person box x=0.3..0.7, y=0.1..0.9
  const bx = width * 0.3, by = height * 0.1, bw = width * 0.4, bh = height * 0.8;
  fill(bx + bw * 0.25, by + bh * 0.02, bx + bw * 0.75, by + bh * 0.18, [220, 180, 145]);
  fill(bx + bw * 0.15, by + bh * 0.20, bx + bw * 0.85, by + bh * 0.52, topRgb);
  fill(bx + bw * 0.20, by + bh * 0.54, bx + bw * 0.80, by + bh * 0.90, bottomRgb);
  if (phoneRgb) {
    fill(bx + bw * 0.38, by + bh * 0.30, bx + bw * 0.62, by + bh * 0.44, phoneRgb);
  }
  return { imageData: { data, width, height }, bbox: { x: 0.3, y: 0.1, w: 0.4, h: 0.8 } };
}

Deno.test('Matching picks clearly distinct player across lighting shift', () => {
  const red = makeFakePersonImage([220, 38, 38], [30, 41, 59], [250, 204, 21], 1.0);
  const blue = makeFakePersonImage([37, 99, 235], [210, 208, 200], [251, 113, 133], 1.0);
  const green = makeFakePersonImage([22, 163, 74], [60, 60, 66], [56, 189, 248], 1.0);

  const players = [
    { id: 'r', name: 'VIPER', profile: buildProfileFromSamples([extractObservation(red.imageData, red.bbox)]) },
    { id: 'b', name: 'FROST', profile: buildProfileFromSamples([extractObservation(blue.imageData, blue.bbox)]) },
    { id: 'g', name: 'MOSS', profile: buildProfileFromSamples([extractObservation(green.imageData, green.bbox)]) },
  ];

  // Dimmer lighting on red target!
  const dimRed = makeFakePersonImage([220, 38, 38], [30, 41, 59], [250, 204, 21], 0.68);
  const obs = extractObservation(dimRed.imageData, dimRed.bbox);
  const res = matchObservation(obs, players);

  assert(res.confirmed === true, `Expected red match confirmed, got ${res.reason}`);
  assert(res.best.player.id === 'r', `Expected VIPER, got ${res.best.player.id}`);
  assert(res.margin > 0.2, `Expected strong margin, got ${res.margin}`);
});

Deno.test('Outfit similarity warns/rejects matching players', () => {
  const a = makeFakePersonImage([220, 38, 38], [30, 41, 59], [250, 204, 21]);
  const b = makeFakePersonImage([216, 42, 42], [32, 44, 62], [250, 204, 21]);
  const c = makeFakePersonImage([37, 99, 235], [220, 220, 215], [56, 189, 248]);

  const profA = buildProfileFromSamples([extractObservation(a.imageData, a.bbox)]);
  const profB = buildProfileFromSamples([extractObservation(b.imageData, b.bbox)]);
  const profC = buildProfileFromSamples([extractObservation(c.imageData, c.bbox)]);

  const clash = compareProfilesForConflict(profA, profB);
  const ok = compareProfilesForConflict(profA, profC);
  assert(clash.level === 'reject', `Expected reject for identical outfits, got ${clash.level} (${clash.score})`);
  assert(ok.level === 'ok', `Expected ok for distinct outfits, got ${ok.level} (${ok.score})`);

  const all = findAllOutfitConflicts([
    { id: '1', name: 'A', profile: profA },
    { id: '2', name: 'B', profile: profB },
    { id: '3', name: 'C', profile: profC },
  ]);
  assert(all.length === 1 && all[0].aName === 'A' && all[0].bName === 'B', 'Expected exactly 1 conflict pair');
});

Deno.test('Ambiguous twin targets fail minimum margin rule', () => {
  const a = makeFakePersonImage([220, 38, 38], [30, 41, 59]);
  const profA = buildProfileFromSamples([extractObservation(a.imageData, a.bbox)]);
  const profB = structuredClone(profA);
  const res = matchObservation(extractObservation(a.imageData, a.bbox), [
    { id: 'a', name: 'A', profile: profA },
    { id: 'b', name: 'B', profile: profB },
  ]);
  assert(!res.confirmed, 'Expected ambiguous twin NOT to lock');
  assert(res.reason.startsWith('AMBIGUOUS'), `Expected AMBIGUOUS reason, got ${res.reason}`);
});

Deno.test('GPS/compass vetoes impossible distant/behind target only when accurate', () => {
  const red = makeFakePersonImage([220, 38, 38], [30, 41, 59]);
  const prof = buildProfileFromSamples([extractObservation(red.imageData, red.bbox)]);
  const obs = extractObservation(red.imageData, red.bbox);
  const now = Date.now();

  // Target 120m away with accurate GPS -> vetoed!
  const farRes = matchObservation(
    obs,
    [{ id: 'r', name: 'VIPER', profile: prof, location: { lat: 24.7148, lng: 46.6753, accuracy: 5, ts: now } }],
    { shooterLocation: { lat: 24.7136, lng: 46.6753, accuracy: 5, heading: 0, ts: now }, nowMs: now }
  );
  assert(!farRes.confirmed, 'Expected 120m target with good GPS to be vetoed');

  // Target 120m away with BAD indoor GPS (45m accuracy) -> ignored (does not falsely veto!)
  const badGpsRes = matchObservation(
    obs,
    [{ id: 'r', name: 'VIPER', profile: prof, location: { lat: 24.7148, lng: 46.6753, accuracy: 45, ts: now } }],
    { shooterLocation: { lat: 24.7136, lng: 46.6753, accuracy: 45, heading: 0, ts: now }, nowMs: now }
  );
  assert(badGpsRes.confirmed, 'Expected inaccurate indoor GPS NOT to veto visual match');
});

Deno.test('PersonTracker smoothly follows box and finds under crosshair', () => {
  const tr = new PersonTracker();
  tr.update([{ x: 0.40, y: 0.20, w: 0.20, h: 0.55, score: 0.9 }], 100);
  tr.update([{ x: 0.42, y: 0.20, w: 0.20, h: 0.55, score: 0.9 }], 200);
  assert(tr.tracks.length === 1, 'Expected 1 merged track');
  const under = tr.findUnderCrosshair(0.5, 0.5, 0.035);
  assert(under && under.id === tr.tracks[0].id, 'Expected track under center crosshair');
  assert(tr.findUnderCrosshair(0.1, 0.1, 0.035) === null, 'Expected no track in corner');
  tr.update([], 1500);
  assert(tr.tracks.length === 0, 'Expected stale track pruned');
});

Deno.test('MatchReferee enforces teams, friendly fire ON/OFF, one-life win, accuracy, and wipe', () => {
  const ref = new MatchReferee('TEST99', 'h1', 'HOST');
  ref.updateSettings({ mode: 'teams', friendlyFire: false, livesMode: 'onelife', matchMinutes: 3 });
  ref.addOrUpdatePlayer({ id: 'a2', name: 'ALLY', team: 'alpha' });
  ref.addOrUpdatePlayer({ id: 'b1', name: 'ENEMY', team: 'bravo' });
  ref.setPlayerTeam('h1', 'alpha');

  const dummyProf = { version: 1, topHist: new Array(15).fill(1 / 15), bottomHist: new Array(15).fill(1 / 15), aspect: 0.4, lumRatio: 1 };
  for (const id of ['h1', 'a2', 'b1']) ref.setPlayerProfile(id, dummyProf);

  const check = ref.canStartMatch();
  assert(check.ok, 'Expected lobby ready to start');

  const t0 = 1_000_000;
  ref.startCountdown(t0);
  ref.tick(t0 + 6000);
  assert(ref.phase === 'playing', 'Expected phase=playing after countdown');

  // Friendly fire OFF blocks ally damage
  const ffOff = ref.handleShot({ shooterId: 'h1', weaponId: 'sniper', targetId: 'a2', distFrac: 0.6, now: t0 + 7000 });
  assert(ffOff.outcome === 'blocked_ally', `Expected blocked_ally, got ${ffOff.outcome}`);
  assert(ref.players.get('a2').health === 100, 'Expected ally unharmed when FF OFF');

  // Miss counts toward shots fired
  const miss = ref.handleShot({ shooterId: 'h1', weaponId: 'pistol', targetId: null, distFrac: 0.4, now: t0 + 9000 });
  assert(miss.outcome === 'miss', 'Expected miss');

  // Two sniper standard hits eliminate ENEMY (72 dmg -> 28 HP -> 0 HP) and trigger One-Life Team Alpha win
  const hit1 = ref.handleShot({ shooterId: 'h1', weaponId: 'sniper', targetId: 'b1', distFrac: 0.6, now: t0 + 11000 });
  assert(hit1.outcome === 'hit' && ref.players.get('b1').health === 28, `Expected 28 HP left, got ${ref.players.get('b1').health}`);
  const kill = ref.handleShot({ shooterId: 'h1', weaponId: 'sniper', targetId: 'b1', distFrac: 0.6, now: t0 + 14000 });
  assert(kill.outcome === 'kill', 'Expected kill');
  assert(ref.phase === 'ended' && ref.winner?.team === 'alpha', `Expected Team Alpha win, got ${JSON.stringify(ref.winner)}`);

  const lb = ref.getLeaderboard();
  const hostRow = lb.find((r) => r.id === 'h1');
  assert(hostRow.kills === 1 && hostRow.shots === 4 && hostRow.hits === 2 && hostRow.accuracy === 50,
    `Unexpected host stats: ${JSON.stringify(hostRow)}`);

  // Privacy wipe clears all profiles & players
  ref.wipeAllData();
  assert(ref.players.size === 0, 'Expected all player data wiped');
});

Deno.test('Weapons logic: shotgun cone, sniper focus, EMP jam, quick-draw, burst decay', () => {
  // Shotgun 6-pellet cone: far vs close
  const sgFar = computeWeaponHit({ weaponId: 'shotgun', distFrac: 0.16 });
  const sgClose = computeWeaponHit({ weaponId: 'shotgun', distFrac: 0.68 });
  assert(sgFar.pelletsHit <= 2 && sgClose.pelletsHit === 6 && sgClose.damage === 72,
    `Unexpected shotgun cone: far=${JSON.stringify(sgFar)} close=${JSON.stringify(sgClose)}`);

  // Progressive shell-by-shell reload
  const sgReload = getReloadPlan('shotgun', 2);
  assert(sgReload.mode === 'shell' && sgReload.interruptible === true, 'Shotgun must use interruptible shell reload');

  // Sniper Steady Focus 1-shot kill
  const snStd = computeWeaponHit({ weaponId: 'sniper', distFrac: 0.2 });
  const snFoc = computeWeaponHit({ weaponId: 'sniper', distFrac: 0.2, focusCharged: true });
  assert(snStd.damage === 72 && snFoc.damage === 100 && snFoc.crit === true,
    `Unexpected sniper focus: std=${snStd.damage}, foc=${snFoc.damage}`);

  // EMP jam slows lock acquisition and sets jamUntilMs via referee
  const normalLock = computeLockDurationSec({ weaponId: 'pistol', boxHeightFrac: 0.4, jammed: false });
  const jammedLock = computeLockDurationSec({ weaponId: 'pistol', boxHeightFrac: 0.4, jammed: true });
  assert(jammedLock > normalLock * 1.7, `Expected EMP jam to slow lock (${normalLock} -> ${jammedLock})`);

  const ref = new MatchReferee('WPN99', 'p1', 'ONE');
  ref.addOrUpdatePlayer({ id: 'p2', name: 'TWO' });
  const prof = { version: 1, topHist: new Array(15).fill(1 / 15), bottomHist: new Array(15).fill(1 / 15), aspect: 0.4, lumRatio: 1 };
  ref.setPlayerProfile('p1', prof);
  ref.setPlayerProfile('p2', prof);
  const t0 = 5_000_000;
  ref.startCountdown(t0);
  ref.tick(t0 + 6000);
  const empHit = ref.handleShot({ shooterId: 'p1', weaponId: 'emp', targetId: 'p2', distFrac: 0.5, now: t0 + 7000 });
  assert(empHit.outcome === 'hit' && empHit.jamMs === 2400 && ref.players.get('p2').jamUntilMs === t0 + 9400,
    `Expected EMP jam applied: ${JSON.stringify(empHit)}`);

  // Quick-Draw pistol swap from empty mag is instant & keeps 65% lock
  const qd = computeSwapPolicy({ fromWeaponId: 'sniper', toWeaponId: 'pistol', fromAmmo: 0 });
  const normalSwap = computeSwapPolicy({ fromWeaponId: 'sniper', toWeaponId: 'pistol', fromAmmo: 2 });
  assert(qd.quickDraw && qd.swapMs === 0 && qd.keepLockFrac === 0.65, 'Quick-draw must be instant with lock retention');
  assert(!normalSwap.quickDraw && normalSwap.swapMs === 150, 'Normal pistol swap should take 150ms');

  // Burst carbine retains lock longer than sniper
  assert(computeLockDecayRate('rifle') < computeLockDecayRate('sniper'), 'Burst carbine should decay slower than sniper');

  // Sniper Steady Focus eliminates in 1 shot on referee
  const oneShot = ref.handleShot({ shooterId: 'p1', weaponId: 'sniper', targetId: 'p2', distFrac: 0.2, focusCharged: true, now: t0 + 10000 });
  assert(oneShot.outcome === 'kill' && oneShot.damage === 100, `Expected 1-shot focus kill, got ${JSON.stringify(oneShot)}`);
});

Deno.test('Burst cooldown, EMP friendly-fire block, respawn cleanup, and lobby gating', () => {
  const ref = new MatchReferee('INT99', 'h1', 'HOST');
  assert(!ref.canStartMatch().ok, 'Solo lobby must not start');
  ref.addOrUpdatePlayer({ id: 'a2', name: 'ALLY', team: 'alpha' });
  ref.setPlayerTeam('h1', 'alpha');
  assert(!ref.canStartMatch().ok, 'Unscanned players must block start');

  ref.updateSettings({ mode: 'teams', friendlyFire: false, livesMode: 'respawn', matchMinutes: 3 });
  ref.addOrUpdatePlayer({ id: 'e1', name: 'ENEMY', team: 'bravo' });
  const prof = { version: 1, topHist: new Array(15).fill(1 / 15), bottomHist: new Array(15).fill(1 / 15), aspect: 0.4, lumRatio: 1 };
  for (const id of ['h1', 'a2', 'e1']) ref.setPlayerProfile(id, prof);
  assert(ref.canStartMatch().ok, 'Scanned 3-player lobby should start');

  const t0 = 8_000_000;
  ref.startCountdown(t0);
  ref.tick(t0 + 5500);

  // EMP blocked on ally when Friendly Fire OFF -> zero jam applied!
  const blockedEmp = ref.handleShot({ shooterId: 'h1', weaponId: 'emp', targetId: 'a2', distFrac: 0.5, now: t0 + 6000 });
  assert(blockedEmp.outcome === 'blocked_ally' && (ref.players.get('a2').jamUntilMs || 0) === 0,
    `Blocked EMP must not jam ally: ${JSON.stringify(blockedEmp)}`);

  // Burst Carbine: 3 rounds spaced 75ms apart all accepted; 10ms spam ignored
  const b1 = ref.handleShot({ shooterId: 'h1', weaponId: 'rifle', targetId: 'e1', distFrac: 0.5, now: t0 + 7000 });
  const spam = ref.handleShot({ shooterId: 'h1', weaponId: 'rifle', targetId: 'e1', distFrac: 0.5, now: t0 + 7010 });
  const b2 = ref.handleShot({ shooterId: 'h1', weaponId: 'rifle', targetId: 'e1', distFrac: 0.5, now: t0 + 7075 });
  const b3 = ref.handleShot({ shooterId: 'h1', weaponId: 'rifle', targetId: 'e1', distFrac: 0.5, now: t0 + 7150 });
  assert(b1.outcome === 'hit' && spam.outcome === 'ignored' && b2.outcome === 'hit' && b3.outcome === 'hit',
    `Unexpected burst results: b1=${b1.outcome} spam=${spam.outcome} b2=${b2.outcome} b3=${b3.outcome}`);

  // Eliminate e1 with sniper focus, confirm dead shooter cannot fire, then respawn clears state
  ref.handleShot({ shooterId: 'h1', weaponId: 'sniper', targetId: 'e1', distFrac: 0.4, focusCharged: true, now: t0 + 8500 });
  assert(!ref.players.get('e1').alive, 'e1 should be eliminated');
  const deadShot = ref.handleShot({ shooterId: 'e1', weaponId: 'pistol', targetId: 'h1', distFrac: 0.5, now: t0 + 9000 });
  assert(deadShot.outcome === 'ignored' && deadShot.reason === 'SHOOTER_DEAD', 'Eliminated player must not fire');

  ref.tick(t0 + 14000);
  const respawned = ref.players.get('e1');
  assert(respawned.alive && respawned.health === 100 && respawned.eliminatedBy === null && respawned.jamUntilMs === 0,
    'Respawn must restore full HP and clear eliminatedBy/jam');
});

Deno.test('Close-range face tiebreaker activates only when close, ambiguous, and non-low-perf', () => {
  const baseA = makeFakePersonImage([220, 38, 38], [30, 41, 59]);
  const baseB = makeFakePersonImage([220, 38, 38], [30, 41, 59]);
  const profA = buildProfileFromSamples([extractObservation(baseA.imageData, baseA.bbox, { includeFace: true })]);
  const profB = buildProfileFromSamples([extractObservation(baseB.imageData, baseB.bbox, { includeFace: true })]);
  // Force contrasting head patterns on identical outfits
  profA.headGrid = new Array(64).fill(0).map((_, i) => (i < 32 ? 0.125 : -0.125));
  profB.headGrid = new Array(64).fill(0).map((_, i) => (i < 32 ? -0.125 : 0.125));

  const obsClose = { ...extractObservation(baseA.imageData, baseA.bbox, { includeFace: true }), boxHeightFrac: 0.55, headGrid: profA.headGrid };
  const closeRes = matchObservation(obsClose, [{ id: 'a', name: 'A', profile: profA }, { id: 'b', name: 'B', profile: profB }], { lowPerf: false });
  assert(closeRes.usedFaceTiebreak === true, 'Expected face tiebreaker to activate when close & ambiguous');

  const lowPerfRes = matchObservation(obsClose, [{ id: 'a', name: 'A', profile: profA }, { id: 'b', name: 'B', profile: profB }], { lowPerf: true });
  assert(lowPerfRes.usedFaceTiebreak === false, 'Expected face tiebreaker skipped in Low Performance mode');

  const farObs = { ...obsClose, boxHeightFrac: 0.22 };
  const farRes = matchObservation(farObs, [{ id: 'a', name: 'A', profile: profA }, { id: 'b', name: 'B', profile: profB }], { lowPerf: false });
  assert(farRes.usedFaceTiebreak === false, 'Expected face tiebreaker skipped when target is far');
});
