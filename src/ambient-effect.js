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
  let elapsedSec = 0;
  let isDarkTheme = false;

  let particles = [];
  let splashes = [];
  let activeEffectType = '';
  let spriteCache = null;
  let spriteCacheTheme = null;
  let resizeTimer = null;

  function detectDarkTheme() {
    // Bahamut only sets html[data-theme="dark"] in dark mode and omits the attribute in light mode
    // regardless of OS prefers-color-scheme, so check the page's actual theme attribute directly.
    return document.documentElement?.getAttribute('data-theme') === 'dark';
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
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

      // 5-lobe Japanese maple silhouette (symmetrical around Y axis, centered near leaf core)
      const traceLeaf = () => {
        mctx.beginPath();
        // Stem base
        mctx.moveTo(0, 16);
        // Right lower lobe
        mctx.quadraticCurveTo(8, 17, 17, 21);
        mctx.quadraticCurveTo(15, 13, 21, 10);
        // Right mid lobe
        mctx.quadraticCurveTo(18, 5, 34, 4);
        mctx.quadraticCurveTo(28, -2, 33, -7);
        mctx.quadraticCurveTo(23, -8, 25, -16);
        // Right upper sinus to center top lobe
        mctx.quadraticCurveTo(16, -12, 12, -22);
        mctx.quadraticCurveTo(8, -26, 0, -40);
        // Left upper to center
        mctx.quadraticCurveTo(-8, -26, -12, -22);
        mctx.quadraticCurveTo(-16, -12, -25, -16);
        // Left mid lobe
        mctx.quadraticCurveTo(-23, -8, -33, -7);
        mctx.quadraticCurveTo(-28, -2, -34, 4);
        // Left lower lobe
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

      // Stem
      mctx.beginPath();
      mctx.moveTo(0, 15);
      mctx.quadraticCurveTo(2, 26, 5, 35);
      mctx.strokeStyle = pal.base;
      mctx.lineWidth = 2.4;
      mctx.lineCap = 'round';
      mctx.stroke();

      // Delicate central + lobe veins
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

  // ---------- Particle Spawners ----------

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

  function spawnSnowParticle(initialSpread) {
    const depth = Math.random(); // 0 = far, 1 = near
    const isCrystal = depth > 0.72 && Math.random() < 0.42;
    const radius = isCrystal
      ? rand(5.5, 9.2)
      : (depth < 0.38 ? rand(1.8, 3.4) : (depth < 0.75 ? rand(3.4, 5.6) : rand(5.4, 8.2)));
    const vy = 22 + depth * 68 + rand(-6, 8);
    const baseVx = rand(-8, 12) * (0.4 + depth * 0.6);
    return {
      x: rand(-20, viewW + 20),
      y: initialSpread ? rand(-20, viewH + 20) : rand(-60, -radius * 2),
      radius,
      depth,
      isCrystal,
      vy,
      baseVx,
      swayAmp: rand(12, 34) * (0.55 + depth * 0.5),
      swayFreq: rand(0.55, 1.35),
      phase: rand(0, Math.PI * 2),
      rot: rand(0, Math.PI * 2),
      rotSpeed: rand(-0.6, 0.6),
      alpha: 0.42 + depth * 0.52
    };
  }

  function spawnMapleParticle(initialSpread) {
    const depth = Math.random();
    const size = 16 + depth * 16 + rand(-1.5, 2.5);
    const vy = 34 + depth * 44 + rand(-5, 7);
    const baseVx = rand(14, 38) * (0.55 + depth * 0.55);
    return {
      x: initialSpread ? rand(-40, viewW + 40) : rand(-viewW * 0.25, viewW + 40),
      y: initialSpread ? rand(-40, viewH + 40) : rand(-90, -size),
      size,
      depth,
      variant: Math.floor(Math.random() * 5),
      vy,
      baseVx,
      swayAmp: rand(22, 54),
      swayFreq: rand(0.85, 1.75),
      phase: rand(0, Math.PI * 2),
      rot: rand(0, Math.PI * 2),
      rotSpeed: rand(-1.2, 1.2),
      flipPhase: rand(0, Math.PI * 2),
      flipSpeed: rand(1.1, 2.6),
      alpha: 0.56 + depth * 0.40
    };
  }

  function spawnRainParticle(initialSpread) {
    const depth = Math.random();
    const len = 14 + depth * 30;
    const vy = 520 + depth * 560;
    const slantRatio = 0.17 + depth * 0.03; // ~10°-11.5° breeze slant
    return {
      x: rand(-viewW * 0.15, viewW * 1.15),
      y: initialSpread ? rand(-60, viewH + 20) : rand(-140, -len),
      len,
      depth,
      vy,
      vx: -vy * slantRatio,
      width: 0.75 + depth * 0.95,
      alpha: 0.20 + depth * 0.48
    };
  }

  function spawnParticle(effect, initialSpread) {
    if (effect === 'maple') return spawnMapleParticle(initialSpread);
    if (effect === 'rain') return spawnRainParticle(initialSpread);
    return spawnSnowParticle(initialSpread);
  }

  function syncParticleCount(resetAll) {
    const target = computeTargetCount(settings.effect, settings.density);
    if (resetAll || activeEffectType !== settings.effect) {
      activeEffectType = settings.effect;
      particles = [];
      splashes = [];
      for (let i = 0; i < target; i++) {
        particles.push(spawnParticle(activeEffectType, true));
      }
      return;
    }
    while (particles.length < target) {
      particles.push(spawnParticle(activeEffectType, true));
    }
    if (particles.length > target) {
      particles.length = target;
    }
  }

  // ---------- Frame Updaters & Renderers ----------

  function stepSnow(dt, speedMul, globalAlpha) {
    const sprites = ensureSprites().snow;
    const gust = Math.sin(elapsedSec * 0.35) * 14 + Math.sin(elapsedSec * 0.13) * 8;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const swayVx = Math.cos(elapsedSec * p.swayFreq + p.phase) * p.swayAmp;
      p.x += (p.baseVx + swayVx + gust * (0.4 + p.depth * 0.6)) * dt * speedMul;
      p.y += p.vy * dt * speedMul;
      if (p.isCrystal) {
        p.rot += p.rotSpeed * dt * speedMul;
      }

      const margin = p.radius * 2 + 12;
      if (p.y > viewH + margin) {
        p.y = -margin;
        p.x = rand(-20, viewW + 20);
      }
      if (p.x < -margin) p.x = viewW + margin;
      else if (p.x > viewW + margin) p.x = -margin;

      const drawSize = p.radius * 2.2;
      ctx.globalAlpha = Math.min(1, p.alpha * globalAlpha);
      if (p.isCrystal) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.drawImage(sprites.crystal, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
        ctx.restore();
      } else {
        ctx.drawImage(sprites.soft, p.x - drawSize * 0.5, p.y - drawSize * 0.5, drawSize, drawSize);
      }
    }
  }

  function stepMaple(dt, speedMul, globalAlpha) {
    const sprites = ensureSprites().maple;
    const breeze = Math.sin(elapsedSec * 0.42) * 18 + Math.cos(elapsedSec * 0.19) * 10;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const sway = Math.sin(elapsedSec * p.swayFreq + p.phase);
      const lift = Math.abs(Math.sin(p.flipPhase)) * 0.22; // Slight flutter slowdown when leaf turns flat
      p.x += (p.baseVx + sway * p.swayAmp + breeze * (0.45 + p.depth * 0.55)) * dt * speedMul;
      p.y += p.vy * (1 - lift) * dt * speedMul;
      p.rot += p.rotSpeed * dt * speedMul;
      p.flipPhase += p.flipSpeed * dt * speedMul;

      const margin = p.size + 18;
      if (p.y > viewH + margin) {
        p.y = -margin;
        p.x = rand(-viewW * 0.2, viewW + 20);
      } else if (p.x > viewW + margin) {
        p.x = -margin;
      } else if (p.x < -margin * 2) {
        p.x = viewW + margin;
      }

      const flipCos = Math.cos(p.flipPhase);
      const scaleY = 0.28 + Math.abs(flipCos) * 0.72;
      const scaleX = 0.86 + Math.abs(Math.sin(p.flipPhase)) * 0.14;

      ctx.save();
      ctx.globalAlpha = Math.min(1, p.alpha * globalAlpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot + sway * 0.28);
      ctx.scale(scaleX, scaleY);
      const sprite = sprites[p.variant] || sprites[0];
      ctx.drawImage(sprite, -p.size * 0.5, -p.size * 0.5, p.size, p.size);
      ctx.restore();
    }
  }

  function stepRain(dt, speedMul, globalAlpha) {
    const rgb = isDarkTheme ? '188, 226, 250' : '74, 118, 158';
    ctx.lineCap = 'round';

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.x += p.vx * dt * speedMul;
      p.y += p.vy * dt * speedMul;

      if (p.y - p.len > viewH) {
        if (p.depth > 0.45 && splashes.length < 36 && p.x >= 0 && p.x <= viewW && Math.random() < 0.48) {
          splashes.push({
            x: p.x,
            y: viewH - rand(2, 10),
            age: 0,
            maxAge: rand(0.22, 0.34),
            maxRx: rand(5, 11) * (0.6 + p.depth * 0.5),
            alpha: (0.28 + p.depth * 0.30)
          });
        }
        p.y = rand(-110, -p.len);
        p.x = rand(-viewW * 0.1, viewW * 1.18);
      } else if (p.x < -60) {
        p.x = viewW + rand(10, 80);
      }

      const dx = (p.vx / p.vy) * p.len;
      const tailX = p.x - dx;
      const tailY = p.y - p.len;
      const a = Math.min(1, p.alpha * globalAlpha);

      const grad = ctx.createLinearGradient(tailX, tailY, p.x, p.y);
      grad.addColorStop(0, `rgba(${rgb}, 0)`);
      grad.addColorStop(0.65, `rgba(${rgb}, ${(a * 0.65).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${rgb}, ${a.toFixed(3)})`);

      ctx.strokeStyle = grad;
      ctx.lineWidth = p.width;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }

    // Subtle bottom splash ripples
    for (let i = splashes.length - 1; i >= 0; i--) {
      const s = splashes[i];
      s.age += dt * Math.max(0.7, speedMul);
      if (s.age >= s.maxAge) {
        splashes.splice(i, 1);
        continue;
      }
      const t = s.age / s.maxAge;
      const easeOut = 1 - (1 - t) * (1 - t);
      const rx = 1.5 + easeOut * s.maxRx;
      const ry = Math.max(0.8, rx * 0.28);
      const a = s.alpha * (1 - t) * globalAlpha;

      ctx.strokeStyle = `rgba(${rgb}, ${a.toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function renderFrame(nowMs) {
    rafId = 0;
    if (!settings.enabled || !canvas || !ctx || document.hidden) return;

    const dt = lastFrameMs ? Math.min(MAX_DT_SEC, Math.max(0.001, (nowMs - lastFrameMs) / 1000)) : 0.016;
    lastFrameMs = nowMs;
    elapsedSec += dt;

    ctx.clearRect(0, 0, viewW, viewH);

    const speedMul = settings.speed / 100;
    const globalAlpha = settings.opacity / 100;

    if (settings.effect === 'maple') {
      stepMaple(dt, speedMul, globalAlpha);
    } else if (settings.effect === 'rain') {
      stepRain(dt, speedMul, globalAlpha);
    } else {
      stepSnow(dt, speedMul, globalAlpha);
    }

    ctx.globalAlpha = 1;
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

  function applySettings(nextRaw) {
    const prevEffect = settings.effect;
    settings = CORE.normalizeSettings(nextRaw);

    if (!settings.enabled) {
      unmountCanvas();
      return;
    }

    if (!document.body) {
      document.addEventListener('DOMContentLoaded', () => applySettings(settings), { once: true });
      return;
    }

    isDarkTheme = detectDarkTheme();
    if (!mountCanvas()) return;
    syncParticleCount(prevEffect !== settings.effect);
    startLoop();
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

  document.addEventListener('visibilitychange', () => {
    if (!settings.enabled) return;
    if (document.hidden) {
      stopLoop();
    } else {
      startLoop();
    }
  });

  // React to Bahamut dark/light theme toggle immediately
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

  if (typeof chrome !== 'undefined' && chrome.storage?.sync) {
    chrome.storage.sync.get({ [CORE.SETTINGS_KEY]: CORE.DEFAULT_SETTINGS }, (res) => {
      if (chrome.runtime?.lastError) return;
      applySettings(res?.[CORE.SETTINGS_KEY]);
    });

    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'sync' && changes[CORE.SETTINGS_KEY]) {
        applySettings(changes[CORE.SETTINGS_KEY].newValue);
      }
    });
  }
})();
