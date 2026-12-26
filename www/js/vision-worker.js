// CROSSWIRE — Off-main-thread Vision Worker.
// Runs MediaPipe ObjectDetector (EfficientDet-Lite0) on downscaled frames
// and extracts compact visual observations inside the worker thread.

import { VISION_CONFIG } from './config.js';
import { extractObservation } from './vision-math.js';

let detector = null;
let detectorMode = 'loading'; // 'mediapipe-gpu' | 'mediapipe-cpu' | 'fallback'
let offCanvas = null;
let offCtx = null;
let lastVideoTs = 0;

function ensureCanvas(w, h) {
  if (!offCanvas && typeof OffscreenCanvas !== 'undefined') {
    offCanvas = new OffscreenCanvas(w, h);
    offCtx = offCanvas.getContext('2d', { willReadFrequently: true });
  } else if (offCanvas && (offCanvas.width !== w || offCanvas.height !== h)) {
    offCanvas.width = w;
    offCanvas.height = h;
  }
  return offCtx;
}

async function initDetector(preferHigh) {
  try {
    const mp = await import(VISION_CONFIG.mediapipeEsm);
    const { FilesetResolver, ObjectDetector } = mp;
    const vision = await FilesetResolver.forVisionTasks(VISION_CONFIG.mediapipeWasm);
    const modelAssetPath = preferHigh ? VISION_CONFIG.modelFloat16 : VISION_CONFIG.modelInt8;

    try {
      detector = await ObjectDetector.createFromOptions(vision, {
        baseOptions: { modelAssetPath, delegate: 'GPU' },
        scoreThreshold: VISION_CONFIG.personScoreThreshold,
        maxResults: VISION_CONFIG.maxDetections,
        categoryAllowlist: ['person'],
        runningMode: 'VIDEO',
      });
      detectorMode = 'mediapipe-gpu';
    } catch {
      detector = await ObjectDetector.createFromOptions(vision, {
        baseOptions: { modelAssetPath: VISION_CONFIG.modelInt8, delegate: 'CPU' },
        scoreThreshold: VISION_CONFIG.personScoreThreshold,
        maxResults: VISION_CONFIG.maxDetections,
        categoryAllowlist: ['person'],
        runningMode: 'VIDEO',
      });
      detectorMode = 'mediapipe-cpu';
    }

    self.postMessage({ type: 'ready', mode: detectorMode });
  } catch (err) {
    detector = null;
    detectorMode = 'fallback';
    self.postMessage({
      type: 'ready',
      mode: 'fallback',
      warning: String(err?.message || err || 'Could not load MediaPipe person detector'),
    });
  }
}

self.onmessage = async (ev) => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === 'init') {
    if (msg.simMode) {
      detector = null;
      detectorMode = 'sim';
      self.postMessage({ type: 'ready', mode: 'sim' });
      return;
    }
    await initDetector(Boolean(msg.preferHigh));
    return;
  }

  if (msg.type === 'frame') {
    const t0 = performance.now();
    const { bitmap, width, height, includeFace, hintBoxes } = msg;

    try {
      let imageData = null;
      const ctx = ensureCanvas(width, height);
      if (ctx && bitmap) {
        ctx.drawImage(bitmap, 0, 0, width, height);
      }

      const rawDetections = [];

      if (Array.isArray(hintBoxes)) {
        // Test mode supplies ground-truth moving person rectangles on the procedural video,
        // while still extracting REAL color/shape/phone/face histograms from the canvas pixels!
        for (const hb of hintBoxes) {
          rawDetections.push({
            x: hb.x,
            y: hb.y,
            w: hb.w,
            h: hb.h,
            score: hb.score ?? 0.96,
            simPlayerId: hb.simPlayerId || null,
          });
        }
      } else if (detector && (offCanvas || bitmap)) {
        let ts = Math.round(performance.now());
        if (ts <= lastVideoTs) ts = lastVideoTs + 1;
        lastVideoTs = ts;

        const source = offCanvas || bitmap;
        const res = detector.detectForVideo(source, ts);
        const dets = res?.detections || [];
        for (const d of dets) {
          const cat = d.categories?.[0];
          const bb = d.boundingBox;
          if (!bb) continue;
          const x = Math.max(0, Math.min(1, bb.originX / width));
          const y = Math.max(0, Math.min(1, bb.originY / height));
          const w = Math.max(0.03, Math.min(1 - x, bb.width / width));
          const h = Math.max(0.08, Math.min(1 - y, bb.height / height));
          rawDetections.push({
            x,
            y,
            w,
            h,
            score: cat?.score ?? 0.5,
          });
        }
      }

      // Latency win: only perform GPU->CPU getImageData() readback when at least 1 person is detected!
      if (rawDetections.length > 0 && ctx) {
        imageData = ctx.getImageData(0, 0, width, height);
      }

      const detections = rawDetections.map((det) => ({
        ...det,
        obs: imageData
          ? extractObservation(imageData, det, { includeFace: Boolean(includeFace) })
          : null,
      }));

      const inferenceMs = Math.round(performance.now() - t0);
      self.postMessage({
        type: 'result',
        detections,
        inferenceMs,
        mode: detectorMode,
        reqId: msg.reqId,
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        error: String(err?.message || err),
        reqId: msg.reqId,
      });
    } finally {
      if (bitmap && typeof bitmap.close === 'function') bitmap.close();
    }
  }
};
