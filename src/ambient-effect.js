(() => {
  'use strict';

  const CORE = globalThis.BahaAmbientEffectCore;
  if (!CORE) return;

  const CANVAS_ID = 'bb-ambient-canvas';
  const MAX_DPR = 2;
  const MAX_DT_SEC = 0.05;
  const BASE_VIEWPORT_AREA = 1440 * 900;

  let settings = { ...CORE.DEFAULT_SETTINGS };
  let canvas = null;
  let ctx = null;
  let viewW = 0;
  let viewH = 0;
  let dpr = 1;
  let rafId = 0;
  let lastFrameMs = 0;
  let isDarkTheme = false;

  // Deterministic continuous simulation clock & seed
  let simSeed = 0;
  let simTime = 0;
  let simInitialized = false;

  let particles = [];
  let splashes = [];
  let activeEffectType = '';
  let spriteCache = null;
  let spriteCacheTheme = null;
  let resizeTimer = null;
  let bodyObserver = null;

  function detectDarkTheme() {
    // Bahamut only sets html[data-theme="dark"] in dark mode and omits the attribute in light mode
    // regardless of OS prefers-color-scheme, so check the page's actual theme attribute directly.
    return document.documentElement?.getAttribute('data-theme') === 'dark';
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function nextRand() {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), a | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rangeRand(rng, min, max) {
    return min + rng() * (max - min);
  }

  function posMod(val, mod) {
    if (mod <= 0) return 0;
    const r = val % mod;
    return r < 0 ? r + mod : r;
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

    // New tab (e.g. middle-click): seed once from fresh localStorage hint, then run per-tab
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
    const payload = JSON.stringify({
      seed: simSeed,
      simTime: Number(simTime.toFixed(4)),
      savedAt: Date.now()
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
    const restored = readPlaybackState();
    if (restored) {
      const gapSec = Math.max(0, (Date.now() - restored.savedAt) / 1000);
      simSeed = restored.seed;
      simTime = restored.simTime + gapSec * (settings.speed / 100);
    } else {
      simSeed = (((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 1);
      simTime = 0;
    }
    simInitialized = true;
    savePlaybackState();
  }

  // ---------- Offscreen Sprite Builders ----------

  function createOffscreen(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  }

  function buildSnowSprites(dark) {
    const soft = createOffscreen(64);
    const sctx = soft.getContext('2d');
    const g = sctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    if (dark) {
      g.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
      g.addColorStop(0.42, 'rgba(235, 246, 255, 0.72)');
      g.addColorStop(0.78, 'rgba(200, 228, 252, 0.22)');
      g.addColorStop(1, 'rgba(200, 228, 252, 0)');
    } else {
      g.addColorStop(0, 'rgba(244, 250, 255, 0.98)');
      g.addColorStop(0.40, 'rgba(154, 206, 242, 0.88)');
      g.addColorStop(0.72, 'rgba(92, 152, 204, 0.56)');
      g.addColorStop(1, 'rgba(92, 152, 204, 0)');
    }
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, 64, 64);

    // Delicate 6-arm crystal flake for larger near-field flakes
    const crystal = createOffscreen(64);
    const cctx = crystal.getContext('2d');
    cctx.translate(32, 32);
    cctx.lineCap = 'round';

    const drawCrystalStroke = (strokeStyle, lineWidth) => {
      cctx.strokeStyle = strokeStyle;
      cctx.lineWidth = lineWidth;
      for (let i = 0; i < 6; i++) {
        cctx.save();
        cctx.rotate((Math.PI / 3) * i);
        cctx.beginPath();
        cctx.moveTo(0, 0);
        cctx.lineTo(0, -23);
        cctx.moveTo(0, -10);
        cctx.lineTo(-5.5, -15.5);
        cctx.moveTo(0, -10);
        cctx.lineTo(5.5, -15.5);
        cctx.moveTo(0, -16.5);
        cctx.lineTo(-4, -20.5);
        cctx.moveTo(0, -16.5);
        cctx.lineTo(4, -20.5);
        cctx.stroke();
        cctx.restore();
      }
    };

    if (!dark) {
      drawCrystalStroke('rgba(62, 126, 186, 0.86)', 4.4);
      drawCrystalStroke('rgba(240, 248, 255, 0.94)', 1.7);
    } else {
      drawCrystalStroke('rgba(195, 228, 255, 0.35)', 4.5);
      drawCrystalStroke('rgba(255, 255, 255, 0.96)', 2.1);
    }

    cctx.fillStyle = dark ? 'rgba(255, 255, 255, 0.95)' : 'rgba(110, 170, 220, 0.92)';
    cctx.beginPath();
    cctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    cctx.fill();

    return { soft, crystal };
  }

  function buildMapleSprites(dark) {
    const palettes = [
      { base: '#b9221d', tip: '#ec5138', vein: 'rgba(255, 220, 175, 0.38)', edge: dark ? 'rgba(255,175,140,0.32)' : 'rgba(122,22,18,0.28)' },
      { base: '#c94318', tip: '#f57e36', vein: 'rgba(255, 232, 185, 0.38)', edge: dark ? 'rgba(255,196,135,0.30)' : 'rgba(138,44,14,0.26)' },
      { base: '#d46816', tip: '#f7a531', vein: 'rgba(255, 240, 196, 0.40)', edge: dark ? 'rgba(255,212,140,0.28)' : 'rgba(145,74,14,0.26)' },
      { base: '#c98817', tip: '#f2ca46', vein: 'rgba(255, 248, 210, 0.42)', edge: dark ? 'rgba(255,228,150,0.28)' : 'rgba(138,94,14,0.28)' },
      { base: '#8e1b26', tip: '#cc3644', vein: 'rgba(255, 200, 196, 0.34)', edge: dark ? 'rgba(248,150,160,0.30)' : 'rgba(90,16,24,0.28)' }
    ];

    return palettes.map((pal) => {
      const c = createOffscreen(96);
      const mctx = c.getContext('2d');
      mctx.translate(48, 52);

      const traceLeaf = () => {
        mctx.beginPath();
        mctx.moveTo(0, 16);
        mctx.quadraticCurveTo(8, 17, 17, 21);
        mctx.quadraticCurveTo(15, 13, 21, 10);
        mctx.quadraticCurveTo(18, 5, 34, 4);
        mctx.quadraticCurveTo(28, -2, 33, -7);
        mctx.quadraticCurveTo(23, -8, 25, -16);
        mctx.quadraticCurveTo(16, -12, 12, -22);
        mctx.quadraticCurveTo(8, -26, 0, -40);
        mctx.quadraticCurveTo(-8, -26, -12, -22);
        mctx.quadraticCurveTo(-16, -12, -25, -16);
        mctx.quadraticCurveTo(-23, -8, -33, -7);
        mctx.quadraticCurveTo(-28, -2, -34, 4);
        mctx.quadraticCurveTo(-18, 5, -21, 10);
        mctx.quadraticCurveTo(-15, 13, -17, 21);
        mctx.quadraticCurveTo(-8, 17, 0, 16);
        mctx.closePath();
      };

      const grad = mctx.createLinearGradient(0, 20, 0, -40);
      grad.addColorStop(0, pal.base);
      grad.addColorStop(1, pal.tip);

      traceLeaf();
      mctx.fillStyle = grad;
      mctx.fill();
      mctx.lineWidth = 1.6;
      mctx.strokeStyle = pal.edge;
      mctx.stroke();

      mctx.beginPath();
      mctx.moveTo(0, 15);
      mctx.quadraticCurveTo(2, 26, 5, 35);
      mctx.strokeStyle = pal.base;
      mctx.lineWidth = 2.4;
      mctx.lineCap = 'round';
      mctx.stroke();

      mctx.strokeStyle = pal.vein;
      mctx.lineWidth = 1.3;
      mctx.beginPath();
      mctx.moveTo(0, 14);
      mctx.lineTo(0, -31);
      mctx.moveTo(0, 6);
      mctx.lineTo(24, -2);
      mctx.moveTo(0, 6);
      mctx.lineTo(-24, -2);
      mctx.moveTo(0, 11);
      mctx.lineTo(14, 15);
      mctx.moveTo(0, 11);
      mctx.lineTo(-14, 15);
      mctx.stroke();

      return c;
    });
  }

  function ensureSprites() {
    if (spriteCache && spriteCacheTheme === isDarkTheme) return spriteCache;
    spriteCacheTheme = isDarkTheme;
    spriteCache = {
      snow: buildSnowSprites(isDarkTheme),
      maple: buildMapleSprites(isDarkTheme)
    };
    return spriteCache;
  }

  // ---------- Deterministic Per-Index Particle Builders ----------

  function computeTargetCount(effect, density) {
    const areaScale = Math.min(1.6, Math.max(0.5, (viewW * viewH) / BASE_VIEWPORT_AREA));
    const dFactor = density / 60;
    if (effect === 'snow') {
      return Math.min(180, Math.max(16, Math.round(72 * areaScale * dFactor)));
    }
    if (effect === 'maple') {
      return Math.min(68, Math.max(8, Math.round(28 * areaScale * dFactor)));
    }
    if (effect === 'rain') {
      return Math.min(220, Math.max(24, Math.round(96 * areaScale * dFactor)));
    }
    return 40;
  }

  function makeParticleRng(effect, index) {
    const salt = effect === 'maple' ? 0x243f6a88 : (effect === 'rain' ? 0x85a308d3 : 0x13198a2e);
    const mixed = (simSeed ^ salt ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
    return mulberry32(mixed || 1);
  }

  function buildSnowParticle(index) {
    const rng = makeParticleRng('snow', index);
    const depth = rng();
    const isCrystal = depth > 0.72 && rng() < 0.42;
    const radius = isCrystal
      ? rangeRand(rng, 5.5, 9.2)
      : (depth < 0.38 ? rangeRand(rng, 1.8, 3.4) : (depth < 0.75 ? rangeRand(rng, 3.4, 5.6) : rangeRand(rng, 5.4, 8.2)));
    const vy = 22 + depth * 68 + rangeRand(rng, -6, 8);
    const baseVx = rangeRand(rng, -8, 12) * (0.4 + depth * 0.6);
    return {
      xNorm: rng(),
      yNorm: rng(),
      radius,
      depth,
      isCrystal,
      vy,
      baseVx,
      swayAmp: rangeRand(rng, 12, 34) * (0.55 + depth * 0.5),
      swayFreq: rangeRand(rng, 0.55, 1.35),
      phase: rangeRand(rng, 0, Math.PI * 2),
      rot0: rangeRand(rng, 0, Math.PI * 2),
      rotSpeed: rangeRand(rng, -0.6, 0.6),
      alpha: 0.42 + depth * 0.52
    };
  }

  function buildMapleParticle(index) {
    const rng = makeParticleRng('maple', index);
    const depth = rng();
    const size = 16 + depth * 16 + rangeRand(rng, -1.5, 2.5);
    const vy = 34 + depth * 44 + rangeRand(rng, -5, 7);
    const baseVx = rangeRand(rng, 14, 38) * (0.55 + depth * 0.55);
    return {
      xNorm: rng(),
      yNorm: rng(),
      size,
      depth,
      variant: Math.floor(rng() * 5),
      vy,
      baseVx,
      swayAmp: rangeRand(rng, 22, 54),
      swayFreq: rangeRand(rng, 0.85, 1.75),
      phase: rangeRand(rng, 0, Math.PI * 2),
      rot0: rangeRand(rng, 0, Math.PI * 2),
      rotSpeed: rangeRand(rng, -1.2, 1.2),
      flip0: rangeRand(rng, 0, Math.PI * 2),
      flipSpeed: rangeRand(rng, 1.1, 2.6),
      alpha: 0.56 + depth * 0.40
    };
  }

  function buildRainParticle(index) {
    const rng = makeParticleRng('rain', index);
    const depth = rng();
    const len = 14 + depth * 30;
    const vy = 520 + depth * 560;
    const slantRatio = 0.17 + depth * 0.03;
    return {
      xNorm: rng(),
      yNorm: rng(),
      len,
      depth,
      vy,
      vx: -vy * slantRatio,
      width: 0.75 + depth * 0.95,
      alpha: 0.20 + depth * 0.48,
      splashRoll: rng(),
      lastCycle: null
    };
  }

  function buildParticle(effect, index) {
    if (effect === 'maple') return buildMapleParticle(index);
    if (effect === 'rain') return buildRainParticle(index);
    return buildSnowParticle(index);
  }

  function syncParticleCount(resetAll) {
    ensureSimulationClock();
    const target = computeTargetCount(settings.effect, settings.density);
    if (resetAll || activeEffectType !== settings.effect) {
      activeEffectType = settings.effect;
      particles = [];
      splashes = [];
      for (let i = 0; i < target; i++) {
        particles.push(buildParticle(activeEffectType, i));
      }
      return;
    }
    while (particles.length < target) {
      particles.push(buildParticle(activeEffectType, particles.length));
    }
    if (particles.length > target) {
      particles.length = target;
    }
  }

  // ---------- Closed-Form Continuous Renderers ----------

  function drawSnow(t, globalAlpha) {
    const sprites = ensureSprites().snow;
    const gustX = (-14 / 0.35) * Math.cos(0.35 * t) + (-8 / 0.13) * Math.cos(0.13 * t);

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const margin = p.radius * 2 + 12;
      const spanW = viewW + margin * 2;
      const spanH = viewH + margin * 2;

      const swayX = (Math.sin(t * p.swayFreq + p.phase) / p.swayFreq) * p.swayAmp;
      const x = posMod(p.xNorm * spanW + p.baseVx * t + swayX + gustX * (0.4 + p.depth * 0.6), spanW) - margin;
      const y = posMod(p.yNorm * spanH + p.vy * t, spanH) - margin;

      const drawSize = p.radius * 2.2;
      ctx.globalAlpha = Math.min(1, p.alpha * globalAlpha);
      if (p.isCrystal) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.rot0 + p.rotSpeed * t);
        ctx.drawImage(sprites.crystal, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
        ctx.restore();
      } else {
        ctx.drawImage(sprites.soft, x - drawSize * 0.5, y - drawSize * 0.5, drawSize, drawSize);
      }
    }
  }

  function drawMaple(t, globalAlpha) {
    const sprites = ensureSprites().maple;
    const breezeX = (-18 / 0.42) * Math.cos(0.42 * t) + (10 / 0.19) * Math.sin(0.19 * t);

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const margin = p.size + 18;
      const spanW = viewW + margin * 2;
      const spanH = viewH + margin * 2;

      const swayX = (-Math.cos(t * p.swayFreq + p.phase) / p.swayFreq) * p.swayAmp;
      const flipPhase = p.flip0 + p.flipSpeed * t;
      const yFlutter = Math.sin(flipPhase * 2) * 3.5;

      const x = posMod(p.xNorm * spanW + p.baseVx * t + swayX + breezeX * (0.45 + p.depth * 0.55), spanW) - margin;
      const y = posMod(p.yNorm * spanH + p.vy * 0.88 * t + yFlutter, spanH) - margin;

      const swaySlope = Math.sin(t * p.swayFreq + p.phase);
      const scaleY = 0.28 + Math.abs(Math.cos(flipPhase)) * 0.72;
      const scaleX = 0.86 + Math.abs(Math.sin(flipPhase)) * 0.14;

      ctx.save();
      ctx.globalAlpha = Math.min(1, p.alpha * globalAlpha);
      ctx.translate(x, y);
      ctx.rotate(p.rot0 + p.rotSpeed * t + swaySlope * 0.28);
      ctx.scale(scaleX, scaleY);
      const sprite = sprites[p.variant] || sprites[0];
      ctx.drawImage(sprite, -p.size * 0.5, -p.size * 0.5, p.size, p.size);
      ctx.restore();
    }
  }

  function drawRain(t, dt, speedMul, globalAlpha) {
    const rgb = isDarkTheme ? '188, 226, 250' : '74, 118, 158';
    ctx.lineCap = 'round';
    const spanW = viewW + 140;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const spanH = viewH + p.len + 120;
      const rawY = p.yNorm * spanH + p.vy * t;
      const cycle = Math.floor(rawY / spanH);

      const x = posMod(p.xNorm * spanW + p.vx * t, spanW) - 70;
      const y = posMod(rawY, spanH) - p.len;

      if (dt > 0 && p.lastCycle !== null && cycle > p.lastCycle) {
        if (p.depth > 0.45 && splashes.length < 36 && x >= 0 && x <= viewW && p.splashRoll < 0.52) {
          splashes.push({
            x,
            y: viewH - (2 + ((cycle * 7 + i * 3) % 9)),
            age: 0,
            maxAge: 0.24 + (p.depth * 0.1),
            maxRx: (5.5 + p.depth * 5.5),
            alpha: 0.28 + p.depth * 0.30
          });
        }
      }
      p.lastCycle = cycle;

      const dx = (p.vx / p.vy) * p.len;
      const tailX = x - dx;
      const tailY = y - p.len;
      const a = Math.min(1, p.alpha * globalAlpha);

      const grad = ctx.createLinearGradient(tailX, tailY, x, y);
      grad.addColorStop(0, `rgba(${rgb}, 0)`);
      grad.addColorStop(0.65, `rgba(${rgb}, ${(a * 0.65).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${rgb}, ${a.toFixed(3)})`);

      ctx.strokeStyle = grad;
      ctx.lineWidth = p.width;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(x, y);
      ctx.stroke();
    }

    for (let i = splashes.length - 1; i >= 0; i--) {
      const s = splashes[i];
      s.age += dt * Math.max(0.7, speedMul);
      if (s.age >= s.maxAge) {
        splashes.splice(i, 1);
        continue;
      }
      const prog = s.age / s.maxAge;
      const easeOut = 1 - (1 - prog) * (1 - prog);
      const rx = 1.5 + easeOut * s.maxRx;
      const ry = Math.max(0.8, rx * 0.28);
      const a = s.alpha * (1 - prog) * globalAlpha;

      ctx.strokeStyle = `rgba(${rgb}, ${a.toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawCurrentFrame(dt, speedMul) {
    if (!canvas || !ctx || viewW <= 0 || viewH <= 0) return;
    ctx.clearRect(0, 0, viewW, viewH);

    const globalAlpha = settings.opacity / 100;
    if (settings.effect === 'maple') {
      drawMaple(simTime, globalAlpha);
    } else if (settings.effect === 'rain') {
      drawRain(simTime, dt, speedMul, globalAlpha);
    } else {
      drawSnow(simTime, globalAlpha);
    }
    ctx.globalAlpha = 1;
  }

  function renderFrame(nowMs) {
    rafId = 0;
    if (!settings.enabled || !canvas || !ctx || document.hidden) return;

    const dt = lastFrameMs ? Math.min(MAX_DT_SEC, Math.max(0.001, (nowMs - lastFrameMs) / 1000)) : 0.016;
    lastFrameMs = nowMs;
    const speedMul = settings.speed / 100;
    simTime += dt * speedMul;

    drawCurrentFrame(dt, speedMul);
    rafId = requestAnimationFrame(renderFrame);
  }

  // ---------- Canvas Lifecycle ----------

  function applyCanvasLayerStyle() {
    if (!canvas) return;
    // 'front': above content cards/lists, below #BH-menu-path (90), floating pill (95), .main-nav (100), modals (900+)
    // 'back': z-index: -1 appended at end of body -> paints above #bb-bg-stage (prepended z-index: -1) and behind cards
    canvas.style.zIndex = settings.layer === 'back' ? '-1' : '85';
    canvas.dataset.effect = settings.effect;
    canvas.dataset.layer = settings.layer;
    if (simSeed) canvas.dataset.seed = String(simSeed);
    if (settings.layer === 'back') {
      const bgStage = document.getElementById('bb-bg-stage');
      if (bgStage && (canvas.compareDocumentPosition(bgStage) & Node.DOCUMENT_POSITION_FOLLOWING)) {
        bgStage.insertAdjacentElement('afterend', canvas);
      }
    }
  }

  function resizeCanvas() {
    if (!canvas || !ctx) return;
    const nextW = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1280);
    const nextH = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 720);
    const nextDpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);

    if (nextW === viewW && nextH === viewH && nextDpr === dpr) return;
    viewW = nextW;
    viewH = nextH;
    dpr = nextDpr;

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    syncParticleCount(false);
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
        if (settings.enabled) {
          applySettings(settings);
        }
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

  function mountCanvas() {
    if (!document.body) return false;
    if (!canvas) {
      canvas = document.getElementById(CANVAS_ID);
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.id = CANVAS_ID;
        canvas.setAttribute('aria-hidden', 'true');
        canvas.style.cssText =
          'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;contain:strict;display:block;';
        document.body.appendChild(canvas);
      }
      ctx = canvas.getContext('2d', { alpha: true });
    }
    applyCanvasLayerStyle();
    resizeCanvas();
    return Boolean(ctx);
  }

  function unmountCanvas() {
    disconnectBodyObserver();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastFrameMs = 0;
    particles = [];
    splashes = [];
    activeEffectType = '';
    if (canvas) {
      canvas.remove();
      canvas = null;
      ctx = null;
    }
    viewW = 0;
    viewH = 0;
  }

  function startLoop() {
    if (rafId || !settings.enabled || document.hidden) return;
    if (!mountCanvas()) return;
    // Draw frame 0 immediately so the first paint after navigation already continues seamlessly
    drawCurrentFrame(0, settings.speed / 100);
    lastFrameMs = 0;
    rafId = requestAnimationFrame(renderFrame);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastFrameMs = 0;
  }

  function applySettings(nextRaw, { writeCache = false } = {}) {
    const prevEffect = settings.effect;
    const wasEnabled = settings.enabled;
    settings = CORE.normalizeSettings(nextRaw);
    if (writeCache) {
      writeCachedSettings(settings);
    }

    if (!settings.enabled) {
      unmountCanvas();
      return;
    }

    if (!document.body) {
      waitForBodyAndApply();
      return;
    }

    isDarkTheme = detectDarkTheme();
    ensureSimulationClock();
    if (!mountCanvas()) return;
    syncParticleCount(prevEffect !== settings.effect || !wasEnabled);
    applyCanvasLayerStyle();
    if (rafId) {
      drawCurrentFrame(0, settings.speed / 100);
    } else {
      startLoop();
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
        resizeCanvas();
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
      savePlaybackState();
      stopLoop();
    } else {
      startLoop();
    }
  });

  const themeObserver = new MutationObserver(() => {
    const nextDark = detectDarkTheme();
    if (nextDark !== isDarkTheme) {
      isDarkTheme = nextDark;
      spriteCache = null;
    }
  });
  if (document.documentElement) {
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    });
  }

  // Fast synchronous bootstrap from localStorage cache at document_start to eliminate navigation flash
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
