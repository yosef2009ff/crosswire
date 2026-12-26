// CROSSWIRE — Built-in Solo Test Sandbox (no real camera or real friends needed).
// Renders a tactical arena video stream with animated stylized players wearing distinct
// coloured tops, trousers, phone-case accents, and coarse facial shading.
// Feeds REAL pixels into the exact same feature extractor, matcher, tracker, and hit logic.

import { buildProfileFromSamples, extractObservation } from './vision-math.js';
import { clamp } from './utils.js';

const BOT_PRESETS = [
  { id: 'bot_viper', name: 'VIPER', team: 'alpha', top: '#dc2626', bottom: '#1e293b', phone: '#fde047', skin: '#e8be9e', hScale: 1.00, wScale: 0.96, weapon: 'rifle' },
  { id: 'bot_frost', name: 'FROST', team: 'bravo', top: '#2563eb', bottom: '#d6d3d1', phone: '#fb7185', skin: '#f1c27d', hScale: 1.06, wScale: 0.92, weapon: 'pistol' },
  { id: 'bot_moss', name: 'MOSS', team: 'alpha', top: '#16a34a', bottom: '#3f3f46', phone: '#38bdf8', skin: '#c68642', hScale: 0.92, wScale: 1.05, weapon: 'shotgun' },
  { id: 'bot_flare', name: 'FLARE', team: 'bravo', top: '#eab308', bottom: '#e5e7eb', phone: '#a855f7', skin: '#8d5524', hScale: 0.98, wScale: 1.00, weapon: 'sniper' },
  { id: 'bot_cobalt', name: 'COBALT', team: 'alpha', top: '#06b6d4', bottom: '#111827', phone: '#facc15', skin: '#ffdbac', hScale: 1.03, wScale: 0.95, weapon: 'pistol' },
  { id: 'bot_orchid', name: 'ORCHID', team: 'bravo', top: '#c026d3', bottom: '#374151', phone: '#4ade80', skin: '#d8a47f', hScale: 0.95, wScale: 0.98, weapon: 'rifle' },
];

export const TWIN_CONFLICT_PRESET = {
  id: 'bot_twin',
  name: 'ECHO_CLASH',
  team: 'bravo',
  top: '#dc2626',     // Intentionally matches VIPER to trigger conflict warning/reject!
  bottom: '#1e293b',
  phone: '#fde047',
  skin: '#e8be9e',
  hScale: 1.00,
  wScale: 0.96,
  weapon: 'pistol',
};

// Intentionally similar outfit colours (same hues, subtle trouser/phone/shade differences)
// so Yousef can stress-test matching accuracy & clash warnings in Test Sandbox.
export const SIMILAR_OUTFIT_PRESETS = [
  { id: 'sim_crimson', name: 'CRIMSON', team: 'alpha', top: '#b91c1c', bottom: '#111827', phone: '#facc15', skin: '#e8be9e', hScale: 1.02, wScale: 0.94, weapon: 'rifle' },
  { id: 'sim_brick', name: 'BRICK', team: 'bravo', top: '#dc2626', bottom: '#d6d3d1', phone: '#38bdf8', skin: '#c68642', hScale: 0.96, wScale: 1.02, weapon: 'shotgun' },
  { id: 'sim_navy', name: 'NAVY', team: 'alpha', top: '#1e3a8a', bottom: '#374151', phone: '#fb7185', skin: '#f1c27d', hScale: 1.05, wScale: 0.93, weapon: 'sniper' },
  { id: 'sim_royal', name: 'ROYAL', team: 'bravo', top: '#2563eb', bottom: '#0f172a', phone: '#4ade80', skin: '#8d5524', hScale: 0.94, wScale: 1.04, weapon: 'emp' },
];

