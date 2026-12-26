// CROSSWIRE — Main application controller.
// Connects UI screens, networking, host referee, off-thread vision worker,
// tracker, pre-shot matcher, weapons, audio, sensors, QR, and test sandbox.

import {
  GAME_CONFIG,
  MATCH_CONFIG,
  NET_CONFIG,
  VISION_CONFIG,
  WEAPON_ORDER,
  WEAPONS,
} from './config.js';
import { audio } from './audio.js';
import { applyStaticI18n, getLang, t, toggleLang } from './i18n.js';
import { matchObservation } from './matcher.js';
import { NetTransport } from './net.js';
import { renderQrCode, startQrScanner } from './qr.js';
import { MatchReferee } from './referee.js';
import { openRearCamera, runPerfBenchmark, SensorController, stopMediaStream } from './sensors.js';
import { ArenaSimulator, TWIN_CONFLICT_PRESET } from './simulator.js';
import { PersonTracker } from './tracker.js';
import {
  clamp,
  escapeHtml,
  formatTime,
  generateId,
  generateRoomCode,
  sanitizeName,
  sanitizeRoomCode,
} from './utils.js';
import { buildProfileFromSamples, extractObservation } from './vision-math.js';
import { getWeaponSvg } from './weapons.js';
import {
  computeLockDecayRate,
  computeLockDurationSec,
  computeSwapPolicy,
  getReloadPlan,
} from './weapons-logic.js';

const $ = (id) => document.getElementById(id);

const state = {
  screen: 'home',
  selfId: generateId('u'),
  username: '',
  isHost: false,
  isSim: false,
  simSimilarMode: false,
  lastBroadcastProfileRev: -1,
  cachedProfiles: new Map(),
  roomCode: '',
  consentGiven: false,
  lowPerf: false,
  perfBench: null,
  debugOpen: false,

  // Match & lobby state
  net: new NetTransport(),
  referee: null,
  snap: null,
  refereeTimer: 0,
  locTimer: 0,
  aimCheckMode: false,

  // Camera & sensors
  activeStream: null,
  sensors: new SensorController(),
  stopQrScan: null,

  // Host 360 scan state
  scanPlayerId: null,
  scanSamples: [],

  // Vision worker & tracking
  worker: null,
  workerBusy: false,
  workerMode: 'loading',
  workerReqId: 0,
  detectHz: VISION_CONFIG.targetDetectHzBalanced,
  lastDetectSendMs: 0,
  lastInferenceMs: 0,
  fps: 0,
  frameCount: 0,
  fpsWindowStart: performance.now(),
  lastPipelineMs: 0,
  frameSendStartMs: 0,
  tracker: new PersonTracker(),
  analysisCanvas: null,
  analysisCtx: null,
  sim: null,

  // Combat & lock-on state
  weaponId: 'pistol',
  ammo: {},
  reloading: false,
  reloadMode: 'mag',
  reloadEndMs: 0,
  swapReadyMs: 0,
  burstTimers: [],
  focusChargeSec: 0,
  focusCharged: false,
  focusSoundPlayedFor: null,
  lastShotMs: 0,
  lastCountdownShown: -1,
  lastHp: GAME_CONFIG.maxHealth,
  wasAlive: true,
  jamUntilLocalMs: 0,

  lockTargetId: null,
  lockTargetName: null,
  lockTrackId: null,
  lockProgress: 0,
  lockState: 'none', // 'none' | 'acquiring' | 'locked-enemy' | 'locked-ally'
  lockLastDebug: null,
  lockDistFrac: 0.4,
  lastShotDebug: 'No shots fired yet',
  lastPlayedLockSoundFor: null,
  matchRafId: 0,
  matchLoopActive: false,
  lastFrameMs: performance.now(),
};

for (const wid of WEAPON_ORDER) state.ammo[wid] = WEAPONS[wid].magSize;

// ==================== UI HELPERS ====================
function showScreen(name) {
  state.screen = name;
  document.querySelectorAll('.screen').forEach((el) => el.classList.remove('active'));
  const target = $(`screen-${name}`);
  if (target) target.classList.add('active');
}

let toastTimer = 0;
function showToast(msg, ms = 2600) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

function getUsernameOrWarn() {
  const name = sanitizeName($('homeName').value);
  if (!name) {
    showToast(t('enterNameToast'));
    $('homeName').focus();
    return null;
  }
  state.username = name;
  try { localStorage.setItem('crosswire_name', name); } catch {}
  return name;
}

function requireConsent(action) {
  if (state.consentGiven) return action();
  const modal = $('modalConsent');
  const chk = $('chkConsent');
  const agree = $('btnConsentAgree');
  chk.checked = false;
  agree.disabled = true;
  modal.classList.add('show');

  const onChk = () => { agree.disabled = !chk.checked; };
  const cleanup = () => {
    modal.classList.remove('show');
    chk.removeEventListener('change', onChk);
    agree.onclick = null;
    $('btnConsentCancel').onclick = null;
  };
  chk.addEventListener('change', onChk);
  agree.onclick = async () => {
    state.consentGiven = true;
    cleanup();
    audio.unlock();
    await state.sensors.requestOrientationPermission();
    action();
  };
  $('btnConsentCancel').onclick = cleanup;
}

// ==================== INITIALIZATION ====================
function init() {
  // Restore username convenience (never stores scans or locations!)
  try {
    const saved = localStorage.getItem('crosswire_name');
    if (saved) $('homeName').value = sanitizeName(saved);
  } catch {}

  // Startup speed benchmark
  const bench = runPerfBenchmark();
  state.perfBench = bench;
  state.lowPerf = bench.suggestLowPerf;
  state.detectHz = bench.tier === 'high'
    ? VISION_CONFIG.targetDetectHzHigh
    : bench.tier === 'low'
      ? VISION_CONFIG.targetDetectHzLow
      : VISION_CONFIG.targetDetectHzBalanced;
  updatePerfUi();

  // Analysis canvas for downscaled frames
  state.analysisCanvas = document.createElement('canvas');
  state.analysisCtx = state.analysisCanvas.getContext('2d', { willReadFrequently: true });

  // Apply Arabic / English language immediately
  applyStaticI18n();

  // Bind UI events
  bindEvents();
  renderWeaponStrip();
  setWeapon('pistol');

  // Check URL parameters (?room=XXXXXX or ?test=1)
  const params = new URLSearchParams(window.location.search);
  const urlRoom = sanitizeRoomCode(params.get('room') || params.get('code'));
  if (urlRoom.length >= 4) {
    $('joinCode').value = urlRoom;
    showScreen('join');
    showToast(t('roomDetected', { code: urlRoom }), 3400);
  } else if (params.get('test') === '1') {
    startTestSandbox();
  }
}

function updatePerfUi() {
  const b = state.perfBench;
  if (b) {
    const badge = $('perfTierBadge');
    badge.textContent = b.tier.toUpperCase();
    badge.className = `pill ${b.tier === 'high' ? 'ok' : b.tier === 'low' ? 'warn' : ''}`;
    $('perfBenchDetail').textContent = `${b.cores} cores · ~${b.memGb}GB RAM · canvas ${b.canvasMs}ms · target ${state.detectHz.toFixed(1)} det/s`;
  }
  $('lowPerfVal').textContent = state.lowPerf ? t('on') : t('off');
  $('btnToggleLowPerf').classList.toggle('on', state.lowPerf);
  $('btnToggleAudio').textContent = audio.enabled ? t('on') : t('off');
}

function refreshAllLocalizedUi() {
  applyStaticI18n();
  updatePerfUi();
  renderWeaponStrip();
  const w = WEAPONS[state.weaponId];
  if (w) $('hudWeaponName').textContent = t(`weapons.${w.id}.name`);
  updateAmmoUi();
  if (state.snap) {
    if (state.screen === 'lobby') renderLobby();
    else if (state.screen === 'match') updateHudFromSnapshot();
    else if (state.screen === 'end') showEndScreen();
  }
  if (state.screen === 'scan') renderScanSteps();
}

