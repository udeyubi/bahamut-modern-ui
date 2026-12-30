(() => {
  'use strict';

  const CORE = globalThis.BahaAmbientEffectCore;
  const RENDERER_FACTORY = globalThis.BahaAmbientRendererFactory;
  if (!CORE || !RENDERER_FACTORY) return;

  const CANVAS_ID = 'bb-ambient-canvas';
  const BOOT_CANVAS_ID = 'bb-ambient-boot';
  const MAX_DT_SEC = 0.05;

  function getTargetDprCap() {
    return settings.quality === 'standard' ? 1 : 1.5;
  }

  function getTargetFrameMs() {
    // High: smooth 60 FPS; Standard: battery-friendly 45 FPS
    return settings.quality === 'standard' ? 1000 / 45 : 1000 / 60;
  }

  let settings = { ...CORE.DEFAULT_SETTINGS };
  let canvas = null;
  let bootCanvas = null;
  let mainCtx = null;
  let mainRenderer = null;
  let worker = null;
  let workerBlobUrl = '';
  let useWorker = false;
  let workerReady = false;

  let viewW = 0;
  let viewH = 0;
  let dpr = 1;
  let rafId = 0;
  let lastFrameMs = 0;
  let lastDrawMs = 0;
  let isDarkTheme = false;

  // Piecewise-linear deterministic clock owned synchronously on main thread
  // so `pagehide` persists exact `simTime` without any async worker round-trip.
  let simSeed = 0;
  let baseSimTime = 0;
  let clockStartMs = 0;
  let clockRunning = false;
  let simInitialized = false;

  let resizeTimer = null;
  let bodyObserver = null;

  function detectDarkTheme() {
    // Bahamut only sets html[data-theme="dark"] in dark mode and omits it in light mode.
    return document.documentElement?.getAttribute('data-theme') === 'dark';
  }

  function getCurrentSimTime(nowMs = Date.now()) {
    if (!clockRunning || !clockStartMs) return baseSimTime;
    const elapsedSec = Math.max(0, (nowMs - clockStartMs) / 1000);
    return baseSimTime + elapsedSec * (settings.speed / 100);
  }

  function checkpointClock(runningNext, nowMs = Date.now()) {
    baseSimTime = getCurrentSimTime(nowMs);
    clockStartMs = nowMs;
    clockRunning = Boolean(runningNext);
  }

  // ---------- Settings Cache & Playback State Continuity ----------

  function readCachedSettings() {
    try {
      const raw = localStorage.getItem(CORE.SETTINGS_CACHE_KEY);
      if (!raw) return null;
      return CORE.normalizeSettings(JSON.parse(raw));
    } catch (_) {
      return null;
    }
  }

  function writeCachedSettings(norm) {
    try {
      localStorage.setItem(CORE.SETTINGS_CACHE_KEY, JSON.stringify(norm));
    } catch (_) {}
  }

  function parsePlaybackState(raw) {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      const seed = Number(parsed.seed) >>> 0;
      const st = Number(parsed.simTime);
      const savedAt = Number(parsed.savedAt);
      if (!seed || !Number.isFinite(st) || st < 0 || !Number.isFinite(savedAt) || savedAt <= 0) {
        return null;
      }
      return { seed, simTime: st, savedAt };
    } catch (_) {
      return null;
    }
  }

  function readPlaybackState() {
    try {
      const sess = parsePlaybackState(sessionStorage.getItem(CORE.PLAYBACK_STATE_KEY));
      if (sess) return sess;
    } catch (_) {}

    try {
      const hint = parsePlaybackState(localStorage.getItem(CORE.PLAYBACK_HINT_KEY));
      const now = Date.now();
      if (hint && now >= hint.savedAt && now - hint.savedAt <= CORE.PLAYBACK_HINT_TTL_MS) {
        try {
          sessionStorage.setItem(CORE.PLAYBACK_STATE_KEY, JSON.stringify(hint));
        } catch (_) {}
        return hint;
      }
    } catch (_) {}

    return null;
  }

  function savePlaybackState() {
    if (!simInitialized || !simSeed) return;
    const now = Date.now();
    const cur = getCurrentSimTime(now);
    const payload = JSON.stringify({
      seed: simSeed,
      simTime: Number(cur.toFixed(4)),
      savedAt: now
    });
    try {
      sessionStorage.setItem(CORE.PLAYBACK_STATE_KEY, payload);
    } catch (_) {}
    try {
      localStorage.setItem(CORE.PLAYBACK_HINT_KEY, payload);
    } catch (_) {}
  }

  function ensureSimulationClock() {
    if (simInitialized && simSeed) return;
    const now = Date.now();
    const restored = readPlaybackState();
    if (restored) {
      const gapSec = Math.max(0, (now - restored.savedAt) / 1000);
      simSeed = restored.seed;
      baseSimTime = restored.simTime + gapSec * (settings.speed / 100);
    } else {
      simSeed = (((now ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 1);
      baseSimTime = 0;
    }
    clockStartMs = now;
    clockRunning = !document.hidden;
    simInitialized = true;
    savePlaybackState();
  }

  // ---------- Frame-0 Synchronous Boot Placeholder (Zero-Gap First Paint) ----------

  function removeBootCanvas() {
    if (bootCanvas) {
      bootCanvas.remove();
      bootCanvas = null;
    } else {
      document.getElementById(BOOT_CANVAS_ID)?.remove();
    }
  }

  function paintInstantBootCanvas() {
    if (!document.body || workerReady) return;
    if (!bootCanvas) {
      bootCanvas = document.getElementById(BOOT_CANVAS_ID);
      if (!bootCanvas) {
        bootCanvas = document.createElement('canvas');
        bootCanvas.id = BOOT_CANVAS_ID;
        bootCanvas.setAttribute('aria-hidden', 'true');
        bootCanvas.style.cssText =
          'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;contain:strict;display:block;transform:translateZ(0);';
        document.body.appendChild(bootCanvas);
      }
    }
    bootCanvas.style.zIndex = settings.layer === 'back' ? '-1' : '85';
    if (settings.layer === 'back') {
      const bgStage = document.getElementById('bb-bg-stage');
      if (bgStage && (bootCanvas.compareDocumentPosition(bgStage) & Node.DOCUMENT_POSITION_FOLLOWING)) {
        bgStage.insertAdjacentElement('afterend', bootCanvas);
      }
    }

    const bw = Math.round(viewW * dpr);
    const bh = Math.round(viewH * dpr);
    if (bootCanvas.width !== bw || bootCanvas.height !== bh) {
      bootCanvas.width = bw;
      bootCanvas.height = bh;
    }
    const bctx = bootCanvas.getContext('2d', { alpha: true });
    if (!bctx) return;
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Draw 1 single synchronous frame at current simTime so particles are ALREADY visible on first-paint!
    const bootRenderer = RENDERER_FACTORY(
      (w, h) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        return c;
      },
      { miniPreview: false }
    );
    bootRenderer.configure({
      viewW,
      viewH,
      isDark: isDarkTheme,
      quality: settings.quality,
      seed: simSeed,
      effect: settings.effect,
      density: settings.density
    });
    bootRenderer.render(bctx, getCurrentSimTime(), 0, settings.speed / 100, settings.opacity);
    bootCanvas.dataset.rendered = '1';
  }

  // ---------- OffscreenCanvas Worker Bootstrap (Zero Main-Thread Stutter) ----------

  function buildWorkerSource() {
    return `'use strict';
const createAmbientRenderer = ${RENDERER_FACTORY.toString()};
let targetFrameMs = 1000 / 60;
let offCanvas = null;
let ctx = null;
let renderer = null;
let running = false;
let rafId = 0;
let lastDrawMs = 0;
let baseSimTime = 0;
let clockStartMs = 0;
let speedMul = 1;
let opacityPct = 75;
let notifiedFirstFrame = false;

function currentSimTime() {
  const now = Date.now();
  return baseSimTime + Math.max(0, (now - clockStartMs) / 1000) * speedMul;
}

function drawOnce(nowMs) {
  if (!ctx || !renderer) return;
  const simT = currentSimTime();
  const dt = lastDrawMs ? Math.min(0.05, Math.max(0.001, (nowMs - lastDrawMs) / 1000)) : 0.016;
  lastDrawMs = nowMs;
  renderer.render(ctx, simT, dt, speedMul, opacityPct);
  if (!notifiedFirstFrame) {
    notifiedFirstFrame = true;
    self.postMessage({ type: 'ready' });
  }
}

function tick(nowMs) {
  rafId = 0;
  if (!running) return;
  if (!lastDrawMs || nowMs - lastDrawMs >= targetFrameMs - 1.2) {
    drawOnce(nowMs);
  }
  rafId = requestAnimationFrame(tick);
}

function startLoop() {
  if (!running || rafId) return;
  lastDrawMs = 0;
  drawOnce(performance.now());
  rafId = requestAnimationFrame(tick);
}

function stopLoop() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  lastDrawMs = 0;
}

self.onmessage = (e) => {
  const msg = e.data || {};
  if (msg.type === 'init') {
    offCanvas = msg.canvas;
    ctx = offCanvas.getContext('2d', { alpha: true });
    renderer = createAmbientRenderer((w, h) => new OffscreenCanvas(w, h), { miniPreview: false });
  }
  if (msg.type === 'init' || msg.type === 'sync') {
    if (offCanvas && ctx && msg.viewW && msg.viewH && msg.dpr) {
      const bw = Math.round(msg.viewW * msg.dpr);
      const bh = Math.round(msg.viewH * msg.dpr);
      if (offCanvas.width !== bw || offCanvas.height !== bh) {
        offCanvas.width = bw;
        offCanvas.height = bh;
      }
      ctx.setTransform(msg.dpr, 0, 0, msg.dpr, 0, 0);
    }
    targetFrameMs = Number(msg.targetFrameMs) || (1000 / 60);
    baseSimTime = Number(msg.baseSimTime) || 0;
    clockStartMs = Number(msg.clockStartMs) || Date.now();
    speedMul = (Number(msg.speed) || 100) / 100;
    opacityPct = Number(msg.opacity) || 75;
    if (renderer) {
      renderer.configure({
        viewW: msg.viewW,
        viewH: msg.viewH,
        isDark: Boolean(msg.isDark),
        quality: msg.quality || 'high',
        seed: msg.seed,
        effect: msg.effect,
        density: msg.density
      });
    }
    running = Boolean(msg.running);
    if (running) {
      if (rafId) drawOnce(performance.now());
      else startLoop();
    } else {
      stopLoop();
    }
  } else if (msg.type === 'pause') {
    running = false;
    stopLoop();
  }
};
`;
  }

  function supportsOffscreenWorker() {
    return (
      typeof Worker === 'function' &&
      typeof OffscreenCanvas === 'function' &&
      typeof HTMLCanvasElement !== 'undefined' &&
      typeof HTMLCanvasElement.prototype.transferControlToOffscreen === 'function'
    );
  }

  function postWorkerState(type) {
    if (!worker) return;
    worker.postMessage({
      type,
      viewW,
      viewH,
      dpr,
      targetFrameMs: getTargetFrameMs(),
      isDark: isDarkTheme,
      quality: settings.quality,
      seed: simSeed,
      effect: settings.effect,
      density: settings.density,
      speed: settings.speed,
      opacity: settings.opacity,
      baseSimTime,
      clockStartMs,
      running: settings.enabled && !document.hidden
    });
  }

  function terminateWorker() {
    if (worker) {
      try { worker.terminate(); } catch (_) {}
      worker = null;
    }
    if (workerBlobUrl) {
      try { URL.revokeObjectURL(workerBlobUrl); } catch (_) {}
      workerBlobUrl = '';
    }
    useWorker = false;
    workerReady = false;
  }

  // ---------- Main-Thread 60 FPS Fallback ----------

  function renderMainFrame(nowMs) {
    rafId = 0;
    if (!settings.enabled || !mainCtx || !mainRenderer || document.hidden || useWorker) return;

    if (!lastDrawMs || nowMs - lastDrawMs >= getTargetFrameMs() - 1.2) {
      const dt = lastFrameMs ? Math.min(MAX_DT_SEC, Math.max(0.001, (nowMs - lastFrameMs) / 1000)) : 0.016;
      lastFrameMs = nowMs;
      lastDrawMs = nowMs;
      mainRenderer.render(mainCtx, getCurrentSimTime(), dt, settings.speed / 100, settings.opacity);
      if (canvas) canvas.dataset.rendered = '1';
    }
    rafId = requestAnimationFrame(renderMainFrame);
  }

  function startMainLoop() {
    if (rafId || !settings.enabled || document.hidden || useWorker || !mainCtx || !mainRenderer) return;
    lastFrameMs = 0;
    lastDrawMs = 0;
    mainRenderer.render(mainCtx, getCurrentSimTime(), 0, settings.speed / 100, settings.opacity);
    if (canvas) canvas.dataset.rendered = '1';
    rafId = requestAnimationFrame(renderMainFrame);
  }

  function stopMainLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastFrameMs = 0;
    lastDrawMs = 0;
  }

  // ---------- Canvas Lifecycle ----------

  function applyCanvasLayerStyle() {
    if (!canvas) return;
    // 'front': above content cards/lists, below #BH-menu-path (90), floating pill (95), .main-nav (100), modals (900+)
    // 'back': z-index: -1 appended at end of body -> paints above #bb-bg-stage (prepended z-index: -1) and behind cards
    canvas.style.zIndex = settings.layer === 'back' ? '-1' : '85';
    canvas.dataset.effect = settings.effect;
    canvas.dataset.quality = settings.quality;
    canvas.dataset.layer = settings.layer;
    canvas.dataset.renderer = useWorker ? 'worker' : 'main';
    if (simSeed) canvas.dataset.seed = String(simSeed);
    if (settings.layer === 'back') {
      const bgStage = document.getElementById('bb-bg-stage');
      if (bgStage && (canvas.compareDocumentPosition(bgStage) & Node.DOCUMENT_POSITION_FOLLOWING)) {
        bgStage.insertAdjacentElement('afterend', canvas);
      }
    }
  }

  function measureViewport() {
    viewW = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1280);
    viewH = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 720);
    dpr = Math.min(getTargetDprCap(), window.devicePixelRatio || 1);
  }

  function syncCanvasSizeAndRenderer() {
    if (!canvas) return;
    measureViewport();
    if (useWorker && worker) {
      if (!workerReady && bootCanvas) {
        paintInstantBootCanvas();
      }
      postWorkerState('sync');
      return;
    }
    if (!mainCtx || !mainRenderer) return;
    const bw = Math.round(viewW * dpr);
    const bh = Math.round(viewH * dpr);
    const resized = canvas.width !== bw || canvas.height !== bh;
    if (resized) {
      canvas.width = bw;
      canvas.height = bh;
    }
    mainCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    mainRenderer.configure({
      viewW,
      viewH,
      isDark: isDarkTheme,
      quality: settings.quality,
      seed: simSeed,
      effect: settings.effect,
      density: settings.density
    });
    // Immediately redraw after resize wipe so canvas never flashes blank!
    if (resized) {
      mainRenderer.render(mainCtx, getCurrentSimTime(), 0, settings.speed / 100, settings.opacity);
    }
  }

  function disconnectBodyObserver() {
    if (bodyObserver) {
      bodyObserver.disconnect();
      bodyObserver = null;
    }
  }

  function waitForBodyAndApply() {
    if (document.body) {
      applySettings(settings);
      return;
    }
    if (bodyObserver) return;
    bodyObserver = new MutationObserver(() => {
      if (document.body) {
        disconnectBodyObserver();
        if (settings.enabled) applySettings(settings);
      }
    });
    if (document.documentElement) {
      bodyObserver.observe(document.documentElement, { childList: true });
    }
    document.addEventListener(
      'DOMContentLoaded',
      () => {
        disconnectBodyObserver();
        if (settings.enabled) applySettings(settings);
      },
      { once: true }
    );
  }

  function initFallbackOnFreshCanvas() {
    terminateWorker();
    removeBootCanvas();
    if (canvas) {
      const replacement = document.createElement('canvas');
      replacement.id = CANVAS_ID;
      replacement.setAttribute('aria-hidden', 'true');
      replacement.style.cssText =
        'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;contain:strict;display:block;transform:translateZ(0);will-change:transform;';
      canvas.replaceWith(replacement);
      canvas = replacement;
    }
    if (!canvas) return false;
    mainCtx = canvas.getContext('2d', { alpha: true });
    mainRenderer = RENDERER_FACTORY(
      (w, h) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        return c;
      },
      { miniPreview: false }
    );
    applyCanvasLayerStyle();
    syncCanvasSizeAndRenderer();
    startMainLoop();
    return Boolean(mainCtx);
  }

  function mountCanvas() {
    if (!document.body) return false;
    if (!canvas) {
      canvas = document.getElementById(CANVAS_ID);
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.id = CANVAS_ID;
        canvas.setAttribute('aria-hidden', 'true');
        canvas.style.cssText =
          'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;contain:strict;display:block;transform:translateZ(0);will-change:transform;';
        document.body.appendChild(canvas);
      }

      measureViewport();
      if (supportsOffscreenWorker()) {
        try {
          // 1. Paint instant Frame-0 placeholder synchronously BEFORE first-paint (0ms blank gap!)
          paintInstantBootCanvas();
          // Hide worker canvas until its first GPU frame commits, then swap cleanly in 1 rAF
          canvas.style.opacity = '0';

          const blob = new Blob([buildWorkerSource()], { type: 'application/javascript' });
          workerBlobUrl = URL.createObjectURL(blob);
          worker = new Worker(workerBlobUrl);
          worker.onmessage = (e) => {
            if (e.data?.type === 'ready' && canvas) {
              workerReady = true;
              canvas.dataset.rendered = '1';
              canvas.style.opacity = '1';
              // Wait 1 compositor frame so Worker's committed frame is on screen before removing boot canvas
              requestAnimationFrame(() => {
                removeBootCanvas();
              });
            }
          };
          worker.onerror = () => {
            initFallbackOnFreshCanvas();
          };
          const offscreen = canvas.transferControlToOffscreen();
          useWorker = true;
          workerReady = false;
          worker.postMessage(
            {
              type: 'init',
              canvas: offscreen,
              viewW,
              viewH,
              dpr,
              targetFrameMs: getTargetFrameMs(),
              isDark: isDarkTheme,
              quality: settings.quality,
              seed: simSeed,
              effect: settings.effect,
              density: settings.density,
              speed: settings.speed,
              opacity: settings.opacity,
              baseSimTime,
              clockStartMs,
              running: settings.enabled && !document.hidden
            },
            [offscreen]
          );
          applyCanvasLayerStyle();
          return true;
        } catch (_) {
          terminateWorker();
          removeBootCanvas();
          if (canvas) canvas.style.opacity = '1';
        }
      }

      mainCtx = canvas.getContext('2d', { alpha: true });
      mainRenderer = RENDERER_FACTORY(
        (w, h) => {
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          return c;
        },
        { miniPreview: false }
      );
    }

    applyCanvasLayerStyle();
    syncCanvasSizeAndRenderer();
    return Boolean(useWorker || mainCtx);
  }

  function unmountCanvas() {
    disconnectBodyObserver();
    stopMainLoop();
    terminateWorker();
    removeBootCanvas();
    mainCtx = null;
    mainRenderer = null;
    if (canvas) {
      canvas.remove();
      canvas = null;
    }
    viewW = 0;
    viewH = 0;
  }

  function applySettings(nextRaw, { writeCache = false } = {}) {
    const prevSpeed = settings.speed;
    const next = CORE.normalizeSettings(nextRaw);
    if (simInitialized && prevSpeed !== next.speed) {
      checkpointClock(clockRunning);
    }
    settings = next;
    if (writeCache) {
      writeCachedSettings(settings);
    }

    if (!settings.enabled) {
      checkpointClock(false);
      unmountCanvas();
      return;
    }

    if (!document.body) {
      waitForBodyAndApply();
      return;
    }

    isDarkTheme = detectDarkTheme();
    ensureSimulationClock();
    checkpointClock(!document.hidden);

    const alreadyMounted = Boolean(canvas);
    if (!mountCanvas()) return;

    if (alreadyMounted) {
      applyCanvasLayerStyle();
      syncCanvasSizeAndRenderer();
      if (!useWorker) {
        if (rafId) {
          mainRenderer.render(mainCtx, getCurrentSimTime(), 0, settings.speed / 100, settings.opacity);
        } else {
          startMainLoop();
        }
      }
    } else if (!useWorker) {
      startMainLoop();
    }
  }

  // ---------- Event Listeners & Storage Sync ----------

  window.addEventListener(
    'resize',
    () => {
      if (!settings.enabled || !canvas) return;
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resizeTimer = null;
        syncCanvasSizeAndRenderer();
      }, 120);
    },
    { passive: true }
  );

  window.addEventListener('pagehide', () => {
    if (settings.enabled) savePlaybackState();
  });

  document.addEventListener('visibilitychange', () => {
    if (!settings.enabled) return;
    if (document.hidden) {
      checkpointClock(false);
      savePlaybackState();
      if (useWorker && worker) worker.postMessage({ type: 'pause' });
      else stopMainLoop();
    } else {
      checkpointClock(true);
      if (useWorker && worker) postWorkerState('sync');
      else startMainLoop();
    }
  });

  const themeObserver = new MutationObserver(() => {
    const nextDark = detectDarkTheme();
    if (nextDark !== isDarkTheme) {
      isDarkTheme = nextDark;
      if (settings.enabled && canvas) {
        syncCanvasSizeAndRenderer();
      }
    }
  });
  if (document.documentElement) {
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    });
  }

  // Synchronous fast-start from localStorage cache at document_start
  const cached = readCachedSettings();
  if (cached?.enabled) {
    applySettings(cached, { writeCache: false });
  }

  if (typeof chrome !== 'undefined' && chrome.storage?.sync) {
    chrome.storage.sync.get({ [CORE.SETTINGS_KEY]: CORE.DEFAULT_SETTINGS }, (res) => {
      if (chrome.runtime?.lastError) return;
      applySettings(res?.[CORE.SETTINGS_KEY], { writeCache: true });
    });

    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'sync' && changes[CORE.SETTINGS_KEY]) {
        applySettings(changes[CORE.SETTINGS_KEY].newValue, { writeCache: true });
      }
    });
  }
})();