function drawPerson(ctx, x, y, w, h, bot, phase, isEliminated = false) {
  ctx.save();
  const cx = x + w * 0.5;
  const sway = Math.sin(phase * 2.2) * w * 0.025;
  const stride = Math.sin(phase * 4.5) * w * 0.07;

  // Soft shadow
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath();
  ctx.ellipse(cx, y + h * 0.98, w * 0.34, h * 0.035, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs / trousers
  const legTop = y + h * 0.52;
  const legH = h * 0.43;
  const legW = w * 0.20;
  ctx.fillStyle = bot.bottom;
  ctx.fillRect(cx - legW * 1.15 - stride * 0.5, legTop, legW, legH);
  ctx.fillRect(cx + legW * 0.15 + stride * 0.5, legTop, legW, legH);

  // Subtle fabric shading for realism
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(cx - legW * 1.15 - stride * 0.5, legTop, legW * 0.35, legH);

  // Boots
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(cx - legW * 1.2 - stride * 0.5, legTop + legH - h * 0.04, legW * 1.1, h * 0.045);
  ctx.fillRect(cx + legW * 0.12 + stride * 0.5, legTop + legH - h * 0.04, legW * 1.1, h * 0.045);

  // Torso / top clothing
  const topY = y + h * 0.19;
  const topH = h * 0.34;
  const topW = w * 0.64;
  ctx.fillStyle = bot.top;
  ctx.beginPath();
  ctx.roundRect(cx - topW * 0.5 + sway, topY, topW, topH, w * 0.07);
  ctx.fill();

  // Shoulders / sleeves
  ctx.fillRect(cx - w * 0.44 + sway, topY + h * 0.015, w * 0.16, topH * 0.72);
  ctx.fillRect(cx + w * 0.28 + sway, topY + h * 0.015, w * 0.16, topH * 0.72);

  // Lighting highlight across upper torso
  const grad = ctx.createLinearGradient(cx - topW * 0.5, topY, cx + topW * 0.5, topY + topH);
  grad.addColorStop(0, 'rgba(255,255,255,0.16)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(cx - topW * 0.5 + sway, topY, topW, topH);

  // Phone + distinctive coloured case held in front of chest
  const phW = w * 0.19;
  const phH = h * 0.11;
  const phX = cx - phW * 0.5 + sway;
  const phY = topY + topH * 0.30;
  ctx.fillStyle = bot.phone;
  ctx.beginPath();
  ctx.roundRect(phX, phY, phW, phH, 4);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(phX + 2, phY + 2, phW - 4, phH - 4);
  ctx.fillStyle = bot.phone;
  ctx.fillRect(phX + 4, phY + 4, phW * 0.25, phH * 0.28);

  // Head & coarse facial features
  const headR = Math.min(w * 0.19, h * 0.082);
  const headCy = y + h * 0.105;
  ctx.fillStyle = bot.skin;
  ctx.beginPath();
  ctx.arc(cx + sway, headCy, headR, 0, Math.PI * 2);
  ctx.fill();

  // Hair cap
  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.arc(cx + sway, headCy - headR * 0.18, headR * 1.02, Math.PI, Math.PI * 2);
  ctx.fill();

  // Simple eyes & brow shadow so head cosine grid differs per bot
  ctx.fillStyle = '#111827';
  ctx.fillRect(cx + sway - headR * 0.42, headCy - headR * 0.06, headR * 0.22, headR * 0.15);
  ctx.fillRect(cx + sway + headR * 0.20, headCy - headR * 0.06, headR * 0.22, headR * 0.15);

  if (isEliminated) {
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = 'rgba(15,23,42,0.45)';
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

export class ArenaSimulator {
  constructor(width = 640, height = 480) {
    this.width = width;
    this.height = height;
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.bots = [];
    this.rafId = 0;
    this.running = false;
    this.startTs = performance.now();
    this.baseLat = 24.7136;
    this.baseLng = 46.6753;
    this.stream = null;
    this.getState = () => null;
    this.onBotShoot = () => {};
    this.lastBotFireMs = new Map();
    this.currentHintBoxes = [];
    this.lightFlicker = 0;
  }

  /**
   * Generates bot configs & real visual profiles extracted from rendered pixels.
   */
  buildBots(count = 4, includeTwinClash = false, similarMode = false) {
    const basePool = similarMode ? SIMILAR_OUTFIT_PRESETS : BOT_PRESETS;
    const selected = basePool.slice(0, clamp(count, 1, basePool.length));
    if (includeTwinClash) selected.push(similarMode ? { ...SIMILAR_OUTFIT_PRESETS[0], id: 'bot_twin', name: 'ECHO_CLASH', team: 'bravo' } : TWIN_CONFLICT_PRESET);

    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 256;
    sampleCanvas.height = 192;
    const sctx = sampleCanvas.getContext('2d', { willReadFrequently: true });

    this.bots = selected.map((preset, idx) => {
      // Extract real multi-angle visual profile by drawing the bot on a neutral studio frame
      const samples = [];
      for (let ang = 0; ang < 4; ang++) {
        sctx.fillStyle = ang % 2 === 0 ? '#5c6470' : '#4a525c';
        sctx.fillRect(0, 0, 256, 192);
        const box = { x: 0.34, y: 0.12, w: 0.32 * preset.wScale, h: 0.74 * preset.hScale };
        drawPerson(sctx, box.x * 256, box.y * 192, box.w * 256, box.h * 192, preset, ang * 1.1, false);
        const img = sctx.getImageData(0, 0, 256, 192);
        samples.push(extractObservation(img, box, { includeFace: ang === 0 }));
      }
      const profile = buildProfileFromSamples(samples, Math.round(170 * preset.hScale));
      const angle = (idx / Math.max(1, selected.length)) * Math.PI * 2;
      return {
        ...preset,
        profile,
        laneX: 0.18 + (idx / Math.max(1, selected.length - 1)) * 0.64,
        speed: 0.24 + (idx % 3) * 0.10,
        phase: idx * 1.7,
        depthBase: 0.50 + (idx % 3) * 0.16, // varies distance near/mid/far
        depthAmp: 0.14,
        geoLat: this.baseLat + Math.cos(angle) * 0.00012,
        geoLng: this.baseLng + Math.sin(angle) * 0.00012,
        heading: (idx * 65) % 360,
      };
    });

    return this.bots;
  }

  getStream() {
    if (!this.stream && typeof this.canvas.captureStream === 'function') {
      this.stream = this.canvas.captureStream(30);
    }
    return this.stream;
  }

  start({ getState, onBotShoot }) {
    this.getState = getState || (() => null);
    this.onBotShoot = onBotShoot || (() => {});
    this.running = true;
    this.startTs = performance.now();
    const loop = (ts) => {
      if (!this.running) return;
      this.renderFrame(ts);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  renderFrame(ts) {
    const t = (ts - this.startTs) / 1000;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const snap = this.getState?.();
    const playerById = new Map((snap?.players || []).map((p) => [p.id, p]));

    // Tactical indoor/courtyard background
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#2a333f');
    bg.addColorStop(0.55, '#434c59');
    bg.addColorStop(0.56, '#272c34');
    bg.addColorStop(1, '#1a1e24');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle ceiling lighting strips
    this.lightFlicker = 0.04 * Math.sin(t * 1.1);
    ctx.fillStyle = `rgba(226,232,240,${0.09 + this.lightFlicker})`;
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(w * (0.08 + i * 0.24), h * 0.06, w * 0.14, h * 0.025);
    }

    // Wall concrete panels & tactical cover blocks
    ctx.strokeStyle = 'rgba(15,23,42,0.35)';
    ctx.lineWidth = 2;
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo((w / 6) * i, 0);
      ctx.lineTo((w / 6) * i, h * 0.56);
      ctx.stroke();
    }

    // Floor perspective lines
    ctx.strokeStyle = 'rgba(148,163,184,0.14)';
    ctx.lineWidth = 1.5;
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + i * 38, h * 0.56);
      ctx.lineTo(w * 0.5 + i * 165, h);
      ctx.stroke();
    }

    // Sort bots back-to-front by height (depth)
    const hints = [];
    const drawList = this.bots.map((bot, i) => {
      const pState = playerById.get(bot.id);
      const alive = pState ? pState.alive : true;
      const depth = clamp(bot.depthBase + Math.sin(t * 0.55 + bot.phase) * bot.depthAmp, 0.30, 0.78);
      const boxH = depth * 0.72 * bot.hScale;
      const boxW = boxH * 0.42 * bot.wScale;
      // Gently patrol across the viewport so crosshair can lock on naturally
      const centerX = 0.5 + Math.sin(t * bot.speed + bot.phase * 1.15) * 0.36;
      const bx = clamp(centerX - boxW * 0.5, 0.03, 0.97 - boxW);
      const horizonY = 0.56;
      const footY = horizonY + depth * 0.36;
      const by = clamp(footY - boxH, 0.06, 0.96 - boxH);

      // Update simulated GPS position gently
      bot.geoLat = this.baseLat + (0.00014 - depth * 0.0001);
      bot.geoLng = this.baseLng + (centerX - 0.5) * 0.00018;

      return { bot, bx, by, boxW, boxH, alive, phase: t + i, depth };
    });

    drawList.sort((a, b) => a.depth - b.depth);

    for (const item of drawList) {
      drawPerson(
        ctx,
        item.bx * w,
        item.by * h,
        item.boxW * w,
        item.boxH * h,
        item.bot,
        item.phase,
        !item.alive
      );
      hints.push({
        x: item.bx,
        y: item.by,
        w: item.boxW,
        h: item.boxH,
        score: 0.96,
        simPlayerId: item.bot.id,
      });
    }

    // Subtle "SIM TEST FEED" watermark along wall horizon (clear of top HUD and bottom weapon tabs on narrow phones)
    ctx.fillStyle = 'rgba(245,158,11,0.58)';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SIM TEST FEED', w * 0.5, h * 0.56 - 8);
    ctx.textAlign = 'left';

    this.currentHintBoxes = hints;

    // Occasionally make alive bots fire during active match
    if (snap?.phase === 'playing') {
      const now = Date.now();
      const alivePlayers = snap.players.filter((p) => p.alive);
      for (const bot of this.bots) {
        const bp = playerById.get(bot.id);
        if (!bp?.alive) continue;
        const last = this.lastBotFireMs.get(bot.id) || 0;
        if (now - last > 2400 + Math.random() * 2200) {
          this.lastBotFireMs.set(bot.id, now);
          const targets = alivePlayers.filter((p) => {
            if (p.id === bot.id) return false;
            if (snap.settings.mode === 'teams' && !snap.settings.friendlyFire && p.team === bp.team) return false;
            return true;
          });
          const hitChance = 0.42;
          const chosen = targets.length && Math.random() < hitChance
            ? targets[Math.floor(Math.random() * targets.length)].id
            : null;
          this.onBotShoot({
            shooterId: bot.id,
            weaponId: bot.weapon,
            targetId: chosen,
            distFrac: 0.42 + Math.random() * 0.25,
          });
        }
      }
    }
  }

  getHintBoxes() {
    return this.currentHintBoxes;
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    if (this.stream) {
      for (const tr of this.stream.getTracks()) {
        try { tr.stop(); } catch {}
      }
      this.stream = null;
    }
  }
}
