// CROSSWIRE — Camera, GPS, Compass, WakeLock & Device Speed Benchmark.
// Privacy rule: location runs ONLY during play and everything is cleared on match end.

export async function openRearCamera(videoEl, opts = {}) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Camera API unavailable. On iPhone open this page over HTTPS in Safari.');
  }
  const width = opts.width || 640;
  const height = opts.height || 480;
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: opts.facingMode || 'environment' },
      width: { ideal: width, max: 1280 },
      height: { ideal: height, max: 960 },
      frameRate: { ideal: 30, max: 30 },
    },
  });
  videoEl.srcObject = stream;
  videoEl.setAttribute('playsinline', '');
  videoEl.setAttribute('webkit-playsinline', '');
  videoEl.muted = true;
  await videoEl.play();
  return stream;
}

export function stopMediaStream(stream, videoEl) {
  if (stream) {
    for (const track of stream.getTracks()) {
      try { track.stop(); } catch {}
    }
  }
  if (videoEl) {
    try { videoEl.srcObject = null; } catch {}
  }
}

export class SensorController {
  constructor() {
    this.watchId = null;
    this.location = null;
    this.heading = null;
    this.orientationBound = null;
    this.wakeLock = null;
    this.onUpdate = null;
    this.active = false;
  }

  async requestOrientationPermission() {
    if (
      typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function'
    ) {
      try {
        const res = await DeviceOrientationEvent.requestPermission();
        return res === 'granted';
      } catch {
        return false;
      }
    }
    return true;
  }

  startTracking(onUpdate) {
    this.stopTracking();
    this.active = true;
    this.onUpdate = onUpdate;

    // Compass heading
    this.orientationBound = (ev) => {
      if (!this.active) return;
      let h = null;
      if (typeof ev.webkitCompassHeading === 'number' && Number.isFinite(ev.webkitCompassHeading)) {
        h = ev.webkitCompassHeading;
      } else if (ev.absolute && typeof ev.alpha === 'number') {
        h = (360 - ev.alpha) % 360;
      } else if (typeof ev.alpha === 'number' && this.heading === null) {
        h = (360 - ev.alpha) % 360;
      }
      if (h !== null) {
        this.heading = Number(h.toFixed(1));
        if (this.location) this.location.heading = this.heading;
      }
    };
    window.addEventListener('deviceorientationabsolute', this.orientationBound, true);
    window.addEventListener('deviceorientation', this.orientationBound, true);

    // GPS — strictly only during play
    if (navigator.geolocation) {
      try {
        this.watchId = navigator.geolocation.watchPosition(
          (pos) => {
            if (!this.active) return;
            this.location = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              accuracy: pos.coords.accuracy ?? 99,
              heading: this.heading,
              ts: Date.now(),
            };
            this.onUpdate?.(this.location);
          },
          () => {},
          { enableHighAccuracy: true, maximumAge: 2000, timeout: 6000 }
        );
      } catch {}
    }

    // Wake lock to keep phone screen lit during the match
    if (navigator.wakeLock?.request) {
      navigator.wakeLock.request('screen').then((wl) => {
        if (!this.active) { wl.release().catch(() => {}); return; }
        this.wakeLock = wl;
      }).catch(() => {});
    }
  }

  stopTracking() {
    this.active = false;
    if (this.watchId !== null && navigator.geolocation) {
      try { navigator.geolocation.clearWatch(this.watchId); } catch {}
      this.watchId = null;
    }
    if (this.orientationBound) {
      window.removeEventListener('deviceorientationabsolute', this.orientationBound, true);
      window.removeEventListener('deviceorientation', this.orientationBound, true);
      this.orientationBound = null;
    }
    if (this.wakeLock) {
      try { this.wakeLock.release().catch(() => {}); } catch {}
      this.wakeLock = null;
    }
    // Privacy wipe
    this.location = null;
    this.heading = null;
    this.onUpdate = null;
  }
}

/**
 * Quick ~40ms phone speed benchmark at startup to recommend Balanced vs Low Performance mode.
 */
export function runPerfBenchmark() {
  const cores = navigator.hardwareConcurrency || 4;
  const memGb = navigator.deviceMemory || 4;
  const t0 = performance.now();
  const n = 22000;
  let acc = 0;
  for (let i = 1; i <= n; i++) {
    acc += Math.sqrt(i * 1.37) * 0.91;
  }
  const mathMs = performance.now() - t0;

  // Test small canvas pixel read speed
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const t1 = performance.now();
  if (ctx) {
    ctx.fillStyle = '#335577';
    ctx.fillRect(0, 0, 256, 192);
    const img = ctx.getImageData(0, 0, 256, 192);
    for (let i = 0; i < img.data.length; i += 64) acc += img.data[i];
  }
  const canvasMs = performance.now() - t1;
  void acc;

  let tier = 'balanced';
  if (memGb <= 2 || cores <= 2 || canvasMs > 18 || mathMs > 20) {
    tier = 'low';
  } else if (memGb >= 6 && cores >= 6 && canvasMs < 5 && mathMs < 6) {
    tier = 'high';
  }
  return {
    tier,
    cores,
    memGb,
    mathMs: Number(mathMs.toFixed(1)),
    canvasMs: Number(canvasMs.toFixed(1)),
    suggestLowPerf: tier === 'low',
  };
}
