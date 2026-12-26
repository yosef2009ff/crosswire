// CROSSWIRE — Authoritative Host Match Referee.
// Pure state machine used by the real host phone AND the simulated test mode.

import { GAME_CONFIG, WEAPONS } from './config.js';
import { findAllOutfitConflicts } from './matcher.js';
import { clamp, sanitizeName } from './utils.js';
import { computeWeaponHit, getMinServerShotIntervalMs } from './weapons-logic.js';

export function createDefaultSettings() {
  return {
    mode: 'ffa',          // 'ffa' | 'teams'
    maxPlayers: GAME_CONFIG.defaultPlayers,
    friendlyFire: true,   // ON by default per brief
    livesMode: 'respawn', // 'respawn' | 'onelife'
    matchMinutes: GAME_CONFIG.defaultMatchMinutes,
  };
}

export class MatchReferee {
  constructor(roomCode, hostId, hostName) {
    this.roomCode = roomCode;
    this.hostId = hostId;
    this.phase = 'lobby'; // 'lobby' | 'countdown' | 'playing' | 'ended'
    this.settings = createDefaultSettings();
    this.players = new Map();
    this.killFeed = [];
    this.countdownEndMs = 0;
    this.matchEndMs = 0;
    this.winner = null; // { type: 'player'|'team'|'draw', id?, name, team? }
    this.teamScore = { alpha: 0, bravo: 0 };
    this.lastFireByPlayer = new Map();
    this.conflicts = [];
    this.stateSeq = 0;
    this.profileRev = 0;

    this.addOrUpdatePlayer({
      id: hostId,
      name: hostName || 'HOST',
      isHost: true,
      peerId: hostId,
      isBot: false,
    });
  }

  addOrUpdatePlayer({ id, name, peerId = null, isHost = false, isBot = false, team = null, profile = null }) {
    const existing = this.players.get(id);
    if (existing) {
      if (name) existing.name = sanitizeName(name) || existing.name;
      if (peerId) existing.peerId = peerId;
      if (team) existing.team = team;
      if (profile) { existing.profile = profile; this.profileRev += 1; }
      this._recomputeConflicts();
      return existing;
    }
    if (this.players.size >= this.settings.maxPlayers) {
      return null;
    }
    const assignedTeam = team || this._nextBalancedTeam();
    const p = {
      id,
      peerId,
      name: sanitizeName(name) || 'OPERATOR',
      isHost,
      isBot,
      team: assignedTeam,
      profile: profile || null,
      ready: Boolean(profile),
      health: GAME_CONFIG.maxHealth,
      alive: true,
      eliminatedBy: null,
      respawnAtMs: 0,
      jamUntilMs: 0,
      kills: 0,
      deaths: 0,
      shots: 0,
      hits: 0,
      location: null,
      joinedAt: Date.now(),
    };
    this.players.set(id, p);
    this._recomputeConflicts();
    return p;
  }

  removePlayer(id) {
    if (id === this.hostId) return;
    this.players.delete(id);
    this.lastFireByPlayer.delete(id);
    this._recomputeConflicts();
  }

  _nextBalancedTeam() {
    let alpha = 0, bravo = 0;
    for (const p of this.players.values()) {
      if (p.team === 'alpha') alpha++;
      else if (p.team === 'bravo') bravo++;
    }
    return alpha <= bravo ? 'alpha' : 'bravo';
  }

  updateSettings(patch) {
    if (this.phase !== 'lobby') return;
    if (patch.mode === 'ffa' || patch.mode === 'teams') this.settings.mode = patch.mode;
    if (typeof patch.friendlyFire === 'boolean') this.settings.friendlyFire = patch.friendlyFire;
    if (patch.livesMode === 'respawn' || patch.livesMode === 'onelife') this.settings.livesMode = patch.livesMode;
    if (Number.isFinite(patch.maxPlayers)) {
      this.settings.maxPlayers = clamp(Math.round(patch.maxPlayers), 2, GAME_CONFIG.maxPlayers);
    }
    if (Number.isFinite(patch.matchMinutes)) {
      this.settings.matchMinutes = clamp(Math.round(patch.matchMinutes), 1, 15);
    }
  }