// ==================== EVENT BINDING ====================
function bindEvents() {
  document.querySelectorAll('[data-lang-toggle]').forEach((btn) => {
    btn.onclick = () => {
      toggleLang();
      refreshAllLocalizedUi();
    };
  });

  $('btnToggleLowPerf').onclick = () => {
    state.lowPerf = !state.lowPerf;
    state.detectHz = state.lowPerf
      ? VISION_CONFIG.targetDetectHzLow
      : state.perfBench?.tier === 'high'
        ? VISION_CONFIG.targetDetectHzHigh
        : VISION_CONFIG.targetDetectHzBalanced;
    updatePerfUi();
  };

  $('btnToggleAudio').onclick = () => {
    audio.enabled = !audio.enabled;
    $('btnToggleAudio').textContent = audio.enabled ? t('on') : t('off');
    if (audio.enabled) audio.unlock();
  };

  $('btnOpenGuide').onclick = () => $('modalGuide').classList.add('show');
  $('btnLobbyGuide').onclick = () => $('modalGuide').classList.add('show');
  $('btnCloseGuide').onclick = () => $('modalGuide').classList.remove('show');

  // Home navigation
  $('btnGoHost').onclick = () => {
    const name = getUsernameOrWarn();
    if (!name) return;
    requireConsent(() => startHostLobby());
  };

  $('btnGoJoin').onclick = () => {
    const name = getUsernameOrWarn();
    if (!name) return;
    showScreen('join');
  };

  $('btnStartSim').onclick = () => {
    if (!sanitizeName($('homeName').value)) $('homeName').value = 'COMMANDER';
    state.username = sanitizeName($('homeName').value);
    state.consentGiven = true;
    audio.unlock();
    startTestSandbox();
  };

  // Join screen
  $('btnJoinBack').onclick = () => showScreen('home');
  $('joinCode').oninput = () => {
    $('joinCode').value = sanitizeRoomCode($('joinCode').value);
  };
  $('btnOpenQrScanner').onclick = () => openQrScannerView();
  $('btnQrClose').onclick = () => closeQrScannerView();
  $('btnJoinConnect').onclick = () => {
    const name = getUsernameOrWarn();
    if (!name) return;
    const code = sanitizeRoomCode($('joinCode').value);
    if (code.length < 4) {
      showToast(t('invalidCodeToast'));
      return;
    }
    requireConsent(() => joinExistingLobby(code, $('joinTransport').value));
  };

  // Lobby
  $('btnLobbyLeave').onclick = () => leaveAndWipe();
  $('btnCopyJoinLink').onclick = () => {
    const url = buildJoinUrl(state.roomCode);
    navigator.clipboard?.writeText(url).then(
      () => showToast(t('copyLinkOk')),
      () => showToast(`${t('teamCodeLabel')}: ${state.roomCode}`)
    );
  };

  $('setModeBtn').onclick = () => hostUpdateSettings({ mode: state.referee.settings.mode === 'ffa' ? 'teams' : 'ffa' });
  $('setFfBtn').onclick = () => hostUpdateSettings({ friendlyFire: !state.referee.settings.friendlyFire });
  $('setLivesBtn').onclick = () => hostUpdateSettings({ livesMode: state.referee.settings.livesMode === 'respawn' ? 'onelife' : 'respawn' });
  $('setTimeBtn').onclick = () => {
    const cur = state.referee.settings.matchMinutes;
    const next = cur === 3 ? 5 : cur === 5 ? 8 : 3;
    hostUpdateSettings({ matchMinutes: next });
  };
  $('setMaxPlayers').onchange = () => hostUpdateSettings({ maxPlayers: Number($('setMaxPlayers').value) });

  $('btnToggleSimilarBots').onclick = () => {
    if (!state.isSim || !state.sim || !state.referee) return;
    state.simSimilarMode = !state.simSimilarMode;
    // Remove old sim bots
    for (const p of Array.from(state.referee.players.values())) {
      if (p.isBot) state.referee.removePlayer(p.id);
    }
    const bots = state.sim.buildBots(4, false, state.simSimilarMode);
    for (const bot of bots) {
      state.referee.addOrUpdatePlayer({
        id: bot.id,
        name: bot.name,
        team: bot.team,
        isBot: true,
        profile: bot.profile,
      });
      state.referee.updateLocation(bot.id, {
        lat: bot.geoLat,
        lng: bot.geoLng,
        accuracy: 6,
        heading: bot.heading,
      });
    }
    broadcastHostSnapshot(true);
    showToast(state.simSimilarMode ? t('similarOnToast') : t('similarOffToast'), 3400);
  };

  $('btnAddClashBot').onclick = () => {
    if (!state.isSim || !state.sim || !state.referee) return;
    const bots = state.sim.buildBots(4, true, state.simSimilarMode);
    const twin = bots.find((b) => b.id === TWIN_CONFLICT_PRESET.id);
    if (twin) {
      state.referee.addOrUpdatePlayer({
        id: twin.id,
        name: twin.name,
        team: twin.team,
        isBot: true,
        profile: twin.profile,
      });
      broadcastHostSnapshot(true);
      showToast(t('clashAddedToast'));
    }
  };

  $('btnStartMatch').onclick = () => {
    if (!state.isHost || !state.referee) return;
    const check = state.referee.canStartMatch();
    if (!check.ok) {
      showToast(check.reason);
      return;
    }
    if (check.warning) {
      showToast(`Warning: ${check.warning}`, 3500);
    }
    state.referee.startCountdown(Date.now());
    broadcastHostSnapshot();
    enterMatchScreen(false);
  };

  $('btnAimCheck').onclick = () => enterMatchScreen(true);
  $('btnCloseAimCheck').onclick = () => {
    stopMatchLoop();
    showScreen('lobby');
  };

  // Host Scan
  $('btnScanCancel').onclick = () => closeScanScreen();
  $('btnScanCapture').onclick = () => captureScanAngle();
  $('btnScanSave').onclick = () => saveScanProfile();

  // Match HUD controls
  $('btnFire').addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    handleFirePress();
  });
  $('btnReload').onclick = () => startReload();
  $('btnToggleDebug').onclick = () => {
    state.debugOpen = !state.debugOpen;
    $('debugPanel').classList.toggle('show', state.debugOpen);
  };
  $('btnExitMatch').onclick = () => {
    if (state.aimCheckMode) {
      stopMatchLoop();
      showScreen('lobby');
      return;
    }
    if (state.isHost && state.referee && (state.snap?.phase === 'playing' || state.snap?.phase === 'countdown')) {
      state.referee.forceEnd();
      broadcastHostSnapshot();
      return;
    }
    leaveAndWipe();
  };

  // End screen
  $('btnRematch').onclick = () => {
    if (!state.isHost || !state.referee) return;
    state.referee.resetToLobby();
    broadcastHostSnapshot();
    stopMatchLoop();
    showScreen('lobby');
  };
  $('btnEndLeave').onclick = () => leaveAndWipe();
}

