// CROSSWIRE — Synthesized tactical WebAudio SFX (zero external audio downloads).

class TacticalAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.noiseBuffer = null;
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this._buildNoise();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _buildNoise() {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 0.6;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;
  }

  _tone(freqStart, freqEnd, dur, type = 'triangle', gainVal = 0.14) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _noise(dur, filterFreq, filterType = 'bandpass', gainVal = 0.22, Q = 1.1) {
    if (!this.enabled || !this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = filterType;
    filt.frequency.setValueAtTime(filterFreq, t);
    filt.Q.value = Q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt).connect(g).connect(this.ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  fire(weaponId) {
    this.unlock();
    if (weaponId === 'pistol') {
      this._noise(0.11, 1400, 'bandpass', 0.24, 0.9);
      this._tone(190, 58, 0.09, 'sawtooth', 0.16);
    } else if (weaponId === 'rifle') {
      this._noise(0.075, 2200, 'bandpass', 0.20, 1.3);
      this._tone(240, 75, 0.06, 'square', 0.10);
    } else if (weaponId === 'shotgun') {
      this._noise(0.28, 700, 'lowpass', 0.36, 0.7);
      this._tone(125, 32, 0.24, 'sawtooth', 0.24);
    } else if (weaponId === 'sniper') {
      this._noise(0.36, 1100, 'lowpass', 0.34, 0.6);
      this._tone(320, 40, 0.30, 'sawtooth', 0.22);
      setTimeout(() => this._tone(620, 290, 0.06, 'triangle', 0.05), 260);
    } else if (weaponId === 'emp') {
      this._tone(1280, 190, 0.20, 'sawtooth', 0.16);
      this._noise(0.14, 2800, 'bandpass', 0.18, 2.2);
      setTimeout(() => this._tone(520, 980, 0.09, 'sine', 0.08), 80);
    }
  }

  focusReady() {
    this._tone(1320, 1760, 0.06, 'sine', 0.065);
  }

  jammed() {
    this._noise(0.18, 1600, 'bandpass', 0.20, 2.6);
    this._tone(240, 110, 0.18, 'square', 0.09);
  }

  shellClick() {
    this._tone(680, 520, 0.04, 'triangle', 0.07);
  }

  dryFire() {
    this.unlock();
    this._tone(880, 420, 0.04, 'square', 0.07);
  }

  reload() {
    this.unlock();
    this._tone(420, 610, 0.06, 'square', 0.06);
    setTimeout(() => this._tone(740, 960, 0.07, 'triangle', 0.07), 180);
  }

  hit() {
    this._tone(1680, 980, 0.055, 'triangle', 0.12);
  }

  kill() {
    this._tone(587, 880, 0.09, 'triangle', 0.13);
    setTimeout(() => this._tone(880, 1174, 0.16, 'triangle', 0.14), 85);
  }

  blocked() {
    this._tone(210, 145, 0.10, 'sawtooth', 0.09);
  }

  lockOn() {
    this._tone(1120, 1380, 0.04, 'sine', 0.055);
  }

  damaged() {
    this._noise(0.14, 420, 'lowpass', 0.22, 0.8);
    this._tone(140, 48, 0.14, 'sawtooth', 0.18);
  }

  eliminated() {
    this._tone(260, 92, 0.35, 'sawtooth', 0.18);
    setTimeout(() => this._tone(180, 60, 0.45, 'sawtooth', 0.15), 220);
  }

  countdown(go = false) {
    this.unlock();
    if (go) {
      this._tone(880, 1046, 0.28, 'triangle', 0.16);
    } else {
      this._tone(520, 490, 0.11, 'sine', 0.12);
    }
  }

  scanSnap() {
    this.unlock();
    this._tone(960, 1440, 0.07, 'sine', 0.10);
  }
}

export const audio = new TacticalAudio();
