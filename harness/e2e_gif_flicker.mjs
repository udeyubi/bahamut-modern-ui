/**
 * E2E Verification Script for GIF Flicker & Paint/Compositor Isolation Fixes (Zero-Mock)
 *
 * Target: https://forum.gamer.com.tw/C.php?bsn=60111&snA=105005
 * (Official Bahamut test thread whose 1F #post_324364 natively embeds a 12-frame animated GIF
 *  https://truth.bahamut.com.tw/s01/201706/a89b1022076ec535e0c3506585ce9e13.GIF inside
 *  <a class="photoswipe-image"> and has 12+ floors for single-floor preview & notification wall.)
 *
 * Run via:
 *   node harness/gate.mjs --url "https://forum.gamer.com.tw/C.php?bsn=60111&snA=105005" --strict --e2e-script harness/e2e_gif_flicker.mjs --timeout-ms 45000
 */
class SessionClient {
  constructor(cdp, sessionId) {
    this.cdp = cdp;
    this.sessionId = sessionId;
    this.nextId = 1;
    this.pending = new Map();
    cdp.on('Target.receivedMessageFromTarget', (params) => {
      if (params.sessionId !== this.sessionId) return;
      const msg = JSON.parse(params.message);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.cdp
        .send('Target.sendMessageToTarget', {
          sessionId: this.sessionId,
          message: JSON.stringify({ id, method, params })
        })
        .catch(reject);
    });
  }
  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression: `(async () => { return (${expression}); })()`,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result?.value;
  }
}

function parseMatrixXY(transformStr) {
  if (!transformStr || transformStr === 'none') return { x: 0, y: 0, isNone: true };
  const m2d = transformStr.match(/^matrix\(([^)]+)\)$/);
  if (m2d) {
    const p = m2d[1].split(',').map((n) => parseFloat(n.trim()));
    return { x: p[4], y: p[5], isNone: false };
  }
  const m3d = transformStr.match(/^matrix3d\(([^)]+)\)$/);
  if (m3d) {
    const p = m3d[1].split(',').map((n) => parseFloat(n.trim()));
    return { x: p[12], y: p[13], isNone: false };
  }
  return { x: NaN, y: NaN, isNone: false };
}