  setPlayerTeam(id, team) {
    const p = this.players.get(id);
    if (!p) return;
    if (team === 'alpha' || team === 'bravo') p.team = team;
  }

  setPlayerProfile(id, profile) {
    const p = this.players.get(id);
    if (!p) return false;
    p.profile = profile;
    p.ready = Boolean(profile);
    this.profileRev += 1;
    this._recomputeConflicts();
    return true;
  }

  updateLocation(id, location) {
    const p = this.players.get(id);
    if (!p || !location) return;
    p.location = {
      lat: location.lat,
      lng: location.lng,
      accuracy: location.accuracy ?? 99,
      heading: location.heading ?? null,
      ts: Date.now(),
    };
  }

  _recomputeConflicts() {
    this.conflicts = findAllOutfitConflicts(Array.from(this.players.values()));
  }

  canStartMatch() {
    const count = this.players.size;
    if (count < 2) return { ok: false, reason: 'Need at least 2 players' };
    const missingScan = Array.from(this.players.values()).filter((p) => !p.profile);
    if (missingScan.length > 0) {
      return { ok: false, reason: `Scan pending for ${missingScan.map((p) => p.name).join(', ')}` };
    }
    const rejects = this.conflicts.filter((c) => c.level === 'reject');
    if (rejects.length > 0) {
      return {
        ok: true,
        warning: `Outfit conflict: ${rejects[0].aName} & ${rejects[0].bName} (${rejects[0].detail})`,
      };
    }
    return { ok: true, warning: null };
  }

  startCountdown(now = Date.now()) {
    this.phase = 'countdown';
    this.winner = null;
    this.killFeed = [];
    this.teamScore = { alpha: 0, bravo: 0 };
    this.lastFireByPlayer.clear();
    for (const p of this.players.values()) {
      p.health = GAME_CONFIG.maxHealth;
      p.alive = true;
      p.eliminatedBy = null;
      p.respawnAtMs = 0;
      p.jamUntilMs = 0;
      p.kills = 0;
      p.deaths = 0;
      p.shots = 0;
      p.hits = 0;
    }
    this.countdownEndMs = now + GAME_CONFIG.countdownSec * 1000;
    this.matchEndMs = this.countdownEndMs + this.settings.matchMinutes * 60 * 1000;
  }

  tick(now = Date.now()) {
    let changed = false;
    if (this.phase === 'countdown' && now >= this.countdownEndMs) {
      this.phase = 'playing';
      changed = true;
    }
    if (this.phase === 'playing') {
      // Respawn players whose timer expired
      if (this.settings.livesMode === 'respawn') {
        for (const p of this.players.values()) {
          if (!p.alive && p.respawnAtMs > 0 && now >= p.respawnAtMs) {
            p.alive = true;
            p.health = GAME_CONFIG.maxHealth;
            p.eliminatedBy = null;
            p.respawnAtMs = 0;
            changed = true;
          }
        }
      }
      // Trim old kill feed entries
      const before = this.killFeed.length;
      this.killFeed = this.killFeed.filter((k) => now - k.ts <= GAME_CONFIG.killFeedTtlMs);
      if (this.killFeed.length !== before) changed = true;

      // Time limit
      if (now >= this.matchEndMs) {
        this._finishMatch('time');
        changed = true;
      } else if (this.settings.livesMode === 'onelife') {
        changed = this._checkLastStanding() || changed;
      }
    }
    return changed;
  }