// ==================== QR CODE ====================
function buildJoinUrl(code) {
  const u = new URL(window.location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('room', code);
  return u.toString();
}

async function openQrScannerView() {
  showScreen('qr');
  try {
    state.activeStream = await openRearCamera($('qrVideo'), { width: 640, height: 480 });
    state.stopQrScan = await startQrScanner($('qrVideo'), (code) => {
      closeQrScannerView();
      $('joinCode').value = code;
      showToast(`Scanned code: ${code}`);
    });
  } catch (err) {
    closeQrScannerView();
    showToast(`Camera error: ${err.message}`);
  }
}

function closeQrScannerView() {
  if (state.stopQrScan) { state.stopQrScan(); state.stopQrScan = null; }
  stopMediaStream(state.activeStream, $('qrVideo'));
  state.activeStream = null;
  showScreen('join');
}

// ==================== HOST / JOIN / SIM LOBBY ====================
async function startHostLobby() {
  state.isHost = true;
  state.isSim = false;
  state.roomCode = generateRoomCode();
  state.referee = new MatchReferee(state.roomCode, state.selfId, state.username);
  state.snap = state.referee.snapshot();

  showScreen('lobby');
  renderQrCode($('lobbyQr'), buildJoinUrl(state.roomCode), 144);
  renderLobby();
  startRefereeTickLoop();

  try {
    await state.net.connect({
      roomCode: state.roomCode,
      isHost: true,
      selfId: state.selfId,
      transport: 'auto',
      onMessage: handleHostIncoming,
      onPeerJoin: () => broadcastHostSnapshot(),
      onPeerLeave: (peerId) => {
        for (const p of state.referee.players.values()) {
          if (p.peerId === peerId && !p.isHost) {
            state.referee.removePlayer(p.id);
          }
        }
        broadcastHostSnapshot();
      },
      onStatus: updateNetBadge,
    });
  } catch (err) {
    updateNetBadge({ state: 'warn', transport: 'offline', detail: `Network: ${err.message}` });
    showToast(`Network issue: ${err.message}`);
  }
}

async function joinExistingLobby(code, transportPref) {
  state.isHost = false;
  state.isSim = false;
  state.roomCode = code;
  $('joinStatus').textContent = 'Connecting to host lobby…';

  try {
    await state.net.connect({
      roomCode: code,
      isHost: false,
      selfId: state.selfId,
      transport: transportPref,
      onMessage: handleClientIncoming,
      onPeerJoin: () => {
        state.net.sendToHost({ t: 'hello', id: state.selfId, name: state.username });
      },
      onPeerLeave: () => {
        updateNetBadge({ state: 'warn', transport: state.net.mode, detail: 'Host disconnected' });
      },
      onStatus: (s) => {
        updateNetBadge(s);
        $('joinStatus').textContent = s.detail || s.state;
      },
    });
    // Send hello repeatedly until snapshot arrives (handles Nostr relay timing)
    state.net.sendToHost({ t: 'hello', id: state.selfId, name: state.username });
    setTimeout(() => {
      if (!state.snap && state.net.mode !== 'none') {
        state.net.sendToHost({ t: 'hello', id: state.selfId, name: state.username });
      }
    }, 1200);

    showScreen('lobby');
    renderQrCode($('lobbyQr'), buildJoinUrl(state.roomCode), 144);
    $('lobbyCodeText').textContent = state.roomCode;
  } catch (err) {
    $('joinStatus').textContent = `Could not connect: ${err.message}`;
    showToast(`Connection failed: ${err.message}`);
  }
}

function startTestSandbox() {
  state.isHost = true;
  state.isSim = true;
  state.simSimilarMode = false;
  state.debugOpen = true;
  $('debugPanel').classList.add('show');
  state.roomCode = 'SIM99';
  state.referee = new MatchReferee(state.roomCode, state.selfId, state.username || 'COMMANDER');
  state.referee.settings.mode = 'teams';
  state.referee.settings.friendlyFire = true;
  state.referee.settings.matchMinutes = 3;

  state.sim = new ArenaSimulator(640, 480);
  const bots = state.sim.buildBots(4, false);

  // Give host a dummy profile (never hits self, just satisfies scan check)
  state.referee.setPlayerProfile(state.selfId, {
    version: 1,
    topHist: new Array(15).fill(1 / 15),
    bottomHist: new Array(15).fill(1 / 15),
    topHex: '#475569',
    bottomHex: '#0f172a',
    phoneHex: '#f59e0b',
    aspect: 0.42,
    lumRatio: 1.1,
    estHeight: 175,
  });

  for (const bot of bots) {
    state.referee.addOrUpdatePlayer({
      id: bot.id,
      name: bot.name,
      team: bot.team,
      isBot: true,
      profile: bot.profile,
    });
    state.referee.updateLocation(bot.id, {
      lat: bot.geoLat,
      lng: bot.geoLng,
      accuracy: 6,
      heading: bot.heading,
    });
  }

  state.net.connect({
    roomCode: state.roomCode,
    isHost: true,
    selfId: state.selfId,
    transport: 'sim',
    onStatus: updateNetBadge,
  });

  state.snap = state.referee.snapshot();
  showScreen('lobby');
  renderQrCode($('lobbyQr'), buildJoinUrl(state.roomCode), 144);
  renderLobby();
  startRefereeTickLoop();
  showToast(t('simReadyToast'), 3400);
}

function updateNetBadge(status) {
  const el = $('lobbyNetBadge');
  if (!el) return;
  const label = `${(status.transport || 'NET').toUpperCase()} · ${status.state.toUpperCase()}`;
  el.textContent = label;
  el.className = `pill ${status.state === 'connected' ? 'ok' : status.state === 'fallback' ? 'warn' : 'err'}`;
}

function hostUpdateSettings(patch) {
  if (!state.isHost || !state.referee) return;
  state.referee.updateSettings(patch);
  broadcastHostSnapshot();
}

function startRefereeTickLoop() {
  clearInterval(state.refereeTimer);
  state.refereeTimer = setInterval(() => {
    if (!state.isHost || !state.referee) return;
    const now = Date.now();
    // Sync simulated bot locations
    if (state.isSim && state.sim) {
      for (const b of state.sim.bots) {
        state.referee.updateLocation(b.id, {
          lat: b.geoLat,
          lng: b.geoLng,
          accuracy: 6,
          heading: b.heading,
        });
      }
    }
    const changed = state.referee.tick(now);
    if (changed || state.referee.phase === 'countdown' || state.referee.phase === 'playing') {
      broadcastHostSnapshot();
    }
  }, 500);
}

function handleHostIncoming(msg, peerId) {
  if (!state.isHost || !state.referee || !msg) return;
  if (msg.t === 'hello') {
    state.referee.addOrUpdatePlayer({ id: msg.id, name: msg.name, peerId });
    broadcastHostSnapshot(true);
  } else if (msg.t === 'req_profiles') {
    state.net.sendToPeer(peerId, { t: 'state', snap: state.referee.snapshot({ includeProfiles: true }) });
  } else if (msg.t === 'loc') {
    state.referee.updateLocation(msg.id, msg.location);
  } else if (msg.t === 'shot') {
    const res = state.referee.handleShot({
      shooterId: msg.shooterId,
      weaponId: msg.weaponId,
      targetId: msg.targetId,
      distFrac: msg.distFrac,
      focusCharged: Boolean(msg.focusCharged),
    });
    if (res.outcome !== 'ignored') {
      state.net.broadcast({ t: 'shot_result', res });
      applyShotFeedback(res);
      broadcastHostSnapshot(false);
    }
  }
}

function handleClientIncoming(msg) {
  if (state.isHost || !msg) return;
  if (msg.t === 'state' && msg.snap) {
    // Merge cached scan profiles when receiving slim delta packets
    const incoming = msg.snap;
    if (incoming.hasProfiles) {
      for (const p of incoming.players) {
        if (p.profile) state.cachedProfiles.set(p.id, p.profile);
      }
      state.lastBroadcastProfileRev = incoming.profileRev;
    } else {
      for (const p of incoming.players) {
        const cached = state.cachedProfiles.get(p.id);
        if (cached) p.profile = cached;
      }
      if (incoming.profileRev !== state.lastBroadcastProfileRev) {
        state.net.sendToHost({ t: 'req_profiles' });
      }
    }
    applySnapshot(incoming);
  } else if (msg.t === 'shot_result' && msg.res) {
    applyShotFeedback(msg.res);
  }
}

function broadcastHostSnapshot(forceIncludeProfiles = false) {
  if (!state.referee) return;
  const needProfiles =
    forceIncludeProfiles ||
    state.referee.phase === 'lobby' ||
    state.referee.profileRev !== state.lastBroadcastProfileRev;
  if (needProfiles) state.lastBroadcastProfileRev = state.referee.profileRev;

  // Send compact delta packets during active combat (~8-10x smaller for low latency!)
  const netSnap = state.referee.snapshot({ includeProfiles: needProfiles });
  state.net.broadcast({ t: 'state', snap: netSnap });
  // Host local state always has profiles directly in memory
  applySnapshot(state.referee.snapshot({ includeProfiles: true }));
}

function applySnapshot(snap) {
  const prevPhase = state.snap?.phase;
  state.snap = snap;

  if (snap.phase === 'lobby') {
    if (state.screen === 'end') showScreen('lobby');
    renderLobby();
  } else if (snap.phase === 'countdown' || snap.phase === 'playing') {
    if (state.screen !== 'match' || state.aimCheckMode) {
      enterMatchScreen(false);
    }
    updateHudFromSnapshot();
  } else if (snap.phase === 'ended' && prevPhase !== 'ended') {
    showEndScreen();
  }
}

// ==================== LOBBY RENDER ====================
function renderLobby() {
  const snap = state.snap;
  if (!snap) return;

  $('lobbyTitle').textContent = state.isSim ? t('simLobbyTitle') : state.isHost ? t('hostLobbyTitle') : t('lobbyTitle');
  $('lobbyCodeText').textContent = snap.roomCode;
  $('lobbyPlayerCount').textContent = `${snap.players.length} / ${snap.settings.maxPlayers}`;

  // Show live network latency ping if connected as client
  const pingEl = $('lobbyPingPill');
  if (pingEl) {
    const rtt = state.net.getRttMs();
    if (rtt !== null && !state.isHost && !state.isSim) {
      pingEl.style.display = 'inline-flex';
      pingEl.textContent = t('pingMs', { ms: rtt });
      pingEl.className = `pill ${rtt < 90 ? 'ok' : rtt < 180 ? 'warn' : 'err'}`;
    } else {
      pingEl.style.display = 'none';
    }
  }

  $('hostSettingsPanel').style.display = state.isHost ? 'flex' : 'none';
  $('simLobbyControls').style.display = state.isSim ? 'flex' : 'none';
  const simBtn = $('btnToggleSimilarBots');
  if (simBtn) simBtn.classList.toggle('btn-primary', state.simSimilarMode);

  $('setModeVal').textContent = snap.settings.mode === 'teams' ? t('modeTeams') : t('modeFfa');
  $('setFfVal').textContent = snap.settings.friendlyFire ? t('on') : t('off');
  $('setFfBtn').classList.toggle('on', snap.settings.friendlyFire);
  $('setLivesVal').textContent = snap.settings.livesMode === 'onelife' ? t('livesOne') : t('livesRespawn');
  $('setTimeVal').textContent = `${snap.settings.matchMinutes} ${t('minUnit')}`;
  $('setMaxPlayers').value = String(snap.settings.maxPlayers);

  // Conflicts banner (keep last known lobby conflicts on slim combat snapshots)
  const cBox = $('lobbyConflictBox');
  const cList = $('lobbyConflictList');
  if (snap.conflicts?.length) {
    cBox.style.display = 'block';
    cList.innerHTML = snap.conflicts
      .map(
        (c) => `<div class="conflict-banner ${c.level}">
          <strong>${escapeHtml(c.level === 'reject' ? t('clashReject') : t('clashWarn'))}</strong>
          ${escapeHtml(c.aName)} &amp; ${escapeHtml(c.bName)} (${Math.round(c.score * 100)}%) — ${escapeHtml(c.detail)}
        </div>`
      )
      .join('');
  } else {
    cBox.style.display = 'none';
    cList.innerHTML = '';
  }

  // Player roster
  const list = $('lobbyPlayerList');
  list.innerHTML = '';
  for (const p of snap.players) {
    const card = document.createElement('div');
    card.className = 'player-card';

    const swatches = p.profile
      ? `<div class="swatches">
           <span class="swatch" title="Top" style="background:${p.profile.topHex || '#555'}"></span>
           <span class="swatch" title="Trousers" style="background:${p.profile.bottomHex || '#333'}"></span>
           <span class="swatch ${p.profile.phoneHex ? '' : 'missing'}" title="Case" style="background:${p.profile.phoneHex || ''}"></span>
         </div>`
      : `<div class="swatches"><span class="swatch missing"></span><span class="swatch missing"></span></div>`;

    const teamPill = snap.settings.mode === 'teams'
      ? `<button class="pill ${p.team}" data-team-id="${p.id}" type="button" ${state.isHost ? '' : 'disabled'}>${GAME_CONFIG.teamColors[p.team].name}</button>`
      : '';

    const scanBtn = state.isHost && !p.isBot
      ? `<button class="btn btn-sm ${p.profile ? 'btn-ghost' : 'btn-primary'}" data-scan-id="${p.id}">${escapeHtml(p.profile ? t('rescanBtn') : t('scanBtn'))}</button>`
      : `<span class="pill ${p.profile ? 'ok' : 'warn'}">${escapeHtml(p.profile ? t('scannedPill') : t('waitScanPill'))}</span>`;

    card.innerHTML = `
      <div class="row" style="gap:9px; min-width:0;">
        ${swatches}
        <div style="min-width:0;">
          <div style="font-weight:800; font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
            ${escapeHtml(p.name)}${p.isHost ? ' ★' : ''}${p.isBot ? ' <span class="muted">(BOT)</span>' : ''}
          </div>
          <div class="row" style="gap:4px; margin-top:2px;">
            ${teamPill}
          </div>
        </div>
      </div>
      <div>${scanBtn}</div>
    `;
    list.appendChild(card);
  }

  // Bind host roster actions
  if (state.isHost) {
    list.querySelectorAll('[data-scan-id]').forEach((btn) => {
      btn.onclick = () => openScanScreen(btn.dataset.scanId);
    });
    list.querySelectorAll('[data-team-id]').forEach((btn) => {
      btn.onclick = () => {
        const p = state.referee.players.get(btn.dataset.teamId);
        if (!p) return;
        state.referee.setPlayerTeam(p.id, p.team === 'alpha' ? 'bravo' : 'alpha');
        broadcastHostSnapshot();
      };
    });
  }

  // Start button gating
  const startBtn = $('btnStartMatch');
  if (state.isHost && state.referee) {
    const chk = state.referee.canStartMatch();
    startBtn.style.display = 'inline-flex';
    startBtn.disabled = !chk.ok;
    $('lobbyStartHint').textContent = chk.ok
      ? chk.warning || t('lobbyReady')
      : chk.reason;
  } else {
    startBtn.style.display = 'none';
    $('lobbyStartHint').textContent = t('lobbyWaitHost');
  }
}

// ==================== HOST 360 PLAYER SCAN ====================
async function openScanScreen(playerId) {
  const p = state.referee?.players.get(playerId);
  if (!p) return;
  state.scanPlayerId = playerId;
  state.scanSamples = [];
  $('scanTargetBadge').textContent = `SCAN: ${p.name}`;
  $('btnScanSave').disabled = true;
  renderScanSteps();
  showScreen('scan');

  try {
    state.activeStream = await openRearCamera($('scanVideo'), { width: 640, height: 480 });
  } catch (err) {
    showToast(`Camera error: ${err.message}`);
    closeScanScreen();
  }
}

function renderScanSteps() {
  const idx = state.scanSamples.length;
  const angles = GAME_CONFIG.scanAngles;
  const label = (a) => t(`scanAngles.${a}`) || a;
  $('scanAngleBadge').textContent = idx < angles.length ? label(angles[idx]) : '✓';
  $('scanStepChips').innerHTML = angles
    .map((a, i) => `<span class="scan-step ${i < idx ? 'done' : i === idx ? 'current' : ''}">${escapeHtml(label(a))}</span>`)
    .join('');
  $('btnScanCapture').textContent = idx < angles.length ? `${t('scanCapture')} ${label(angles[idx])}` : t('scanRetake');
  $('btnScanSave').disabled = idx < 1;
}

function captureScanAngle() {
  const video = $('scanVideo');
  if (!video || video.readyState < 2) {
    showToast('Camera warming up…');
    return;
  }
  const w = 256, h = 192;
  state.analysisCanvas.width = w;
  state.analysisCanvas.height = h;
  state.analysisCtx.drawImage(video, 0, 0, w, h);
  const img = state.analysisCtx.getImageData(0, 0, w, h);

  // Person guide rectangle matches the dashed screen frame roughly
  const bbox = { x: 0.28, y: 0.14, w: 0.44, h: 0.72 };
  const obs = extractObservation(img, bbox, { includeFace: state.scanSamples.length === 0 });
  audio.scanSnap();

  if (state.scanSamples.length >= GAME_CONFIG.scanAngles.length) {
    state.scanSamples[state.scanSamples.length - 1] = obs;
  } else {
    state.scanSamples.push(obs);
  }

  $('scanPreviewSwatches').innerHTML = `
    <span class="swatch" style="background:${obs.topHex}" title="Top"></span>
    <span class="swatch" style="background:${obs.bottomHex}" title="Trousers"></span>
    <span class="swatch ${obs.phoneHex ? '' : 'missing'}" style="background:${obs.phoneHex || ''}" title="Case"></span>
  `;
  renderScanSteps();
  if (state.scanSamples.length >= GAME_CONFIG.scanAngles.length) {
    $('scanHint').textContent = t('scanAllDone');
  } else {
    const nextAngle = GAME_CONFIG.scanAngles[state.scanSamples.length];
    $('scanHint').textContent = t('scanTurnTo', { angle: t(`scanAngles.${nextAngle}`) || nextAngle });
  }
}

function saveScanProfile() {
  if (!state.scanSamples.length || !state.referee || !state.scanPlayerId) return;
  const estHeight = Number($('scanHeightSel').value) || 173;
  const profile = buildProfileFromSamples(state.scanSamples, estHeight);
  state.referee.setPlayerProfile(state.scanPlayerId, profile);
  broadcastHostSnapshot(true);
  closeScanScreen();
  showToast(t('scanSavedToast'));
}

function closeScanScreen() {
  stopMediaStream(state.activeStream, $('scanVideo'));
  state.activeStream = null;
  state.scanSamples = [];
  state.scanPlayerId = null;
  showScreen('lobby');
}

// ==================== VISION WORKER ====================
function ensureVisionWorker() {
  if (state.worker) return;
  try {
    const worker = new Worker('./js/vision-worker.js', { type: 'module' });
    state.worker = worker;
    worker.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === 'ready') {
        state.workerMode = state.isSim ? 'sim' : msg.mode;
        const badge = $('hudVisionBadge');
        if (state.isSim) {
          badge.textContent = 'SIM';
          badge.className = 'pill warn';
        } else if (msg.mode === 'fallback') {
          badge.textContent = 'NO DET';
          badge.className = 'pill err';
          showToast('Person detector failed to load — check internet for MediaPipe.', 4000);
        } else {
          badge.textContent = msg.mode === 'mediapipe-gpu' ? 'GPU' : 'CPU';
          badge.className = 'pill ok';
        }
      } else if (msg.type === 'result') {
        state.workerBusy = false;
        state.lastInferenceMs = msg.inferenceMs || 0;
        const now = performance.now();
        state.lastPipelineMs = Math.max(0, Math.round(now - (state.frameSendStartMs || now)));
        // Adaptive thermal / lag backoff
        if (state.lastInferenceMs > VISION_CONFIG.slowInferenceMs || state.lastPipelineMs > 220) {
          state.detectHz = Math.max(VISION_CONFIG.minDetectHz, state.detectHz * 0.85);
        } else if (!state.lowPerf && state.lastInferenceMs < 55 && state.fps > 24) {
          state.detectHz = Math.min(VISION_CONFIG.targetDetectHzHigh, state.detectHz + 0.08);
        }
        state.tracker.update(msg.detections || [], now);
        evaluateTracks(now);
      } else if (msg.type === 'error') {
        state.workerBusy = false;
      }
    };
    worker.postMessage({
      type: 'init',
      preferHigh: state.perfBench?.tier === 'high',
      simMode: Boolean(state.isSim),
    });
  } catch (err) {
    state.workerMode = 'fallback';
    $('hudVisionBadge').textContent = 'ERR';
    $('hudVisionBadge').className = 'pill err';
  }
}

