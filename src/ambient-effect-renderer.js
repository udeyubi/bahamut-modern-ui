(function (root) {
  'use strict';

  /**
   * High-Craft Self-Contained Ambient Overlay Renderer Factory
   * Presets: Snow, Maple, Rain, Sakura, Meteors.
   *
   * Zero external closure references so `createAmbientRenderer.toString()`
   * can be serialized directly into an OffscreenCanvas Web Worker,
   * and also runs synchronously on the main thread (Frame-0 instant boot canvas,
   * popup live mini-preview, and worker fallback).
   */
  function createAmbientRenderer(createOffscreenFn, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const isMiniPreview = Boolean(opts.miniPreview);
    const BASE_VIEWPORT_AREA = 1440 * 900;

    let viewW = 1;
    let viewH = 1;
    let isDark = false;
    let isHighQuality = true;
    let simSeed = 1;
    let activeEffect = '';
    let particles = [];
    let splashes = [];
    let spriteCache = Object.create(null);
    let spriteCacheKey = '';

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

    // ---------- 1. SNOW SPRITES (Powder, Bokeh, Dendrite Crystal, Star-Plate Crystal) ----------

    function buildSnowSprites(dark) {
      // A) Fine powder flake
      const powder = makeOffscreen(48);
      const pctx = powder.getContext('2d');
      const pg = pctx.createRadialGradient(24, 24, 1, 24, 24, 21);
      if (dark) {
        pg.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
        pg.addColorStop(0.45, 'rgba(232, 245, 255, 0.72)');
        pg.addColorStop(0.80, 'rgba(196, 226, 252, 0.18)');
        pg.addColorStop(1, 'rgba(196, 226, 252, 0)');
      } else {
        pg.addColorStop(0, 'rgba(246, 251, 255, 0.98)');
        pg.addColorStop(0.42, 'rgba(154, 206, 244, 0.88)');
        pg.addColorStop(0.75, 'rgba(86, 148, 204, 0.54)');
        pg.addColorStop(1, 'rgba(86, 148, 204, 0)');
      }
      pctx.fillStyle = pg;
      pctx.fillRect(0, 0, 48, 48);

      // B) Near-field dreamy soft bokeh snow orb
      const bokeh = makeOffscreen(80);
      const bctx = bokeh.getContext('2d');
      const bg = bctx.createRadialGradient(38, 38, 4, 40, 40, 36);
      if (dark) {
        bg.addColorStop(0, 'rgba(255, 255, 255, 0.74)');
        bg.addColorStop(0.35, 'rgba(226, 242, 255, 0.44)');
        bg.addColorStop(0.72, 'rgba(186, 222, 252, 0.14)');
        bg.addColorStop(1, 'rgba(186, 222, 252, 0)');
      } else {
        bg.addColorStop(0, 'rgba(240, 249, 255, 0.78)');
        bg.addColorStop(0.38, 'rgba(148, 202, 240, 0.52)');
        bg.addColorStop(0.74, 'rgba(92, 152, 206, 0.24)');
        bg.addColorStop(1, 'rgba(92, 152, 206, 0)');
      }
      bctx.fillStyle = bg;
      bctx.fillRect(0, 0, 80, 80);

      // C) Fern-like 6-branch dendritic snow crystal
      const dendrite = makeOffscreen(80);
      const dctx = dendrite.getContext('2d');
      dctx.translate(40, 40);
      dctx.lineCap = 'round';
      dctx.lineJoin = 'round';

      const traceDendrite = (stroke, width) => {
        dctx.strokeStyle = stroke;
        dctx.lineWidth = width;
        for (let i = 0; i < 6; i++) {
          dctx.save();
          dctx.rotate((Math.PI / 3) * i);
          dctx.beginPath();
          // Main spine
          dctx.moveTo(0, 0);
          dctx.lineTo(0, -31);
          // Lower long branches + sub-twigs
          dctx.moveTo(0, -11);
          dctx.lineTo(-9.5, -18.5);
          dctx.moveTo(0, -11);
          dctx.lineTo(9.5, -18.5);
          dctx.moveTo(-4.8, -14.8);
          dctx.lineTo(-5.2, -20.2);
          dctx.moveTo(4.8, -14.8);
          dctx.lineTo(5.2, -20.2);
          // Mid branches
          dctx.moveTo(0, -19);
          dctx.lineTo(-7.2, -25.2);
          dctx.moveTo(0, -19);
          dctx.lineTo(7.2, -25.2);
          // Tip chevron
          dctx.moveTo(0, -25.5);
          dctx.lineTo(-3.8, -29.2);
          dctx.moveTo(0, -25.5);
          dctx.lineTo(3.8, -29.2);
          dctx.stroke();
          dctx.restore();
        }
      };

      if (dark) {
        traceDendrite('rgba(176, 222, 255, 0.34)', 4.6);
        traceDendrite('rgba(255, 255, 255, 0.96)', 1.7);
      } else {
        traceDendrite('rgba(56, 120, 182, 0.82)', 4.2);
        traceDendrite('rgba(244, 250, 255, 0.95)', 1.5);
      }
      // Hexagonal center prism
      dctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = Math.cos(a) * 5.2;
        const py = Math.sin(a) * 5.2;
        if (i === 0) dctx.moveTo(px, py);
        else dctx.lineTo(px, py);
      }
      dctx.closePath();
      dctx.fillStyle = dark ? 'rgba(235, 248, 255, 0.9)' : 'rgba(130, 186, 232, 0.9)';
      dctx.fill();

      // D) Faceted hexagonal star-plate crystal
      const starPlate = makeOffscreen(72);
      const stctx = starPlate.getContext('2d');
      stctx.translate(36, 36);
      stctx.lineCap = 'round';

      const traceStar = (stroke, width) => {
        stctx.strokeStyle = stroke;
        stctx.lineWidth = width;
        for (let i = 0; i < 6; i++) {
          stctx.save();
          stctx.rotate((Math.PI / 3) * i);
          stctx.beginPath();
          stctx.moveTo(0, -7);
          stctx.lineTo(0, -26);
          // Diamond plate facets at mid-arm
          stctx.moveTo(0, -13);
          stctx.lineTo(-5.5, -18.5);
          stctx.lineTo(0, -24);
          stctx.lineTo(5.5, -18.5);
          stctx.closePath();
          stctx.stroke();
          stctx.restore();
        }
        // Inner hexagon ring
        stctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i - Math.PI / 6;
          const rx = Math.cos(a) * 8.5;
          const ry = Math.sin(a) * 8.5;
          if (i === 0) stctx.moveTo(rx, ry);
          else stctx.lineTo(rx, ry);
        }
        stctx.closePath();
        stctx.stroke();
      };

      if (dark) {
        traceStar('rgba(182, 226, 255, 0.36)', 4.2);
        traceStar('rgba(255, 255, 255, 0.94)', 1.5);
      } else {
        traceStar('rgba(62, 126, 188, 0.80)', 3.8);
        traceStar('rgba(242, 249, 255, 0.94)', 1.4);
      }

      return { powder, bokeh, dendrite, starPlate };
    }

    // ---------- 2. MAPLE SPRITES (Realistic 7-Lobe Serrated Japanese Momiji + Front/Back Lighting) ----------

    function buildMapleSprites(dark) {
      // 6 mottled autumn palettes with front (lit) and back (shaded underside) colors
      const palettes = [
        {
          front: ['#d97b1e', '#d93221', '#9a1414'],
          back: ['#8c4616', '#8a1e18', '#5e0c0f'],
          veinFront: 'rgba(255, 226, 170, 0.48)',
          veinBack: 'rgba(215, 165, 125, 0.36)',
          edge: dark ? 'rgba(255, 178, 128, 0.34)' : 'rgba(98, 18, 14, 0.34)'
        },
        {
          front: ['#e8a626', '#e65a1e', '#b62417'],
          back: ['#9c6818', '#993814', '#6f1410'],
          veinFront: 'rgba(255, 238, 186, 0.48)',
          veinBack: 'rgba(220, 178, 134, 0.34)',
          edge: dark ? 'rgba(255, 198, 130, 0.32)' : 'rgba(116, 36, 12, 0.32)'
        },
        {
          front: ['#f0c638', '#ea7e1c', '#c83c16'],
          back: ['#a68222', '#9e4f12', '#7a220f'],
          veinFront: 'rgba(255, 246, 200, 0.50)',
          veinBack: 'rgba(226, 190, 142, 0.36)',
          edge: dark ? 'rgba(255, 218, 140, 0.30)' : 'rgba(128, 56, 12, 0.30)'
        },
        {
          front: ['#c8362c', '#9e1925', '#680d18'],
          back: ['#7a1f1b', '#631018', '#42080f'],
          veinFront: 'rgba(255, 196, 186, 0.42)',
          veinBack: 'rgba(196, 138, 138, 0.30)',
          edge: dark ? 'rgba(246, 146, 154, 0.34)' : 'rgba(74, 12, 20, 0.34)'
        },
        {
          front: ['#e8ba3a', '#d88c1a', '#a84414'],
          back: ['#9c7820', '#8c5612', '#68280c'],
          veinFront: 'rgba(255, 246, 208, 0.48)',
          veinBack: 'rgba(222, 188, 140, 0.34)',
          edge: dark ? 'rgba(255, 224, 148, 0.30)' : 'rgba(122, 68, 14, 0.30)'
        },
        {
          front: ['#e8682a', '#cf281e', '#88121a'],
          back: ['#943f1a', '#801714', '#540a10'],
          veinFront: 'rgba(255, 218, 174, 0.44)',
          veinBack: 'rgba(208, 154, 124, 0.32)',
          edge: dark ? 'rgba(255, 168, 136, 0.32)' : 'rgba(92, 16, 18, 0.32)'
        }
      ];

      // Draw a realistic serrated Japanese maple lobe radiating from (0,0) along angle `ang` with length `len` and half-width `w`
      function traceSerratedLobe(ctx, ang, len, w, bend) {
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        const px = -sin;
        const py = cos;
        const pt = (along, side) => {
          const curve = bend * (along * along);
          return [
            cos * (along * len) + px * (side * w + curve),
            sin * (along * len) + py * (side * w + curve)
          ];
        };
        const rightTeeth = [
          [0.24, 0.62], [0.34, 0.94], [0.43, 0.72],
          [0.56, 1.00], [0.64, 0.70], [0.76, 0.80],
          [0.83, 0.44], [0.91, 0.38], [1.00, 0.00]
        ];
        const leftTeeth = [
          [0.91, -0.38], [0.83, -0.44], [0.76, -0.80],
          [0.64, -0.70], [0.56, -1.00], [0.43, -0.72],
          [0.34, -0.94], [0.24, -0.62]
        ];
        const start = pt(0.14, 0.28);
        ctx.lineTo(start[0], start[1]);
        for (let i = 0; i < rightTeeth.length; i++) {
          const [a, s] = rightTeeth[i];
          const p = pt(a, s);
          ctx.lineTo(p[0], p[1]);
        }
        for (let i = 0; i < leftTeeth.length; i++) {
          const [a, s] = leftTeeth[i];
          const p = pt(a, s);
          ctx.lineTo(p[0], p[1]);
        }
        const end = pt(0.14, -0.28);
        ctx.lineTo(end[0], end[1]);
      }

      function renderMapleSprite(pal, isBack, shapeVariant) {
        const size = 120;
        const c = makeOffscreen(size);
        const mctx = c.getContext('2d');
        mctx.translate(60, 66);

        // 7-lobe Japanese momiji (variant 0: upright classic, variant 1: asymmetric wind-curved)
        const lobes = shapeVariant === 0
          ? [
              { ang: 0.42, len: 22, w: 6.2, bend: 0.8 },
              { ang: -0.22, len: 39, w: 8.6, bend: -1.4 },
              { ang: -0.88, len: 47, w: 9.6, bend: -1.2 },
              { ang: -Math.PI / 2, len: 54, w: 10.6, bend: 1.5 },
              { ang: -Math.PI + 0.88, len: 46, w: 9.4, bend: 1.8 },
              { ang: -Math.PI + 0.22, len: 38, w: 8.4, bend: 1.4 },
              { ang: Math.PI - 0.42, len: 21, w: 6.0, bend: -0.8 }
            ]
          : [
              { ang: 0.48, len: 20, w: 5.8, bend: 1.2 },
              { ang: -0.15, len: 36, w: 8.2, bend: -2.2 },
              { ang: -0.82, len: 45, w: 9.4, bend: -2.0 },
              { ang: -Math.PI / 2 + 0.06, len: 52, w: 10.2, bend: -2.6 },
              { ang: -Math.PI + 0.94, len: 48, w: 9.6, bend: -1.0 },
              { ang: -Math.PI + 0.28, len: 39, w: 8.6, bend: 0.8 },
              { ang: Math.PI - 0.38, len: 22, w: 6.2, bend: -0.5 }
            ];

        mctx.beginPath();
        mctx.moveTo(0, 6);
        for (let i = 0; i < lobes.length; i++) {
          const lb = lobes[i];
          traceSerratedLobe(mctx, lb.ang, lb.len, lb.w, lb.bend);
        }
        mctx.closePath();

        const cols = isBack ? pal.back : pal.front;
        const grad = mctx.createRadialGradient(0, -4, 3, 0, -14, 56);
        grad.addColorStop(0, cols[0]);
        grad.addColorStop(0.52, cols[1]);
        grad.addColorStop(1, cols[2]);
        mctx.fillStyle = grad;
        mctx.fill();

        // Subtle dappled sunlit highlight on front face
        if (!isBack) {
          const sheen = mctx.createLinearGradient(-32, -46, 30, 18);
          sheen.addColorStop(0, 'rgba(255, 245, 200, 0.22)');
          sheen.addColorStop(0.5, 'rgba(255, 245, 200, 0)');
          sheen.addColorStop(1, 'rgba(40, 8, 4, 0.16)');
          mctx.fillStyle = sheen;
          mctx.fill();
        }

        mctx.lineWidth = 1.25;
        mctx.strokeStyle = pal.edge;
        mctx.stroke();

        // Curved organic petiole stem
        mctx.beginPath();
        mctx.moveTo(0, 5);
        mctx.bezierCurveTo(2, 18, 6, 30, 11, 41);
        mctx.strokeStyle = cols[2];
        mctx.lineWidth = 2.2;
        mctx.lineCap = 'round';
        mctx.stroke();

        // Delicate palmate primary & secondary veins
        mctx.strokeStyle = isBack ? pal.veinBack : pal.veinFront;
        mctx.lineWidth = 1.05;
        mctx.beginPath();
        for (let i = 0; i < lobes.length; i++) {
          const lb = lobes[i];
          const ex = Math.cos(lb.ang) * lb.len * 0.84;
          const ey = Math.sin(lb.ang) * lb.len * 0.84;
          mctx.moveTo(0, 2);
          mctx.lineTo(ex, ey);
          // Secondary lateral veins on the 5 main lobes
          if (lb.len > 30) {
            const mx = Math.cos(lb.ang) * lb.len * 0.48;
            const my = Math.sin(lb.ang) * lb.len * 0.48;
            const px = -Math.sin(lb.ang);
            const py = Math.cos(lb.ang);
            mctx.moveTo(mx, my);
            mctx.lineTo(mx + Math.cos(lb.ang) * 7 + px * 5, my + Math.sin(lb.ang) * 7 + py * 5);
            mctx.moveTo(mx, my);
            mctx.lineTo(mx + Math.cos(lb.ang) * 7 - px * 5, my + Math.sin(lb.ang) * 7 - py * 5);
          }
        }
        mctx.stroke();

        return c;
      }

      return palettes.map((pal, idx) => ({
        front: renderMapleSprite(pal, false, idx % 2),
        back: renderMapleSprite(pal, true, idx % 2)
      }));
    }

    // ---------- 3. SAKURA SPRITES (3 Natural Curved Petal Shapes + Front/Back Pearlescent Lighting) ----------

    function buildSakuraSprites(dark) {
      const palettes = dark
        ? [
            { fBase: '#ec6b9a', fMid: '#f9bed3', fTip: '#fff5f8', bBase: '#b8436e', bTip: '#e089a9', edge: 'rgba(255, 224, 236, 0.45)' },
            { fBase: '#e45c8d', fMid: '#f7adc8', fTip: '#ffeaf2', bBase: '#ae3a64', bTip: '#d6789b', edge: 'rgba(255, 206, 226, 0.42)' },
            { fBase: '#f082ab', fMid: '#fccfe0', fTip: '#ffffff', bBase: '#bf557c', bTip: '#e49ab5', edge: 'rgba(255, 236, 244, 0.44)' },
            { fBase: '#df5285', fMid: '#f4a2c0', fTip: '#ffe4ef', bBase: '#a4345c', bTip: '#ce6e92', edge: 'rgba(255, 198, 220, 0.40)' }
          ]
        : [
            { fBase: '#d43f76', fMid: '#f38db3', fTip: '#fde0eb', bBase: '#a62a58', bTip: '#d66892', edge: 'rgba(168, 36, 86, 0.36)' },
            { fBase: '#dc5084', fMid: '#f6a2c1', fTip: '#ffe9f2', bBase: '#b23464', bTip: '#dc789e', edge: 'rgba(176, 44, 94, 0.34)' },
            { fBase: '#cc3b70', fMid: '#ef86ae', fTip: '#fcd8e7', bBase: '#9e2652', bTip: '#ce608a', edge: 'rgba(162, 34, 82, 0.36)' },
            { fBase: '#e26292', fMid: '#f8b2cc', fTip: '#fff0f6', bBase: '#b8426e', bTip: '#e086a8', edge: 'rgba(182, 54, 102, 0.32)' }
          ];

      function renderPetal(pal, isBack, shapeIdx) {
        const c = makeOffscreen(84);
        const pctx = c.getContext('2d');
        pctx.translate(42, 42);
        pctx.beginPath();

        if (shapeIdx === 0) {
          // Classic cupped notched petal
          pctx.moveTo(0, 29);
          pctx.bezierCurveTo(21, 18, 27, -7, 15, -26);
          pctx.quadraticCurveTo(8, -31, 4, -23);
          pctx.lineTo(0, -16);
          pctx.lineTo(-4, -23);
          pctx.quadraticCurveTo(-8, -31, -15, -26);
          pctx.bezierCurveTo(-27, -7, -21, 18, 0, 29);
        } else if (shapeIdx === 1) {
          // Slightly curved wind-swept asymmetric petal
          pctx.moveTo(-2, 29);
          pctx.bezierCurveTo(22, 16, 28, -9, 13, -27);
          pctx.quadraticCurveTo(6, -31, 2.5, -22);
          pctx.lineTo(-1, -16);
          pctx.lineTo(-5.5, -23);
          pctx.quadraticCurveTo(-11, -30, -17, -23);
          pctx.bezierCurveTo(-23, -3, -18, 17, -2, 29);
        } else {
          // Slender delicate petal
          pctx.moveTo(0, 30);
          pctx.bezierCurveTo(16, 17, 20, -8, 11, -26);
          pctx.quadraticCurveTo(5.5, -30, 2.5, -22);
          pctx.lineTo(0, -16);
          pctx.lineTo(-2.5, -22);
          pctx.quadraticCurveTo(-5.5, -30, -11, -26);
          pctx.bezierCurveTo(-20, -8, -16, 17, 0, 30);
        }
        pctx.closePath();

        const grad = pctx.createLinearGradient(0, 29, 0, -28);
        if (isBack) {
          grad.addColorStop(0, pal.bBase);
          grad.addColorStop(1, pal.bTip);
        } else {
          grad.addColorStop(0, pal.fBase);
          grad.addColorStop(0.45, pal.fMid);
          grad.addColorStop(1, pal.fTip);
        }
        pctx.fillStyle = grad;
        pctx.fill();

        // Pearlescent sunlit sheen on front face
        if (!isBack) {
          const sheen = pctx.createRadialGradient(-6, -6, 2, 0, 0, 28);
          sheen.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
          sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
          pctx.fillStyle = sheen;
          pctx.fill();
        }

        pctx.lineWidth = 1.25;
        pctx.strokeStyle = pal.edge;
        pctx.stroke();

        // Delicate translucent botanical veins
        pctx.strokeStyle = isBack
          ? 'rgba(130, 30, 68, 0.22)'
          : (dark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(195, 52, 104, 0.24)');
        pctx.lineWidth = 0.95;
        pctx.beginPath();
        pctx.moveTo(0, 24);
        pctx.quadraticCurveTo(0, 4, 0, -12);
        pctx.moveTo(0, 14);
        pctx.quadraticCurveTo(8, 2, 10, -14);
        pctx.moveTo(0, 14);
        pctx.quadraticCurveTo(-8, 2, -10, -14);
        pctx.stroke();

        return c;
      }

      return palettes.map((pal, idx) => ({
        front: renderPetal(pal, false, idx % 3),
        back: renderPetal(pal, true, idx % 3)
      }));
    }

    // ---------- Standard (Lightweight) Sprite Builders ----------

    function buildSnowSpritesStandard(dark) {
      const powder = makeOffscreen(40);
      const pctx = powder.getContext('2d');
      const pg = pctx.createRadialGradient(20, 20, 1, 20, 20, 18);
      if (dark) {
        pg.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
        pg.addColorStop(0.5, 'rgba(232, 246, 255, 0.65)');
        pg.addColorStop(1, 'rgba(200, 228, 252, 0)');
      } else {
        pg.addColorStop(0, 'rgba(244, 250, 255, 0.98)');
        pg.addColorStop(0.45, 'rgba(154, 206, 242, 0.85)');
        pg.addColorStop(1, 'rgba(92, 152, 204, 0)');
      }
      pctx.fillStyle = pg;
      pctx.fillRect(0, 0, 40, 40);

      const crystal = makeOffscreen(48);
      const cctx = crystal.getContext('2d');
      cctx.translate(24, 24);
      cctx.lineCap = 'round';
      const drawSimple = (stroke, w) => {
        cctx.strokeStyle = stroke;
        cctx.lineWidth = w;
        for (let i = 0; i < 6; i++) {
          cctx.save();
          cctx.rotate((Math.PI / 3) * i);
          cctx.beginPath();
          cctx.moveTo(0, 0);
          cctx.lineTo(0, -17);
          cctx.moveTo(0, -9);
          cctx.lineTo(-4.2, -13.2);
          cctx.moveTo(0, -9);
          cctx.lineTo(4.2, -13.2);
          cctx.stroke();
          cctx.restore();
        }
      };
      if (dark) {
        drawSimple('rgba(190, 226, 255, 0.30)', 3.2);
        drawSimple('rgba(255, 255, 255, 0.94)', 1.5);
      } else {
        drawSimple('rgba(62, 126, 186, 0.82)', 3.2);
        drawSimple('rgba(240, 248, 255, 0.92)', 1.3);
      }
      return { powder, bokeh: powder, dendrite: crystal, starPlate: crystal };
    }

    function buildMapleSpritesStandard(dark) {
      const palettes = [
        { base: '#b9221d', tip: '#ec5138', edge: dark ? 'rgba(255,175,140,0.28)' : 'rgba(122,22,18,0.26)' },
        { base: '#c94318', tip: '#f57e36', edge: dark ? 'rgba(255,196,135,0.26)' : 'rgba(138,44,14,0.24)' },
        { base: '#d46816', tip: '#f7a531', edge: dark ? 'rgba(255,212,140,0.24)' : 'rgba(145,74,14,0.24)' },
        { base: '#c98817', tip: '#f2ca46', edge: dark ? 'rgba(255,228,150,0.24)' : 'rgba(138,94,14,0.24)' }
      ];
      return palettes.map((pal) => {
        const c = makeOffscreen(72);
        const mctx = c.getContext('2d');
        mctx.translate(36, 39);
        mctx.beginPath();
        mctx.moveTo(0, 12);
        mctx.quadraticCurveTo(6, 13, 13, 16);
        mctx.quadraticCurveTo(11, 10, 16, 8);
        mctx.quadraticCurveTo(14, 4, 26, 3);
        mctx.quadraticCurveTo(21, -2, 25, -5);
        mctx.quadraticCurveTo(17, -6, 19, -12);
        mctx.quadraticCurveTo(12, -9, 9, -16);
        mctx.quadraticCurveTo(6, -19, 0, -30);
        mctx.quadraticCurveTo(-6, -19, -9, -16);
        mctx.quadraticCurveTo(-12, -9, -19, -12);
        mctx.quadraticCurveTo(-17, -6, -25, -5);
        mctx.quadraticCurveTo(-21, -2, -26, 3);
        mctx.quadraticCurveTo(-14, 4, -16, 8);
        mctx.quadraticCurveTo(-11, 10, -13, 16);
        mctx.quadraticCurveTo(-6, 13, 0, 12);
        mctx.closePath();
        const grad = mctx.createLinearGradient(0, 16, 0, -30);
        grad.addColorStop(0, pal.base);
        grad.addColorStop(1, pal.tip);
        mctx.fillStyle = grad;
        mctx.fill();
        mctx.lineWidth = 1.2;
        mctx.strokeStyle = pal.edge;
        mctx.stroke();

        mctx.beginPath();
        mctx.moveTo(0, 11);
        mctx.quadraticCurveTo(1.5, 20, 4, 27);
        mctx.strokeStyle = pal.base;
        mctx.lineWidth = 1.8;
        mctx.lineCap = 'round';
        mctx.stroke();
        return { front: c, back: c };
      });
    }

    function buildSakuraSpritesStandard(dark) {
      const palettes = dark
        ? [
            { base: '#f06292', tip: '#fce4ec', edge: 'rgba(255, 224, 236, 0.36)' },
            { base: '#ec82a8', tip: '#fff0f6', edge: 'rgba(255, 232, 242, 0.36)' },
            { base: '#e57399', tip: '#ffd6e5', edge: 'rgba(255, 210, 228, 0.34)' }
          ]
        : [
            { base: '#db4b7e', tip: '#f8a5c2', edge: 'rgba(182, 46, 94, 0.30)' },
            { base: '#e66794', tip: '#fbc2d7', edge: 'rgba(190, 58, 106, 0.28)' },
            { base: '#d95384', tip: '#f6b4cc', edge: 'rgba(174, 42, 90, 0.30)' }
          ];
      return palettes.map((pal) => {
        const c = makeOffscreen(56);
        const pctx = c.getContext('2d');
        pctx.translate(28, 28);
        pctx.beginPath();
        pctx.moveTo(0, 19);
        pctx.bezierCurveTo(14, 12, 18, -5, 10, -17);
        pctx.quadraticCurveTo(5.5, -20, 2.8, -15);
        pctx.lineTo(0, -11);
        pctx.lineTo(-2.8, -15);
        pctx.quadraticCurveTo(-5.5, -20, -10, -17);
        pctx.bezierCurveTo(-18, -5, -14, 12, 0, 19);
        pctx.closePath();
        const grad = pctx.createLinearGradient(0, 19, 0, -19);
        grad.addColorStop(0, pal.base);
        grad.addColorStop(1, pal.tip);
        pctx.fillStyle = grad;
        pctx.fill();
        pctx.lineWidth = 1.1;
        pctx.strokeStyle = pal.edge;
        pctx.stroke();
        return { front: c, back: c };
      });
    }

    function getSprites(effect) {
      const cacheKey = `${isDark ? 'd' : 'l'}_${isHighQuality ? 'h' : 's'}`;
      if (spriteCacheKey !== cacheKey) {
        spriteCache = Object.create(null);
        spriteCacheKey = cacheKey;
      }
      if (!spriteCache[effect]) {
        if (effect === 'snow') {
          spriteCache[effect] = isHighQuality ? buildSnowSprites(isDark) : buildSnowSpritesStandard(isDark);
        } else if (effect === 'maple') {
          spriteCache[effect] = isHighQuality ? buildMapleSprites(isDark) : buildMapleSpritesStandard(isDark);
        } else if (effect === 'sakura') {
          spriteCache[effect] = isHighQuality ? buildSakuraSprites(isDark) : buildSakuraSpritesStandard(isDark);
        }
      }
      return spriteCache[effect];
    }

    // ---------- Deterministic Per-Index Particle Builders ----------

    function computeTargetCount(effect, density) {
      const dFactor = density / 60;
      if (isMiniPreview) {
        const miniBase = { snow: 28, maple: 12, rain: 36, sakura: 18, meteors: 26 };
        return Math.min(68, Math.max(6, Math.round((miniBase[effect] || 20) * dFactor)));
      }
      const areaScale = Math.min(1.6, Math.max(0.5, (viewW * viewH) / BASE_VIEWPORT_AREA));
      if (effect === 'snow') return Math.min(190, Math.max(18, Math.round(78 * areaScale * dFactor)));
      if (effect === 'maple') return Math.min(70, Math.max(8, Math.round(30 * areaScale * dFactor)));
      if (effect === 'rain') return Math.min(230, Math.max(26, Math.round(104 * areaScale * dFactor)));
      if (effect === 'sakura') return Math.min(96, Math.max(12, Math.round(44 * areaScale * dFactor)));
      if (effect === 'meteors') return Math.min(110, Math.max(18, Math.round(58 * areaScale * dFactor)));
      return 40;
    }

    function makeParticleRng(effect, index) {
      const salts = {
        snow: 0x13198a2e,
        maple: 0x243f6a88,
        rain: 0x85a308d3,
        sakura: 0x452821e6,
        meteors: 0x34e90c6c
      };
      const salt = salts[effect] || 0x13198a2e;
      const mixed = (simSeed ^ salt ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
      return mulberry32(mixed || 1);
    }

    function buildSnowParticle(index) {
      const rng = makeParticleRng('snow', index);
      const depth = rng();
      const scale = isMiniPreview ? 0.65 : 1;
      const roll = rng();

      // 4 natural types: far powder, mid soft/crystal, near detailed dendrite/star-plate, occasional bokeh orb
      let kind = 'powder';
      let radius = rangeRand(rng, 1.8, 3.6);
      if (isHighQuality && depth > 0.86 && roll < 0.34 && !isMiniPreview) {
        kind = 'bokeh';
        radius = rangeRand(rng, 9.5, 16.5);
      } else if (depth > 0.64 && roll < (isHighQuality ? 0.52 : 0.36)) {
        kind = roll < 0.30 ? 'dendrite' : 'starPlate';
        radius = rangeRand(rng, 5.6, isHighQuality ? 10.8 : 8.6);
      } else if (depth > 0.36) {
        kind = 'powder';
        radius = rangeRand(rng, 3.2, 5.8);
      }

      return {
        xNorm: rng(),
        yNorm: rng(),
        kind,
        radius: radius * scale,
        depth,
        vy: (20 + depth * 72 + rangeRand(rng, -5, 8)) * (isMiniPreview ? 0.55 : 1),
        baseVx: rangeRand(rng, -9, 14) * (0.4 + depth * 0.65) * scale,
        swayAmp: rangeRand(rng, 14, 38) * (0.5 + depth * 0.55) * scale,
        swayFreq: rangeRand(rng, 0.5, 1.35),
        phase: rangeRand(rng, 0, Math.PI * 2),
        rot0: rangeRand(rng, 0, Math.PI * 2),
        rotSpeed: rangeRand(rng, -0.55, 0.55),
        alpha: kind === 'bokeh' ? rangeRand(rng, 0.28, 0.48) : (0.42 + depth * 0.54)
      };
    }

    function buildMapleParticle(index) {
      const rng = makeParticleRng('maple', index);
      const depth = rng();
      const scale = isMiniPreview ? 0.62 : 1;
      return {
        xNorm: rng(),
        yNorm: rng(),
        size: (18 + depth * 20 + rangeRand(rng, -1.5, 3)) * scale,
        depth,
        variant: Math.floor(rng() * 6),
        vy: (32 + depth * 44 + rangeRand(rng, -5, 7)) * (isMiniPreview ? 0.55 : 1),
        baseVx: rangeRand(rng, 16, 42) * (0.5 + depth * 0.6) * scale,
        swayAmp: rangeRand(rng, 26, 62) * scale,
        swayFreq: rangeRand(rng, 0.78, 1.68),
        phase: rangeRand(rng, 0, Math.PI * 2),
        rot0: rangeRand(rng, 0, Math.PI * 2),
        rotSpeed: rangeRand(rng, -1.15, 1.15),
        flip0: rangeRand(rng, 0, Math.PI * 2),
        flipSpeed: rangeRand(rng, 1.05, 2.45),
        alpha: 0.58 + depth * 0.40
      };
    }

    function buildRainParticle(index) {
      const rng = makeParticleRng('rain', index);
      const depth = rng();
      const scale = isMiniPreview ? 0.55 : 1;
      const len = (13 + depth * 34) * scale;
      const vy = (480 + depth * 640) * (isMiniPreview ? 0.42 : 1);
      const slantRatio = 0.165 + depth * 0.032;
      return {
        xNorm: rng(),
        yNorm: rng(),
        len,
        depth,
        vy,
        vx: -vy * slantRatio,
        width: Math.max(0.65, (0.62 + depth * 1.15) * (isMiniPreview ? 0.85 : 1)),
        alpha: 0.18 + depth * 0.54,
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
        size: (12 + depth * 14 + rangeRand(rng, -1, 2.5)) * scale,
        depth,
        variant: Math.floor(rng() * 4),
        vy: (22 + depth * 36 + rangeRand(rng, -4, 6)) * (isMiniPreview ? 0.55 : 1),
        baseVx: rangeRand(rng, 18, 46) * (0.45 + depth * 0.65) * scale,
        swayAmp: rangeRand(rng, 22, 54) * scale,
        swayFreq: rangeRand(rng, 0.72, 1.60),
        phase: rangeRand(rng, 0, Math.PI * 2),
        rot0: rangeRand(rng, 0, Math.PI * 2),
        rotSpeed: rangeRand(rng, -1.35, 1.35),
        flip0: rangeRand(rng, 0, Math.PI * 2),
        flipSpeed: rangeRand(rng, 1.15, 2.7),
        alpha: 0.56 + depth * 0.42
      };
    }

    function buildMeteorParticle(index) {
      const rng = makeParticleRng('meteors', index);
      const isMeteor = index % 6 === 0;
      const scale = isMiniPreview ? 0.6 : 1;
      if (isMeteor) {
        return {
          isMeteor: true,
          startXNorm: rangeRand(rng, 0.12, 1.10),
          startYNorm: rangeRand(rng, -0.06, 0.40),
          period: rangeRand(rng, 3.0, 6.8),
          activeDur: rangeRand(rng, 0.52, 0.92),
          phaseOffset: rangeRand(rng, 0, 12),
          travelDist: rangeRand(rng, 300, 600) * scale,
          tailLen: rangeRand(rng, 85, 175) * scale,
          angle: rangeRand(rng, 2.36, 2.56),
          width: rangeRand(rng, 1.3, 2.2) * (isMiniPreview ? 0.85 : 1),
          warmTint: rng() < 0.25,
          alpha: rangeRand(rng, 0.70, 0.98)
        };
      }
      // Realistic star color temperature: 0=cool blue-white, 1=pure white, 2=warm champagne gold
      const tempRoll = rng();
      const temp = tempRoll < 0.35 ? 0 : (tempRoll < 0.78 ? 1 : 2);
      const radius = rangeRand(rng, 0.75, 2.2) * (isMiniPreview ? 0.85 : 1);
      return {
        isMeteor: false,
        xNorm: rng(),
        yNorm: rangeRand(rng, 0.02, 0.94),
        radius,
        temp,
        isSparkle: radius > 1.75 && rng() < 0.55,
        twinkleFreq: rangeRand(rng, 0.85, 2.6),
        twinklePhase: rangeRand(rng, 0, Math.PI * 2),
        alpha: rangeRand(rng, 0.28, 0.82)
      };
    }

    function buildParticle(effect, index) {
      if (effect === 'maple') return buildMapleParticle(index);
      if (effect === 'rain') return buildRainParticle(index);
      if (effect === 'sakura') return buildSakuraParticle(index);
      if (effect === 'meteors') return buildMeteorParticle(index);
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
        const margin = p.radius * 2 + 14;
        const spanW = viewW + margin * 2;
        const spanH = viewH + margin * 2;

        const swayX = (Math.sin(t * p.swayFreq + p.phase) / p.swayFreq) * p.swayAmp;
        const x = posMod(p.xNorm * spanW + p.baseVx * t + swayX + gustX * gScale * (0.4 + p.depth * 0.6), spanW) - margin;
        const y = posMod(p.yNorm * spanH + p.vy * t, spanH) - margin;

        const drawSize = p.radius * 2.25;
        ctx.globalAlpha = Math.min(1, p.alpha * globalAlpha);
        if (p.kind === 'dendrite' || p.kind === 'starPlate') {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(p.rot0 + p.rotSpeed * t);
          const spr = p.kind === 'dendrite' ? sprites.dendrite : sprites.starPlate;
          ctx.drawImage(spr, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
          ctx.restore();
        } else {
          const spr = p.kind === 'bokeh' ? sprites.bokeh : sprites.powder;
          ctx.drawImage(spr, x - drawSize * 0.5, y - drawSize * 0.5, drawSize, drawSize);
        }
      }
    }

    function drawMaple(ctx, t, globalAlpha) {
      const sprites = getSprites('maple');
      const breezeX = (-20 / 0.42) * Math.cos(0.42 * t) + (11 / 0.19) * Math.sin(0.19 * t);
      const bScale = isMiniPreview ? 0.45 : 1;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const margin = p.size + 20;
        const spanW = viewW + margin * 2;
        const spanH = viewH + margin * 2;

        const swayX = (-Math.cos(t * p.swayFreq + p.phase) / p.swayFreq) * p.swayAmp;
        const flipPhase = p.flip0 + p.flipSpeed * t;
        const flipCos = Math.cos(flipPhase);
        const yFlutter = Math.sin(flipPhase * 2) * 4.2;

        const x = posMod(p.xNorm * spanW + p.baseVx * t + swayX + breezeX * bScale * (0.45 + p.depth * 0.55), spanW) - margin;
        const y = posMod(p.yNorm * spanH + p.vy * 0.86 * t + yFlutter, spanH) - margin;

        const swaySlope = Math.sin(t * p.swayFreq + p.phase);
        const scaleY = 0.22 + Math.abs(flipCos) * 0.78;
        const scaleX = 0.84 + Math.abs(Math.sin(flipPhase)) * 0.16;

        // Realistic front-lit vs back-shaded flip!
        const pair = sprites[p.variant % sprites.length] || sprites[0];
        const sprite = (!isHighQuality || flipCos >= 0) ? pair.front : pair.back;

        ctx.save();
        ctx.globalAlpha = Math.min(1, p.alpha * globalAlpha);
        ctx.translate(x, y);
        ctx.rotate(p.rot0 + p.rotSpeed * t + swaySlope * 0.30);
        ctx.scale(scaleX, scaleY);
        ctx.drawImage(sprite, -p.size * 0.5, -p.size * 0.5, p.size, p.size);
        ctx.restore();
      }
    }

    function drawSakura(ctx, t, globalAlpha) {
      const sprites = getSprites('sakura');
      const breezeX = (-24 / 0.38) * Math.cos(0.38 * t) + (14 / 0.16) * Math.sin(0.16 * t);
      const bScale = isMiniPreview ? 0.45 : 1;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const margin = p.size + 18;
        const spanW = viewW + margin * 2;
        const spanH = viewH + margin * 2;

        const swayX = (Math.sin(t * p.swayFreq + p.phase) / p.swayFreq) * p.swayAmp;
        const flipPhase = p.flip0 + p.flipSpeed * t;
        const flipCos = Math.cos(flipPhase);
        const yFloat = Math.sin(flipPhase * 1.6) * 3.4;

        const x = posMod(p.xNorm * spanW + p.baseVx * t + swayX + breezeX * bScale * (0.4 + p.depth * 0.6), spanW) - margin;
        const y = posMod(p.yNorm * spanH + p.vy * t + yFloat, spanH) - margin;

        const scaleY = 0.26 + Math.abs(flipCos) * 0.74;
        const scaleX = 0.82 + Math.abs(Math.sin(flipPhase)) * 0.18;

        // Front pearlescent vs shaded rose underside on flip
        const pair = sprites[p.variant % sprites.length] || sprites[0];
        const sprite = (!isHighQuality || flipCos >= 0) ? pair.front : pair.back;

        ctx.save();
        ctx.globalAlpha = Math.min(1, p.alpha * globalAlpha);
        ctx.translate(x, y);
        ctx.rotate(p.rot0 + p.rotSpeed * t);
        ctx.scale(scaleX, scaleY);
        ctx.drawImage(sprite, -p.size * 0.5, -p.size * 0.5, p.size, p.size);
        ctx.restore();
      }
    }

    function drawRain(ctx, t, dt, speedMul, globalAlpha) {
      const rgb = isDark ? '192, 228, 252' : '70, 114, 156';
      const tipRgb = isDark ? '236, 248, 255' : '54, 96, 138';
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
          if (p.depth > 0.42 && splashes.length < 34 && x >= 0 && x <= viewW && p.splashRoll < 0.52) {
            const seedMix = (cycle * 13 + i * 7) % 10;
            splashes.push({
              x,
              y: viewH - (2 + (seedMix % 8)),
              age: 0,
              maxAge: 0.26 + p.depth * 0.12,
              maxRx: 5.5 + p.depth * 6.5,
              alpha: 0.30 + p.depth * 0.34,
              dropVx1: -(18 + (seedMix % 5) * 4),
              dropVx2: (14 + ((seedMix + 2) % 5) * 4),
              dropVy: -(38 + p.depth * 32)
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
        grad.addColorStop(0.62, `rgba(${rgb}, ${(a * 0.58).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${tipRgb}, ${a.toFixed(3)})`);

        ctx.strokeStyle = grad;
        ctx.lineWidth = p.width;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(x, y);
        ctx.stroke();
      }

      // Realistic bottom splash ripples + tiny ballistic rebounding micro-droplets
      for (let i = splashes.length - 1; i >= 0; i--) {
        const s = splashes[i];
        s.age += dt * Math.max(0.7, speedMul);
        if (s.age >= s.maxAge) {
          splashes.splice(i, 1);
          continue;
        }
        const prog = s.age / s.maxAge;
        const easeOut = 1 - (1 - prog) * (1 - prog);
        const rx = 1.6 + easeOut * s.maxRx;
        const ry = Math.max(0.8, rx * 0.26);
        const a = s.alpha * (1 - prog) * globalAlpha;

        ctx.strokeStyle = `rgba(${rgb}, ${a.toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        // 2 micro-droplets arcing up & falling under gravity (high quality only)
        if (isHighQuality) {
          const grav = 320;
          const dy = s.dropVy * s.age + 0.5 * grav * s.age * s.age;
          if (dy < 2) {
            const dropA = a * 0.95;
            ctx.fillStyle = `rgba(${tipRgb}, ${dropA.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(s.x + s.dropVx1 * s.age, s.y + dy, 1.05, 0, Math.PI * 2);
            ctx.arc(s.x + s.dropVx2 * s.age, s.y + dy * 0.85, 0.9, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    function drawMeteors(ctx, t, globalAlpha) {
      const starColors = isDark
        ? ['196, 224, 255', '242, 248, 255', '255, 236, 198']
        : ['68, 96, 174', '86, 102, 158', '146, 114, 62'];
      ctx.lineCap = 'round';

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!p.isMeteor) {
          const twinkle = 0.22 + 0.78 * Math.pow(0.5 + 0.5 * Math.sin(t * p.twinkleFreq + p.twinklePhase), 1.4);
          const a = Math.min(1, p.alpha * twinkle * globalAlpha);
          const sx = p.xNorm * viewW;
          const sy = p.yNorm * viewH;
          const col = isHighQuality ? (starColors[p.temp] || starColors[1]) : starColors[1];

          ctx.fillStyle = `rgba(${col}, ${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, p.radius, 0, Math.PI * 2);
          ctx.fill();

          // Subtle 4-point starlight cross sparkle on brighter stars (high quality only)
          if (isHighQuality && p.isSparkle && twinkle > 0.55) {
            const arm = p.radius * (2.6 + twinkle * 2.2);
            ctx.strokeStyle = `rgba(${col}, ${(a * 0.55).toFixed(3)})`;
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(sx - arm, sy);
            ctx.lineTo(sx + arm, sy);
            ctx.moveTo(sx, sy - arm);
            ctx.lineTo(sx, sy + arm);
            ctx.stroke();
          }
          continue;
        }

        const localT = posMod(t + p.phaseOffset, p.period);
        if (localT > p.activeDur) continue;
        const prog = localT / p.activeDur;
        const ease = 1 - Math.pow(1 - prog, 1.5);
        const fade = prog < 0.14 ? prog / 0.14 : (prog > 0.70 ? (1 - prog) / 0.30 : 1);

        const cosA = Math.cos(p.angle);
        const sinA = Math.sin(p.angle);
        const dist = ease * p.travelDist;
        const hx = p.startXNorm * viewW + cosA * dist;
        const hy = p.startYNorm * viewH + sinA * dist;
        const curTail = p.tailLen * Math.min(1, prog * 3.6) * (1 - Math.max(0, prog - 0.74) * 2.3);
        const tx = hx - cosA * curTail;
        const ty = hy - sinA * curTail;
        const a = Math.min(1, p.alpha * fade * globalAlpha);

        const headRgb = isDark
          ? (isHighQuality && p.warmTint ? '255, 246, 224' : '255, 255, 255')
          : (isHighQuality && p.warmTint ? '148, 92, 42' : '58, 82, 168');
        const tailRgb = isDark
          ? (isHighQuality && p.warmTint ? '252, 198, 134' : '142, 198, 255')
          : (isHighQuality && p.warmTint ? '186, 132, 82' : '106, 132, 214');

        // Pass 1: Soft outer atmospheric glow tail (high quality only)
        if (isHighQuality) {
          const glowGrad = ctx.createLinearGradient(tx, ty, hx, hy);
          glowGrad.addColorStop(0, `rgba(${tailRgb}, 0)`);
          glowGrad.addColorStop(0.65, `rgba(${tailRgb}, ${(a * 0.22).toFixed(3)})`);
          glowGrad.addColorStop(1, `rgba(${tailRgb}, ${(a * 0.42).toFixed(3)})`);
          ctx.strokeStyle = glowGrad;
          ctx.lineWidth = p.width * 3.4;
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(hx, hy);
          ctx.stroke();
        }

        // Pass 2: Crisp bright plasma core streak
        const coreGrad = ctx.createLinearGradient(tx, ty, hx, hy);
        coreGrad.addColorStop(0, `rgba(${tailRgb}, 0)`);
        coreGrad.addColorStop(0.68, `rgba(${tailRgb}, ${(a * 0.65).toFixed(3)})`);
        coreGrad.addColorStop(1, `rgba(${headRgb}, ${a.toFixed(3)})`);
        ctx.strokeStyle = coreGrad;
        ctx.lineWidth = p.width;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        // Pass 3: Luminous radial halo head (high quality) or crisp dot (standard)
        if (isHighQuality) {
          const haloR = p.width * 3.4;
          const haloGrad = ctx.createRadialGradient(hx, hy, 0.5, hx, hy, haloR);
          haloGrad.addColorStop(0, `rgba(${headRgb}, ${a.toFixed(3)})`);
          haloGrad.addColorStop(0.45, `rgba(${tailRgb}, ${(a * 0.45).toFixed(3)})`);
          haloGrad.addColorStop(1, `rgba(${tailRgb}, 0)`);
          ctx.fillStyle = haloGrad;
          ctx.beginPath();
          ctx.arc(hx, hy, haloR, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = `rgba(${headRgb}, ${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(hx, hy, p.width * 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    return {
      configure(cfg) {
        const nextW = Math.max(1, Number(cfg.viewW) || viewW);
        const nextH = Math.max(1, Number(cfg.viewH) || viewH);
        const nextDark = Boolean(cfg.isDark);
        const nextHigh = cfg.quality !== 'standard';
        const nextSeed = (Number(cfg.seed) >>> 0) || simSeed || 1;
        const nextEffect = cfg.effect || 'snow';
        const nextDensity = Number(cfg.density) || 60;

        const seedChanged = nextSeed !== simSeed;
        const effectChanged = nextEffect !== activeEffect;
        const qualityChanged = nextHigh !== isHighQuality;
        viewW = nextW;
        viewH = nextH;
        isDark = nextDark;
        isHighQuality = nextHigh;
        simSeed = nextSeed;

        syncParticles(nextEffect, nextDensity, seedChanged || effectChanged || qualityChanged);
      },

      render(ctx, simTime, dt, speedMul, opacityPct) {
        if (!ctx || viewW <= 0 || viewH <= 0) return;
        ctx.clearRect(0, 0, viewW, viewH);
        const globalAlpha = Math.max(0.05, Math.min(1, (Number(opacityPct) || 75) / 100));

        if (activeEffect === 'maple') drawMaple(ctx, simTime, globalAlpha);
        else if (activeEffect === 'rain') drawRain(ctx, simTime, dt, speedMul, globalAlpha);
        else if (activeEffect === 'sakura') drawSakura(ctx, simTime, globalAlpha);
        else if (activeEffect === 'meteors') drawMeteors(ctx, simTime, globalAlpha);
        else drawSnow(ctx, simTime, globalAlpha);

        ctx.globalAlpha = 1;
      }
    };
  }

  root.BahaAmbientRendererFactory = createAmbientRenderer;
})(typeof globalThis !== 'undefined' ? globalThis : self);