  /**
   * Process an authoritative shot from shooterId.
   * targetId is only non-null when the shooter's pre-shot crosshair lock was confirmed!
   */
  handleShot({ shooterId, weaponId, targetId = null, distFrac = 0.5, focusCharged = false, now = Date.now() }) {
    if (this.phase !== 'playing') {
      return { outcome: 'ignored', reason: 'NOT_PLAYING' };
    }
    const shooter = this.players.get(shooterId);
    if (!shooter || !shooter.alive) {
      return { outcome: 'ignored', reason: 'SHOOTER_DEAD' };
    }
    const weapon = WEAPONS[weaponId] || WEAPONS.pistol;

    // Anti-spam fire-rate check (allows rapid individual rounds inside burst)
    const lastFire = this.lastFireByPlayer.get(shooterId) || 0;
    const minIntervalMs = getMinServerShotIntervalMs(weapon.id);
    if (now - lastFire < minIntervalMs) {
      return { outcome: 'ignored', reason: 'COOLDOWN' };
    }
    this.lastFireByPlayer.set(shooterId, now);
    shooter.shots += 1;

    if (!targetId || targetId === shooterId) {
      return { outcome: 'miss', shooterId, reason: 'NO_TARGET' };
    }
    const target = this.players.get(targetId);
    if (!target) return { outcome: 'miss', shooterId, reason: 'UNKNOWN_TARGET' };
    if (!target.alive) return { outcome: 'miss', shooterId, targetId, reason: 'ALREADY_ELIMINATED' };

    const sameTeam = this.settings.mode === 'teams' && shooter.team === target.team;
    if (sameTeam && !this.settings.friendlyFire) {
      return { outcome: 'blocked_ally', shooterId, targetId, targetName: target.name, reason: 'FRIENDLY_FIRE_OFF' };
    }

    // Authoritative weapon logic: pellet cone, steady focus, EMP jam, falloff
    const hitInfo = computeWeaponHit({ weaponId: weapon.id, distFrac, focusCharged });
    const damage = hitInfo.damage;

    shooter.hits += 1;
    target.health = Math.max(0, target.health - damage);
    if (hitInfo.jamMs > 0) {
      target.jamUntilMs = Math.max(target.jamUntilMs || 0, now + hitInfo.jamMs);
    }

    let eliminated = false;
    if (target.health <= 0) {
      eliminated = true;
      target.alive = false;
      target.deaths += 1;
      target.eliminatedBy = shooter.name;
      target.jamUntilMs = 0;
      if (this.settings.livesMode === 'respawn') {
        target.respawnAtMs = now + GAME_CONFIG.respawnDelaySec * 1000;
      }
      if (!sameTeam) {
        shooter.kills += 1;
        if (this.settings.mode === 'teams') {
          this.teamScore[shooter.team] = (this.teamScore[shooter.team] || 0) + 1;
        }
      }
      this.killFeed.unshift({
        id: `${now}-${Math.random().toString(36).slice(2, 5)}`,
        killer: shooter.name,
        killerTeam: shooter.team,
        victim: target.name,
        victimTeam: target.team,
        weapon: hitInfo.crit && weapon.id === 'sniper' ? `${weapon.short}*` : weapon.short,
        friendly: sameTeam,
        ts: now,
      });
      this.killFeed = this.killFeed.slice(0, GAME_CONFIG.killFeedLimit);

      if (this.settings.livesMode === 'onelife') {
        this._checkLastStanding();
      }
    }

    return {
      outcome: eliminated ? 'kill' : 'hit',
      shooterId,
      shooterName: shooter.name,
      targetId,
      targetName: target.name,
      damage,
      targetHealth: target.health,
      friendly: sameTeam,
      weaponId: weapon.id,
      eliminated,
      crit: hitInfo.crit,
      pelletsHit: hitInfo.pelletsHit,
      pelletsTotal: hitInfo.pelletsTotal,
      jamMs: hitInfo.jamMs,
      hitNote: hitInfo.note,
    };
  }

  _checkLastStanding() {
    const alive = Array.from(this.players.values()).filter((p) => p.alive);
    if (this.settings.mode === 'teams') {
      const aliveTeams = new Set(alive.map((p) => p.team));
      if (aliveTeams.size <= 1) {
        const winTeam = aliveTeams.size === 1 ? Array.from(aliveTeams)[0] : null;
        this._finishMatch('onelife', winTeam);
        return true;
      }
    } else if (alive.length <= 1) {
      this._finishMatch('onelife', alive[0]?.id || null);
      return true;
    }
    return false;
  }