function resetCombatState() {
  clearBurstTimers();
  for (const wid of WEAPON_ORDER) state.ammo[wid] = WEAPONS[wid].magSize;
  state.reloading = false;
  state.reloadMode = 'mag';
  state.reloadEndMs = 0;
  state.swapReadyMs = 0;
  state.focusChargeSec = 0;
  state.focusCharged = false;
  state.focusSoundPlayedFor = null;
  state.lastShotMs = 0;
  state.jamUntilLocalMs = 0;
  state.lockTargetId = null;
  state.lockTargetName = null;
  state.lockTrackId = null;
  state.lockProgress = 0;
  state.lockState = 'none';
  state.lastHp = GAME_CONFIG.maxHealth;
  state.wasAlive = true;
  state.lastShotDebug = 'No shots fired yet';
  $('jamVignette')?.classList.remove('show');
  updateAmmoUi();
}

// ==================== MATCH SCREEN & LOOP ====================
async function enterMatchScreen(aimCheck = false) {
  state.aimCheckMode = aimCheck;
  $('aimCheckBar').style.display = aimCheck ? 'block' : 'none';
  showScreen('match');

  state.tracker.reset();
  resetCombatState();
  setWeapon(state.weaponId || 'pistol');
  if (state.isSim) {
    state.workerMode = 'sim';
    const badge = $('hudVisionBadge');
    badge.textContent = 'SIM';
    badge.className = 'pill warn';
  }

  const video = $('matchVideo');
  if (state.isSim && state.sim) {
    state.sim.start({
      getState: () => state.snap,
      onBotShoot: (payload) => {
        if (!state.referee) return;
        const res = state.referee.handleShot(payload);
        if (res.outcome !== 'ignored') applyShotFeedback(res);
      },
    });
    const stream = state.sim.getStream();
    if (stream) {
      video.srcObject = stream;
      video.play().catch(() => {});
    }
  } else {
    try {
      state.activeStream = await openRearCamera(video, {
        width: state.lowPerf ? 480 : 640,
        height: state.lowPerf ? 360 : 480,
      });
    } catch (err) {
      showToast(`Camera error: ${err.message}`, 4000);
    }
  }

  ensureVisionWorker();

  // Start GPS & compass ONLY during actual play
  if (!aimCheck && !state.isSim) {
    state.sensors.startTracking((loc) => {
      if (state.isHost && state.referee) {
        state.referee.updateLocation(state.selfId, loc);
      } else {
        state.net.sendToHost({ t: 'loc', id: state.selfId, location: loc });
      }
    });
  }

  if (!state.matchLoopActive) {
    state.matchLoopActive = true;
    state.lastFrameMs = performance.now();
    state.matchRafId = requestAnimationFrame(matchFrameLoop);
  }
  updateHudFromSnapshot();
}

