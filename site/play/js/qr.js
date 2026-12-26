// CROSSWIRE — QR Code generator & scanner.
// Generator uses qrcode-generator@1.4.4 via jsDelivr (with text fallback if offline).
// Scanner uses native BarcodeDetector when available and jsQR@1.4.0 fallback for iOS Safari.

import { sanitizeRoomCode } from './utils.js';

let qrGenLoaded = null;
let jsQrLoaded = null;

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-lib="${src}"]`);
    if (existing) {
      if (existing.dataset.ready === '1') return resolve();
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Script load failed')), { once: true });
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.dataset.lib = src;
    s.onload = () => { s.dataset.ready = '1'; resolve(); };
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(s);
  });
}

export async function renderQrCode(container, text, sizePx = 196) {
  container.innerHTML = '';
  try {
    if (!qrGenLoaded) {
      qrGenLoaded = loadScriptOnce('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js');
    }
    await qrGenLoaded;
    const qr = globalThis.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const img = document.createElement('div');
    img.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
    const svg = img.querySelector('svg');
    if (svg) {
      svg.style.width = `${sizePx}px`;
      svg.style.height = `${sizePx}px`;
      svg.style.display = 'block';
      svg.style.background = '#ffffff';
      svg.style.borderRadius = '8px';
      container.appendChild(svg);
      return true;
    }
  } catch {
    // Graceful offline fallback
  }
  const fallback = document.createElement('div');
  fallback.className = 'qr-offline-box';
  fallback.textContent = 'QR offline — share the team code below';
  container.appendChild(fallback);
  return false;
}

export function extractRoomCodeFromQr(rawText) {
  if (!rawText) return '';
  try {
    const u = new URL(rawText);
    const param = u.searchParams.get('room') || u.searchParams.get('code');
    if (param) return sanitizeRoomCode(param);
  } catch {}
  return sanitizeRoomCode(rawText);
}

/**
 * Starts scanning QR codes from a video element.
 * Returns a stop() function.
 */
export async function startQrScanner(videoEl, onCode) {
  let stopped = false;
  let rafId = 0;
  let lastScan = 0;

  let detector = null;
  if ('BarcodeDetector' in window) {
    try {
      detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    } catch {
      detector = null;
    }
  }

  let useJsQr = !detector;
  if (useJsQr) {
    try {
      if (!jsQrLoaded) {
        jsQrLoaded = loadScriptOnce('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js');
      }
      await jsQrLoaded;
    } catch {
      useJsQr = false;
    }
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const tick = async (ts) => {
    if (stopped) return;
    if (ts - lastScan > 180 && videoEl.readyState >= 2) {
      lastScan = ts;
      try {
        if (detector) {
          const codes = await detector.detect(videoEl);
          if (codes?.length) {
            const code = extractRoomCodeFromQr(codes[0].rawValue);
            if (code.length >= 4) {
              stopped = true;
              onCode(code);
              return;
            }
          }
        } else if (useJsQr && typeof globalThis.jsQR === 'function' && ctx) {
          const w = 360;
          const h = Math.round((videoEl.videoHeight / Math.max(1, videoEl.videoWidth)) * w) || 270;
          canvas.width = w;
          canvas.height = h;
          ctx.drawImage(videoEl, 0, 0, w, h);
          const img = ctx.getImageData(0, 0, w, h);
          const res = globalThis.jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
          if (res?.data) {
            const code = extractRoomCodeFromQr(res.data);
            if (code.length >= 4) {
              stopped = true;
              onCode(code);
              return;
            }
          }
        }
      } catch {}
    }
    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);
  return () => {
    stopped = true;
    cancelAnimationFrame(rafId);
  };
}
