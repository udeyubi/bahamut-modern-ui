(function (root) {
  'use strict';

  /**
   * Self-contained Ambient Overlay Renderer Factory.
   * Deliberately closes over ZERO outer variables so `createAmbientRenderer.toString()`
   * can be serialized directly into an OffscreenCanvas Web Worker without duplication,
   * and also runs directly on the main thread (popup live mini-preview & worker fallback).
   */
  function createAmbientRenderer(createOffscreenFn, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const isMiniPreview = Boolean(opts.miniPreview);
    const BASE_VIEWPORT_AREA = 1440 * 900;

    let viewW = 1;
    let viewH = 1;
    let isDark = false;
    let simSeed = 1;
    let activeEffect = '';
    let particles = [];
    let splashes = [];
    let spriteCache = Object.create(null);
    let spriteCacheTheme = null;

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

    function makeOffscreen(size) {
      return createOffscreenFn(size, size);
    }

    // ---------- Lazy Per-Effect Offscreen Sprite Builders ----------

    function buildSnowSprites(dark) {
      const soft = makeOffscreen(64);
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

      const crystal = makeOffscreen(64);
      const cctx = crystal.getContext('2d');
      cctx.translate(32, 32);
      cctx.lineCap = 'round';
      const drawCrystal = (strokeStyle, lineWidth) => {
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
        drawCrystal('rgba(62, 126, 186, 0.86)', 4.4);
        drawCrystal('rgba(240, 248, 255, 0.94)', 1.7);
      } else {
        drawCrystal('rgba(195, 228, 255, 0.35)', 4.5);
        drawCrystal('rgba(255, 255, 255, 0.96)', 2.1);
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
        const c = makeOffscreen(96);
        const mctx = c.getContext('2d');
        mctx.translate(48, 52);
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

        const grad = mctx.createLinearGradient(0, 20, 0, -40);
        grad.addColorStop(0, pal.base);
        grad.addColorStop(1, pal.tip);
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

    function buildSakuraSprites(dark) {
      const palettes = dark
        ? [
            { base: '#f48fb1', tip: '#fce4ec', edge: 'rgba(255, 224, 236, 0.42)' },
            { base: '#f06292', tip: '#f8bbd0', edge: 'rgba(255, 198, 220, 0.38)' },
            { base: '#ec82a8', tip: '#fff0f6', edge: 'rgba(255, 232, 242, 0.40)' },
            { base: '#e57399', tip: '#ffd6e5', edge: 'rgba(255, 210, 228, 0.36)' }
          ]
        : [
            { base: '#db4b7e', tip: '#f8a5c2', edge: 'rgba(182, 46, 94, 0.34)' },
            { base: '#e66794', tip: '#fbc2d7', edge: 'rgba(190, 58, 106, 0.32)' },
            { base: '#d95384', tip: '#f6b4cc', edge: 'rgba(174, 42, 90, 0.34)' },
            { base: '#ec79a3', tip: '#ffd2e2', edge: 'rgba(196, 68, 114, 0.30)' }
          ];
      return palettes.map((pal) => {
        const c = makeOffscreen(72);
        const pctx = c.getContext('2d');
        pctx.translate(36, 36);
        pctx.beginPath();
        // Classic sakura petal with delicate apical notch
        pctx.moveTo(0, 24);
        pctx.bezierCurveTo(18, 15, 23, -6, 13, -22);
        pctx.quadraticCurveTo(7, -26, 3.5, -20);
        pctx.lineTo(0, -14);
        pctx.lineTo(-3.5, -20);
        pctx.quadraticCurveTo(-7, -26, -13, -22);
        pctx.bezierCurveTo(-23, -6, -18, 15, 0, 24);
        pctx.closePath();

        const grad = pctx.createLinearGradient(0, 24, 0, -24);
        grad.addColorStop(0, pal.base);
        grad.addColorStop(0.55, pal.tip);
        grad.addColorStop(1, pal.tip);
        pctx.fillStyle = grad;
        pctx.fill();
        pctx.lineWidth = 1.4;
        pctx.strokeStyle = pal.edge;
        pctx.stroke();

        // Subtle inner crease line
        pctx.beginPath();
        pctx.moveTo(0, 20);
        pctx.lineTo(0, -10);
        pctx.strokeStyle = dark ? 'rgba(255, 255, 255, 0.25)' : 'rgba(205, 68, 116, 0.22)';
        pctx.lineWidth = 1.1;
        pctx.stroke();
        return c;
      });
    }

    function buildFireflySprites(dark) {
      const variants = dark
        ? [
            ['rgba(255, 254, 224, 1)', 'rgba(220, 250, 110, 0.85)', 'rgba(154, 230, 62, 0.30)', 'rgba(130, 220, 50, 0)'],
            ['rgba(255, 250, 210, 1)', 'rgba(250, 220, 96, 0.82)', 'rgba(234, 179, 42, 0.28)', 'rgba(234, 179, 42, 0)'],
            ['rgba(232, 255, 240, 1)', 'rgba(120, 245, 190, 0.78)', 'rgba(52, 211, 153, 0.24)', 'rgba(52, 211, 153, 0)']
          ]
        : [
            ['rgba(255, 250, 190, 1)', 'rgba(218, 176, 18, 0.90)', 'rgba(148, 178, 22, 0.42)', 'rgba(148, 178, 22, 0)'],
            ['rgba(255, 244, 175, 1)', 'rgba(226, 148, 18, 0.88)', 'rgba(202, 118, 16, 0.38)', 'rgba(202, 118, 16, 0)'],
            ['rgba(235, 255, 224, 1)', 'rgba(84, 176, 72, 0.86)', 'rgba(56, 156, 68, 0.36)', 'rgba(56, 156, 68, 0)']
          ];
      return variants.map((stops) => {
        const c = makeOffscreen(64);
        const fctx = c.getContext('2d');
        const g = fctx.createRadialGradient(32, 32, 1.5, 32, 32, 30);
        g.addColorStop(0, stops[0]);
        g.addColorStop(0.24, stops[1]);
        g.addColorStop(0.58, stops[2]);
        g.addColorStop(1, stops[3]);
        fctx.fillStyle = g;
        fctx.fillRect(0, 0, 64, 64);
        return c;
      });
    }

    function buildEmberSprites(dark) {
      const variants = dark
        ? [
            ['rgba(255, 246, 214, 1)', 'rgba(255, 146, 48, 0.92)', 'rgba(234, 66, 28, 0.38)', 'rgba(220, 38, 28, 0)'],
            ['rgba(255, 232, 188, 1)', 'rgba(252, 106, 42, 0.90)', 'rgba(216, 42, 34, 0.36)', 'rgba(200, 28, 28, 0)'],
            ['rgba(255, 252, 224, 1)', 'rgba(255, 192, 62, 0.88)', 'rgba(244, 114, 34, 0.32)', 'rgba(244, 114, 34, 0)']
          ]
        : [
            ['rgba(255, 238, 196, 1)', 'rgba(232, 92, 24, 0.94)', 'rgba(196, 38, 22, 0.45)', 'rgba(196, 38, 22, 0)'],
            ['rgba(255, 224, 172, 1)', 'rgba(216, 62, 26, 0.92)', 'rgba(176, 26, 24, 0.42)', 'rgba(176, 26, 24, 0)'],
            ['rgba(255, 240, 188, 1)', 'rgba(228, 134, 22, 0.90)', 'rgba(204, 78, 20, 0.40)', 'rgba(204, 78, 20, 0)']
          ];
      return variants.map((stops) => {
        const c = makeOffscreen(48);
        const ectx = c.getContext('2d');
        const g = ectx.createRadialGradient(24, 24, 1.5, 24, 24, 22);
        g.addColorStop(0, stops[0]);
        g.addColorStop(0.28, stops[1]);
        g.addColorStop(0.62, stops[2]);
        g.addColorStop(1, stops[3]);
        ectx.fillStyle = g;
        ectx.fillRect(0, 0, 48, 48);
        return c;
      });
    }

    function buildBubbleSprites(dark) {
      const tints = dark
        ? [
            { rim1: 'rgba(130, 232, 255, 0.72)', rim2: 'rgba(196, 160, 255, 0.56)', fill: 'rgba(165, 230, 255, 0.12)' },
            { rim1: 'rgba(150, 245, 228, 0.70)', rim2: 'rgba(244, 174, 224, 0.54)', fill: 'rgba(160, 240, 235, 0.11)' }
          ]
        : [
            { rim1: 'rgba(34, 152, 206, 0.76)', rim2: 'rgba(138, 92, 214, 0.60)', fill: 'rgba(104, 198, 238, 0.16)' },
            { rim1: 'rgba(20, 164, 160, 0.74)', rim2: 'rgba(206, 98, 166, 0.56)', fill: 'rgba(92, 208, 204, 0.15)' }
          ];
      return tints.map((tint) => {
        const c = makeOffscreen(80);
        const bctx = c.getContext('2d');
        const cx = 40;
        const cy = 40;
        const r = 34;

        // Soft translucent interior gradient
        const bodyGrad = bctx.createRadialGradient(cx - 10, cy - 10, 4, cx, cy, r);
        bodyGrad.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
        bodyGrad.addColorStop(0.65, tint.fill);
        bodyGrad.addColorStop(0.90, tint.rim1);
        bodyGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        bctx.fillStyle = bodyGrad;
        bctx.beginPath();
        bctx.arc(cx, cy, r, 0, Math.PI * 2);
        bctx.fill();

        // Iridescent outer rim
        const rimGrad = bctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
        rimGrad.addColorStop(0, tint.rim1);
        rimGrad.addColorStop(0.55, tint.rim2);
        rimGrad.addColorStop(1, tint.rim1);
        bctx.strokeStyle = rimGrad;
        bctx.lineWidth = 2.0;
        bctx.beginPath();
        bctx.arc(cx, cy, r - 1.5, 0, Math.PI * 2);
        bctx.stroke();

        // Upper-left crisp specular crescent highlight
        bctx.strokeStyle = 'rgba(255, 255, 255, 0.90)';
        bctx.lineWidth = 3.2;
        bctx.lineCap = 'round';
        bctx.beginPath();
        bctx.arc(cx, cy, r - 8, Math.PI * 1.12, Math.PI * 1.40);
        bctx.stroke();

        // Tiny specular dot
        bctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        bctx.beginPath();
        bctx.arc(cx - 15, cy + 12, 2.3, 0, Math.PI * 2);
        bctx.fill();

        // Soft lower-right reflected glow arc
        bctx.strokeStyle = dark ? 'rgba(216, 244, 255, 0.42)' : 'rgba(255, 255, 255, 0.72)';
        bctx.lineWidth = 2.0;
        bctx.beginPath();
        bctx.arc(cx, cy, r - 7, Math.PI * 0.14, Math.PI * 0.36);
        bctx.stroke();
        return c;
      });
    }

    function getSprites(effect) {
      if (spriteCacheTheme !== isDark) {
        spriteCache = Object.create(null);
        spriteCacheTheme = isDark;
      }
      if (!spriteCache[effect]) {
        if (effect === 'snow') spriteCache[effect] = buildSnowSprites(isDark);
        else if (effect === 'maple') spriteCache[effect] = buildMapleSprites(isDark);
        else if (effect === 'sakura') spriteCache[effect] = buildSakuraSprites(isDark);
        else if (effect === 'fireflies') spriteCache[effect] = buildFireflySprites(isDark);
        else if (effect === 'embers') spriteCache[effect] = buildEmberSprites(isDark);
        else if (effect === 'bubbles') spriteCache[effect] = buildBubbleSprites(isDark);
      }
      return spriteCache[effect];
    }

    // ---------- Deterministic Per-Index Particle Builders ----------

    function computeTargetCount(effect, density) {
      const dFactor = density / 60;
      if (isMiniPreview) {
        const miniBase = {
          snow: 26,
          maple: 11,
          rain: 34,
          sakura: 16,
          fireflies: 18,
          embers: 22,
          meteors: 22,
          bubbles: 14
        };
        return Math.min(64, Math.max(6, Math.round((miniBase[effect] || 20) * dFactor)));
      }
      const areaScale = Math.min(1.6, Math.max(0.5, (viewW * viewH) / BASE_VIEWPORT_AREA));
      if (effect === 'snow') return Math.min(180, Math.max(16, Math.round(72 * areaScale * dFactor)));
      if (effect === 'maple') return Math.min(68, Math.max(8, Math.round(28 * areaScale * dFactor)));
      if (effect === 'rain') return Math.min(220, Math.max(24, Math.round(96 * areaScale * dFactor)));
      if (effect === 'sakura') return Math.min(92, Math.max(12, Math.round(40 * areaScale * dFactor)));
      if (effect === 'fireflies') return Math.min(96, Math.max(12, Math.round(42 * areaScale * dFactor)));
      if (effect === 'embers') return Math.min(130, Math.max(16, Math.round(56 * areaScale * dFactor)));
      if (effect === 'meteors') return Math.min(96, Math.max(16, Math.round(48 * areaScale * dFactor)));
      if (effect === 'bubbles') return Math.min(72, Math.max(10, Math.round(30 * areaScale * dFactor)));
      return 40;
    }

    function makeParticleRng(effect, index) {
      const salts = {
        snow: 0x13198a2e,
        maple: 0x243f6a88,
        rain: 0x85a308d3,
        sakura: 0x452821e6,
        fireflies: 0x38d01377,
        embers: 0xbe5466cf,
        meteors: 0x34e90c6c,
        bubbles: 0xc0ac29b7
      };
      const salt = salts[effect] || 0x13198a2e;
      const mixed = (simSeed ^ salt ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
      return mulberry32(mixed || 1);
    }

    function buildSnowParticle(index) {
      const rng = makeParticleRng('snow', index);
      const depth = rng();
      const scale = isMiniPreview ? 0.65 : 1;
      const isCrystal = depth > 0.72 && rng() < 0.42;
      const radius = (isCrystal
        ? rangeRand(rng, 5.5, 9.2)
        : (depth < 0.38 ? rangeRand(rng, 1.8, 3.4) : (depth < 0.75 ? rangeRand(rng, 3.4, 5.6) : rangeRand(rng, 5.4, 8.2)))) * scale;
      return {
        xNorm: rng(),
        yNorm: rng(),
        radius,
        depth,
        isCrystal,
        vy: (22 + depth * 68 + rangeRand(rng, -6, 8)) * (isMiniPreview ? 0.55 : 1),
        baseVx: rangeRand(rng, -8, 12) * (0.4 + depth * 0.6) * scale,
        swayAmp: rangeRand(rng, 12, 34) * (0.55 + depth * 0.5) * scale,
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
      const scale = isMiniPreview ? 0.62 : 1;
      return {
        xNorm: rng(),
        yNorm: rng(),
        size: (16 + depth * 16 + rangeRand(rng, -1.5, 2.5)) * scale,
        depth,
        variant: Math.floor(rng() * 5),
        vy: (34 + depth * 44 + rangeRand(rng, -5, 7)) * (isMiniPreview ? 0.55 : 1),
        baseVx: rangeRand(rng, 14, 38) * (0.55 + depth * 0.55) * scale,
        swayAmp: rangeRand(rng, 22, 54) * scale,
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
      const scale = isMiniPreview ? 0.55 : 1;
      const len = (14 + depth * 30) * scale;
      const vy = (520 + depth * 560) * (isMiniPreview ? 0.42 : 1);
      const slantRatio = 0.17 + depth * 0.03;
      return {
        xNorm: rng(),
        yNorm: rng(),
        len,
        depth,
        vy,
        vx: -vy * slantRatio,
        width: Math.max(0.7, (0.75 + depth * 0.95) * (isMiniPreview ? 0.85 : 1)),
        alpha: 0.22 + depth * 0.48,
        splashRoll: rng(),
        lastCycle: null
      };
    }

    function buildSakuraParticle(index) {
      const rng = makeParticleRng('sakura', index);
      const depth = rng();
      const scale = isMiniPreview ? 0.65 : 1;
      return {
        xNorm: rng(),
        yNorm: rng(),
        size: (11 + depth * 12 + rangeRand(rng, -1, 2)) * scale,
        depth,
        variant: Math.floor(rng() * 4),
        vy: (24 + depth * 36 + rangeRand(rng, -4, 6)) * (isMiniPreview ? 0.55 : 1),
        baseVx: rangeRand(rng, 18, 44) * (0.45 + depth * 0.6) * scale,
        swayAmp: rangeRand(rng, 18, 46) * scale,
        swayFreq: rangeRand(rng, 0.75, 1.65),
        phase: rangeRand(rng, 0, Math.PI * 2),
        rot0: rangeRand(rng, 0, Math.PI * 2),
        rotSpeed: rangeRand(rng, -1.4, 1.4),
        flip0: rangeRand(rng, 0, Math.PI * 2),
        flipSpeed: rangeRand(rng, 1.2, 2.8),
        alpha: 0.55 + depth * 0.42
      };
    }

    function buildFireflyParticle(index) {
      const rng = makeParticleRng('fireflies', index);
      const depth = rng();
      const scale = isMiniPreview ? 0.62 : 1;
      return {
        xNorm: rng(),
        yNorm: rng(),
        radius: (6 + depth * 11) * scale,
        depth,
        variant: Math.floor(rng() * 3),
        driftVx: rangeRand(rng, -12, 12) * (0.5 + depth * 0.5) * scale,
        driftVy: rangeRand(rng, -9, -2) * (0.5 + depth * 0.6) * scale,
        oscAmpX: rangeRand(rng, 18, 52) * scale,
        oscAmpY: rangeRand(rng, 14, 38) * scale,
        oscFreqX: rangeRand(rng, 0.28, 0.78),
        oscFreqY: rangeRand(rng, 0.34, 0.88),
        phaseX: rangeRand(rng, 0, Math.PI * 2),
        phaseY: rangeRand(rng, 0, Math.PI * 2),
        pulseFreq: rangeRand(rng, 0.9, 2.3),
        pulsePhase: rangeRand(rng, 0, Math.PI * 2),
        alpha: 0.52 + depth * 0.46
      };
    }

    function buildEmberParticle(index) {
      const rng = makeParticleRng('embers', index);
      const depth = rng();
      const scale = isMiniPreview ? 0.65 : 1;
      return {
        xNorm: rng(),
        yNorm: rng(),
        radius: (3.2 + depth * 6.4) * scale,
        depth,
        variant: Math.floor(rng() * 3),
        vy: (32 + depth * 64 + rangeRand(rng, -5, 10)) * (isMiniPreview ? 0.52 : 1),
        baseVx: rangeRand(rng, -10, 16) * (0.4 + depth * 0.6) * scale,
        swayAmp: rangeRand(rng, 14, 38) * scale,
        swayFreq: rangeRand(rng, 1.0, 2.4),
        phase: rangeRand(rng, 0, Math.PI * 2),
        flickerFreq: rangeRand(rng, 3.0, 7.0),
        flickerPhase: rangeRand(rng, 0, Math.PI * 2),
        alpha: 0.55 + depth * 0.44
      };
    }

    function buildMeteorParticle(index) {
      const rng = makeParticleRng('meteors', index);
      // ~22% shooting stars, ~78% gentle twinkling starlight specks
      const isMeteor = index % 5 === 0;
      const scale = isMiniPreview ? 0.6 : 1;
      if (isMeteor) {
        return {
          isMeteor: true,
          startXNorm: rangeRand(rng, 0.15, 1.08),
          startYNorm: rangeRand(rng, -0.08, 0.42),
          period: rangeRand(rng, 3.2, 6.8),
          activeDur: rangeRand(rng, 0.55, 0.95),
          phaseOffset: rangeRand(rng, 0, 10),
          travelDist: rangeRand(rng, 280, 560) * scale,
          tailLen: rangeRand(rng, 75, 155) * scale,
          angle: rangeRand(rng, 2.38, 2.56), // ~136°–147° (top-right to bottom-left)
          width: rangeRand(rng, 1.4, 2.3) * (isMiniPreview ? 0.85 : 1),
          alpha: rangeRand(rng, 0.68, 0.96)
        };
      }
      return {
        isMeteor: false,
        xNorm: rng(),
        yNorm: rangeRand(rng, 0.02, 0.94),
        radius: rangeRand(rng, 0.9, 2.1) * (isMiniPreview ? 0.85 : 1),
        twinkleFreq: rangeRand(rng, 0.9, 2.6),
        twinklePhase: rangeRand(rng, 0, Math.PI * 2),
        alpha: rangeRand(rng, 0.30, 0.78)
      };
    }

    function buildBubbleParticle(index) {
      const rng = makeParticleRng('bubbles', index);
      const depth = rng();
      const scale = isMiniPreview ? 0.58 : 1;
      return {
        xNorm: rng(),
        yNorm: rng(),
        size: (14 + depth * 26) * scale,
        depth,
        variant: Math.floor(rng() * 2),
        vy: (24 + depth * 42) * (isMiniPreview ? 0.55 : 1),
        baseVx: rangeRand(rng, -7, 9) * scale,
        swayAmp: rangeRand(rng, 14, 38) * scale,
        swayFreq: rangeRand(rng, 0.55, 1.3),
        phase: rangeRand(rng, 0, Math.PI * 2),
        wobbleFreq: rangeRand(rng, 1.4, 2.8),
        wobblePhase: rangeRand(rng, 0, Math.PI * 2),
        alpha: 0.44 + depth * 0.46
      };
    }

    function buildParticle(effect, index) {
      if (effect === 'maple') return buildMapleParticle(index);
      if (effect === 'rain') return buildRainParticle(index);
      if (effect === 'sakura') return buildSakuraParticle(index);
      if (effect === 'fireflies') return buildFireflyParticle(index);
      if (effect === 'embers') return buildEmberParticle(index);
      if (effect === 'meteors') return buildMeteorParticle(index);
      if (effect === 'bubbles') return buildBubbleParticle(index);
      return buildSnowParticle(index);
    }

    function syncParticles(effect, density, forceReset) {
      const target = computeTargetCount(effect, density);
      if (forceReset || activeEffect !== effect) {
        activeEffect = effect;
        particles = [];
        splashes = [];
        for (let i = 0; i < target; i++) {
          particles.push(buildParticle(activeEffect, i));
        }
        return;
      }
      while (particles.length < target) {
        particles.push(buildParticle(activeEffect, particles.length));
      }
      if (particles.length > target) {
        particles.length = target;
      }
    }

    // ---------- Closed-Form Continuous Renderers ----------

    function drawSnow(ctx, t, globalAlpha) {
      const sprites = getSprites('snow');
      const gustX = (-14 / 0.35) * Math.cos(0.35 * t) + (-8 / 0.13) * Math.cos(0.13 * t);
      const gScale = isMiniPreview ? 0.5 : 1;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const margin = p.radius * 2 + 12;
        const spanW = viewW + margin * 2;
        const spanH = viewH + margin * 2;

        const swayX = (Math.sin(t * p.swayFreq + p.phase) / p.swayFreq) * p.swayAmp;
        const x = posMod(p.xNorm * spanW + p.baseVx * t + swayX + gustX * gScale * (0.4 + p.depth * 0.6), spanW) - margin;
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

    function drawMaple(ctx, t, globalAlpha) {
      const sprites = getSprites('maple');
      const breezeX = (-18 / 0.42) * Math.cos(0.42 * t) + (10 / 0.19) * Math.sin(0.19 * t);
      const bScale = isMiniPreview ? 0.45 : 1;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const margin = p.size + 18;
        const spanW = viewW + margin * 2;
        const spanH = viewH + margin * 2;

        const swayX = (-Math.cos(t * p.swayFreq + p.phase) / p.swayFreq) * p.swayAmp;
        const flipPhase = p.flip0 + p.flipSpeed * t;
        const yFlutter = Math.sin(flipPhase * 2) * 3.5;

        const x = posMod(p.xNorm * spanW + p.baseVx * t + swayX + breezeX * bScale * (0.45 + p.depth * 0.55), spanW) - margin;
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

    function drawRain(ctx, t, dt, speedMul, globalAlpha) {
      const rgb = isDark ? '188, 226, 250' : '74, 118, 158';
      ctx.lineCap = 'round';
      const padX = isMiniPreview ? 40 : 140;
      const spanW = viewW + padX;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const spanH = viewH + p.len + (isMiniPreview ? 40 : 120);
        const rawY = p.yNorm * spanH + p.vy * t;
        const cycle = Math.floor(rawY / spanH);

        const x = posMod(p.xNorm * spanW + p.vx * t, spanW) - padX * 0.5;
        const y = posMod(rawY, spanH) - p.len;

        if (!isMiniPreview && dt > 0 && p.lastCycle !== null && cycle > p.lastCycle) {
          if (p.depth > 0.45 && splashes.length < 32 && x >= 0 && x <= viewW && p.splashRoll < 0.5) {
            splashes.push({
              x,
              y: viewH - (2 + ((cycle * 7 + i * 3) % 9)),
              age: 0,
              maxAge: 0.24 + p.depth * 0.1,
              maxRx: 5.5 + p.depth * 5.5,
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

    function drawSakura(ctx, t, globalAlpha) {
      const sprites = getSprites('sakura');
      const breezeX = (-22 / 0.38) * Math.cos(0.38 * t) + (12 / 0.17) * Math.sin(0.17 * t);
      const bScale = isMiniPreview ? 0.45 : 1;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const margin = p.size + 16;
        const spanW = viewW + margin * 2;
        const spanH = viewH + margin * 2;

        const swayX = (Math.sin(t * p.swayFreq + p.phase) / p.swayFreq) * p.swayAmp;
        const flipPhase = p.flip0 + p.flipSpeed * t;
        const yFloat = Math.sin(flipPhase * 1.5) * 3;

        const x = posMod(p.xNorm * spanW + p.baseVx * t + swayX + breezeX * bScale * (0.4 + p.depth * 0.6), spanW) - margin;
        const y = posMod(p.yNorm * spanH + p.vy * t + yFloat, spanH) - margin;

        const scaleY = 0.32 + Math.abs(Math.cos(flipPhase)) * 0.68;
        const scaleX = 0.84 + Math.abs(Math.sin(flipPhase)) * 0.16;

        ctx.save();
        ctx.globalAlpha = Math.min(1, p.alpha * globalAlpha);
        ctx.translate(x, y);
        ctx.rotate(p.rot0 + p.rotSpeed * t);
        ctx.scale(scaleX, scaleY);
        const sprite = sprites[p.variant] || sprites[0];
        ctx.drawImage(sprite, -p.size * 0.5, -p.size * 0.5, p.size, p.size);
        ctx.restore();
      }
    }

    function drawFireflies(ctx, t, globalAlpha) {
      const sprites = getSprites('fireflies');
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const margin = p.radius * 2 + 10;
        const spanW = viewW + margin * 2;
        const spanH = viewH + margin * 2;

        const x = posMod(
          p.xNorm * spanW + p.driftVx * t + Math.sin(t * p.oscFreqX + p.phaseX) * p.oscAmpX,
          spanW
        ) - margin;
        const y = posMod(
          p.yNorm * spanH + p.driftVy * t + Math.cos(t * p.oscFreqY + p.phaseY) * p.oscAmpY,
          spanH
        ) - margin;

        const pulse = 0.22 + 0.78 * Math.pow(0.5 + 0.5 * Math.sin(t * p.pulseFreq + p.pulsePhase), 1.6);
        const drawSize = p.radius * (1.7 + pulse * 0.7);
        ctx.globalAlpha = Math.min(1, p.alpha * pulse * globalAlpha);
        const sprite = sprites[p.variant] || sprites[0];
        ctx.drawImage(sprite, x - drawSize * 0.5, y - drawSize * 0.5, drawSize, drawSize);
      }
    }

    function drawEmbers(ctx, t, globalAlpha) {
      const sprites = getSprites('embers');
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const margin = p.radius * 2 + 10;
        const spanW = viewW + margin * 2;
        const spanH = viewH + margin * 2;

        const swayX = Math.sin(t * p.swayFreq + p.phase) * p.swayAmp;
        const x = posMod(p.xNorm * spanW + p.baseVx * t + swayX, spanW) - margin;
        // Rise upward from bottom to top
        const y = posMod(p.yNorm * spanH - p.vy * t, spanH) - margin;

        // Soft fade-out as embers reach top 25% of viewport
        const heightRatio = Math.max(0, Math.min(1, y / Math.max(1, viewH)));
        const topFade = heightRatio < 0.28 ? heightRatio / 0.28 : 1;
        const flicker = 0.62 + 0.38 * Math.sin(t * p.flickerFreq + p.flickerPhase);

        const drawSize = p.radius * (1.8 + flicker * 0.45);
        ctx.globalAlpha = Math.min(1, p.alpha * topFade * flicker * globalAlpha);
        const sprite = sprites[p.variant] || sprites[0];
        ctx.drawImage(sprite, x - drawSize * 0.5, y - drawSize * 0.5, drawSize, drawSize);
      }
    }

    function drawMeteors(ctx, t, globalAlpha) {
      const starRgb = isDark ? '228, 240, 255' : '78, 96, 158';
      const headRgb = isDark ? '255, 255, 255' : '64, 84, 168';
      const tailRgb = isDark ? '148, 198, 255' : '112, 134, 214';
      ctx.lineCap = 'round';

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!p.isMeteor) {
          const twinkle = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * p.twinkleFreq + p.twinklePhase));
          const a = Math.min(1, p.alpha * twinkle * globalAlpha);
          const sx = p.xNorm * viewW;
          const sy = p.yNorm * viewH;
          ctx.fillStyle = `rgba(${starRgb}, ${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, p.radius, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        const localT = posMod(t + p.phaseOffset, p.period);
        if (localT > p.activeDur) continue;
        const prog = localT / p.activeDur; // 0..1
        const ease = 1 - Math.pow(1 - prog, 1.5);
        const fade = prog < 0.15 ? prog / 0.15 : (prog > 0.72 ? (1 - prog) / 0.28 : 1);

        const cosA = Math.cos(p.angle);
        const sinA = Math.sin(p.angle);
        const dist = ease * p.travelDist;
        const hx = p.startXNorm * viewW + cosA * dist;
        const hy = p.startYNorm * viewH + sinA * dist;
        const curTail = p.tailLen * Math.min(1, prog * 3.5) * (1 - Math.max(0, prog - 0.75) * 2.2);
        const tx = hx - cosA * curTail;
        const ty = hy - sinA * curTail;
        const a = Math.min(1, p.alpha * fade * globalAlpha);

        const grad = ctx.createLinearGradient(tx, ty, hx, hy);
        grad.addColorStop(0, `rgba(${tailRgb}, 0)`);
        grad.addColorStop(0.7, `rgba(${tailRgb}, ${(a * 0.55).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${headRgb}, ${a.toFixed(3)})`);

        ctx.strokeStyle = grad;
        ctx.lineWidth = p.width;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        // Crisp glowing meteor head
        ctx.fillStyle = `rgba(${headRgb}, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(hx, hy, p.width * 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawBubbles(ctx, t, globalAlpha) {
      const sprites = getSprites('bubbles');
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const margin = p.size + 14;
        const spanW = viewW + margin * 2;
        const spanH = viewH + margin * 2;

        const swayX = Math.sin(t * p.swayFreq + p.phase) * p.swayAmp;
        const x = posMod(p.xNorm * spanW + p.baseVx * t + swayX, spanW) - margin;
        // Gently rise upward
        const y = posMod(p.yNorm * spanH - p.vy * t, spanH) - margin;

        const wobble = Math.sin(t * p.wobbleFreq + p.wobblePhase) * 0.055;
        const sx = 1 + wobble;
        const sy = 1 - wobble;

        ctx.save();
        ctx.globalAlpha = Math.min(1, p.alpha * globalAlpha);
        ctx.translate(x, y);
        ctx.scale(sx, sy);
        const sprite = sprites[p.variant] || sprites[0];
        ctx.drawImage(sprite, -p.size * 0.5, -p.size * 0.5, p.size, p.size);
        ctx.restore();
      }
    }

    return {
      configure(cfg) {
        const nextW = Math.max(1, Number(cfg.viewW) || viewW);
        const nextH = Math.max(1, Number(cfg.viewH) || viewH);
        const nextDark = Boolean(cfg.isDark);
        const nextSeed = (Number(cfg.seed) >>> 0) || simSeed || 1;
        const nextEffect = cfg.effect || 'snow';
        const nextDensity = Number(cfg.density) || 60;

        const seedChanged = nextSeed !== simSeed;
        const effectChanged = nextEffect !== activeEffect;
        viewW = nextW;
        viewH = nextH;
        isDark = nextDark;
        simSeed = nextSeed;

        syncParticles(nextEffect, nextDensity, seedChanged || effectChanged);
      },

      render(ctx, simTime, dt, speedMul, opacityPct) {
        if (!ctx || viewW <= 0 || viewH <= 0) return;
        ctx.clearRect(0, 0, viewW, viewH);
        const globalAlpha = Math.max(0.05, Math.min(1, (Number(opacityPct) || 75) / 100));

        if (activeEffect === 'maple') drawMaple(ctx, simTime, globalAlpha);
        else if (activeEffect === 'rain') drawRain(ctx, simTime, dt, speedMul, globalAlpha);
        else if (activeEffect === 'sakura') drawSakura(ctx, simTime, globalAlpha);
        else if (activeEffect === 'fireflies') drawFireflies(ctx, simTime, globalAlpha);
        else if (activeEffect === 'embers') drawEmbers(ctx, simTime, globalAlpha);
        else if (activeEffect === 'meteors') drawMeteors(ctx, simTime, globalAlpha);
        else if (activeEffect === 'bubbles') drawBubbles(ctx, simTime, globalAlpha);
        else drawSnow(ctx, simTime, globalAlpha);

        ctx.globalAlpha = 1;
      }
    };
  }

  root.BahaAmbientRendererFactory = createAmbientRenderer;
})(typeof globalThis !== 'undefined' ? globalThis : self);