function stopMatchLoop() {
  state.matchLoopActive = false;
  clearBurstTimers();
  cancelAnimationFrame(state.matchRafId);
  state.sensors.stopTracking();
  if (state.sim) state.sim.stop();
  stopMediaStream(state.activeStream, $('matchVideo'));
  state.activeStream = null;
  state.tracker.reset();
  state.jamUntilLocalMs = 0;
  state.reloading = false;
  $('jamVignette')?.classList.remove('show');
  $('countdownOverlay').classList.remove('show');
  $('eliminatedOverlay').classList.remove('show');
  $('hudOverlay').innerHTML = '';
}

function matchFrameLoop(now) {
  if (!state.matchLoopActive) return;
  const dtSec = clamp((now - state.lastFrameMs) / 1000, 0.001, 0.12);
  state.lastFrameMs = now;

  // FPS measurement
  state.frameCount += 1;
  if (now - state.fpsWindowStart >= 500) {
    state.fps = Math.round((state.frameCount * 1000) / (now - state.fpsWindowStart));
    state.frameCount = 0;
    state.fpsWindowStart = now;
    if (state.fps < 16 && state.detectHz > VISION_CONFIG.minDetectHz) {
      state.detectHz = Math.max(VISION_CONFIG.minDetectHz, state.detectHz - 0.5);
    }
  }

  // Reload completion check (supports shotgun progressive shell-by-shell reload)
  if (state.reloading && now >= state.reloadEndMs) {
    const w = WEAPONS[state.weaponId];
    if (state.reloadMode === 'shell') {
      state.ammo[state.weaponId] = Math.min(w.magSize, (state.ammo[state.weaponId] ?? 0) + 1);
      audio.shellClick();
      if (state.ammo[state.weaponId] < w.magSize) {
        const plan = getReloadPlan(state.weaponId, state.ammo[state.weaponId]);
        state.reloadEndMs = now + (plan?.stepMs || 420);
      } else {
        state.reloading = false;
      }
    } else {
      state.reloading = false;
      state.ammo[state.weaponId] = w.magSize;
    }
    updateAmmoUi();
  }

  // EMP jam visual vignette
  const isJammed = now < state.jamUntilLocalMs;
  $('jamVignette')?.classList.toggle('show', isJammed);

  // Smooth prediction between detections
  state.tracker.predict(now);

  // Send downscaled frame to worker at adaptive detectHz
  const minInterval = 1000 / Math.max(1, state.detectHz);
  if (state.worker && !state.workerBusy && now - state.lastDetectSendMs >= minInterval) {
    sendFrameToWorker(now);
  }

  // Update lock-on progress & crosshair
  updateCrosshairLock(dtSec, now);

  // Render floating nameplates, health bars & eliminated X markers
  renderHudOverlaySvg();

  // Render debug panel if open
  if (state.debugOpen) renderDebugOverlay();

  // Update countdown / clock smoothly
  updateHudClockOnly();

  state.matchRafId = requestAnimationFrame(matchFrameLoop);
}

async function sendFrameToWorker(now) {
  const video = $('matchVideo');
  const isSimFrame = state.isSim && state.sim;
  if (!isSimFrame && video.readyState < 2) return;

  const w = state.lowPerf ? VISION_CONFIG.analysisWidthLow : VISION_CONFIG.analysisWidthHigh;
  const h = state.lowPerf ? VISION_CONFIG.analysisHeightLow : VISION_CONFIG.analysisHeightHigh;
  state.analysisCanvas.width = w;
  state.analysisCanvas.height = h;
  try {
    if (isSimFrame) {
      state.analysisCtx.drawImage(state.sim.canvas, 0, 0, w, h);
    } else {
      state.analysisCtx.drawImage(video, 0, 0, w, h);
    }
    state.workerBusy = true;
    state.lastDetectSendMs = now;
    state.frameSendStartMs = now;
    const reqId = ++state.workerReqId;
    const bitmap = await createImageBitmap(state.analysisCanvas);
    state.worker.postMessage(
      {
        type: 'frame',
        bitmap,
        width: w,
        height: h,
        includeFace: !state.lowPerf,
        hintBoxes: isSimFrame ? state.sim.getHintBoxes() : null,
        reqId,
      },
      [bitmap]
    );
  } catch {
    state.workerBusy = false;
  }
}

function evaluateTracks(now) {
  const snap = state.snap;
  if (!snap) return;

  const others = snap.players.filter((p) => p.id !== state.selfId && p.profile);
  const living = others.filter((p) => p.alive);
  const eliminated = others.filter((p) => !p.alive);
  const shooterLoc = state.isSim
    ? { lat: state.sim?.baseLat ?? 24.7136, lng: state.sim?.baseLng ?? 46.6753, accuracy: 5, heading: 0, ts: Date.now() }
    : state.sensors.location;

  for (const tr of state.tracker.tracks) {
    if (!tr.obs) continue;
    // Identify once and keep locked while in view, recheck gently every recheckIntervalMs
    if (tr.playerId && now - tr.lastMatchMs < MATCH_CONFIG.recheckIntervalMs) continue;
    tr.lastMatchMs = now;

    // 1. Check living players first (for shooting targets)
    const res = matchObservation(tr.obs, living, {
      lowPerf: state.lowPerf,
      lockedPlayerId: tr.isEliminated ? null : tr.playerId,
      shooterLocation: shooterLoc,
      nowMs: Date.now(),
    });
    tr.lastMatch = res;

    if (res.confirmed && res.best) {
      tr.playerId = res.best.player.id;
      tr.playerName = res.best.player.name;
      tr.isEliminated = false;
      continue;
    }

    // 2. Check eliminated players separately so we can show the big X marker
    if (eliminated.length > 0) {
      const elimRes = matchObservation(tr.obs, eliminated, {
        lowPerf: state.lowPerf,
        lockedPlayerId: tr.isEliminated ? tr.playerId : null,
        shooterLocation: shooterLoc,
        nowMs: Date.now(),
      });
      if (elimRes.confirmed && elimRes.best) {
        tr.playerId = elimRes.best.player.id;
        tr.playerName = elimRes.best.player.name;
        tr.isEliminated = true;
        tr.lastMatch = elimRes;
        continue;
      }
    }

    // Clear stale identity if confidence vanished
    if (!res.confirmed && (!res.topCandidate || res.topCandidate.total < MATCH_CONFIG.minMatchScore - 0.14)) {
      tr.playerId = null;
      tr.playerName = null;
      tr.isEliminated = false;
    }
  }
}