export default async function run({ cdp, extensionId, evalJs, realClick, realKey, screenshot, sleep }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg });
  };

  // Track live compositor layers via LayerTree for complete RasterTask attribution (including ::before pseudo-elements)
  let latestLayers = [];
  await cdp.send('DOM.enable');
  await cdp.send('LayerTree.enable');
  cdp.on('LayerTree.layerTreeDidChange', (params) => {
    if (Array.isArray(params?.layers)) {
      latestLayers = params.layers;
    }
  });

  // Ensure all visible lazyload images inside a scope have settled before steady-state Tracing
  // (avoids unrelated bb-skeleton-shimmer CSS animations polluting RasterTask telemetry).
  const settleVisibleLazyloadImages = async (scopeSelector) => {
    await evalJs(`(async () => {
      const root = ${JSON.stringify(scopeSelector)} ? document.querySelector(${JSON.stringify(scopeSelector)}) : document;
      if (!root) return;
      const vh = window.innerHeight || 718;
      const imgs = Array.from(root.querySelectorAll('img.lazyload[data-src], img.lazyloading[data-src]'));
      const pending = [];
      for (const img of imgs) {
        const r = img.getBoundingClientRect();
        if (r.width <= 0 && r.height <= 0) continue;
        if (r.bottom < -100 || r.top > vh + 200) continue;
        const dataSrc = img.getAttribute('data-src');
        if (dataSrc && img.getAttribute('src') !== dataSrc) {
          img.src = dataSrc;
        }
        img.classList.remove('lazyload', 'lazyloading');
        img.classList.add('lazyloaded');
        if (!img.complete) {
          pending.push(new Promise((res) => {
            img.addEventListener('load', res, { once: true });
            img.addEventListener('error', res, { once: true });
            setTimeout(res, 5000);
          }));
        }
      }
      if (pending.length) await Promise.all(pending);
    })()`);
  };

  // Collect Tracing data for a given duration and classify EVERY RasterTask layer:
  // - gifImgRasterTasks: only native IMG layers with independent compositing
  // - nonImgRasterTasks: ANY non-IMG layer (::before pseudo-elements, .c-section__main.c-post,
  //   section.c-section, .bb-x-left, .bb-notice-dialog-card, .bb-wall-card, .bb-notice-wall-track, #document, etc.)
  const traceRasterTasks = async (durationMs = 1500) => {
    const rawEvents = [];
    const onData = (params) => {
      if (Array.isArray(params?.value)) {
        for (const ev of params.value) {
          if (ev.name === 'RasterTask') {
            rawEvents.push(ev);
          }
        }
      }
    };

    let doneResolve;
    const donePromise = new Promise((r) => {
      doneResolve = r;
    });

    let active = true;
    cdp.on('Tracing.dataCollected', (params) => {
      if (active) onData(params);
    });
    cdp.on('Tracing.tracingComplete', () => {
      if (active) doneResolve();
    });

    await cdp.send('Tracing.start', {
      traceConfig: {
        recordMode: 'recordAsMuchAsPossible',
        includedCategories: [
          'cc',
          'devtools.timeline',
          'disabled-by-default-devtools.timeline',
          'disabled-by-default-cc.debug'
        ]
      }
    });

    await sleep(durationMs);
    await cdp.send('Tracing.end');
    await Promise.race([donePromise, sleep(8000)]);
    active = false;

    const countsByLayer = new Map();
    for (const ev of rawEvents) {
      const lid = ev.args?.tileData?.layerId;
      const key = lid !== undefined && lid !== null ? String(lid) : 'unknown';
      countsByLayer.set(key, (countsByLayer.get(key) || 0) + 1);
    }

    const layersById = new Map();
    for (const layer of latestLayers) {
      layersById.set(String(layer.layerId), layer);
    }

    const breakdown = [];
    let gifImgRasterTasks = 0;
    let nonImgRasterTasks = 0;

    for (const [lid, rasterTasks] of countsByLayer.entries()) {
      const layer = layersById.get(lid) || null;
      let nodeName = 'UNKNOWN';
      let cls = '';
      let idAttr = '';
      let srcAttr = '';
      let compositingReasons = [];

      if (layer?.backendNodeId) {
        try {
          const desc = await cdp.send('DOM.describeNode', { backendNodeId: layer.backendNodeId });
          const n = desc?.node;
          if (n) {
            nodeName = n.nodeName || n.localName || 'UNKNOWN';
            const attrs = n.attributes || [];
            for (let i = 0; i < attrs.length; i += 2) {
              if (attrs[i] === 'id') idAttr = attrs[i + 1];
              if (attrs[i] === 'class') cls = attrs[i + 1];
              if (attrs[i] === 'src') srcAttr = attrs[i + 1];
            }
          }
        } catch (_) {}
      }

      if (layer) {
        try {
          const cr = await cdp.send('LayerTree.compositingReasons', { layerId: String(layer.layerId) });
          compositingReasons = cr?.compositingReasonIds || cr?.compositingReasons || [];
        } catch (_) {}
      }

      const entry = {
        layerId: lid,
        nodeName,
        cls,
        id: idAttr,
        ...(srcAttr ? { src: srcAttr } : {}),
        width: Math.round(layer?.width || 0),
        height: Math.round(layer?.height || 0),
        compositingReasons,
        rasterTasks
      };
      breakdown.push(entry);

      if (nodeName.toUpperCase() === 'IMG') {
        gifImgRasterTasks += rasterTasks;
      } else {
        nonImgRasterTasks += rasterTasks;
      }
    }

    breakdown.sort((a, b) => b.rasterTasks - a.rasterTasks);

    return {
      totalRasterTasks: rawEvents.length,
      gifImgRasterTasks,
      nonImgRasterTasks,
      breakdown
    };
  };

  // Helper: arm 0/50/150/400ms transition sampler on modal backdrop & surface
  const armTransitionSampler = async (backdropSel, surfaceSel, targetOpen) => {
    await evalJs(`(() => {
      window.__bbGifSampler?.stop?.();
      const samples = [];
      let triggered = false;
      const timers = [];
      const snap = (el, t) => {
        const cs = getComputedStyle(el);
        const surf = el.querySelector(${JSON.stringify(surfaceSel)});
        const scs = surf ? getComputedStyle(surf) : null;
        samples.push({
          t,
          open: el.classList.contains('bb-open'),
          opacity: parseFloat(cs.opacity),
          visibility: cs.visibility,
          transform: scs ? scs.transform : null
        });
      };
      const check = () => {
        const el = document.querySelector(${JSON.stringify(backdropSel)});
        if (!el || triggered) return;
        if (el.classList.contains('bb-open') === ${JSON.stringify(targetOpen)}) {
          triggered = true;
          obs.disconnect();
          snap(el, 0);
          for (const ms of [50, 150, 400]) {
            timers.push(setTimeout(() => snap(el, ms), ms));
          }
        }
      };
      const obs = new MutationObserver(check);
      obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      window.__bbGifSampler = {
        get: () => samples,
        stop: () => {
          obs.disconnect();
          timers.forEach(clearTimeout);
        }
      };
    })()`);
  };

  const readSampler = async () => {
    const out = await evalJs(`window.__bbGifSampler?.get?.() || []`);
    await evalJs(`window.__bbGifSampler?.stop?.()`);
    return out;
  };

  // 0. Set target viewport 1536x718 @ DPR 1.25 and Dark Theme
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1536,
    height: 718,
    deviceScaleFactor: 1.25,
    mobile: false
  });
  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(400);

  // Open popup helper target so we can configure & later reset chrome.storage without navigating C.php
  const popupUrl = `chrome-extension://${extensionId}/src/popup.html`;
  const { targetId: popupTargetId } = await cdp.send('Target.createTarget', { url: popupUrl });
  const { sessionId: popupSessionId } = await cdp.send('Target.attachToTarget', {
    targetId: popupTargetId,
    flatten: false
  });
  const popup = new SessionClient(cdp, popupSessionId);
  await popup.send('Page.enable');
  await sleep(400);

  const setGlassWallpaper = async () => {
    return popup.evalJs(`(async () => {
      const c = document.createElement('canvas');
      c.width = 960;
      c.height = 540;
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 960, 540);
      g.addColorStop(0, '#0f172a');
      g.addColorStop(0.5, '#1e3a5f');
      g.addColorStop(1, '#312e81');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 960, 540);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(760, 220, 140, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f472b6';
      ctx.beginPath();
      ctx.arc(240, 380, 110, 0, Math.PI * 2);
      ctx.fill();
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const file = new File([blob], 'gif-flicker-test-bg.png', { type: 'image/png' });
      const processed = await window.BahaBgPatternCore.processImageFile(file);
      await new Promise((r) => chrome.storage.local.set({ bb_bg_pattern_gallery_v1: [processed] }, r));
      await new Promise((r) => chrome.storage.sync.set({
        bb_bg_pattern_settings: {
          enabled: true,
          fitMode: 'cover',
          overlay: 'left-fade',
          bgOpacity: 100,
          cardOpacity: 72,
          cardBlur: true,
          motionEffect: false,
          rotateMode: 'fixed',
          activeImageId: processed.id
        }
      }, r));
      return { ok: true, id: processed.id };
    })()`);
  };

  const resetGlassWallpaper = async () => {
    return popup.evalJs(`(async () => {
      await new Promise((r) => chrome.storage.local.remove(['bb_bg_pattern_gallery_v1', 'bb_bg_pattern_custom_img'], r));
      await new Promise((r) => chrome.storage.sync.remove(['bb_bg_pattern_settings'], r));
      return { ok: true };
    })()`);
  };

  try {
    const bgRes = await setGlassWallpaper();
    assert(bgRes.ok, 'Enabled custom wallpaper with frosted glass blur via chrome.storage', bgRes);

    // Bring C.php tab back to front & wait for wallpaper activation
    await cdp.send('Page.bringToFront');
    await sleep(900);

    // Locate the REAL native animated GIF embedded on C.php (zero synthetic DOM injection!)
    const gifInfo = await evalJs(`(async () => {
      const posts = Array.from(document.querySelectorAll('.main-container__center section.c-section.bb-x-card[id^="post_"]'));
      let targetPost = null;
      let gifImg = null;
      for (const post of posts) {
        const imgs = Array.from(post.querySelectorAll('.c-article__content a.photoswipe-image > img'));
        const found = imgs.find((img) => {
          const u = img.getAttribute('src') || img.getAttribute('data-src') || '';
          return /\\.gif(?:[?#]|$)/i.test(u) && !/\\/editor\\/emotion\\//i.test(u) && !/i2\\.bahamut\\.com\\.tw\\//i.test(u);
        });
        if (found) {
          targetPost = post;
          gifImg = found;
          break;
        }
      }
      if (!targetPost || !gifImg) {
        return { ok: false, reason: 'native-gif-not-found', postCount: posts.length };
      }

      // Scroll native GIF into viewport so lazysizes loads it naturally; if still pending, wait for load
      gifImg.scrollIntoView({ behavior: 'instant', block: 'center' });
      const dataSrc = gifImg.getAttribute('data-src');
      if (dataSrc && gifImg.getAttribute('src') !== dataSrc) {
        gifImg.src = dataSrc;
        gifImg.classList.remove('lazyload', 'lazyloading');
        gifImg.classList.add('lazyloaded');
      }
      if (!gifImg.complete || gifImg.naturalWidth === 0) {
        await new Promise((r) => {
          gifImg.addEventListener('load', r, { once: true });
          gifImg.addEventListener('error', r, { once: true });
          setTimeout(r, 8000);
        });
      }
      const r = gifImg.getBoundingClientRect();
      return {
        ok: true,
        postId: targetPost.id,
        sn: targetPost.id.replace(/^post_/, ''),
        src: gifImg.currentSrc || gifImg.src,
        complete: gifImg.complete,
        naturalWidth: gifImg.naturalWidth,
        naturalHeight: gifImg.naturalHeight,
        rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
      };
    })()`);
    assert(
      gifInfo.ok && gifInfo.complete && gifInfo.naturalWidth > 0,
      `Located & loaded REAL native animated GIF on C.php (postId=${gifInfo.postId}, src=${gifInfo.src})`,
      gifInfo
    );

    // Settle all visible lazyload images on the page before steady-state trace
    await settleVisibleLazyloadImages('.main-container__center');
    await sleep(400);

    // =========================================================================
    // Scenario A: Main Page Frosted Glass Card + Native GIF Layer Isolation
    // =========================================================================
    const mainCheck = await evalJs(`(() => {
      const html = document.documentElement;
      const post = document.getElementById(${JSON.stringify(gifInfo.postId)});
      const card = post?.querySelector(':scope > .c-section__main.c-post');
      const cardCs = card ? getComputedStyle(card) : null;
      const beforeCs = card ? getComputedStyle(card, '::before') : null;
      const gifImg = Array.from(post?.querySelectorAll('.c-article__content a.photoswipe-image > img') || [])
        .find((img) => /\\.gif(?:[?#]|$)/i.test(img.currentSrc || img.src || ''));
      const gifCs = gifImg ? getComputedStyle(gifImg) : null;
      const wrap = gifImg?.closest('a.photoswipe-image');
      const wrapCs = wrap ? getComputedStyle(wrap) : null;

      // Check real native avatars (.gamercard) & any real native emoticons on the page (zero synthetic probes)
      const avatars = Array.from(document.querySelectorAll('.main-container__center [id^="Commendlist_"] img.gamercard'));
      const allAvatarsExcluded = avatars.every((el) => {
        const cs = getComputedStyle(el);
        return cs.transform === 'none' && cs.backfaceVisibility === 'visible';
      });
      const emoticons = Array.from(document.querySelectorAll(
        '.main-container__center .c-article__content img[src*="/editor/emotion/"], .main-container__center .c-article__content img[src*="i2.bahamut.com.tw/"]'
      ));
      const allEmoticonsExcluded = emoticons.every((el) => {
        const cs = getComputedStyle(el);
        return cs.transform === 'none' && cs.backfaceVisibility === 'visible';
      });

      return {
        postId: post?.id || null,
        gifSrc: gifImg?.currentSrc || gifImg?.src || null,
        bgActive: html.getAttribute('data-bb-bg-active'),
        bgGlass: html.getAttribute('data-bb-bg-glass'),
        cardBg: cardCs?.backgroundColor,
        cardBackdrop: cardCs?.backdropFilter || cardCs?.webkitBackdropFilter,
        cardIsolation: cardCs?.isolation,
        cardPosition: cardCs?.position,
        beforeContent: beforeCs?.content,
        beforeBg: beforeCs?.backgroundColor,
        beforeBackdrop: beforeCs?.backdropFilter || beforeCs?.webkitBackdropFilter,
        beforeZIndex: beforeCs?.zIndex,
        beforePointerEvents: beforeCs?.pointerEvents,
        beforeRadius: beforeCs?.borderRadius,
        gifTransform: gifCs?.transform,
        gifBackface: gifCs?.backfaceVisibility,
        wrapContain: wrapCs?.contain,
        wrapDisplay: wrapCs?.display,
        avatarCount: avatars.length,
        allAvatarsExcluded,
        emoticonCount: emoticons.length,
        allEmoticonsExcluded
      };
    })()`);

    assert(mainCheck.bgActive === '1' && mainCheck.bgGlass === '1', 'Main C.php has active wallpaper & glass mode', mainCheck);
    assert(
      mainCheck.cardBackdrop === 'none' &&
        mainCheck.cardIsolation === 'isolate' &&
        mainCheck.cardBg === 'rgba(0, 0, 0, 0)',
      'Main .c-section__main.c-post has backdrop-filter:none, isolation:isolate, and transparent background',
      mainCheck
    );
    assert(
      mainCheck.beforeBackdrop?.includes('blur(10px)') &&
        mainCheck.beforeBackdrop?.includes('saturate(1.4)') &&
        mainCheck.beforeBg?.startsWith('rgba(28, 28, 31,') &&
        mainCheck.beforeZIndex === '-1' &&
        mainCheck.beforePointerEvents === 'none',
      'Main .c-section__main.c-post::before carries dark frosted glass blur(10px) saturate(1.4) at z-index:-1',
      mainCheck
    );
    assert(
      mainCheck.gifTransform &&
        mainCheck.gifTransform !== 'none' &&
        mainCheck.gifBackface === 'hidden',
      `Main page native GIF <img> is promoted to an independent GPU layer (postId=${mainCheck.postId}, src=${mainCheck.gifSrc})`,
      mainCheck
    );
    assert(
      mainCheck.wrapContain === 'paint',
      'Main page native GIF wrapper a.photoswipe-image has contain:paint',
      mainCheck
    );
    assert(
      mainCheck.allAvatarsExcluded && mainCheck.allEmoticonsExcluded,
      `Native comment avatars (${mainCheck.avatarCount}) and emoticons (${mainCheck.emoticonCount}) are NOT promoted to GPU layers`,
      mainCheck
    );

    // Screenshot dark main page frosted card + native GIF
    await screenshot('harness/.artifacts/verify_gif_main_dark.png');

    // Trace 1500ms of live native GIF playback on main page frosted glass card
    await sleep(300);
    const traceMain = await traceRasterTasks(1500);
    assert(
      traceMain.gifImgRasterTasks > 0 && traceMain.nonImgRasterTasks === 0,
      `Main frosted card steady-state invariant: gifImgRasterTasks=${traceMain.gifImgRasterTasks} > 0 AND nonImgRasterTasks=${traceMain.nonImgRasterTasks} === 0`,
      traceMain
    );

    // Quick light-mode check on main page ::before glass & screenshot
    await evalJs(`document.documentElement.setAttribute('data-theme', 'light')`);
    await sleep(250);
    const mainLightBeforeBg = await evalJs(`(() => {
      const card = document.querySelector('#${gifInfo.postId} > .c-section__main.c-post');
      return card ? getComputedStyle(card, '::before').backgroundColor : null;
    })()`);
    assert(
      mainLightBeforeBg?.startsWith('rgba(255, 255, 255,'),
      'Light mode .c-section__main.c-post::before uses translucent white rgba(255, 255, 255, ...)',
      { mainLightBeforeBg }
    );
    await screenshot('harness/.artifacts/verify_gif_main_light.png');

    // Restore Dark mode for Scenario B1 & B2
    await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
    await sleep(200);

    // =========================================================================
    // Scenario B1: Real Single-Floor Quick Preview (live Co.php?bsn=60111&sn=324364)
    // =========================================================================
    const bsn = await evalJs(`new URL(location.href).searchParams.get('bsn') || '60111'`);
    const targetCoUrl = `https://forum.gamer.com.tw/Co.php?bsn=${bsn}&sn=${gifInfo.sn}`;

    // Trigger notice-preview dialog via a real click on a .member-service__content link inside native .notice-popover
    const popoverReady = await evalJs(`(() => {
      const pop = document.querySelector('.notice-popover');
      if (!pop) return { ok: false, reason: 'no-notice-popover' };
      pop.dataset.bbOrigDisplay = pop.style.display || '';
      pop.style.display = 'block';
      let testItem = pop.querySelector('.bb-gif-test-notice-link');
      if (!testItem) {
        testItem = document.createElement('a');
        testItem.className = 'member-service__content bb-gif-test-notice-link';
        testItem.href = ${JSON.stringify(targetCoUrl)};
        testItem.textContent = '原生 GIF 單樓預覽驗證';
        testItem.style.cssText = 'position:fixed;top:12px;left:12px;z-index:99999;padding:4px 8px;background:#117e96;color:#fff;';
        pop.appendChild(testItem);
      }
      return { ok: true };
    })()`);
    assert(popoverReady.ok, 'Mounted trigger link in native .notice-popover for live Co.php single-floor preview', popoverReady);

    await armTransitionSampler('.bb-notice-dialog-backdrop:not(.bb-notice-wall-backdrop)', '.bb-notice-dialog-card', true);
    await realClick('.bb-gif-test-notice-link', { scrollIntoView: false });
    await evalJs(`(() => {
      const pop = document.querySelector('.notice-popover');
      if (pop) {
        pop.querySelector('.bb-gif-test-notice-link')?.remove();
        pop.style.display = pop.dataset.bbOrigDisplay || '';
        delete pop.dataset.bbOrigDisplay;
      }
    })()`);

    // Wait for real Co.php fetch & NATIVE animated GIF load inside quick preview (zero synthetic injection!)
    const t0 = Date.now();
    while (Date.now() - t0 < 12000) {
      const ready = await evalJs(`(() => {
        const dlg = document.querySelector('.bb-notice-dialog-backdrop.bb-open:not(.bb-notice-wall-backdrop)');
        const imgs = Array.from(dlg?.querySelectorAll('.bb-x-left .c-article__content a.photoswipe-image > img') || []);
        const gif = imgs.find((img) => /\\.gif(?:[?#]|$)/i.test(img.currentSrc || img.src || ''));
        return Boolean(gif && gif.complete && gif.naturalWidth > 0);
      })()`);
      if (ready) break;
      await sleep(200);
    }
    await sleep(500);

    const previewOpenSamples = await readSampler();
    assert(
      previewOpenSamples.length === 4 &&
        previewOpenSamples[0].opacity < 0.95 &&
        previewOpenSamples[3].opacity === 1 &&
        previewOpenSamples[3].transform === 'none',
      'Single-floor preview opens smoothly (0/50/150/400ms) and releases surface transform to "none"',
      previewOpenSamples
    );

    const previewCheck = await evalJs(`(() => {
      const dlg = document.querySelector('.bb-notice-dialog-backdrop.bb-open:not(.bb-notice-wall-backdrop)');
      const card = dlg?.querySelector('.bb-notice-dialog-card');
      const sec = dlg?.querySelector('section.c-section[id^="post_"]');
      const post = dlg?.querySelector('.bb-notice-dialog-body .c-section__main.c-post');
      const left = dlg?.querySelector('.bb-notice-dialog-body .bb-x-left');
      const gifImg = Array.from(left?.querySelectorAll('.c-article__content a.photoswipe-image > img') || [])
        .find((img) => /\\.gif(?:[?#]|$)/i.test(img.currentSrc || img.src || ''));
      if (gifImg) gifImg.scrollIntoView({ behavior: 'instant', block: 'center' });
      const wrap = gifImg?.closest('a.photoswipe-image');
      return {
        postId: sec?.id || null,
        gifSrc: gifImg?.currentSrc || gifImg?.src || null,
        cardTransform: card ? getComputedStyle(card).transform : null,
        postBackdrop: post ? (getComputedStyle(post).backdropFilter || getComputedStyle(post).webkitBackdropFilter) : null,
        leftBgDark: left ? getComputedStyle(left).backgroundColor : null,
        leftContain: left ? getComputedStyle(left).contain : null,
        wrapDisplay: wrap ? getComputedStyle(wrap).display : null,
        wrapContain: wrap ? getComputedStyle(wrap).contain : null,
        gifTransform: gifImg ? getComputedStyle(gifImg).transform : null,
        gifBackface: gifImg ? getComputedStyle(gifImg).backfaceVisibility : null,
        gifComplete: gifImg ? gifImg.complete : false,
        gifNaturalW: gifImg ? gifImg.naturalWidth : 0
      };
    })()`);

    assert(
      previewCheck.gifComplete && previewCheck.gifNaturalW > 0,
      `Quick preview loaded REAL native animated GIF inside .bb-x-left (postId=${previewCheck.postId}, src=${previewCheck.gifSrc})`,
      previewCheck
    );
    assert(previewCheck.postBackdrop === 'none', 'Quick preview .c-section__main.c-post has ZERO backdrop-filter leakage', previewCheck);
    assert(
      previewCheck.leftBgDark === 'rgb(28, 28, 30)' && previewCheck.leftContain === 'paint',
      'Quick preview .bb-x-left has solid dark background rgb(28, 28, 30) and contain:paint',
      previewCheck
    );
    assert(previewCheck.cardTransform === 'none', 'Quick preview card resting transform is "none" (no residual matrix layer)', previewCheck);
    assert(
      previewCheck.wrapDisplay === 'inline-block' &&
        previewCheck.wrapContain === 'paint' &&
        previewCheck.gifTransform &&
        previewCheck.gifTransform !== 'none' &&
        previewCheck.gifBackface === 'hidden',
      'Quick preview native GIF wrapper is inline-block + contain:paint and GIF <img> has GPU layer',
      previewCheck
    );

    await settleVisibleLazyloadImages('.bb-notice-dialog-backdrop.bb-open:not(.bb-notice-wall-backdrop)');
    await screenshot('harness/.artifacts/verify_gif_preview_dark.png');

    // Trace 1500ms of live native GIF playback inside Quick Preview (strict nonImgRasterTasks === 0!)
    await sleep(300);
    const tracePreview = await traceRasterTasks(1500);
    assert(
      tracePreview.gifImgRasterTasks > 0 && tracePreview.nonImgRasterTasks === 0,
      `Quick preview steady-state invariant: gifImgRasterTasks=${tracePreview.gifImgRasterTasks} > 0 AND nonImgRasterTasks=${tracePreview.nonImgRasterTasks} === 0`,
      tracePreview
    );

    // Verify Light mode solid background on .bb-x-left + screenshot
    await evalJs(`document.documentElement.setAttribute('data-theme', 'light')`);
    await sleep(200);
    const previewLightBg = await evalJs(`(() => {
      const left = document.querySelector('.bb-notice-dialog-backdrop.bb-open:not(.bb-notice-wall-backdrop) .bb-x-left');
      return left ? getComputedStyle(left).backgroundColor : null;
    })()`);
    assert(
      previewLightBg === 'rgb(255, 255, 255)',
      'Quick preview .bb-x-left has solid light background rgb(255, 255, 255)',
      { previewLightBg }
    );
    await screenshot('harness/.artifacts/verify_gif_preview_light.png');

    // Close Quick Preview with mid-transition sampling
    await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
    await armTransitionSampler('.bb-notice-dialog-backdrop:not(.bb-notice-wall-backdrop)', '.bb-notice-dialog-card', false);
    await realClick('.bb-notice-dialog-backdrop.bb-open:not(.bb-notice-wall-backdrop) .bb-modal-close', { scrollIntoView: false });
    await sleep(500);
    const previewCloseSamples = await readSampler();
    assert(
      previewCloseSamples.length === 4 &&
        previewCloseSamples[3].opacity === 0 &&
        previewCloseSamples[3].visibility === 'hidden',
      'Single-floor preview closes smoothly without flicker across 0/50/150/400ms',
      previewCloseSamples
    );

    // =========================================================================
    // Scenario B2: Notification Feed Wall at index=1 (1536x718, DPR 1.25)
    // =========================================================================
    const allPostSns = await evalJs(`(() => {
      return Array.from(document.querySelectorAll('.main-container__center section.c-section[id^="post_"]'))
        .map((p) => p.id.replace(/^post_/, ''))
        .filter((sn) => /^\\d+$/.test(sn));
    })()`);
    const otherSn = allPostSns.find((s) => s !== gifInfo.sn);
    assert(Boolean(otherSn), 'Found a second real floor sn on thread for wall index=0', { allPostSns, gifSn: gifInfo.sn });

    // Intercept ONLY navigation_notification.php?type=0; Co.php fetches hit live Bahamut!
    const wallPayload = {
      data: {
        list: [
          {
            new: true,
            url: `https://forum.gamer.com.tw/Co.php?bsn=${bsn}&sn=${otherSn}`,
            message: '第一則通知（index=0）',
            date: '1 分鐘前',
            image: '',
            notificationKey: 'gif_wall_0',
            switch: { onoff: true, name: 'ForumGp', id: 9001 }
          },
          {
            new: true,
            url: `https://forum.gamer.com.tw/Co.php?bsn=${bsn}&sn=${gifInfo.sn}`,
            message: '第二則原生 GIF 通知（index=1）',
            date: '2 分鐘前',
            image: '',
            notificationKey: 'gif_wall_1',
            switch: { onoff: true, name: 'ForumComment', id: 9002 }
          }
        ]
      }
    };

    await cdp.send('Fetch.enable', {
      patterns: [{ urlPattern: '*navigation_notification.php*', requestStage: 'Request' }]
    });
    let fetchInterceptActive = true;
    cdp.on('Fetch.requestPaused', async (params) => {
      if (!fetchInterceptActive) return;
      const bodyBase64 = Buffer.from(JSON.stringify(wallPayload), 'utf8').toString('base64');
      try {
        await cdp.send('Fetch.fulfillRequest', {
          requestId: params.requestId,
          responseCode: 200,
          responseHeaders: [
            { name: 'Content-Type', value: 'application/json; charset=utf-8' },
            { name: 'Access-Control-Allow-Origin', value: 'https://forum.gamer.com.tw' },
            { name: 'Access-Control-Allow-Credentials', value: 'true' }
          ],
          body: bodyBase64
        });
      } catch (_) {}
    });

    // Show unread badge so the floating pill activates cleanly
    await evalJs(`(() => {
      const nav = document.querySelector('.main-nav');
      let acct = nav?.querySelector('.member-popover__account');
      if (!acct && nav) {
        acct = document.createElement('span');
        acct.className = 'member-popover__account bb-test-account';
        acct.style.display = 'none';
        nav.appendChild(acct);
      }
      if (acct) acct.textContent = 'bbtestuser';
      let badge = document.querySelector('.main-nav .tool__icon.icon-notice ~ .notification-badge');
      if (!badge && nav) {
        const btn = document.createElement('button');
        btn.className = 'main-nav__btn bb-test-notice-btn';
        btn.type = 'button';
        btn.innerHTML = '<div class="tool__icon icon-notice"></div><data style="display: inline-block;" class="notification-badge nav-notification-badge" value="2">2</data>';
        nav.appendChild(btn);
      } else if (badge) {
        badge.textContent = '2';
        badge.setAttribute('value', '2');
        badge.style.display = 'inline-block';
      }
    })()`);
    await sleep(300);

    await realClick('.bb-unread-wall-pill', { scrollIntoView: false });
    await sleep(1600);

    // Switch to Card 1 (index=1, the native GIF floor Co.php?bsn=60111&sn=324364!)
    await realClick('.bb-wall-edge-btn--next', { scrollIntoView: false });

    // Wait for slide transition (340ms) + REAL native GIF loaded inside Card 1 (zero synthetic injection!)
    const t1 = Date.now();
    while (Date.now() - t1 < 12000) {
      const ready = await evalJs(`(() => {
        const card = document.querySelector('.bb-notice-wall-slot[data-bb-wall-slot="1"] .bb-wall-card.bb-wall-card--active');
        const imgs = Array.from(card?.querySelectorAll('.bb-x-left .c-article__content a.photoswipe-image > img') || []);
        const gif = imgs.find((img) => /\\.gif(?:[?#]|$)/i.test(img.currentSrc || img.src || ''));
        return Boolean(gif && gif.complete && gif.naturalWidth > 0);
      })()`);
      if (ready) break;
      await sleep(200);
    }
    await sleep(600);

    const wallCheck = await evalJs(`(() => {
      const track = document.querySelector('.bb-notice-wall-track');
      const slot1 = document.querySelector('.bb-notice-wall-slot[data-bb-wall-slot="1"]');
      const card1 = slot1?.querySelector('.bb-wall-card');
      const sec1 = card1?.querySelector('section.c-section[id^="post_"]');
      const post1 = card1?.querySelector('.bb-notice-dialog-body .c-section__main.c-post');
      const left1 = card1?.querySelector('.bb-notice-dialog-body .bb-x-left');
      const gif1 = Array.from(left1?.querySelectorAll('.c-article__content a.photoswipe-image > img') || [])
        .find((img) => /\\.gif(?:[?#]|$)/i.test(img.currentSrc || img.src || ''));
      if (gif1) gif1.scrollIntoView({ behavior: 'instant', block: 'center' });
      const slotRect = slot1 ? slot1.getBoundingClientRect() : null;
      return {
        postId: sec1?.id || null,
        gifSrc: gif1?.currentSrc || gif1?.src || null,
        gifComplete: gif1 ? gif1.complete : false,
        gifNaturalW: gif1 ? gif1.naturalWidth : 0,
        trackTransform: track ? getComputedStyle(track).transform : null,
        trackInlineTransform: track ? track.style.transform : null,
        trackPaddingTop: track ? getComputedStyle(track).paddingTop : null,
        activeCardTransform: card1 ? getComputedStyle(card1).transform : null,
        activeCardClass: card1 ? card1.classList.contains('bb-wall-card--active') : false,
        postBackdrop: post1 ? (getComputedStyle(post1).backdropFilter || getComputedStyle(post1).webkitBackdropFilter) : null,
        leftBg: left1 ? getComputedStyle(left1).backgroundColor : null,
        leftContain: left1 ? getComputedStyle(left1).contain : null,
        slotTop: slotRect ? slotRect.top : NaN,
        slotHeight: slotRect ? slotRect.height : NaN
      };
    })()`);

    const trackXY = parseMatrixXY(wallCheck.trackTransform);
    assert(
      wallCheck.activeCardClass && wallCheck.gifComplete && wallCheck.gifNaturalW > 0,
      `Notification wall index=1 loaded REAL native animated GIF (postId=${wallCheck.postId}, src=${wallCheck.gifSrc})`,
      wallCheck
    );
    assert(wallCheck.activeCardTransform === 'none', 'Active wall card resting transform is "none"', wallCheck);
    assert(
      Number.isFinite(trackXY.y) && trackXY.y < -100 && Number.isInteger(trackXY.y),
      `Wall trackEl Y translation is an exact integer CSS px at 1536x718 dpr=1.25 (matrixY=${trackXY.y})`,
      { wallCheck, trackXY }
    );
    assert(
      wallCheck.postBackdrop === 'none' &&
        wallCheck.leftBg === 'rgb(28, 28, 30)' &&
        wallCheck.leftContain === 'paint',
      'Wall card .c-post has backdrop-filter:none and .bb-x-left has solid dark bg + contain:paint',
      wallCheck
    );

    await settleVisibleLazyloadImages('.bb-notice-wall-backdrop.bb-open');

    // Trace 1500ms of live native GIF playback inside Notification Wall Card 1 (strict nonImgRasterTasks === 0!)
    await sleep(300);
    const traceWall = await traceRasterTasks(1500);
    assert(
      traceWall.gifImgRasterTasks > 0 && traceWall.nonImgRasterTasks === 0,
      `Notification wall index=1 steady-state invariant: gifImgRasterTasks=${traceWall.gifImgRasterTasks} > 0 AND nonImgRasterTasks=${traceWall.nonImgRasterTasks} === 0`,
      traceWall
    );

    // Resize viewport while wall is open -> verify trackEl re-syncs to new exact integer CSS px
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1536,
      height: 750,
      deviceScaleFactor: 1.25,
      mobile: false
    });
    await sleep(250);
    const wallAfterResize = await evalJs(`(() => {
      const track = document.querySelector('.bb-notice-wall-track');
      return { transform: track ? getComputedStyle(track).transform : null };
    })()`);
    const resizeXY = parseMatrixXY(wallAfterResize.transform);
    assert(
      Number.isInteger(resizeXY.y) && resizeXY.y !== trackXY.y,
      `Wall trackEl dynamically recomputed integer Y offset on viewport resize (${trackXY.y} -> ${resizeXY.y})`,
      { before: trackXY.y, after: resizeXY.y }
    );

    // Restore viewport & close wall
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1536,
      height: 718,
      deviceScaleFactor: 1.25,
      mobile: false
    });
    await sleep(150);
    await realKey('Escape');
    await sleep(300);
    const wallClosed = await evalJs(`!document.querySelector('.bb-notice-wall-backdrop')?.classList.contains('bb-open')`);
    assert(wallClosed, 'Notification wall closed cleanly on Escape');

    fetchInterceptActive = false;
    await cdp.send('Fetch.disable').catch(() => {});

    // Cleanup: clear chrome.storage wallpaper settings and confirm page returns to default
    await resetGlassWallpaper();
    await sleep(400);
    const afterCleanup = await evalJs(`(() => ({
      active: document.documentElement.getAttribute('data-bb-bg-active'),
      glass: document.documentElement.getAttribute('data-bb-bg-glass')
    }))()`);
    assert(
      afterCleanup.active === null && afterCleanup.glass === null,
      'Cleaned up test wallpaper settings and restored default chrome.storage state',
      afterCleanup
    );

    return {
      ok: true,
      nativeGif: { postId: gifInfo.postId, src: gifInfo.src },
      checksCount: checks.length,
      traces: {
        main: traceMain,
        preview: tracePreview,
        wall: traceWall
      },
      checks
    };
  } finally {
    await resetGlassWallpaper().catch(() => {});
    await cdp.send('Fetch.disable').catch(() => {});
    await cdp.send('Target.closeTarget', { targetId: popupTargetId }).catch(() => {});
  }
}
