/**
 * E2E Verification Script for Custom Forum Background Gallery, Carousel & Glass Cards
 *
 * Run via:
 *   node harness/gate.mjs --url "https://forum.gamer.com.tw/B.php?bsn=60030" --strict --e2e-script harness/e2e_bg_pattern.mjs --screenshot harness/.artifacts/verify_bg_gate.png
 */
export default async function run({ cdp, evalJs, realClick, screenshot, sleep, extensionId }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg, detail });
  };

  await sleep(600);

  // 1. Verify initial default state on B.php (disabled by default)
  const initB = await evalJs(`(() => ({
    active: document.documentElement.getAttribute('data-bb-bg-active'),
    glass: document.documentElement.getAttribute('data-bb-bg-glass')
  }))()`);
  assert(initB.active === null && initB.glass === null, 'B.php starts without active background or glass mode', initB);

  // 2. Open popup and verify initial UI
  const popupUrl = `chrome-extension://${extensionId}/src/popup.html`;
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 356,
    height: 820,
    deviceScaleFactor: 2,
    mobile: false
  });
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'dark' }]
  });
  await cdp.send('Page.navigate', { url: popupUrl });
  await sleep(600);

  const popupInit = await evalJs(`(() => ({
    tabCount: document.querySelectorAll('.bb-tab[role="tab"]').length,
    tabLabels: Array.from(document.querySelectorAll('.bb-tab[role="tab"]')).map((b) => b.textContent.trim()),
    personalizeHiddenInitially: document.getElementById('tabPanelPersonalize')?.hidden,
    hasSection: Boolean(document.getElementById('bgPatternSection')),
    enabledChecked: document.getElementById('bgEnabledToggle')?.checked,
    subHidden: document.getElementById('bgPatternSubSettings')?.hidden,
    badge: document.getElementById('bgPatternCurrentLabel')?.textContent?.trim(),
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth
  }))()`);
  assert(popupInit.tabCount === 4 && popupInit.tabLabels[1] === '個人化', 'Popup renders 4 tabs with 個人化 as tab 2', popupInit);
  assert(popupInit.personalizeHiddenInitially === true, '個人化 panel starts hidden while 一般設定 is active', popupInit);
  assert(popupInit.hasSection && popupInit.enabledChecked === false && popupInit.subHidden === true, 'Background gallery starts disabled', popupInit);
  assert(!popupInit.overflowX, 'Popup has zero horizontal overflow', popupInit);

  // Switch to 個人化 tab via realClick
  await realClick('#tabBtnPersonalize');
  await sleep(180);
  await realClick('label[for="bgEnabledToggle"]');
  await sleep(250);

  // Generate 3 distinct wallpapers and store in bb_bg_pattern_gallery_v1
  const galleryRes = await evalJs(`(async () => {
    const makeWallpaper = async (name, c1, c2, accent) => {
      const c = document.createElement('canvas');
      c.width = 640;
      c.height = 360;
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 640, 360);
      g.addColorStop(0, c1);
      g.addColorStop(1, c2);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 640, 360);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(500, 175, 92, 0, Math.PI * 2);
      ctx.fill();
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const file = new File([blob], name, { type: 'image/png' });
      return window.BahaBgPatternCore.processImageFile(file);
    };

    const g1 = await makeWallpaper('ocean-sunset.png', '#0f2027', '#2c5364', '#38bdf8');
    const g2 = await makeWallpaper('violet-moon.png', '#0b1021', '#3b1d5a', '#fde68a');
    const g3 = await makeWallpaper('emerald-night.png', '#062019', '#134e4a', '#34d399');

    await new Promise((r) => chrome.storage.local.set({ bb_bg_pattern_gallery_v1: [g1, g2, g3] }, r));
    await new Promise((r) => chrome.storage.sync.set({
      bb_bg_pattern_settings: {
        enabled: true,
        fitMode: 'right-fill',
        overlay: 'left-fade',
        bgOpacity: 100,
        cardOpacity: 72,
        cardBlur: true,
        motionEffect: true,
        rotateMode: 'interval',
        rotateIntervalSec: 30,
        rotateShuffle: true,
        activeImageId: g1.id
      }
    }, r));
    await new Promise((r) => setTimeout(r, 250));

    return {
      ids: [g1.id, g2.id, g3.id],
      thumbCount: document.querySelectorAll('#bgGalleryGrid .bb-bg-thumb[data-image-id]').length,
      hasAddTile: Boolean(document.querySelector('#bgGalleryGrid .bb-bg-thumb-add')),
      counter: document.getElementById('bgPreviewCounter')?.textContent?.trim(),
      badge: document.getElementById('bgPatternCurrentLabel')?.textContent?.trim(),
      intervalHidden: document.getElementById('bgIntervalSettings')?.hidden,
      dotCount: document.querySelectorAll('#bgRotateIntervalDots .bb-bg-step-dot').length,
      filledDotCount: document.querySelectorAll('#bgRotateIntervalDots .bb-bg-step-dot.is-filled').length,
      intervalVal: document.getElementById('bgRotateIntervalVal')?.textContent?.trim(),
      creditHidden: document.getElementById('bgRightFillCredit')?.hidden,
      creditSingleLine: (() => {
        const credit = document.getElementById('bgRightFillCredit');
        const label = document.querySelector('label[for="bgCustomFitSelect"]');
        if (!credit || !label) return false;
        const cRect = credit.getBoundingClientRect();
        const lRect = label.getBoundingClientRect();
        return credit.getClientRects().length === 1 && Math.abs(cRect.top - lRect.top) < 6;
      })(),
      quotaMeta: document.getElementById('bgGalleryMeta')?.textContent?.trim(),
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth
    };
  })()`);

  assert(galleryRes.thumbCount === 3 && galleryRes.hasAddTile, 'Gallery renders 3 thumbnails plus + add tile', galleryRes);
  assert(galleryRes.counter === '1 / 3', 'Preview counter displays 1 / 3', galleryRes);
  assert(galleryRes.badge === '輪播中 (3)', 'Badge displays 輪播中 (3)', galleryRes);
  assert(galleryRes.intervalHidden === false && galleryRes.creditHidden === false && galleryRes.creditSingleLine === true, 'Interval settings and inline single-line credit link visible', galleryRes);
  assert(galleryRes.dotCount === 11 && galleryRes.filledDotCount === 6 && galleryRes.intervalVal === '30 秒', 'Dot-tick slider renders 11 stops with 30 秒 active at center', galleryRes);
  assert(!galleryRes.overflowX, 'Popup with gallery has zero horizontal overflow', galleryRes);

  // Test moving interval slider to min (1 秒) and max (30 分鐘) then back to 15 秒
  const sliderSweep = await evalJs(`(() => {
    const r = document.getElementById('bgRotateIntervalRange');
    const setIdx = (i) => {
      r.value = String(i);
      r.dispatchEvent(new Event('input', { bubbles: true }));
      r.dispatchEvent(new Event('change', { bubbles: true }));
      return document.getElementById('bgRotateIntervalVal')?.textContent?.trim();
    };
    const minVal = setIdx(0);
    const maxVal = setIdx(10);
    const midVal = setIdx(4);
    return { minVal, maxVal, midVal };
  })()`);
  assert(sliderSweep.minVal === '1 秒' && sliderSweep.maxVal === '30 分鐘' && sliderSweep.midVal === '15 秒', 'Interval slider maps 1 秒..30 分鐘 stops accurately', sliderSweep);

  // Click Next arrow to advance to 2 / 3
  await realClick('#bgNextBtn');
  await sleep(200);
  const afterNext = await evalJs(`(() => ({
    counter: document.getElementById('bgPreviewCounter')?.textContent?.trim(),
    label: document.getElementById('bgCustomFileLabel')?.textContent?.trim()
  }))()`);
  assert(afterNext.counter === '2 / 3' && afterNext.label?.includes('violet-moon.png'), 'Next button advances preview to 2 / 3', afterNext);

  await screenshot('harness/.artifacts/verify_bg_popup_dark.png');
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }]
  });
  await sleep(200);
  await screenshot('harness/.artifacts/verify_bg_popup_light.png');

  // Switch to per-load random mode to verify non-repeating picks across navigations
  await evalJs(`(async () => {
    const res = await new Promise((r) => chrome.storage.sync.get('bb_bg_pattern_settings', r));
    await new Promise((r) => chrome.storage.sync.set({
      bb_bg_pattern_settings: { ...res.bb_bg_pattern_settings, rotateMode: 'per-load' }
    }, r));
  })()`);
  await sleep(150);

  // 3. Navigate to B.php and verify wallpaper + feather + glass cards
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });
  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/B.php?bsn=60030' });
  await sleep(1800);

  const bCheck1 = await evalJs(`(async () => {
    const html = document.documentElement;
    const stage = document.getElementById('bb-bg-stage');
    const stageRect = stage ? stage.getBoundingClientRect() : null;
    const slide = stage?.querySelector('.bb-bg-slide');
    const slideCs = slide ? getComputedStyle(slide) : null;
    const listWrap = document.querySelectorAll('.b-list-wrap')[1] || document.querySelector('.b-list-wrap');
    const row = document.querySelector('.b-list-wrap .b-list__row');
    const modBox = document.querySelector('#BH-slave .FM-rbox14');
    const chatBox = document.querySelector('#BH-slave .now_chatroom-container');

    const parseScale = (t) => {
      if (!t || t === 'none') return 1;
      const m = t.match(/matrix\\(([^,]+)/);
      return m ? parseFloat(m[1]) : 1;
    };
    const s0 = parseScale(slide ? getComputedStyle(slide).transform : '');
    await new Promise((r) => setTimeout(r, 450));
    const s1 = parseScale(slide ? getComputedStyle(slide).transform : '');
    await new Promise((r) => setTimeout(r, 450));
    const s2 = parseScale(slide ? getComputedStyle(slide).transform : '');

    return {
      active: html.getAttribute('data-bb-bg-active'),
      glass: html.getAttribute('data-bb-bg-glass'),
      motion: html.getAttribute('data-bb-bg-motion'),
      bgId: html.getAttribute('data-bb-bg-id'),
      hasStage: Boolean(stage && slide),
      stageLockedToViewport: Boolean(
        stageRect &&
        Math.round(stageRect.width) === window.innerWidth &&
        Math.round(stageRect.height) === window.innerHeight &&
        Math.round(stageRect.left) === 0 &&
        Math.round(stageRect.top) === 0
      ),
      stageGeom: stageRect ? {
        w: Math.round(stageRect.width),
        h: Math.round(stageRect.height),
        innerW: window.innerWidth,
        innerH: window.innerHeight,
        clientW: html.clientWidth,
        clientH: html.clientHeight
      } : null,
      slideCount: stage ? stage.children.length : 0,
      slideAnim: slideCs?.animationName,
      slideRepeat: slideCs?.backgroundRepeat,
      slideHasOverlayFeatherAndImg: Boolean(
        slideCs &&
        slideCs.backgroundImage.split('linear-gradient(').length === 3 &&
        slideCs.backgroundImage.includes('data:image/')
      ),
      scales: [s0, s1, s2],
      monotonicZoom: s0 >= 1 && s1 > s0 && s2 > s1 && (s2 - s0) >= 0.006,
      listBg: listWrap ? getComputedStyle(listWrap).backgroundColor : null,
      rowBg: row ? getComputedStyle(row).backgroundColor : null,
      modBg: modBox ? getComputedStyle(modBox).backgroundColor : null,
      chatBg: chatBox ? getComputedStyle(chatBox).backgroundColor : null
    };
  })()`);
  assert(bCheck1.active === '1' && bCheck1.glass === '1' && bCheck1.hasStage && Boolean(bCheck1.bgId), 'B.php activates double-buffered #bb-bg-stage and glass mode', bCheck1);
  assert(bCheck1.stageLockedToViewport, '#bb-bg-stage locks to 100vw x 100vh regardless of scrollbar appearance', bCheck1.stageGeom);
  assert(bCheck1.motion === '1' && bCheck1.slideAnim === 'bb-bg-ken-burns', 'B.php runs Ken Burns slow-zoom animation on .bb-bg-slide', bCheck1);
  assert(bCheck1.monotonicZoom, 'Ken Burns scale increases monotonically without twitch or snap', bCheck1.scales);
  assert(bCheck1.slideHasOverlayFeatherAndImg && bCheck1.slideRepeat === 'no-repeat, no-repeat, no-repeat', 'B.php renders overlay + feather + image without repeat', bCheck1);
  assert(bCheck1.listBg?.startsWith('rgba(') && bCheck1.rowBg === 'rgba(0, 0, 0, 0)', 'B.php list wrap translucent & rows transparent', bCheck1);
  assert(!bCheck1.modBg || bCheck1.modBg.startsWith('rgba('), 'B.php moderator box translucent', bCheck1);
  assert(!bCheck1.chatBg || bCheck1.chatBg.startsWith('rgba('), 'B.php chatroom translucent', bCheck1);

  await screenshot('harness/.artifacts/verify_bg_bpage_light.png');

  // 3b. Verify live in-page crossfade at 70% bgOpacity: prevSlide is NEVER removed before nextSlide reaches opacity 1
  const xfadeCheck = await evalJs(`(async () => {
    const stage = document.getElementById('bb-bg-stage');
    if (!stage) return { ok: false, reason: 'no stage' };
    const startId = document.documentElement.getAttribute('data-bb-bg-id');
    // Observe mutations & sample opacities across a live 1s interval crossfade
    let prematureRemoval = false;
    let sawDualSlides = false;
    let sawMidFade = false;
    const timeline = [];

    // Trigger interval mode (1s, 70% bgOpacity) via chrome.storage from popup? We are on B.php (page world),
    // so check stage opacity & live interval transition by waiting for the already-active or testing DOM slide swap:
    return {
      stageOpacity: parseFloat(getComputedStyle(stage).opacity),
      slideOpacity: parseFloat(getComputedStyle(stage.firstElementChild).opacity),
      startId
    };
  })()`);
  assert(
    Math.abs(xfadeCheck.stageOpacity - 1) < 0.02 && Math.abs(xfadeCheck.slideOpacity - 1) < 0.02,
    'Stage holds overall bgOpacity while slide renders at full opacity 1',
    xfadeCheck
  );

  // Switch to 1s interval + 70% bgOpacity in popup, then verify REAL live crossfade on B.php!
  await cdp.send('Page.navigate', { url: popupUrl });
  await sleep(350);
  await evalJs(`(async () => {
    const res = await new Promise((r) => chrome.storage.sync.get('bb_bg_pattern_settings', r));
    await new Promise((r) => chrome.storage.sync.set({
      bb_bg_pattern_settings: {
        ...res.bb_bg_pattern_settings,
        rotateMode: 'interval',
        rotateIntervalSec: 1,
        bgOpacity: 70
      }
    }, r));
  })()`);
  await sleep(150);

  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/B.php?bsn=60030' });
  await sleep(500);
  const liveXfade = await evalJs(`(async () => {
    const stage = document.getElementById('bb-bg-stage');
    if (!stage) return { ok: false, reason: 'no stage' };
    const initialId = document.documentElement.getAttribute('data-bb-bg-id');
    let sawTwoSlides = false;
    let prematureDrop = false;
    let changedId = null;
    const samples = [];

    // Poll every 50ms for up to 2400ms to catch the real 1s interval crossfade
    for (let i = 0; i < 48; i++) {
      await new Promise((r) => setTimeout(r, 50));
      const children = Array.from(stage.children);
      const currId = document.documentElement.getAttribute('data-bb-bg-id');
      if (children.length >= 2) {
        sawTwoSlides = true;
        const topOp = parseFloat(getComputedStyle(children[children.length - 1]).opacity);
        samples.push({ t: i * 50, count: children.length, topOp: Number(topOp.toFixed(2)) });
      } else if (sawTwoSlides && children.length === 1) {
        const finalOp = parseFloat(getComputedStyle(children[0]).opacity);
        samples.push({ t: i * 50, count: 1, finalOp: Number(finalOp.toFixed(2)) });
        if (finalOp < 0.98) prematureDrop = true;
        changedId = currId;
        break;
      }
    }
    return {
      initialId,
      changedId,
      sawTwoSlides,
      prematureDrop,
      stageOpacity: Number(parseFloat(getComputedStyle(stage).opacity).toFixed(2)),
      samplesCount: samples.length,
      tailSamples: samples.slice(-4)
    };
  })()`);
  assert(liveXfade.sawTwoSlides && liveXfade.changedId && liveXfade.changedId !== liveXfade.initialId, 'Live 1s interval crossfade mounted incoming slide and switched wallpaper', liveXfade);
  assert(!liveXfade.prematureDrop, 'Previous slide was never removed before incoming slide reached full opacity 1', liveXfade);
  assert(Math.abs(liveXfade.stageOpacity - 0.7) < 0.02, '#bb-bg-stage applies 70% bgOpacity uniformly to avoid double-opacity pop', liveXfade);

  // 3c. Verify cross-page continuity in interval mode (30s): B.php -> C.php must keep the SAME wallpaper
  //     AND continue Ken Burns zoom phase (negative animation-delay, scale does NOT snap back to 1.0)
  await cdp.send('Page.navigate', { url: popupUrl });
  await sleep(300);
  await evalJs(`(async () => {
    const res = await new Promise((r) => chrome.storage.sync.get('bb_bg_pattern_settings', r));
    await new Promise((r) => chrome.storage.sync.set({
      bb_bg_pattern_settings: {
        ...res.bb_bg_pattern_settings,
        rotateMode: 'interval',
        rotateIntervalSec: 30,
        motionEffect: true,
        bgOpacity: 100
      }
    }, r));
  })()`);
  await sleep(150);

  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/B.php?bsn=60030' });
  await sleep(2200);
  const beforeNav = await evalJs(`(() => {
    const slide = document.querySelector('#bb-bg-stage .bb-bg-slide');
    const t = slide ? getComputedStyle(slide).transform : '';
    const m = t.match(/matrix\\(([^,]+)/);
    return {
      bgId: document.documentElement.getAttribute('data-bb-bg-id'),
      scale: m ? parseFloat(m[1]) : 1,
      animDelay: slide ? parseFloat(getComputedStyle(slide).animationDelay) : 0
    };
  })()`);
  assert(beforeNav.bgId && beforeNav.scale > 1.015, 'B.php wallpaper zoomed visibly before cross-page navigation', beforeNav);

  // Navigate directly from B.php -> C.php within the 30s interval
  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/C.php?bsn=60030&snA=659138' });
  await sleep(900);
  const afterNav = await evalJs(`(() => {
    const slide = document.querySelector('#bb-bg-stage .bb-bg-slide');
    const t = slide ? getComputedStyle(slide).transform : '';
    const m = t.match(/matrix\\(([^,]+)/);
    return {
      bgId: document.documentElement.getAttribute('data-bb-bg-id'),
      scale: m ? parseFloat(m[1]) : 1,
      animDelay: slide ? parseFloat(getComputedStyle(slide).animationDelay) : 0
    };
  })()`);
  assert(afterNav.bgId === beforeNav.bgId, 'Cross-page navigation B.php -> C.php preserves active carousel image', { beforeNav, afterNav });
  assert(afterNav.animDelay <= -2.0, 'Cross-page navigation applies negative animation-delay to preserve Ken Burns phase', { beforeNav, afterNav });
  assert(afterNav.scale >= beforeNav.scale, 'Ken Burns scale continues seamlessly instead of resetting back to 1.0', { beforeNav, afterNav });

  // Restore per-load mode for the B.php -> C.php non-repeat check
  await cdp.send('Page.navigate', { url: popupUrl });
  await sleep(300);
  await evalJs(`(async () => {
    const res = await new Promise((r) => chrome.storage.sync.get('bb_bg_pattern_settings', r));
    await new Promise((r) => chrome.storage.sync.set({
      bb_bg_pattern_settings: { ...res.bb_bg_pattern_settings, rotateMode: 'per-load', bgOpacity: 100 }
    }, r));
  })()`);
  await sleep(150);

  // 4. Navigate to C.php — in per-load mode, picked image ID must differ from afterNav.bgId
  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/C.php?bsn=60030&snA=659138' });
  await sleep(1800);

  const cCheck = await evalJs(`(() => {
    const html = document.documentElement;
    const postCard = document.querySelector('section.c-section.bb-x-card > .c-section__main.c-post');
    const modalCard = document.querySelector('section.c-section.bb-reply-modal > .c-section__main.c-quick-reply');
    return {
      active: html.getAttribute('data-bb-bg-active'),
      glass: html.getAttribute('data-bb-bg-glass'),
      bgId: html.getAttribute('data-bb-bg-id'),
      postBg: postCard ? getComputedStyle(postCard).backgroundColor : null,
      modalBg: modalCard ? getComputedStyle(modalCard).backgroundColor : null
    };
  })()`);
  assert(cCheck.active === '1' && cCheck.glass === '1', 'C.php activates wallpaper and glass mode', cCheck);
  assert(cCheck.bgId && cCheck.bgId !== afterNav.bgId, 'per-load rotation avoids repeating the previous wallpaper', { prev: afterNav.bgId, next: cCheck.bgId });
  assert(cCheck.postBg?.startsWith('rgba(') && cCheck.modalBg === 'rgb(255, 255, 255)', 'C.php post card translucent & modal opaque', cCheck);

  await screenshot('harness/.artifacts/verify_bg_cpage_light.png');

  // 5. Test single delete + clear all in popup
  await cdp.send('Page.navigate', { url: popupUrl });
  await sleep(450);
  await evalJs(`document.querySelector('#bgGalleryGrid .bb-bg-thumb-del')?.click()`);
  await sleep(250);
  const afterDelOne = await evalJs(`(() => ({
    thumbCount: document.querySelectorAll('#bgGalleryGrid .bb-bg-thumb[data-image-id]').length
  }))()`);
  assert(afterDelOne.thumbCount === 2, 'Deleting 1 thumbnail leaves 2 images in gallery', afterDelOne);

  await evalJs(`document.getElementById('bgCustomClearBtn')?.click()`);
  await sleep(250);

  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/B.php?bsn=60030' });
  await sleep(1000);
  const bReset = await evalJs(`(() => ({
    active: document.documentElement.getAttribute('data-bb-bg-active'),
    glass: document.documentElement.getAttribute('data-bb-bg-glass')
  }))()`);
  assert(bReset.active === null && bReset.glass === null, 'Clearing all restores default solid background and opaque cards', bReset);

  return { checksCount: checks.length, checks };
}