function updateCrosshairLock(dtSec) {
  const snap = state.snap;
  const under = findTrackUnderViewportCrosshair();
  const weapon = WEAPONS[state.weaponId] || WEAPONS.pistol;
  const ch = $('crosshair');
  const tag = $('crosshairTag');
  const arc = $('lockArc');
  const circumference = 201.06;

  if (!under || !under.playerId || under.isEliminated) {
    state.lockTargetId = null;
    state.lockTargetName = null;
    state.lockTrackId = null;
    state.lockProgress = Math.max(0, state.lockProgress - dtSec * computeLockDecayRate(state.weaponId));
    state.focusChargeSec = 0;
    state.focusCharged = false;
    state.focusSoundPlayedFor = null;
    state.lockState = 'none';
    state.lockLastDebug = under?.lastMatch || null;
    state.lastPlayedLockSoundFor = null;
    ch.className = 'crosshair-wrap';
    tag.className = 'crosshair-target-tag';
    arc.style.strokeDashoffset = String(circumference);
    return;
  }

  const target = snap?.players.find((p) => p.id === under.playerId);
  const me = snap?.players.find((p) => p.id === state.selfId);
  if (!target || !target.alive) {
    state.lockTargetId = null;
    state.focusChargeSec = 0;
    state.focusCharged = false;
    state.lockState = 'none';
    ch.className = 'crosshair-wrap';
    tag.className = 'crosshair-target-tag';
    arc.style.strokeDashoffset = String(circumference);
    return;
  }

  state.lockLastDebug = under.lastMatch;
  state.lockDistFrac = under.h;

  // Switching target resets lock progress
  if (state.lockTargetId !== target.id) {
    state.lockTargetId = target.id;
    state.lockTargetName = target.name;
    state.lockTrackId = under.id;
    state.lockProgress = 0;
    state.focusChargeSec = 0;
    state.focusCharged = false;
    state.focusSoundPlayedFor = null;
  }

  // Lock-on time scales longer for smaller (farther) boxes, sniper, and EMP jam
  const isJammed = performance.now() < state.jamUntilLocalMs;
  const lockDur = computeLockDurationSec({
    weaponId: state.weaponId,
    boxHeightFrac: under.h,
    jammed: isJammed,
    baseLockSec: MATCH_CONFIG.baseLockSec,
    distanceLockScaleSec: MATCH_CONFIG.distanceLockScaleSec,
  });
  state.lockProgress = clamp(state.lockProgress + dtSec / lockDur, 0, 1);

  const sameTeam = snap?.settings.mode === 'teams' && me && target.team === me.team;
  const allyProtected = sameTeam && !snap.settings.friendlyFire;

  // Sniper Steady Focus: hold 100% enemy lock for extra focusChargeSec -> 100 dmg one-shot!
  if (state.lockProgress >= 1 && !allyProtected && weapon.id === 'sniper') {
    state.focusChargeSec = clamp(state.focusChargeSec + dtSec, 0, weapon.focusChargeSec || 0.45);
    state.focusCharged = state.focusChargeSec >= (weapon.focusChargeSec || 0.45);
    if (state.focusCharged && state.focusSoundPlayedFor !== target.id) {
      state.focusSoundPlayedFor = target.id;
      audio.focusReady();
    }
  } else {
    state.focusChargeSec = 0;
    state.focusCharged = false;
  }

  arc.style.strokeDashoffset = String(circumference * (1 - state.lockProgress));
  if (state.lockProgress < 1) {
    state.lockState = 'acquiring';
    arc.style.stroke = isJammed ? '#38bdf8' : '#f59e0b';
    ch.className = 'crosshair-wrap acquiring';
    tag.className = 'crosshair-target-tag show acquiring';
    tag.textContent = `${isJammed ? `${t('jamTag')} ` : ''}${target.name} ${Math.round(state.lockProgress * 100)}%`;
  } else if (allyProtected) {
    state.lockState = 'locked-ally';
    arc.style.stroke = '#38bdf8';
    ch.className = 'crosshair-wrap locked-ally';
    tag.className = 'crosshair-target-tag show ally';
    tag.textContent = `${target.name} (${t('allyTag')})`;
  } else if (state.focusCharged) {
    state.lockState = 'locked-enemy';
    arc.style.stroke = '#facc15';
    ch.className = 'crosshair-wrap locked-focus';
    tag.className = 'crosshair-target-tag show focus';
    tag.textContent = `★ ${target.name} ${t('focusTag')}`;
  } else {
    state.lockState = 'locked-enemy';
    arc.style.stroke = '#ef4444';
    ch.className = 'crosshair-wrap locked-enemy';
    tag.className = 'crosshair-target-tag show enemy';
    tag.textContent = sameTeam ? `${target.name} (FF!)` : target.name;
    if (state.lastPlayedLockSoundFor !== target.id) {
      state.lastPlayedLockSoundFor = target.id;
      audio.lockOn();
    }
  }
}

function mapVideoBoxToHud(tr) {
  const video = $('matchVideo');
  const vw = video?.videoWidth || (state.isSim ? state.sim?.width : 640) || 640;
  const vh = video?.videoHeight || (state.isSim ? state.sim?.height : 480) || 480;
  const cw = video?.clientWidth || window.innerWidth || 1;
  const ch = video?.clientHeight || window.innerHeight || 1;
  // Replicate CSS object-fit: cover projection so HUD markers stay glued to heads on portrait phones!
  const scale = Math.max(cw / vw, ch / vh);
  const drawW = vw * scale;
  const drawH = vh * scale;
  const offX = (cw - drawW) * 0.5;
  const offY = (ch - drawH) * 0.5;
  return {
    px: ((offX + tr.x * drawW) / cw) * 1000,
    py: ((offY + tr.y * drawH) / ch) * 1000,
    pw: ((tr.w * drawW) / cw) * 1000,
    ph: ((tr.h * drawH) / ch) * 1000,
  };
}

function findTrackUnderViewportCrosshair() {
  const pad = MATCH_CONFIG.crosshairPadFrac * 1000;
  let best = null;
  let bestDist = Infinity;
  for (const tr of state.tracker.tracks) {
    const { px, py, pw, ph } = mapVideoBoxToHud(tr);
    const padX = pad * (0.6 + pw / 1000);
    const padY = pad * 0.6;
    if (500 >= px - padX && 500 <= px + pw + padX && 500 >= py - padY && 500 <= py + ph + padY) {
      const dx = 500 - (px + pw * 0.5);
      const dy = 500 - (py + ph * 0.45);
      const d = dx * dx + dy * dy;
      if (d < bestDist) { bestDist = d; best = tr; }
    }
  }
  return best;
}

function renderHudOverlaySvg() {
  const svg = $('hudOverlay');
  const snap = state.snap;
  if (!snap) { svg.innerHTML = ''; return; }

  const pMap = new Map(snap.players.map((p) => [p.id, p]));
  const me = pMap.get(state.selfId);
  let out = '';

  // Keep only the single highest-confidence track label per playerId so no duplicate floating bars stack
  const bestTrackByPlayer = new Map();
  for (const tr of state.tracker.tracks) {
    if (!tr.playerId) continue;
    const score = tr.lastMatch?.best?.total ?? tr.detScore ?? 0;
    const prev = bestTrackByPlayer.get(tr.playerId);
    if (!prev || score > prev.score) bestTrackByPlayer.set(tr.playerId, { tr, score });
  }

  for (const tr of state.tracker.tracks) {
    const { px, py, pw, ph } = mapVideoBoxToHud(tr);
    const cx = px + pw * 0.5;

    // Subtle bracket for detected person (helps during Aim Check & debugging)
    if (state.debugOpen || state.aimCheckMode) {
      const col = tr.isEliminated ? '#ef4444' : tr.playerId ? '#22c55e' : '#94a3b8';
      out += `<rect x="${px.toFixed(0)}" y="${py.toFixed(0)}" width="${pw.toFixed(0)}" height="${ph.toFixed(0)}" fill="none" stroke="${col}" stroke-width="2" stroke-dasharray="14 10" opacity="0.65"/>`;
    }

    if (!tr.playerId) continue;
    if (bestTrackByPlayer.get(tr.playerId)?.tr !== tr) continue;
    const p = pMap.get(tr.playerId);
    if (!p) continue;

    // Low performance mode: show bars ONLY near the crosshair!
    if (state.lowPerf) {
      const dist = Math.hypot((px + pw * 0.5) / 1000 - 0.5, (py + ph * 0.45) / 1000 - 0.5);
      if (dist > 0.24 && p.alive) continue;
    }

    if (!p.alive || tr.isEliminated) {
      // Big bold X above eliminated player
      const rx = 28;
      const xy = Math.max(46, py - 24);
      out += `<g>
        <circle cx="${cx.toFixed(0)}" cy="${xy.toFixed(0)}" r="${rx}" fill="rgba(127,29,29,0.88)" stroke="#f87171" stroke-width="4"/>
        <path d="M${(cx - 15).toFixed(0)} ${(xy - 15).toFixed(0)} L${(cx + 15).toFixed(0)} ${(xy + 15).toFixed(0)} M${(cx + 15).toFixed(0)} ${(xy - 15).toFixed(0)} L${(cx - 15).toFixed(0)} ${(xy + 15).toFixed(0)}" stroke="#ffffff" stroke-width="7" stroke-linecap="round"/>
        <text x="${cx.toFixed(0)}" y="${(xy - 36).toFixed(0)}" text-anchor="middle" fill="#fecaca" font-family="monospace" font-size="18" font-weight="900">${escapeHtml(p.name)} ${escapeHtml(t('outSuffix'))}</text>
      </g>`;
      continue;
    }

    // Living player nameplate + coloured health bar above head
    const hpFrac = clamp(p.health / GAME_CONFIG.maxHealth, 0, 1);
    const barW = clamp(pw * 0.78, 78, 130);
    const barX = cx - barW * 0.5;
    const barY = Math.max(36, py - 20);
    const sameTeam = snap.settings.mode === 'teams' && me && p.team === me.team;
    const barCol = sameTeam ? '#38bdf8' : hpFrac > 0.55 ? '#22c55e' : hpFrac > 0.28 ? '#f59e0b' : '#ef4444';

    out += `<g>
      <text x="${cx.toFixed(0)}" y="${(barY - 6).toFixed(0)}" text-anchor="middle" fill="#ffffff" stroke="#000000" stroke-width="4" paint-order="stroke" font-family="monospace" font-size="19" font-weight="900">${escapeHtml(p.name)}</text>
      <rect x="${barX.toFixed(0)}" y="${barY.toFixed(0)}" width="${barW.toFixed(0)}" height="12" rx="3" fill="rgba(11,14,17,0.88)" stroke="rgba(255,255,255,0.45)" stroke-width="1.5"/>
      <rect x="${(barX + 1.5).toFixed(0)}" y="${(barY + 1.5).toFixed(0)}" width="${Math.max(0, (barW - 3) * hpFrac).toFixed(0)}" height="9" rx="2" fill="${barCol}"/>
    </g>`;
  }

  svg.innerHTML = out;
}