  _finishMatch(reason, forcedWinner = null) {
    this.phase = 'ended';
    const board = this.getLeaderboard();
    if (this.settings.mode === 'teams') {
      let winTeam = forcedWinner;
      if (!winTeam) {
        if (this.teamScore.alpha > this.teamScore.bravo) winTeam = 'alpha';
        else if (this.teamScore.bravo > this.teamScore.alpha) winTeam = 'bravo';
      }
      this.winner = winTeam
        ? { type: 'team', team: winTeam, name: `TEAM ${GAME_CONFIG.teamColors[winTeam].name}`, reason }
        : { type: 'draw', name: 'DRAW', reason };
    } else {
      const top = forcedWinner ? board.find((b) => b.id === forcedWinner) : board[0];
      if (!forcedWinner && board.length >= 2 && board[0].kills === board[1].kills && board[0].deaths === board[1].deaths) {
        this.winner = { type: 'draw', name: 'DRAW', reason };
      } else if (top) {
        this.winner = { type: 'player', id: top.id, name: top.name, reason };
      } else {
        this.winner = { type: 'draw', name: 'MATCH OVER', reason };
      }
    }
  }

  forceEnd() {
    if (this.phase === 'ended') return;
    this._finishMatch('host');
  }

  resetToLobby() {
    this.phase = 'lobby';
    this.winner = null;
    this.killFeed = [];
    this.teamScore = { alpha: 0, bravo: 0 };
    for (const p of this.players.values()) {
      p.health = GAME_CONFIG.maxHealth;
      p.alive = true;
      p.eliminatedBy = null;
      p.respawnAtMs = 0;
      p.jamUntilMs = 0;
      p.kills = 0;
      p.deaths = 0;
      p.shots = 0;
      p.hits = 0;
    }
  }

  getLeaderboard() {
    return Array.from(this.players.values())
      .map((p) => ({
        id: p.id,
        name: p.name,
        team: p.team,
        kills: p.kills,
        deaths: p.deaths,
        shots: p.shots,
        hits: p.hits,
        accuracy: p.shots > 0 ? Math.round((p.hits / p.shots) * 100) : 0,
      }))
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.accuracy - a.accuracy);
  }

  snapshot({ includeProfiles = true } = {}) {
    this.stateSeq += 1;
    const now = Date.now();
    return {
      seq: this.stateSeq,
      profileRev: this.profileRev,
      hasProfiles: includeProfiles,
      now,
      roomCode: this.roomCode,
      phase: this.phase,
      settings: { ...this.settings },
      countdownLeftSec: Math.max(0, (this.countdownEndMs - now) / 1000),
      timeLeftSec: Math.max(0, (this.matchEndMs - now) / 1000),
      teamScore: { ...this.teamScore },
      killFeed: [...this.killFeed],
      ...(includeProfiles ? { conflicts: [...this.conflicts] } : {}),
      winner: this.winner ? { ...this.winner } : null,
      players: Array.from(this.players.values()).map((p) => {
        const base = {
          id: p.id,
          name: p.name,
          isHost: p.isHost,
          isBot: p.isBot,
          team: p.team,
          ready: p.ready,
          health: p.health,
          alive: p.alive,
          eliminatedBy: p.eliminatedBy,
          respawnLeftSec: p.respawnAtMs > 0 ? Math.max(0, (p.respawnAtMs - now) / 1000) : 0,
          jamLeftSec: p.jamUntilMs > now ? (p.jamUntilMs - now) / 1000 : 0,
          kills: p.kills,
          deaths: p.deaths,
          shots: p.shots,
          hits: p.hits,
          location: p.location,
        };
        if (includeProfiles) base.profile = p.profile;
        return base;
      }),
    };
  }

  wipeAllData() {
    for (const p of this.players.values()) {
      p.profile = null;
      p.location = null;
    }
    this.players.clear();
    this.killFeed = [];
    this.conflicts = [];
    this.lastFireByPlayer.clear();
    this.winner = null;
  }
}