function renderDebugOverlay() {
  const el = $('debugPanel');
  const m = state.lockLastDebug;
  const rtt = state.net.getRttMs();
  const lines = [
    `<strong>CROSSWIRE DBG</strong> · ${state.fps} FPS · det ${state.detectHz.toFixed(1)}Hz (${state.lastInferenceMs}ms / pipe ${state.lastPipelineMs}ms)`,
    `net: ${state.net.mode}${rtt !== null ? ` · ping ${rtt}ms` : ''} · lang: ${getLang().toUpperCase()}`,
    `vision: ${state.workerMode} · tracks: ${state.tracker.tracks.length} · lowPerf: ${state.lowPerf ? 'ON' : 'OFF'}`,
    `lock: <strong>${state.lockState}</strong> (${Math.round(state.lockProgress * 100)}%) ${state.lockTargetName || '-'}`,
    `lastShot: ${escapeHtml(state.lastShotDebug)}`,
  ];
  if (m?.candidates?.length) {
    lines.push(`rule: ${escapeHtml(m.reason)} (min ${MATCH_CONFIG.minMatchScore}, Δ≥${MATCH_CONFIG.minMargin}${m.usedFaceTiebreak ? ', FACE' : ''})`);
    for (const c of m.candidates.slice(0, 3)) {
      lines.push(
        `• ${escapeHtml(c.player.name)}: <strong>${c.total.toFixed(2)}</strong> [T${c.top.toFixed(2)} B${c.bottom.toFixed(2)} S${c.shape.toFixed(2)}${c.phone != null ? ` P${c.phone.toFixed(2)}` : ''}${c.face != null ? ` F${c.face.toFixed(2)}` : ''} gps:${c.gpsNote}]`
      );
    }
  }
  el.innerHTML = lines.join('<br/>');
}

// ==================== WEAPONS & FIRING ====================
function renderWeaponStrip() {
  const strip = $('weaponStrip');
  strip.innerHTML = WEAPON_ORDER.map(
    (wid) => `<button class="w-tab ${state.weaponId === wid ? 'active' : ''}" data-wid="${wid}" type="button">${escapeHtml(t(`weapons.${wid}.short`))}</button>`
  ).join('');
  strip.querySelectorAll('[data-wid]').forEach((btn) => {
    btn.onclick = () => setWeapon(btn.dataset.wid);
  });
}

function clearBurstTimers() {
  for (const tid of state.burstTimers) clearTimeout(tid);
  state.burstTimers = [];
}

function setWeapon(wid) {
  if (!WEAPONS[wid]) return;
  const prevId = state.weaponId;
  const prevAmmo = state.ammo[prevId] ?? 0;
  clearBurstTimers();

  const swap = computeSwapPolicy({ fromWeaponId: prevId, toWeaponId: wid, fromAmmo: prevAmmo });
  state.weaponId = wid;
  state.reloading = false;
  state.swapReadyMs = performance.now() + swap.swapMs;
  state.lockProgress = swap.keepLockFrac > 0 ? Math.min(state.lockProgress, swap.keepLockFrac) : 0;
  state.focusChargeSec = 0;
  state.focusCharged = false;
  state.focusSoundPlayedFor = null;

  $('weaponDock').innerHTML = getWeaponSvg(wid);
  $('hudWeaponName').textContent = `${t(`weapons.${wid}.name`)}${swap.quickDraw ? ' · QD' : ''}`;
  $('scopeVignette').classList.toggle('show', Boolean(WEAPONS[wid].scope));
  renderWeaponStrip();
  updateAmmoUi();
}

function updateAmmoUi() {
  const w = WEAPONS[state.weaponId];
  const cur = state.ammo[state.weaponId] ?? 0;
  $('hudAmmo').innerHTML = state.reloading
    ? `<small style="color:var(--accent);">${escapeHtml(state.reloadMode === 'shell' ? t('loadingShell', { cur, max: w.magSize }) : t('reloadingText'))}</small>`
    : `${cur}<small>/${w.magSize}</small>`;
}

function startReload() {
  const cur = state.ammo[state.weaponId] ?? 0;
  const plan = getReloadPlan(state.weaponId, cur);
  if (state.reloading || !plan) return;
  clearBurstTimers();
  state.reloading = true;
  state.reloadMode = plan.mode;
  state.reloadEndMs = performance.now() + plan.stepMs;
  audio.reload();
  updateAmmoUi();
}

function fireSingleRound(weapon) {
  const snap = state.snap;
  const me = snap?.players.find((p) => p.id === state.selfId);
  if (!state.aimCheckMode && (!snap || snap.phase !== 'playing' || !me?.alive)) return;
  if ((state.ammo[weapon.id] ?? 0) <= 0) return;

  state.ammo[weapon.id] -= 1;
  updateAmmoUi();

  // Recoil + muzzle flash + gun audio
  audio.fire(weapon.id);
  const dock = $('weaponDock');
  const flash = $('muzzleFlash');
  dock.classList.add('recoil');
  flash.classList.add('fire');
  setTimeout(() => {
    dock.classList.remove('recoil');
    flash.classList.remove('fire');
  }, 75);

  if (state.aimCheckMode) {
    state.lastShotDebug =
      state.lockState === 'locked-enemy'
        ? `AIM OK: Would HIT ${state.lockTargetName}${state.focusCharged ? ' (FOCUS)' : ''}`
        : `AIM MISS: ${state.lockState}`;
    if (state.lockState === 'locked-enemy') flashHitMarker();
    return;
  }

  // Exact brief rule: firing while RED (or gold FOCUS) counts; firing otherwise is a MISS.
  let targetId = null;
  if (state.lockState === 'locked-enemy' && state.lockTargetId) {
    targetId = state.lockTargetId;
    state.lastShotDebug = `FIRED ${state.focusCharged ? 'FOCUS' : 'RED'} → ${state.lockTargetName} (${state.lockLastDebug?.topCandidate?.total?.toFixed(2) ?? '?'})`;
  } else if (state.lockState === 'locked-ally') {
    targetId = state.lockTargetId;
    state.lastShotDebug = `BLOCKED: Ally ${state.lockTargetName} (FF OFF)`;
    audio.blocked();
  } else if (state.lockState === 'acquiring') {
    state.lastShotDebug = `MISS: Lock-on ${Math.round(state.lockProgress * 100)}% (<100%)`;
  } else {
    state.lastShotDebug = `MISS: ${state.lockLastDebug?.reason || 'NO_PERSON_UNDER_CROSSHAIR'}`;
  }

  const payload = {
    t: 'shot',
    shooterId: state.selfId,
    weaponId: weapon.id,
    targetId,
    distFrac: state.lockDistFrac,
    focusCharged: state.focusCharged,
  };

  // Sniper shot consumes Steady Focus charge
  if (weapon.id === 'sniper') {
    state.focusChargeSec = 0;
    state.focusCharged = false;
  }

  if (state.isHost && state.referee) {
    const res = state.referee.handleShot(payload);
    if (res.outcome !== 'ignored') {
      state.net.broadcast({ t: 'shot_result', res });
      applyShotFeedback(res);
      broadcastHostSnapshot();
    }
  } else {
    state.net.sendToHost(payload);
  }
}

function handleFirePress() {
  audio.unlock();
  const snap = state.snap;
  const me = snap?.players.find((p) => p.id === state.selfId);
  if (!state.aimCheckMode && (!snap || snap.phase !== 'playing' || !me?.alive)) {
    return;
  }
  const weapon = WEAPONS[state.weaponId];
  const now = performance.now();
  if (now < state.swapReadyMs) return;

  // Interruptible shell-by-shell reload (Shotgun): shoot immediately if >= 1 shell loaded!
  if (state.reloading) {
    if (state.reloadMode === 'shell' && (state.ammo[weapon.id] ?? 0) > 0) {
      state.reloading = false;
    } else {
      return;
    }
  }

  if ((state.ammo[weapon.id] ?? 0) <= 0) {
    audio.dryFire();
    startReload();
    return;
  }
  if (now - state.lastShotMs < weapon.fireRateSec * 1000) return;

  state.lastShotMs = now;
  clearBurstTimers();

  if (weapon.fireMode === 'burst') {
    const shots = Math.min(weapon.burstCount || 3, state.ammo[weapon.id] ?? 0);
    const intervalMs = Math.round((weapon.burstIntervalSec || 0.075) * 1000);
    for (let i = 0; i < shots; i++) {
      if (i === 0) fireSingleRound(weapon);
      else {
        const tid = setTimeout(() => {
          if (state.weaponId === weapon.id && state.matchLoopActive) fireSingleRound(weapon);
        }, i * intervalMs);
        state.burstTimers.push(tid);
      }
    }
    const reloadAfter = setTimeout(() => {
      if (state.weaponId === weapon.id && state.matchLoopActive && (state.ammo[weapon.id] ?? 0) <= 0) {
        startReload();
      }
    }, shots * intervalMs + 20);
    state.burstTimers.push(reloadAfter);
    return;
  }

  fireSingleRound(weapon);
  if ((state.ammo[weapon.id] ?? 0) <= 0) startReload();
}

function flashHitMarker() {
  const hm = $('hitMarker');
  hm.classList.add('show');
  setTimeout(() => hm.classList.remove('show'), 140);
}

function applyShotFeedback(res) {
  if (!res) return;
  if (res.shooterId === state.selfId) {
    if (res.outcome === 'hit') {
      audio.hit();
      flashHitMarker();
      state.lastShotDebug = `HIT ${res.targetName} (-${res.damage} HP${res.hitNote ? ` · ${res.hitNote}` : ''} → ${res.targetHealth})`;
    } else if (res.outcome === 'kill') {
      audio.kill();
      flashHitMarker();
      state.lastShotDebug = `ELIMINATED ${res.targetName}${res.hitNote ? ` (${res.hitNote})` : ''}!`;
    } else if (res.outcome === 'blocked_ally') {
      audio.blocked();
      state.lastShotDebug = `BLOCKED: ${res.targetName} (FF OFF)`;
    }
  }
  if (res.targetId === state.selfId && (res.outcome === 'hit' || res.outcome === 'kill')) {
    if (res.jamMs > 0) {
      state.jamUntilLocalMs = Math.max(state.jamUntilLocalMs, performance.now() + res.jamMs);
      // EMP interrupts active reload!
      if (state.reloading) {
        state.reloading = false;
        updateAmmoUi();
      }
      audio.jammed();
      showToast(t('empToast'), 1800);
    } else {
      audio.damaged();
    }
    const dv = $('damageVignette');
    dv.classList.add('show');
    setTimeout(() => dv.classList.remove('show'), 280);
  }
}

// ==================== HUD UPDATES ====================
function updateHudFromSnapshot() {
  const snap = state.snap;
  if (!snap) return;

  const me = snap.players.find((p) => p.id === state.selfId);
  if (me) {
    $('hudHpText').textContent = String(me.health);
    const bar = $('hudHpBar');
    bar.style.width = `${clamp(me.health, 0, 100)}%`;
    bar.style.background =
      me.health > 55
        ? 'linear-gradient(90deg, #16a34a, #4ade80)'
        : me.health > 28
          ? 'linear-gradient(90deg, #d97706, #fbbf24)'
          : 'linear-gradient(90deg, #b91c1c, #f87171)';

    $('btnFire').disabled = !me.alive || snap.phase !== 'playing';
    if (!me.alive && state.wasAlive) {
      audio.eliminated();
    }
    state.wasAlive = me.alive;

    // Reconcile EMP jam state from authoritative host snapshot in case shot_result packet dropped
    if (me.jamLeftSec > 0) {
      state.jamUntilLocalMs = Math.max(state.jamUntilLocalMs, performance.now() + me.jamLeftSec * 1000);
    }

    const elimOv = $('eliminatedOverlay');
    if (!me.alive && snap.phase === 'playing') {
      elimOv.classList.add('show');
      $('elimByText').textContent = t('elimBy', { name: me.eliminatedBy || 'ENEMY' });
      $('elimSubText').textContent =
        snap.settings.livesMode === 'respawn'
          ? t('respawnIn', { sec: Math.max(1, Math.ceil(me.respawnLeftSec)) })
          : t('oneLifeWait');
    } else {
      elimOv.classList.remove('show');
    }
  }

  // Team score pill
  const ts = $('hudTeamScore');
  if (snap.settings.mode === 'teams') {
    ts.style.display = 'inline-flex';
    ts.textContent = `A ${snap.teamScore.alpha} - ${snap.teamScore.bravo} B`;
  } else {
    ts.style.display = 'none';
  }

  // Kill feed
  $('hudKillFeed').innerHTML = (snap.killFeed || [])
    .slice(0, GAME_CONFIG.killFeedLimit)
    .map(
      (k) => `<div class="kill-item ${k.friendly ? 'friendly' : ''}">${escapeHtml(k.killer)} [${k.weapon}] ${escapeHtml(k.victim)}${k.friendly ? ' (FF)' : ''}</div>`
    )
    .join('');

  updateHudClockOnly();
}

function updateHudClockOnly() {
  const snap = state.snap;
  if (!snap) return;

  const cdOv = $('countdownOverlay');
  if (snap.phase === 'countdown') {
    cdOv.classList.add('show');
    const n = Math.max(0, Math.ceil(snap.countdownLeftSec));
    $('countdownNum').textContent = n > 0 ? String(n) : 'GO!';
    if (n !== state.lastCountdownShown) {
      state.lastCountdownShown = n;
      audio.countdown(n <= 0);
    }
  } else {
    cdOv.classList.remove('show');
    state.lastCountdownShown = -1;
  }

  $('hudClock').textContent = formatTime(snap.timeLeftSec);
}

// ==================== END SCREEN & PRIVACY WIPE ====================
function showEndScreen() {
  stopMatchLoop();
  const snap = state.snap;
  if (!snap) return;

  $('endWinnerTitle').textContent = snap.winner?.name || t('winnerFallback');
  $('endWinnerSub').textContent =
    snap.winner?.reason === 'onelife'
      ? t('reasonOnelife')
      : snap.winner?.reason === 'time'
        ? t('reasonTime')
        : t('reasonHost');

  const board = [...snap.players]
    .map((p) => ({
      ...p,
      accuracy: p.shots > 0 ? Math.round((p.hits / p.shots) * 100) : 0,
    }))
    .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.accuracy - a.accuracy);

  $('endLeaderboardBody').innerHTML = board
    .map(
      (p, i) => `<tr class="${p.id === state.selfId ? 'me' : ''}">
        <td>${i + 1}</td>
        <td>${escapeHtml(p.name)}${snap.settings.mode === 'teams' ? ` <span class="pill ${p.team}">${GAME_CONFIG.teamColors[p.team].badge}</span>` : ''}</td>
        <td>${p.kills}</td>
        <td>${p.deaths}</td>
        <td>${p.accuracy}%</td>
      </tr>`
    )
    .join('');

  $('btnRematch').style.display = state.isHost ? 'inline-flex' : 'none';
  showScreen('end');
}

function leaveAndWipe() {
  stopMatchLoop();
  clearInterval(state.refereeTimer);
  state.refereeTimer = 0;
  clearInterval(state.locTimer);
  state.locTimer = 0;

  if (state.worker) {
    try { state.worker.terminate(); } catch {}
    state.worker = null;
  }
  state.net.close();
  if (state.referee) {
    state.referee.wipeAllData();
    state.referee = null;
  }
  if (state.sim) {
    state.sim.stop();
    state.sim = null;
  }
  state.sensors.stopTracking();
  state.tracker.reset();
  resetCombatState();
  state.cachedProfiles.clear();
  state.lastBroadcastProfileRev = -1;
  state.snap = null;
  state.scanSamples = [];
  state.scanPlayerId = null;
  state.roomCode = '';
  state.isHost = false;
  state.isSim = false;
  state.simSimilarMode = false;
  state.lockLastDebug = null;
  state.aimCheckMode = false;
  $('debugPanel').classList.remove('show');
  state.debugOpen = false;
  showScreen('home');
  showToast(t('wipedToast'));
}

init();
